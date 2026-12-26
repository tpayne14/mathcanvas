/** Classes (docs/phase3-plan.md, step B3). */
import {
  approvalVersion,
  parseApproval,
  parseClassDetails,
  parseNewClass,
  parseVersion,
  type ClassBody,
} from "../../../shared/classes";
import { classListCsv } from "../../../shared/roster";
import { API_HEADERS } from "../../../shared/api";
import { authorize } from "../access";
import { todayFor } from "../access/dates";
import { visibleClassIds, visibleRoster } from "../access/lists";
import { logStatement } from "../accessLog";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { retryCleanups, taught } from "../boards";
import { deleteClass } from "../deletion";
import { isTestSite } from "../env";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { requireLicense } from "../licenses";
import { disconnectClass } from "../liveRooms";
import { schoolYearEnd } from "../yearEnd";

const LIST_MAX = 200;
/** Classes one person may be the teacher of at once (or the co-teacher of, where there is no teacher). */
const TEACHING_MAX = 100;

interface Row {
  id: string;
  organization_id: string;
  name: string;
  status: "active" | "ended";
  starts_on: string | null;
  ends_on: string | null;
  delete_on: string;
  version: number;
  role: ClassBody["role"];
}

const SELECT = `SELECT c.id, c.organization_id, c.name, c.status, c.starts_on, c.ends_on, c.delete_on, c.version,
  cs.role FROM classes c
  LEFT JOIN class_staff cs ON cs.class_id = c.id AND cs.user_id = ?1 AND cs.removed_at IS NULL`;

const body = (row: Row): ClassBody => ({
  id: row.id,
  organizationId: row.organization_id,
  name: row.name,
  status: row.status,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  deleteOn: row.delete_on,
  role: row.role,
  version: row.version,
});

export async function findClass(db: D1Database, userId: string, classId: string): Promise<ClassBody> {
  const row = await db.prepare(`${SELECT} WHERE c.id = ?2`).bind(userId, classId).first<Row>();
  if (!row) throw new ApiError("not_found");
  return body(row);
}

/** An edit that applies only to the version the person was looking at. */
async function edit(context: RouteContext, userId: string, sql: string, ...values: unknown[]) {
  const classId = context.params.classId!;
  const version = parseVersion(context.body);
  const result = await context.env.DB.prepare(
    `UPDATE classes SET ${sql}, version = version + 1
      WHERE id = ?1 AND version = ?2`,
  )
    .bind(classId, version, ...values)
    .run();
  if (result.meta.changes === 0) throw new ApiError("conflict");
  return json(await findClass(context.env.DB, userId, classId));
}

export const classRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/classes",
    async handler(context) {
      const userId = await requireUser(context);
      const ids = await visibleClassIds(context.env.DB, userId, context.now);
      const { results } = await context.env.DB.prepare(
        `${SELECT} WHERE c.id IN (SELECT value FROM json_each(?2)) ORDER BY c.status, c.name, c.id LIMIT ?3`,
      )
        .bind(userId, JSON.stringify(ids), LIST_MAX)
        .all<Row>();
      return json({ classes: results.map(body) });
    },
  },
  {
    method: "POST",
    path: "/api/classes",
    async handler(context) {
      const userId = await requireUser(context);
      const wanted = parseNewClass(context.body);
      const { env, now } = context;
      const decision = await authorize(
        env.DB,
        { kind: "user", userId },
        { action: "class.create", organizationId: wanted.organizationId },
        now,
        [],
        approvalVersion(isTestSite(env)),
      );
      if (!decision.allowed && !decision.needsApproval) throw new ApiError("not_found");
      // Before asking an individual teacher to confirm anything: without a license there is nothing to confirm for.
      await requireLicense(env.DB, { organizationId: wanted.organizationId }, now);
      if (!decision.allowed) throw new ApiError("approval_needed");
      const teaching = await env.DB.prepare(`SELECT COUNT(*) AS n FROM classes WHERE id IN ${taught("?1")}`)
        .bind(userId)
        .first<number>("n");
      if (teaching! >= TEACHING_MAX) throw new ApiError("limit");
      const classId = newId();
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO classes (id, organization_id, name, starts_on, ends_on, delete_on, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
        ).bind(classId, wanted.organizationId, wanted.name, wanted.startsOn, wanted.endsOn, schoolYearEnd(now), now),
        env.DB.prepare(
          `INSERT INTO class_staff (class_id, organization_id, user_id, role, added_at)
           VALUES (?1, ?2, ?3, 'teacher', ?4)`,
        ).bind(classId, wanted.organizationId, userId, now),
      ]);
      return json(await findClass(env.DB, userId, classId), 201);
    },
  },
  {
    method: "POST",
    path: "/api/organizations/:organizationId/approval",
    async handler(context) {
      const { version } = parseApproval(context.body);
      const organizationId = context.params.organizationId!;
      const actor = await requireAccess(context, { action: "approval.confirm", organizationId });
      // Confirming words that have since changed counts for nothing, and neither do the words of another kind of site:
      // the server's own setting says which these are.
      if (version !== approvalVersion(isTestSite(context.env))) throw new ApiError("conflict");
      await context.env.DB.prepare("INSERT OR IGNORE INTO approvals VALUES (?1, ?2, ?3, ?4)")
        .bind(organizationId, actor.kind === "user" ? actor.userId : "", version, context.now)
        .run();
      return json({ status: "ok" });
    },
  },
  {
    method: "GET",
    path: "/api/classes/:classId",
    async handler(context) {
      const userId = await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.see", classId });
      return json(await findClass(context.env.DB, userId, classId));
    },
  },
  {
    method: "PATCH",
    path: "/api/classes/:classId",
    async handler(context) {
      const userId = await requireUser(context);
      const details = parseClassDetails(context.body);
      await requireAccess(context, { action: "class.change", classId: context.params.classId! });
      const response = await edit(
        context,
        userId,
        "name = ?3, starts_on = ?4, ends_on = ?5",
        details.name,
        details.startsOn,
        details.endsOn,
      );
      if (details.endsOn !== null && details.endsOn < todayFor(context.now)) {
        await disconnectClass(context.env, context.params.classId!);
      }
      return response;
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/end",
    async handler(context) {
      const userId = await requireUser(context);
      parseVersion(context.body);
      await requireAccess(context, { action: "class.change", classId: context.params.classId! });
      const response = await edit(context, userId, "status = 'ended'");
      await disconnectClass(context.env, context.params.classId!);
      return response;
    },
  },
  {
    // An ended class, open again: by its teacher or co-teacher, until it is deleted, with a live license.
    method: "POST",
    path: "/api/classes/:classId/reopen",
    async handler(context) {
      const userId = await requireUser(context);
      parseVersion(context.body);
      await requireAccess(context, { action: "class.reopen", classId: context.params.classId! });
      // A last day that has passed would leave it ended, so it goes; one still to come stays.
      return edit(
        context,
        userId,
        "status = 'active', ends_on = CASE WHEN ends_on < ?3 THEN NULL ELSE ends_on END",
        todayFor(context.now),
      );
    },
  },
  {
    method: "DELETE",
    path: "/api/classes/:classId",
    async handler(context) {
      const userId = await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.delete", classId });
      const { organizationId } = await findClass(context.env.DB, userId, classId);
      await deleteClass(context.env.DB, classId, organizationId, userId, context.now);
      // Their work boards and pictures; what is left over, the daily run clears.
      await retryCleanups(context.env, 40);
      return json({ status: "ok" });
    },
  },
  {
    method: "GET",
    path: "/api/classes/:classId/export",
    async handler(context) {
      const userId = await requireUser(context);
      const classId = context.params.classId!;
      await requireAccess(context, { action: "class.export", classId });
      const { env, now } = context;
      const { organizationId } = await findClass(env.DB, userId, classId);
      const students = await visibleRoster(env.DB, userId, classId, now);
      await logStatement(
        env.DB,
        { organizationId, classId, userId, action: "export", targetKind: "class", targetId: classId },
        now,
      ).run();
      return new Response(classListCsv(students.map((s) => s.name)), {
        headers: {
          ...API_HEADERS,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="class-list.csv"',
        },
      });
    },
  },
  {
    // Asked before one student's record is put together on the teacher's device, so that the download is in the access
    // log. Only for a student of this class, by those who may download the class.
    method: "GET",
    path: "/api/classes/:classId/students/:studentId/export",
    async handler(context) {
      const userId = await requireUser(context);
      const { classId, studentId } = context.params as { classId: string; studentId: string };
      await requireAccess(context, { action: "class.export", classId });
      await requireAccess(context, { action: "work.see", classId, studentId });
      const { env, now } = context;
      const { organizationId } = await findClass(env.DB, userId, classId);
      await logStatement(
        env.DB,
        { organizationId, classId, userId, action: "export", targetKind: "student", targetId: studentId },
        now,
      ).run();
      return json({ status: "ok" });
    },
  },
];
