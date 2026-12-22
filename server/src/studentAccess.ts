/**
 * A student can be signed in while they are in a class that is open: active, not past its last day and not past its
 * deletion date. It lasts until the latest of those days.
 */
import { endOfDay, todayFor } from "./access/dates";

/** SQL: true while the student `student` (a column or parameter) has an open class on the day `today`. */
export const hasOpenClass = (student: string, today: string) =>
  `EXISTS (SELECT 1 FROM enrollments oe JOIN classes oc ON oc.id = oe.class_id WHERE oe.student_id = ${student}
    AND oe.removed_at IS NULL AND oc.status = 'active' AND oc.delete_on >= ${today}
    AND (oc.ends_on IS NULL OR oc.ends_on >= ${today}))`;

/** When the student's last open class ends, or null if they have none. */
export async function accessUntil(db: D1Database, studentId: string, now: number): Promise<number | null> {
  const day = await db
    .prepare(
      `SELECT MAX(COALESCE(MIN(c.ends_on, c.delete_on), c.delete_on)) AS day FROM enrollments e
       JOIN classes c ON c.id = e.class_id WHERE e.student_id = ?1 AND e.removed_at IS NULL AND c.status = 'active'
       AND c.delete_on >= ?2 AND (c.ends_on IS NULL OR c.ends_on >= ?2)`,
    )
    .bind(studentId, todayFor(now))
    .first<string>("day");
  return day ? endOfDay(day) : null;
}
