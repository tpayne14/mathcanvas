/**
 * Who a sign-in belongs to. An account is the provider and its subject id, never an email address: two providers with
 * one address are two accounts. An address only matches an invitation, and only when the provider vouches for it.
 * Someone with no account and no invitation leaves nothing behind.
 */
import { newId } from "../ids";
import type { Provider } from "./providers";

export type SignedIn = { userId: string } | { refused: "not-invited" | "unverified-email" | "failed" };

const PENDING = "accepted_at IS NULL AND withdrawn_at IS NULL AND expires_at > ?";

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export async function accountFor(
  db: D1Database,
  provider: Provider,
  claims: Record<string, unknown>,
  now: number,
): Promise<SignedIn> {
  const subject = typeof claims.sub === "string" && claims.sub.length <= 255 ? claims.sub : "";
  if (!subject) return { refused: "failed" };
  const email = typeof claims.email === "string" && claims.email.length <= 320 ? claims.email.trim() : "";
  const verified = email.length >= 3 && provider.emailVerified(claims);
  const name = text(claims.name, 200) || email.split("@")[0]!.slice(0, 200) || "Teacher";

  const existing = await db
    .prepare("SELECT id FROM users WHERE provider = ?1 AND subject = ?2")
    .bind(provider.id, subject)
    .first<{ id: string }>();

  const invitations = verified
    ? (
        await db
          .prepare(`SELECT id, organization_id FROM invitations WHERE email = ?1 AND ${PENDING.replace("?", "?2")}`)
          .bind(email.toLowerCase(), now)
          .all<{ id: string; organization_id: string | null }>()
      ).results
    : [];

  if (!existing) {
    if (!verified) return { refused: "unverified-email" };
    if (invitations.length === 0) return { refused: "not-invited" };
  }

  const userId = existing?.id ?? newId();
  const statements: D1PreparedStatement[] = [];
  if (!existing) {
    // Only if an invitation is still unused at this very moment: the batch is one transaction.
    statements.push(
      db
        .prepare(
          `INSERT INTO users (id, provider, subject, email, name, created_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS
             (SELECT 1 FROM invitations WHERE email = ?7 AND accepted_at IS NULL AND withdrawn_at IS NULL
              AND expires_at > ?6)`,
        )
        .bind(userId, provider.id, subject, email, name, now, email.toLowerCase()),
    );
  } else if (verified) {
    statements.push(db.prepare("UPDATE users SET email = ?2, name = ?3 WHERE id = ?1").bind(userId, email, name));
  }

  for (const invitation of invitations) {
    // Each line does something only while the invitation is unused, and the last line uses it up.
    const stillOpen = `FROM invitations i WHERE i.id = ?1 AND i.accepted_at IS NULL AND i.withdrawn_at IS NULL
      AND i.expires_at > ?3 AND EXISTS (SELECT 1 FROM users WHERE id = ?2)`;
    let organizationId = invitation.organization_id;
    if (organizationId === null) {
      // A space of their own, unless they have one.
      organizationId = newId();
      statements.push(
        db
          .prepare(
            `INSERT INTO organizations (id, kind, name, created_at) SELECT ?4, 'individual', ?5, ?3 ${stillOpen}
             AND NOT EXISTS (SELECT 1 FROM organization_members m JOIN organizations o ON o.id = m.organization_id
               WHERE m.user_id = ?2 AND o.kind = 'individual' AND m.is_admin = 1)`,
          )
          .bind(invitation.id, userId, now, organizationId, name),
        db
          .prepare(
            `INSERT INTO organization_members (organization_id, user_id, is_admin, created_at)
             SELECT id, ?1, 1, ?3 FROM organizations WHERE id = ?2`,
          )
          .bind(userId, organizationId, now),
      );
    } else {
      statements.push(
        db
          .prepare(
            `INSERT INTO organization_members (organization_id, user_id, is_admin, created_at)
             SELECT i.organization_id, ?2, i.is_admin, ?3 ${stillOpen}
             ON CONFLICT (organization_id, user_id) DO UPDATE SET
               is_admin = CASE WHEN removed_at IS NULL THEN max(is_admin, excluded.is_admin) ELSE excluded.is_admin END,
               removed_at = NULL`,
          )
          .bind(invitation.id, userId, now),
      );
    }
    statements.push(
      db
        .prepare(
          `UPDATE invitations SET accepted_at = ?3, accepted_by = ?2 WHERE id = ?1 AND accepted_at IS NULL
           AND withdrawn_at IS NULL AND expires_at > ?3 AND EXISTS (SELECT 1 FROM users WHERE id = ?2)`,
        )
        .bind(invitation.id, userId, now),
    );
  }
  if (statements.length > 0) await db.batch(statements);

  // A new account exists only if its invitation was still good.
  if (!existing && !(await db.prepare("SELECT 1 AS found FROM users WHERE id = ?1").bind(userId).first())) {
    return { refused: "not-invited" };
  }
  return { userId };
}
