/** Co-teachers, aides and case managers (docs/phase3-plan.md, step B3). Each must already be in the organization. */
import { parseEmail, parseStaff, type StaffBody } from "../../../shared/classes";
import { ApiError, json, type Route } from "../app";
import { requireAccess, requireUser } from "../http";
import { disconnect } from "../liveRooms";

const STAFF_MAX = 30;
const CASE_MANAGERS_MAX = 20;

/** A current member of the organization with this address. */
async function member(db: D1Database, organizationId: string, email: string): Promise<string> {
  const { results } = await db
    .prepare(
      `SELECT u.id FROM users u JOIN organization_members m ON m.user_id = u.id
       WHERE m.organization_id = ?1 AND m.removed_at IS NULL AND lower(u.email) = ?2 LIMIT 2`,
    )
    .bind(organizationId, email)
    .all<{ id: string }>();
  if (results.length === 0) throw new ApiError("not_found");
  // Two accounts with one address (two providers): not guessed between.
  if (results.length > 1) throw new ApiError("conflict");
  return results[0]!.id;
}

const organizationOf = async (db: D1Database, table: "classes" | "students", id: string) =>
  (await db.prepare(`SELECT organization_id FROM ${table} WHERE id = ?1`).bind(id).first<string>("organization_id"))!;

/** True while someone other than ?2 still leads class ?1. */
const ANOTHER_LEADS = `EXISTS (SELECT 1 FROM class_staff o JOIN organization_members m
    ON m.organization_id = o.organization_id AND m.user_id = o.user_id AND m.removed_at IS NULL
  WHERE o.class_id = ?1 AND o.user_id <> ?2 AND o.removed_at IS NULL AND o.role IN ('teacher', 'co-teacher'))`;

export const peopleRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/classes/:classId/staff",
    async handler(context) {
      await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "people.manage", classId });
      const { results } = await context.env.DB.prepare(
        `SELECT u.id AS userId, u.name, u.email, cs.role FROM class_staff cs JOIN users u ON u.id = cs.user_id
         WHERE cs.class_id = ?1 AND cs.removed_at IS NULL ORDER BY cs.role DESC, u.name, u.id LIMIT ?2`,
      )
        .bind(classId, STAFF_MAX)
        .all<StaffBody>();
      return json({ staff: results });
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/staff",
    async handler(context) {
      await requireUser(context);
      const { email, role } = parseStaff(context.body);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.change", classId });
      const { env, now } = context;
      const organizationId = await organizationOf(env.DB, "classes", classId);
      const userId = await member(env.DB, organizationId, email);
      const others = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM class_staff WHERE class_id = ?1 AND user_id <> ?2 AND removed_at IS NULL",
      )
        .bind(classId, userId)
        .first<number>("n");
      if (others! >= STAFF_MAX) throw new ApiError("limit");
      // Making the only teacher an aide would leave the class without one.
      const result = await env.DB.prepare(
        `INSERT INTO class_staff (class_id, organization_id, user_id, role, added_at) VALUES (?1, ?3, ?2, ?4, ?5)
         ON CONFLICT (class_id, user_id) DO UPDATE SET role = excluded.role, removed_at = NULL
         WHERE excluded.role <> 'aide' OR class_staff.role = 'aide' OR class_staff.removed_at IS NOT NULL
           OR ${ANOTHER_LEADS}`,
      )
        .bind(classId, userId, organizationId, role, now)
        .run();
      if (result.meta.changes === 0) throw new ApiError("last_teacher");
      return json({ userId, role }, 201);
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:classId/staff/:userId",
    async handler(context) {
      await requireUser(context);
      const { classId, userId } = context.params as { classId: string; userId: string };
      await requireAccess(context, { action: "people.manage", classId });
      const { env, now } = context;
      const result = await env.DB.prepare(
        `UPDATE class_staff SET removed_at = ?3 WHERE class_id = ?1 AND user_id = ?2 AND removed_at IS NULL
         AND (role = 'aide' OR ${ANOTHER_LEADS})`,
      )
        .bind(classId, userId, now)
        .run();
      if (result.meta.changes === 0) {
        const there = await env.DB.prepare(
          "SELECT 1 AS found FROM class_staff WHERE class_id = ?1 AND user_id = ?2 AND removed_at IS NULL",
        )
          .bind(classId, userId)
          .first();
        throw new ApiError(there ? "last_teacher" : "not_found");
      }
      await disconnect(env, { role: "staff", id: userId }, [classId]);
      return json({ status: "ok" });
    },
  },
  {
    method: "GET",
    path: "/api/students/:studentId/case-managers",
    async handler(context) {
      await requireUser(context);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "caselinks.manage", studentId });
      const { results } = await context.env.DB.prepare(
        `SELECT u.id AS userId, u.name, u.email FROM case_links l JOIN users u ON u.id = l.user_id
         WHERE l.student_id = ?1 ORDER BY u.name, u.id LIMIT ?2`,
      )
        .bind(studentId, CASE_MANAGERS_MAX)
        .all<Omit<StaffBody, "role">>();
      return json({ caseManagers: results });
    },
  },
  {
    method: "POST",
    path: "/api/students/:studentId/case-managers",
    async handler(context) {
      await requireUser(context);
      const email = parseEmail(context.body);
      const studentId = context.params.studentId!;
      await requireAccess(context, { action: "profile.change", studentId });
      const { env, now } = context;
      const organizationId = await organizationOf(env.DB, "students", studentId);
      const userId = await member(env.DB, organizationId, email);
      const others = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM case_links WHERE student_id = ?1 AND user_id <> ?2",
      )
        .bind(studentId, userId)
        .first<number>("n");
      if (others! >= CASE_MANAGERS_MAX) throw new ApiError("limit");
      await env.DB.prepare(
        `INSERT OR IGNORE INTO case_links (organization_id, user_id, student_id, added_at) VALUES (?1, ?2, ?3, ?4)`,
      )
        .bind(organizationId, userId, studentId, now)
        .run();
      return json({ userId }, 201);
    },
  },
  {
    method: "DELETE",
    path: "/api/students/:studentId/case-managers/:userId",
    async handler(context) {
      await requireUser(context);
      const { studentId, userId } = context.params as { studentId: string; userId: string };
      await requireAccess(context, { action: "caselinks.manage", studentId });
      await context.env.DB.prepare("DELETE FROM case_links WHERE student_id = ?1 AND user_id = ?2")
        .bind(studentId, userId)
        .run();
      return json({ status: "ok" });
    },
  },
];
