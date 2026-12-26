/**
 * How much room boards take, and deleting them. The limits are checked inside the statement that takes the room, so two
 * saves at once can't both slip under them.
 */
import { BOARD_BYTES_MAX, TEACHER_BYTES_MAX, type Usage } from "../../shared/boards";
import type { Env } from "./env";
import { picturePrefix } from "./pictures";
import { classRoomFor, roomFor } from "./rooms";

/** SQL: the bytes of board `board` (a column or parameter), pictures included. */
const boardBytes = (board: string) =>
  `((SELECT update_bytes FROM boards WHERE id = ${board}) +
    (SELECT COALESCE(SUM(bytes), 0) FROM board_pictures WHERE board_id = ${board}))`;

/**
 * SQL: the classes whose work counts toward `owner`'s room: those they are the teacher of, and those they are a
 * co-teacher of that have no teacher (a teacher may become a co-teacher, or leave a co-teacher behind). A class always
 * keeps one of the two (routes/people.ts), so its work always counts toward someone's limit.
 */
export const taught = (owner: string) =>
  `(SELECT s.class_id FROM class_staff s WHERE s.user_id = ${owner} AND s.removed_at IS NULL
    AND (s.role = 'teacher' OR (s.role = 'co-teacher' AND NOT EXISTS (SELECT 1 FROM class_staff t
      WHERE t.class_id = s.class_id AND t.role = 'teacher' AND t.removed_at IS NULL))))`;

/**
 * SQL: the bytes of all boards of `owner`, in the organizations they belong to now, and of everything given out in the
 * classes that count toward them (the given copies and the students' work).
 */
const teacherBytes = (owner: string) =>
  `((SELECT COALESCE(SUM(b.update_bytes +
      (SELECT COALESCE(SUM(p.bytes), 0) FROM board_pictures p WHERE p.board_id = b.id)), 0)
    FROM boards b JOIN organization_members m ON m.organization_id = b.organization_id AND m.user_id = b.owner_id
    WHERE b.owner_id = ${owner} AND m.removed_at IS NULL) +
   (SELECT COALESCE(SUM(g.board_bytes +
      (SELECT COALESCE(SUM(p.bytes), 0) FROM given_pictures p WHERE p.given_id = g.id) +
      (SELECT COALESCE(SUM(w.board_bytes), 0) FROM works w WHERE w.given_id = g.id) +
      (SELECT COALESCE(SUM(p.bytes), 0) FROM work_pictures p JOIN works w ON w.id = p.work_id WHERE w.given_id = g.id)
    ), 0) FROM givens g WHERE g.class_id IN ${taught(owner)}))`;

/** SQL: the bytes of one student's work board `work`, pictures included. */
const workBytes = (work: string) =>
  `((SELECT board_bytes FROM works WHERE id = ${work}) +
    (SELECT COALESCE(SUM(bytes), 0) FROM work_pictures WHERE work_id = ${work}))`;

/** SQL: whose room what is given out in class `classId` counts toward: the teacher's, else a co-teacher's. */
const classTeacher = (classId: string) =>
  `(SELECT cs.user_id FROM class_staff cs WHERE cs.class_id = ${classId}
    AND cs.role IN ('teacher', 'co-teacher') AND cs.removed_at IS NULL
    ORDER BY cs.role = 'teacher' DESC, cs.added_at, cs.user_id LIMIT 1)`;

/** SQL: whose room the class work `work` belongs to counts toward. */
const workTeacher = (work: string) =>
  classTeacher(`(SELECT g.class_id FROM works w JOIN givens g ON g.id = w.given_id WHERE w.id = ${work})`);

/** SQL: true if `more` bytes still fit in the work's board and in its class teacher's room. */
export const workFits = (work: string, more: string) =>
  `(${workBytes(work)} + ${more} <= ${BOARD_BYTES_MAX} AND
    ${teacherBytes(workTeacher(work))} + ${more} <= ${TEACHER_BYTES_MAX})`;

/** SQL: true if `more` bytes still fit in the teacher's room. */
export const teacherFits = (owner: string, more: string) => `${teacherBytes(owner)} + ${more} <= ${TEACHER_BYTES_MAX}`;

/** Whether the teacher has room for this many bytes more. */
export async function teacherHasRoom(db: D1Database, userId: string, more: number): Promise<boolean> {
  const row = await db
    .prepare(`SELECT ${teacherFits("?1", "?2")} AS fits`)
    .bind(userId, more)
    .first<{ fits: number }>();
  return row!.fits === 1;
}

/** Whether what is given out in the class may take this many bytes more. The one giving it may be a co-teacher. */
export async function classHasRoom(db: D1Database, classId: string, more: number): Promise<boolean> {
  const row = await db
    .prepare(`SELECT ${teacherFits(classTeacher("?1"), "?2")} AS fits`)
    .bind(classId, more)
    .first<{ fits: number }>();
  return row!.fits === 1;
}

/** SQL: true if `more` bytes still fit in the board and in its owner's boards. */
export const fits = (board: string, more: string) =>
  `(${boardBytes(board)} + ${more} <= ${BOARD_BYTES_MAX} AND
    ${teacherBytes(`(SELECT owner_id FROM boards WHERE id = ${board})`)} + ${more} <= ${TEACHER_BYTES_MAX})`;

export async function usage(db: D1Database, userId: string, boardId: string | null): Promise<Usage> {
  const row = await db
    .prepare(`SELECT ${teacherBytes("?1")} AS used, COALESCE(${boardBytes("?2")}, 0) AS board`)
    .bind(userId, boardId)
    .first<{ used: number; board: number }>();
  return { used: row!.used, limit: TEACHER_BYTES_MAX, boardUsed: row!.board, boardLimit: BOARD_BYTES_MAX };
}

/** Clears what a deleted board has outside the database, then forgets that it was owed. Safe to do again. */
async function clean(env: Env, boardId: string): Promise<void> {
  // A deleted class's live room (deletion.ts). No id of a board holds a colon.
  const classId = boardId.startsWith("class:") ? boardId.slice("class:".length) : null;
  if (classId) await classRoomFor(env, classId).destroy();
  else await roomFor(env, boardId).destroy();
  let more = !classId;
  while (more) {
    const list = await env.PICTURES.list({ prefix: picturePrefix(boardId) });
    if (list.objects.length) await env.PICTURES.delete(list.objects.map((object) => object.key));
    more = list.truncated;
  }
  await env.DB.prepare("DELETE FROM board_cleanups WHERE board_id = ?1").bind(boardId).run();
}

async function tryToClean(env: Env, boardId: string): Promise<void> {
  try {
    await clean(env, boardId);
  } catch (error) {
    // Still owed: the daily run tries again.
    console.log({ cleanup: "failed", error: error instanceof Error ? error.constructor.name : typeof error });
  }
}

/**
 * The database, the room and the pictures can't share a transaction. So the database forgets the board and notes what
 * is owed in one step (access is gone at once), and then the rest is cleared.
 */
export async function deleteBoard(env: Env, boardId: string, now: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) VALUES (?1, ?2)").bind(boardId, now),
    env.DB.prepare("DELETE FROM boards WHERE id = ?1").bind(boardId),
  ]);
  await tryToClean(env, boardId);
}

/** Clears what is still owed, oldest first. A request clears a few; the daily run many. */
export async function retryCleanups(env: Env, limit = 500): Promise<void> {
  const { results } = await env.DB.prepare("SELECT board_id FROM board_cleanups ORDER BY deleted_at LIMIT ?1")
    .bind(limit)
    .all<{ board_id: string }>();
  for (const { board_id: boardId } of results) await tryToClean(env, boardId);
}
