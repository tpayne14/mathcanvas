/**
 * What the rest of the server tells the class rooms (classRoom.ts): that someone's right has ended, so their sockets
 * are closed, and that a board being shown has changed.
 *
 * Telling a room is never why a request fails: what it follows has already happened, and a socket that was missed is
 * closed within the hour.
 */
import type { Env } from "./env";
import { recordPause } from "./pauses";
import { hashToken } from "./sessions";
import { classRoomFor, type Who } from "./rooms";

const whoever = (who: Who) =>
  who.role === "staff"
    ? "SELECT class_id FROM class_staff WHERE user_id = ?1 AND removed_at IS NULL"
    : "SELECT class_id FROM enrollments WHERE student_id = ?1 AND removed_at IS NULL";

/** The classes this person is in now; of one organization only, if given. Ask before taking them out. */
export async function classesOf(db: D1Database, who: Who, organizationId?: string): Promise<string[]> {
  const bound = organizationId
    ? db.prepare(`${whoever(who)} AND organization_id = ?2`).bind(who.id, organizationId)
    : db.prepare(whoever(who)).bind(who.id);
  const { results } = await bound.all<{ class_id: string }>();
  return results.map((row) => row.class_id);
}

export async function disconnect(env: Env, who: Who, classIds: readonly string[]): Promise<void> {
  await Promise.all(
    classIds.map((classId) =>
      classRoomFor(env, classId)
        .disconnect(who)
        .catch(() => {}),
    ),
  );
}

export async function disconnectEverywhere(env: Env, who: Who): Promise<void> {
  await disconnect(env, who, await classesOf(env.DB, who));
}

/** Everyone's sockets: the class has ended, and a pause with it. */
export async function disconnectClass(env: Env, classId: string): Promise<void> {
  if (await recordPause(env.DB, classId, false, Date.now())) {
    // Its room says so too.
    await classRoomFor(env, classId)
      .pause(classId, false, "")
      .catch(() => {});
  }
  await classRoomFor(env, classId)
    .disconnectAll()
    .catch(() => {});
}

/** Signs out the browser holding this token, its sockets included. */
export async function endSession(env: Env, token: string): Promise<void> {
  await endSessionByHash(env, await hashToken(token));
}

export async function endSessionByHash(env: Env, hash: string): Promise<void> {
  const row = await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1 RETURNING user_id, student_id")
    .bind(hash)
    .first<{ user_id: string | null; student_id: string | null }>();
  if (row?.user_id) await disconnectEverywhere(env, { role: "staff", id: row.user_id });
  else if (row?.student_id) await disconnectEverywhere(env, { role: "student", id: row.student_id });
}

/** A change to a teacher's board: every class being shown it is told. */
export async function pokeShown(env: Env, boardId: string, seq: number): Promise<void> {
  const { results } = await env.DB.prepare("SELECT class_id FROM live_shown WHERE board_id = ?1")
    .bind(boardId)
    .all<{ class_id: string }>();
  await Promise.all(
    results.map(({ class_id }) =>
      classRoomFor(env, class_id)
        .shownBoardChanged(boardId, seq)
        .catch(() => {}),
    ),
  );
}
