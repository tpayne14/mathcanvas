/**
 * Deleting one's own account (server/README.md, "Deleting an account"). Refused while it would leave a class without a
 * teacher, or an organization others are in without an admin. A space of one's own goes with the account only once its
 * classes are deleted and nobody else is in it or has anything in it: nothing of anyone else's is ever deleted. What
 * is left of the person elsewhere is a random id that no longer names anyone (who gave or
 * marked what); in the access log their lines read "a deleted account".
 */
import { todayFor } from "./access/dates";
import { ApiError } from "./app";

/** What stands for the actor in the access log once their account is gone. */
export const DELETED_ACTOR = "deleted";

/** SQL, ?1 the user, ?2 today: a class not yet deleted that they lead and nobody else does. */
const ONLY_LEAD = `EXISTS (SELECT 1 FROM class_staff s JOIN classes c ON c.id = s.class_id
  WHERE s.user_id = ?1 AND s.removed_at IS NULL AND s.role IN ('teacher', 'co-teacher') AND c.delete_on >= ?2
    AND NOT EXISTS (SELECT 1 FROM class_staff o JOIN organization_members m
      ON m.organization_id = o.organization_id AND m.user_id = o.user_id AND m.removed_at IS NULL
      WHERE o.class_id = s.class_id AND o.user_id <> ?1 AND o.removed_at IS NULL
        AND o.role IN ('teacher', 'co-teacher')))`;

/** SQL: the organizations where ?1 is the only admin. */
const ONLY_ADMIN_OF = `SELECT m.organization_id FROM organization_members m WHERE m.user_id = ?1
  AND m.removed_at IS NULL AND m.is_admin = 1 AND NOT EXISTS (SELECT 1 FROM organization_members a
    WHERE a.organization_id = m.organization_id AND a.user_id <> ?1 AND a.is_admin = 1 AND a.removed_at IS NULL)`;

/** SQL: someone else belongs to the organization `o`. */
const OTHERS_IN = `EXISTS (SELECT 1 FROM organization_members p
  WHERE p.organization_id = o.id AND p.user_id <> ?1 AND p.removed_at IS NULL)`;

/** SQL: a school they alone run, or a space of their own that still has a class or another member. */
const ONLY_ADMIN = `EXISTS (SELECT 1 FROM organizations o WHERE o.id IN (${ONLY_ADMIN_OF}) AND (o.kind = 'school'
  OR ${OTHERS_IN}
  OR EXISTS (SELECT 1 FROM classes c WHERE c.organization_id = o.id AND c.delete_on >= ?2)))`;

/** SQL: the spaces of their own that they alone run. */
const RUN_ALONE = `SELECT id FROM organizations WHERE kind = 'individual' AND id IN (${ONLY_ADMIN_OF})`;

/**
 * SQL: those that go with them. One where someone else's board (or assignment) is left, say of a member since removed,
 * stays, without them.
 */
const OWN_SPACES = `SELECT o.id FROM organizations o WHERE o.id IN (${RUN_ALONE}) AND NOT ${OTHERS_IN}
  AND NOT EXISTS (SELECT 1 FROM boards b WHERE b.organization_id = o.id AND b.owner_id <> ?1)`;

/** Every statement of the deletion does nothing unless it is allowed, so it is all in one transaction. */
const ALLOWED = `NOT ${ONLY_LEAD} AND NOT ${ONLY_ADMIN}`;

export async function deleteAccount(db: D1Database, userId: string, now: number): Promise<void> {
  const bound = (sql: string) => db.prepare(sql).bind(userId, todayFor(now));
  const boards = `owner_id = ?1 AND ${ALLOWED}`;
  await db.batch([
    // A line for each organization they have belonged to, naming nobody. ?3 is the time.
    db
      .prepare(
        `INSERT INTO access_log (id, organization_id, class_id, actor_kind, actor_id, action, target_kind, target_id, at)
         SELECT hex(randomblob(11)), organization_id, NULL, 'staff', '${DELETED_ACTOR}', 'account_delete', 'account',
           NULL, ?3
         FROM organization_members WHERE user_id = ?1 AND ${ALLOWED}`,
      )
      .bind(userId, todayFor(now), now),
    // What their boards, and a space's classes, have outside the database (boards.ts clears it after).
    bound(`INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) SELECT id, 0 FROM boards WHERE ${boards}`),
    bound(`INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at)
      SELECT 'class:' || id, 0 FROM classes WHERE organization_id IN (${OWN_SPACES}) AND ${ALLOWED}`),
    // Their assignments and share links go with the boards; what was given stays with its classes.
    bound(`DELETE FROM boards WHERE ${boards}`),
    bound(`DELETE FROM invitations WHERE (accepted_by = ?1 OR (accepted_at IS NULL
      AND email = (SELECT lower(email) FROM users WHERE id = ?1))
      OR (accepted_at IS NULL AND organization_id IN (${RUN_ALONE}))) AND ${ALLOWED}`),
    bound(`UPDATE access_log SET actor_id = '${DELETED_ACTOR}' WHERE actor_id = ?1 AND ${ALLOWED}`),
    bound(`DELETE FROM organizations WHERE id IN (${OWN_SPACES}) AND ${ALLOWED}`),
    // Sessions, memberships, class roles, case links and approvals go with the user.
    bound(`DELETE FROM users WHERE id = ?1 AND ${ALLOWED}`),
  ]);
  const left = await bound(`SELECT ${ONLY_LEAD} AS leads FROM users WHERE id = ?1`).first<{ leads: number }>();
  if (left) throw new ApiError(left.leads ? "last_teacher" : "last_admin");
}
