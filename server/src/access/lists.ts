/**
 * Lists of what someone may see. Each entry is put to the same `decide` as a single request, with the facts for the
 * whole list loaded at once.
 */
import { todayFor } from "./dates";
import { CLASS_COLUMNS, classFacts, STAFF_JOIN, type ClassRow } from "./load";
import { decide, type ClassFacts, type Facts } from "./rules";

const facts = (now: number, organizationId: string, rest: Partial<Facts>): Facts => ({
  today: todayFor(now),
  organizationId,
  organizationKind: null,
  approved: false,
  owner: false,
  membership: null,
  self: null,
  student: null,
  board: null,
  classes: [],
  ...rest,
});

const membership = (organizationId: string, admin: number | null) =>
  admin === null ? null : { organizationId, admin: admin === 1 };

/** The ids of the classes this teacher, aide or case manager may see. */
export async function visibleClassIds(db: D1Database, userId: string, now: number): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT ${CLASS_COLUMNS}, 0 AS enrolled, m.is_admin AS admin FROM classes c ${STAFF_JOIN}
       LEFT JOIN organization_members m ON m.organization_id = c.organization_id AND m.user_id = ?1
         AND m.removed_at IS NULL
       WHERE c.id IN (
         SELECT class_id FROM class_staff WHERE user_id = ?1 AND removed_at IS NULL
         UNION SELECT e.class_id FROM case_links l JOIN enrollments e ON e.student_id = l.student_id
           WHERE l.user_id = ?1 AND e.removed_at IS NULL)`,
    )
    .bind(userId)
    .all<ClassRow & { admin: number | null }>();
  return results
    .filter((row) => {
      const at = facts(now, row.organization_id, {
        membership: membership(row.organization_id, row.admin),
        classes: [classFacts(row)],
      });
      return decide({ kind: "user", userId }, { action: "class.see", classId: row.id }, at).allowed;
    })
    .map((row) => row.id);
}

export interface Listed {
  id: string;
  name: string;
  version: number;
}

/** The students of a class that this person may see in its list. */
export async function visibleRoster(db: D1Database, userId: string, classId: string, now: number): Promise<Listed[]> {
  const row = await db
    .prepare(
      `SELECT ${CLASS_COLUMNS}, 0 AS enrolled, m.is_admin AS admin FROM classes c ${STAFF_JOIN}
       LEFT JOIN organization_members m ON m.organization_id = c.organization_id AND m.user_id = ?1
         AND m.removed_at IS NULL WHERE c.id = ?2`,
    )
    .bind(userId, classId)
    .first<ClassRow & { admin: number | null }>();
  if (!row) return [];
  const { results } = await db
    .prepare(
      `SELECT s.id, s.display_name, s.version, EXISTS (SELECT 1 FROM case_links l
         WHERE l.student_id = s.id AND l.user_id = ?1) AS linked
       FROM enrollments e JOIN students s ON s.id = e.student_id
       WHERE e.class_id = ?2 AND e.removed_at IS NULL ORDER BY s.display_name COLLATE NOCASE, s.id`,
    )
    .bind(userId, classId)
    .all<{ id: string; display_name: string; version: number; linked: number }>();
  const organizationId = row.organization_id;
  return results
    .filter((s) => {
      const at = facts(now, organizationId, {
        membership: membership(organizationId, row.admin),
        student: { studentId: s.id, organizationId, caseLinked: s.linked === 1 },
        classes: [{ ...classFacts(row), studentEnrolled: true }],
      });
      return decide({ kind: "user", userId }, { action: "roster.see", classId, studentId: s.id }, at).allowed;
    })
    .map((s) => ({ id: s.id, name: s.display_name, version: s.version }));
}

/** Of these students of one organization, those this teacher may add to another class; all of them when no ids. */
export async function enrollableStudents(
  db: D1Database,
  userId: string,
  organizationId: string,
  now: number,
  ids?: readonly string[],
): Promise<Listed[]> {
  const { results } = await db
    .prepare(
      `SELECT ${CLASS_COLUMNS}, 1 AS enrolled, s.id AS student_id, s.display_name, s.version AS student_version,
         m.is_admin AS admin
       FROM students s JOIN enrollments e ON e.student_id = s.id AND e.removed_at IS NULL
       JOIN classes c ON c.id = e.class_id ${STAFF_JOIN}
       LEFT JOIN organization_members m ON m.organization_id = s.organization_id AND m.user_id = ?1
         AND m.removed_at IS NULL
       WHERE s.organization_id = ?2 AND (?3 IS NULL OR s.id IN (SELECT value FROM json_each(?3)))
         AND (?3 IS NOT NULL OR s.id IN (SELECT oe.student_id FROM enrollments oe JOIN class_staff own
           ON own.class_id = oe.class_id WHERE own.user_id = ?1 AND own.removed_at IS NULL))`,
    )
    .bind(userId, organizationId, ids ? JSON.stringify(ids) : null)
    .all<ClassRow & { student_id: string; display_name: string; student_version: number; admin: number | null }>();
  const students = new Map<string, Listed & { admin: number | null; classes: ClassFacts[] }>();
  for (const row of results) {
    const student = students.get(row.student_id) ?? {
      id: row.student_id,
      name: row.display_name,
      version: row.student_version,
      admin: row.admin,
      classes: [],
    };
    student.classes.push(classFacts(row));
    students.set(student.id, student);
  }
  return [...students.values()]
    .filter((s) => {
      const at = facts(now, organizationId, {
        membership: membership(organizationId, s.admin),
        student: { studentId: s.id, organizationId, caseLinked: false },
        classes: s.classes,
      });
      return decide({ kind: "user", userId }, { action: "student.enroll", studentId: s.id }, at).allowed;
    })
    .map(({ id, name, version }) => ({ id, name, version }));
}
