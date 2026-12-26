/**
 * Keeping (docs/phase3-plan.md, "keeping and deleting"): a class belongs to the school year it was made in, from 1 July
 * to 30 June, and is deleted on the 31 August after that year, with everything that goes with it. Its people are warned
 * from 1 August. There is no archive.
 */
import type { ComingDeletion } from "../../shared/license";
import { todayFor } from "./access/dates";
import { deleteClass } from "./deletion";

/** Classes one daily run deletes at most; what is left goes the next day. */
const PER_RUN = 500;

/**
 * The 31 August that ends the school year of a class made now. By the UTC date, which is never behind a US one: a
 * class made on the evening of 30 June counts for the coming year rather than being deleted two months later.
 */
export function schoolYearEnd(madeAt: number): string {
  const made = new Date(madeAt);
  return `${made.getUTCFullYear() + (made.getUTCMonth() >= 6 ? 1 : 0)}-08-31`;
}

/**
 * Deletes every class whose day has come (todayFor: never before 31 August anywhere in the US), as deleting a class
 * does: its students who are in no other class go too, with their goals. Each class is one transaction, so a run that
 * stops part way leaves whole classes for the next, and running again changes nothing. Returns how many went.
 */
export async function deleteEndedClasses(db: D1Database, now: number, limit = PER_RUN): Promise<number> {
  const { results } = await db
    .prepare("SELECT id, organization_id FROM classes WHERE delete_on <= ?1 ORDER BY delete_on, id LIMIT ?2")
    .bind(todayFor(now), limit)
    .all<{ id: string; organization_id: string }>();
  let deleted = 0;
  for (const { id, organization_id } of results) {
    try {
      await deleteClass(db, id, organization_id, null, now);
      deleted++;
    } catch (error) {
      // The others still go; this one is tried again tomorrow.
      console.log({ yearEnd: "failed", error: error instanceof Error ? error.constructor.name : typeof error });
    }
  }
  return deleted;
}

/** One's own classes (as teacher or co-teacher) that go this 31 August, from 1 August on. */
export async function comingDeletions(db: D1Database, userId: string, now: number): Promise<ComingDeletion[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id AS classId, c.name, c.delete_on AS deleteOn FROM class_staff cs
       JOIN classes c ON c.id = cs.class_id
       JOIN organization_members m ON m.organization_id = cs.organization_id AND m.user_id = cs.user_id
         AND m.removed_at IS NULL
       WHERE cs.user_id = ?1 AND cs.removed_at IS NULL AND cs.role IN ('teacher', 'co-teacher')
         AND c.delete_on >= ?2 AND substr(c.delete_on, 1, 5) || '08-01' <= ?2
       ORDER BY c.delete_on, c.name, c.id LIMIT 200`,
    )
    .bind(userId, todayFor(now))
    .all<ComingDeletion>();
  return results;
}
