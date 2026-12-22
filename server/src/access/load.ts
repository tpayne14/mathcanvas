/** Loads from D1 the facts `decide` needs for one request. Every query takes its values as parameters. */
import { todayFor } from "./dates";
import type { AccessRequest, Actor, ClassFacts, ClassStatus, Facts, StaffRole } from "./rules";

interface ClassRow {
  id: string;
  organization_id: string;
  status: ClassStatus;
  ends_on: string | null;
  delete_on: string;
  role: StaffRole | null;
  enrolled: number;
}

const CLASS_COLUMNS = "c.id, c.organization_id, c.status, c.ends_on, c.delete_on, cs.role AS role";
/** The actor's current role in class c; ?1 is the actor's user id (null for a student, which matches nothing). */
const STAFF_JOIN = "LEFT JOIN class_staff cs ON cs.class_id = c.id AND cs.user_id = ?1 AND cs.removed_at IS NULL";

function classFacts(row: ClassRow): ClassFacts {
  return {
    classId: row.id,
    organizationId: row.organization_id,
    status: row.status,
    endsOn: row.ends_on,
    deleteOn: row.delete_on,
    staffRole: row.role,
    studentEnrolled: row.enrolled === 1,
  };
}

/** Null when something named in the request doesn't exist, or the things named aren't in one organization. */
export async function loadFacts(
  db: D1Database,
  actor: Actor,
  request: AccessRequest,
  now: number,
  owners: readonly string[] = [],
): Promise<Facts | null> {
  const userId = actor.kind === "user" ? actor.userId : null;
  const studentId = "studentId" in request ? request.studentId : null;
  let organizationId: string | null = null;
  let classes: ClassFacts[] = [];

  if ("classId" in request) {
    const row = await db
      .prepare(
        `SELECT ${CLASS_COLUMNS}, EXISTS (SELECT 1 FROM enrollments e
           WHERE e.class_id = c.id AND e.student_id = ?3 AND e.removed_at IS NULL) AS enrolled
         FROM classes c ${STAFF_JOIN} WHERE c.id = ?2`,
      )
      .bind(userId, request.classId, studentId)
      .first<ClassRow>();
    if (!row) return null;
    organizationId = row.organization_id;
    classes = [classFacts(row)];
  } else if ("organizationId" in request && request.organizationId !== null) {
    const row = await db
      .prepare("SELECT id FROM organizations WHERE id = ?1")
      .bind(request.organizationId)
      .first<{ id: string }>();
    if (!row) return null;
    organizationId = row.id;
  }

  let student: Facts["student"] = null;
  if (studentId !== null) {
    const row = await db
      .prepare(
        `SELECT s.organization_id, EXISTS (SELECT 1 FROM case_links l
           WHERE l.student_id = s.id AND l.user_id = ?1) AS linked
         FROM students s WHERE s.id = ?2`,
      )
      .bind(userId, studentId)
      .first<{ organization_id: string; linked: number }>();
    if (!row) return null;
    if (organizationId !== null && row.organization_id !== organizationId) return null;
    organizationId = row.organization_id;
    student = { studentId, organizationId: row.organization_id, caseLinked: row.linked === 1 };

    if (!("classId" in request)) {
      const { results } = await db
        .prepare(
          `SELECT ${CLASS_COLUMNS}, 1 AS enrolled FROM enrollments e JOIN classes c ON c.id = e.class_id
           ${STAFF_JOIN} WHERE e.student_id = ?2 AND e.removed_at IS NULL`,
        )
        .bind(userId, studentId)
        .all<ClassRow>();
      classes = results.map(classFacts);
    }
  }
  // Only an invitation to a space of one's own has no organization.
  if (organizationId === null && !("organizationId" in request && request.organizationId === null)) return null;

  let owner = false;
  if (request.action === "invitations.manage" && actor.kind === "user" && owners.length > 0) {
    const row = await db.prepare("SELECT email FROM users WHERE id = ?1").bind(actor.userId).first<{ email: string }>();
    // The address was vouched for by the provider when it was stored (auth/accounts.ts).
    owner = !!row && owners.includes(row.email.toLowerCase());
  }

  let membership: Facts["membership"] = null;
  let self: Facts["self"] = null;
  if (actor.kind === "user") {
    const row = await db
      .prepare(
        `SELECT is_admin FROM organization_members
         WHERE organization_id = ?1 AND user_id = ?2 AND removed_at IS NULL`,
      )
      .bind(organizationId, actor.userId)
      .first<{ is_admin: number }>();
    if (row && organizationId !== null) membership = { organizationId, admin: row.is_admin === 1 };
  } else {
    const row = await db
      .prepare("SELECT organization_id FROM students WHERE id = ?1")
      .bind(actor.studentId)
      .first<{ organization_id: string }>();
    if (row) self = { studentId: actor.studentId, organizationId: row.organization_id };
  }

  return { today: todayFor(now), organizationId, owner, membership, self, student, classes };
}
