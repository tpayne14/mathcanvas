/**
 * Deleting a student or a class removes everything about them, in one transaction (a D1 batch). Tables that hang off
 * one are deleted with it by the database (ON DELETE CASCADE); the access log, which has no such link, is cleared here.
 * server/test/deletion.test.ts walks the whole schema afterwards, so a table added later is covered.
 */
import { logStatement } from "./accessLog";

export async function deleteStudent(db: D1Database, studentId: string, userId: string, now: number): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM access_log WHERE target_id = ?1 OR actor_id = ?1").bind(studentId),
    // One line for each class they were in, so its teachers can see that it happened.
    db
      .prepare(
        `INSERT INTO access_log (id, organization_id, class_id, actor_kind, actor_id, action, target_kind, at)
         SELECT hex(randomblob(11)), organization_id, class_id, 'staff', ?2, 'delete', 'student', ?3
         FROM enrollments WHERE student_id = ?1 AND removed_at IS NULL`,
      )
      .bind(studentId, userId, now),
    db.prepare("DELETE FROM students WHERE id = ?1").bind(studentId),
  ]);
}

/** The students who are in this class and in no other: they go with it. */
const ONLY_HERE = `SELECT e.student_id FROM enrollments e WHERE e.class_id = ?1 AND NOT EXISTS
  (SELECT 1 FROM enrollments o WHERE o.student_id = e.student_id AND o.class_id <> ?1 AND o.removed_at IS NULL)`;

export async function deleteClass(
  db: D1Database,
  classId: string,
  organizationId: string,
  /** Null: the yearly deletion (yearEnd.ts). */
  userId: string | null,
  now: number,
): Promise<void> {
  await db.batch([
    // Its live room is cleared after (boards.ts). First in line, so it doesn't wait behind the class's boards.
    db.prepare("INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) VALUES ('class:' || ?1, 0)").bind(classId),
    db
      .prepare(`DELETE FROM access_log WHERE class_id = ?1 OR target_id = ?1 OR target_id IN (${ONLY_HERE})`)
      .bind(classId),
    db.prepare(`DELETE FROM students WHERE id IN (${ONLY_HERE})`).bind(classId),
    db.prepare("DELETE FROM classes WHERE id = ?1").bind(classId),
    logStatement(
      db,
      { organizationId, classId: null, userId, action: "delete", targetKind: "class", targetId: null },
      now,
    ),
  ]);
}
