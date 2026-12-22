/** Invitations: the only way to get an account during the pilot (docs/phase3-plan.md, step B2). */
import { INVITATION_DAYS, parseNewInvitation, type InvitationBody, type InvitationsBody } from "../../../shared/auth";
import { ApiError, json, type Route } from "../app";
import { requireAccess } from "../http";
import { newId } from "../ids";

const DAY = 24 * 60 * 60 * 1000;
const PENDING_MAX = 200;

interface Row {
  id: string;
  email: string;
  organization_id: string | null;
  is_admin: number;
  expires_at: number;
}

const body = (row: Row): InvitationBody => ({
  id: row.id,
  email: row.email,
  organizationId: row.organization_id,
  admin: row.is_admin === 1,
  expiresAt: row.expires_at,
});

export const invitationRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/invitations",
    async handler(context) {
      // With no organization: the invitations to spaces of their own (the app's owner).
      const organizationId = context.url.searchParams.get("organization");
      await requireAccess(context, { action: "invitations.manage", organizationId });
      const { results } = await context.env.DB.prepare(
        `SELECT id, email, organization_id, is_admin, expires_at FROM invitations
         WHERE organization_id IS ?1 AND accepted_at IS NULL AND withdrawn_at IS NULL AND expires_at > ?2
         ORDER BY created_at DESC, id LIMIT ?3`,
      )
        .bind(organizationId, context.now, PENDING_MAX)
        .all<Row>();
      return json({ invitations: results.map(body) } satisfies InvitationsBody);
    },
  },
  {
    method: "POST",
    path: "/api/invitations",
    async handler(context) {
      const wanted = parseNewInvitation(context.body);
      const actor = await requireAccess(context, {
        action: "invitations.manage",
        organizationId: wanted.organizationId,
      });
      const { env, now } = context;
      const open = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM invitations WHERE organization_id IS ?1 AND accepted_at IS NULL
         AND withdrawn_at IS NULL AND expires_at > ?2`,
      )
        .bind(wanted.organizationId, now)
        .first<number>("n");
      if ((open ?? 0) >= PENDING_MAX) throw new ApiError("too_large");
      const row: Row = {
        id: newId(),
        email: wanted.email,
        organization_id: wanted.organizationId,
        // A space of one's own is always its owner's to run (auth/accounts.ts).
        is_admin: wanted.organizationId !== null && wanted.admin ? 1 : 0,
        expires_at: now + INVITATION_DAYS * DAY,
      };
      await env.DB.batch([
        // A newer invitation to the same place replaces the older one.
        env.DB.prepare(
          `UPDATE invitations SET withdrawn_at = ?3 WHERE email = ?1 AND organization_id IS ?2
           AND accepted_at IS NULL AND withdrawn_at IS NULL`,
        ).bind(row.email, row.organization_id, now),
        env.DB.prepare(
          `INSERT INTO invitations (id, email, organization_id, is_admin, invited_by, created_at, expires_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
        ).bind(
          row.id,
          row.email,
          row.organization_id,
          row.is_admin,
          actor.kind === "user" ? actor.userId : null,
          now,
          row.expires_at,
        ),
      ]);
      return json(body(row), 201);
    },
  },
  {
    method: "POST",
    path: "/api/invitations/:invitationId/withdraw",
    async handler(context) {
      const { env, params, now } = context;
      await context.requireSession();
      const row = await env.DB.prepare("SELECT organization_id FROM invitations WHERE id = ?1")
        .bind(params.invitationId)
        .first<{ organization_id: string | null }>();
      if (!row) throw new ApiError("not_found");
      await requireAccess(context, { action: "invitations.manage", organizationId: row.organization_id });
      await env.DB.prepare("UPDATE invitations SET withdrawn_at = ?2 WHERE id = ?1 AND accepted_at IS NULL")
        .bind(params.invitationId, now)
        .run();
      return json({ status: "ok" });
    },
  },
];
