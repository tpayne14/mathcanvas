/** Who belongs to an organization, and taking someone out of it (admin only: `teachers.manage`). */
import { todayFor } from "../access/dates";
import { ApiError, json, type Route } from "../app";
import { requireAccess, requireUser } from "../http";
import { classesOf, disconnect } from "../liveRooms";

const LIST_MAX = 500;

/**
 * Takes someone out of an organization, in one transaction: their membership, their roles in its classes, their case
 * links there, and any invitation back to it that is still waiting. Refused if it would leave the organization
 * without an admin, or a class that still exists without a teacher or co-teacher. Their sessions stay (they may belong
 * elsewhere); the next request finds no access.
 *
 * ?1 organization, ?2 user, ?3 now, ?4 today.
 */
const IS_ADMIN = `organization_members.is_admin = 1 AND NOT EXISTS (SELECT 1 FROM organization_members a
  WHERE a.organization_id = ?1 AND a.user_id <> ?2 AND a.is_admin = 1 AND a.removed_at IS NULL)`;

/** A class that hasn't been deleted yet, led by this person and by no one else. */
const ONLY_LEAD = `EXISTS (SELECT 1 FROM class_staff s JOIN classes c ON c.id = s.class_id
  WHERE s.organization_id = ?1 AND s.user_id = ?2 AND s.removed_at IS NULL AND s.role IN ('teacher', 'co-teacher')
    AND c.delete_on >= ?4 AND NOT EXISTS (SELECT 1 FROM class_staff o JOIN organization_members m
      ON m.organization_id = o.organization_id AND m.user_id = o.user_id AND m.removed_at IS NULL
      WHERE o.class_id = s.class_id AND o.user_id <> ?2 AND o.removed_at IS NULL
        AND o.role IN ('teacher', 'co-teacher')))`;

/** True once the first statement of the batch has taken them out. */
const GONE = `EXISTS (SELECT 1 FROM organization_members WHERE organization_id = ?1 AND user_id = ?2
  AND removed_at = ?3)`;

export async function removeMember(db: D1Database, organizationId: string, userId: string, now: number): Promise<void> {
  const bound = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(organizationId, userId, ...values);
  const [removed] = await db.batch([
    bound(
      `UPDATE organization_members SET removed_at = ?3 WHERE organization_id = ?1 AND user_id = ?2
       AND removed_at IS NULL AND NOT (${IS_ADMIN}) AND NOT ${ONLY_LEAD}`,
      now,
      todayFor(now),
    ),
    bound(
      `UPDATE class_staff SET removed_at = ?3 WHERE organization_id = ?1 AND user_id = ?2 AND removed_at IS NULL
       AND ${GONE}`,
      now,
    ),
    bound(`DELETE FROM case_links WHERE organization_id = ?1 AND user_id = ?2 AND ${GONE}`, now),
    bound(
      `UPDATE invitations SET withdrawn_at = ?3 WHERE organization_id = ?1 AND accepted_at IS NULL
       AND withdrawn_at IS NULL AND email = (SELECT lower(email) FROM users WHERE id = ?2) AND ${GONE}`,
      now,
    ),
  ]);
  if (removed!.meta.changes > 0) return;
  const row = await bound(
    `SELECT (${IS_ADMIN}) AS last_admin FROM organization_members
     WHERE organization_id = ?1 AND user_id = ?2 AND removed_at IS NULL`,
  ).first<{ last_admin: number }>();
  if (!row) throw new ApiError("not_found");
  throw new ApiError(row.last_admin ? "last_admin" : "last_teacher");
}

export const memberRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/organizations/:organizationId/members",
    async handler(context) {
      await requireUser(context);
      const organizationId = context.params.organizationId!;
      await requireAccess(context, { action: "teachers.manage", organizationId });
      const { results } = await context.env.DB.prepare(
        `SELECT u.id AS userId, u.name, u.email, m.is_admin FROM organization_members m
         JOIN users u ON u.id = m.user_id WHERE m.organization_id = ?1 AND m.removed_at IS NULL
         ORDER BY u.name, u.id LIMIT ?2`,
      )
        .bind(organizationId, LIST_MAX)
        .all<{ userId: string; name: string; email: string; is_admin: number }>();
      return json({ members: results.map(({ is_admin, ...m }) => ({ ...m, admin: is_admin === 1 })) });
    },
  },
  {
    method: "DELETE",
    path: "/api/organizations/:organizationId/members/:userId",
    async handler(context) {
      await requireUser(context);
      const { organizationId, userId } = context.params as { organizationId: string; userId: string };
      await requireAccess(context, { action: "teachers.manage", organizationId });
      const who = { role: "staff", id: userId } as const;
      const classes = await classesOf(context.env.DB, who, organizationId);
      await removeMember(context.env.DB, organizationId, userId, context.now);
      await disconnect(context.env, who, classes);
      return json({ status: "ok" });
    },
  },
];
