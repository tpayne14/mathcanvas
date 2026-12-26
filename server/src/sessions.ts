/**
 * Sessions (docs/phase3-plan.md, section 2): 32 random bytes in a `__Host-` cookie that scripts can't read and other
 * sites' requests don't carry. Only the SHA-256 of the token is stored, so a copy of the database signs no one in.
 */
import type { Actor } from "./access/rules";
import { todayFor } from "./access/dates";
import { newToken } from "./ids";
import { hasOpenClass } from "./studentAccess";

export const SESSION_COOKIE = "__Host-mathcanvas-session";

const HOUR = 60 * 60 * 1000;
export const STAFF_LIFETIME = 30 * 24 * HOUR;
export const SHARED_DEVICE_LIFETIME = 8 * HOUR;
/** A teacher's (or admin's) session that nothing has used for this long ends, though its 30 days aren't up. */
export const STAFF_IDLE = 14 * 24 * HOUR;
/** How stale the note of a session's last use may get: it spares a write on most requests. */
const USE_NOTED_EVERY = HOUR;

export interface Session {
  actor: Actor;
  sharedDevice: boolean;
  expiresAt: number;
}

export type NewSession = { actor: Actor; sharedDevice: boolean } & {
  /** For a student: when their class ends, which is as long as they stay signed in on their own device. */
  classEndsAt?: number;
};

export function sessionExpiry({ actor, sharedDevice, classEndsAt }: NewSession, now: number): number {
  if (actor.kind === "student") {
    if (classEndsAt === undefined) throw new Error("A student session needs the end of the class.");
    return sharedDevice ? Math.min(now + SHARED_DEVICE_LIFETIME, classEndsAt) : classEndsAt;
  }
  return now + (sharedDevice ? SHARED_DEVICE_LIFETIME : STAFF_LIFETIME);
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const TOKEN_FORM = /^[A-Za-z0-9_-]{43}$/;

/** The token goes to the browser in `cookie` and nowhere else. */
export async function createSession(
  db: D1Database,
  input: NewSession,
  now = Date.now(),
): Promise<{ token: string; cookie: string; expiresAt: number }> {
  const token = newToken();
  const expiresAt = sessionExpiry(input, now);
  const { actor, sharedDevice } = input;
  await db
    .prepare(
      `INSERT INTO sessions (token_hash, kind, user_id, student_id, shared_device, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(
      await hashToken(token),
      actor.kind === "user" ? "staff" : "student",
      actor.kind === "user" ? actor.userId : null,
      actor.kind === "student" ? actor.studentId : null,
      sharedDevice ? 1 : 0,
      now,
      expiresAt,
    )
    .run();
  return { token, cookie: sessionCookie(token, sharedDevice ? null : expiresAt - now), expiresAt };
}

/**
 * Null for a token that is unknown, revoked, expired or not a token at all, and for a student with no open class left
 * (their session is kept, and finds nothing).
 */
export async function findSession(db: D1Database, token: string, now = Date.now()): Promise<Session | null> {
  if (!TOKEN_FORM.test(token)) return null;
  const hash = await hashToken(token);
  const row = await db
    .prepare(
      `SELECT user_id, student_id, shared_device, expires_at, COALESCE(used_at, created_at) AS used_at,
         (student_id IS NULL OR ${hasOpenClass("sessions.student_id", "?2")}) AS usable
       FROM sessions WHERE token_hash = ?1`,
    )
    .bind(hash, todayFor(now))
    .first<{
      user_id: string | null;
      student_id: string | null;
      shared_device: number;
      expires_at: number;
      used_at: number;
      usable: number;
    }>();
  if (!row) return null;
  // Students' sessions aren't ended for being left: theirs last as their class does, or 8 hours on a shared device.
  if (row.expires_at <= now || (row.user_id && row.used_at + STAFF_IDLE <= now)) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(hash).run();
    return null;
  }
  if (!row.usable) return null;
  if (row.user_id && now - row.used_at >= USE_NOTED_EVERY) {
    await db.prepare("UPDATE sessions SET used_at = ?2 WHERE token_hash = ?1").bind(hash, now).run();
  }
  const actor: Actor | null = row.user_id
    ? { kind: "user", userId: row.user_id }
    : row.student_id
      ? { kind: "student", studentId: row.student_id }
      : null;
  return actor && { actor, sharedDevice: row.shared_device === 1, expiresAt: row.expires_at };
}

export async function revokeSession(db: D1Database, token: string): Promise<void> {
  await db
    .prepare("DELETE FROM sessions WHERE token_hash = ?1")
    .bind(await hashToken(token))
    .run();
}

/** Sign out everywhere. */
export async function revokeAllSessions(db: D1Database, actor: Actor): Promise<void> {
  const [column, id] = actor.kind === "user" ? ["user_id", actor.userId] : ["student_id", actor.studentId];
  await db.prepare(`DELETE FROM sessions WHERE ${column} = ?1`).bind(id).run();
}

export async function deleteExpiredSessions(db: D1Database, now = Date.now()): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(now).run();
}

/** `maxAge` null: the browser forgets it when closed (a shared device). The server's expiry holds either way. */
export function sessionCookie(token: string, maxAge: number | null): string {
  const age = maxAge === null ? "" : `; Max-Age=${Math.max(0, Math.floor(maxAge / 1000))}`;
  return `${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict${age}`;
}

export const CLEARED_SESSION_COOKIE = sessionCookie("", 0);

/** The session token of a request. A name sent twice is not trusted. */
export function sessionToken(request: Request): string | null {
  const values = (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`))
    .map((part) => part.slice(SESSION_COOKIE.length + 1));
  return values.length === 1 && TOKEN_FORM.test(values[0]!) ? values[0]! : null;
}
