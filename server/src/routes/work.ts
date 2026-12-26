/**
 * A student's work: opening it, answering, handing in, its board, and the teacher's side of one piece of work
 * (docs/phase3-plan.md, steps C2, C5, C6 and the server part of C7). Who may is the rules' work.see and work.write;
 * a student reaches only their own.
 */
import { API_HEADERS, record } from "../../../shared/api";
import { BOARD_BYTES_MAX, encodeUpdates, isClientId } from "../../../shared/boards";
import { changesLocked, copyableSince, withTeacherMarks } from "../../../shared/marking";
import {
  ENTRIES_PER_QUESTION,
  ENTRIES_PER_WORK,
  HAND_INS_PER_WORK,
  isTime,
  parseEntries,
  parseHandIn,
  parseMarks,
  type NewEntry,
  type StudentWorkItem,
} from "../../../shared/work";
import { todayFor } from "../access/dates";
import type { Actor } from "../access";
import { ApiError, errorResponse, json, type Route, type RouteContext } from "../app";
import { workFits } from "../boards";
import { requireAccess, requireStudent, requireUser } from "../http";
import { newId, toBase64Url } from "../ids";
import { keepPicture, picturePrefix, pictureResponse, pictureType } from "../pictures";
import type { Read } from "../boardLog";
import { classRoomFor, roomFor } from "../rooms";
import { openSocket, requireUpgrade } from "../sockets";
import {
  factsOf,
  findWork,
  loadWorks,
  lockedSince,
  maySeeMarks,
  mayKnow,
  resultOf,
  statusOf,
  studentView,
  WORK_SELECT,
  type Loaded,
  type WorkRow,
} from "../work";
import { boardContent, withoutErased } from "./assignments";

const PAGE_BYTES = 4 * 1024 * 1024;
const HISTORY_BYTES = 1024 * 1024;
/** Opening the same work again within this long adds no line to the access log. */
const LOG_AGAIN_AFTER = 3_600_000;
const ANSWERS_BODY_MAX = 512 * 1024;

/** The work, once the rules let whoever is signed in see it or write on it. */
async function theirs(
  context: RouteContext,
  action: "work.see" | "work.write",
  readsOnly: (row: WorkRow) => boolean = () => false,
) {
  await context.requireSession();
  const row = await findWork(context.env.DB, context.params.workId!);
  if (!row) throw new ApiError("not_found");
  const request = { action, classId: row.class_id, studentId: row.student_id };
  const actor = await requireAccess(context, request, { reading: readsOnly(row) });
  return { actor, row };
}

const load = async (db: D1Database, row: WorkRow): Promise<Loaded> => (await loadWorks(db, [row]))[0]!;
const reload = async (db: D1Database, workId: string) => load(db, (await findWork(db, workId))!);

/** A student reaches the inside of their work only once they have opened it (which starts a test's clock). */
function opened(actor: Actor, row: WorkRow): void {
  if (actor.kind === "student" && row.opened_at === null) throw new ApiError("not_found");
}

const whoIs = (actor: Actor) => (actor.kind === "user" ? actor.userId : actor.studentId);

/** Records that a teacher or aide opened this student's work, once an hour at most. */
export async function logOpened(context: RouteContext, actor: Actor, row: WorkRow): Promise<void> {
  if (actor.kind !== "user") return;
  await context.env.DB.prepare(
    `INSERT INTO access_log (id, organization_id, class_id, actor_kind, actor_id, action, target_kind, target_id, at)
     SELECT ?1, ?2, ?3, 'staff', ?4, 'open_work', 'student', ?5, ?6 WHERE NOT EXISTS
       (SELECT 1 FROM access_log WHERE class_id = ?3 AND actor_id = ?4 AND action = 'open_work' AND target_id = ?5
         AND at > ?7)`,
  )
    .bind(
      newId(),
      row.organization_id,
      row.class_id,
      actor.userId,
      row.student_id,
      context.now,
      context.now - LOG_AGAIN_AFTER,
    )
    .run();
}

/** When something was made, by the server's clock: as it arrived, less how long the device says it held it. */
const madeAt = (now: number, sentAt: number, deviceAt: number) => now - Math.min(Math.max(0, sentAt - deviceAt), now);

/**
 * Keeps answers. The same id again adds nothing. Answers to questions that aren't in this work are named back, not kept.
 */
async function keep(
  db: D1Database,
  work: Loaded,
  entries: NewEntry[],
  sentAt: number,
  by: string | null,
  now: number,
): Promise<{ unknown: string[] }> {
  const known = new Set(work.questions.map((q) => q.id));
  const unknown = entries.filter((e) => !known.has(e.questionId)).map((e) => e.id);
  const have = new Set(work.entries.map((e) => e.id));
  const fresh = [
    ...new Map(entries.filter((e) => known.has(e.questionId) && !have.has(e.id)).map((e) => [e.id, e])),
  ].map(([, e]) => e);
  if (fresh.length === 0) return { unknown };
  const count = new Map<string, number>();
  for (const e of [...work.entries, ...fresh]) count.set(e.questionId, (count.get(e.questionId) ?? 0) + 1);
  if (
    work.entries.length + fresh.length > ENTRIES_PER_WORK ||
    [...count.values()].some((n) => n > ENTRIES_PER_QUESTION)
  )
    throw new ApiError("limit");
  const rows = fresh.map((e) => ({ ...e, answer: JSON.stringify(e.answer), madeAt: madeAt(now, sentAt, e.deviceAt) }));
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO work_answers (work_id, id, question_id, answer, checked, device_at, n, made_at,
           received_at, by_user)
         SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.questionId'), json_extract(value, '$.answer'),
           json_extract(value, '$.check'), json_extract(value, '$.deviceAt'), json_extract(value, '$.n'),
           json_extract(value, '$.madeAt'), ?3, ?4 FROM json_each(?2)`,
      )
      .bind(work.row.id, JSON.stringify(rows), now, by),
    db.prepare("UPDATE works SET rev = rev + 1 WHERE id = ?1").bind(work.row.id),
  ]);
  return { unknown };
}

/**
 * The teacher's marks, or help, as a student gets them: as they are now, in one update, so that a comment or an answer written
 * there and erased again never reaches the device. Staff and the history keep everything.
 */
async function teachersLayerForStudent(
  context: RouteContext,
  row: WorkRow,
  layer: "marks" | "help",
  from: number,
): Promise<Read> {
  const room = layerRoom(context, row, layer);
  let latest = 0;
  const content = await withoutErased(async (after) => {
    const page = await room.readKept(after, PAGE_BYTES);
    latest = page.latest;
    return page;
  });
  const updates = content && latest > from ? [{ seq: latest, data: content }] : [];
  return { latest, more: false, updates };
}

/** A work board begins as a copy of the given one: made at the first look, and only once. */
async function startBoard(context: RouteContext, row: WorkRow): Promise<void> {
  if (row.given_bytes === 0) return;
  const room = roomFor(context.env, row.id);
  if ((await room.hasKept("given-start")) !== null) return;
  const content = await boardContent(context.env, row.given_id);
  if (!content) return;
  const appended = await room.appendKept("given-start", content, {
    at: context.now,
    deviceAt: 0,
    by: "start",
    late: false,
  });
  if (appended.status === "ok" && appended.delta > 0) {
    await context.env.DB.prepare("UPDATE works SET board_bytes = board_bytes + ?2 WHERE id = ?1")
      .bind(row.id, appended.delta)
      .run();
  }
}

/**
 * "work": the student's board. The teacher's two layers over it are kept apart from it, and the student never writes
 * them: "marks" (pen and comments, seen when the answers may be) and "help" (written in a live lesson, seen at once).
 */
const LAYERS = { work: "", marks: "-m", help: "-h" } as const;
type Layer = keyof typeof LAYERS;
function layerOf(context: RouteContext): Layer {
  const layer = context.url.searchParams.get("layer") ?? "work";
  if (!Object.hasOwn(LAYERS, layer)) throw new ApiError("bad_request");
  return layer as Layer;
}
const layerRoom = (context: RouteContext, row: WorkRow, layer: Layer) =>
  roomFor(context.env, `${row.id}${LAYERS[layer]}`);

function after(context: RouteContext): number {
  const value = Number(context.url.searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(value) || value < 0) throw new ApiError("bad_request");
  return value;
}

async function teacherView(context: RouteContext, actor: Actor, work: Loaded) {
  const db = context.env.DB;
  const { row } = work;
  const result = await resultOf(db, work);
  // The key: only for those the rules' answerkey.get allows (not a case manager).
  const keys = await requireAccess(context, { action: "answerkey.get", classId: row.class_id }).then(
    () => work.keys,
    (error: unknown) => {
      if (error instanceof ApiError && error.code === "not_found") return null;
      throw error;
    },
  );
  await logOpened(context, actor, row);
  return {
    id: row.id,
    studentId: row.student_id,
    title: row.title,
    status: statusOf(work),
    locked: lockedSince(work, context.now) !== null,
    settings: work.settings,
    questions: work.questions,
    keys,
    entries: work.entries,
    results: result.questions,
    mark: withTeacherMarks(result, work.questions, work.marks),
    marks: work.marks,
    late: result.late,
    offline: result.offline,
    afterTime: result.afterTime,
    acceptLate: row.accept_late === 1,
    openedAt: row.opened_at,
    handedInAt: work.handIn?.receivedAt ?? null,
    handedInDeviceAt: work.handIn?.madeAt ?? null,
    round: row.round,
    returnedAt: row.returned_at,
  };
}

/** The class's wall, if anyone is watching: the answers are kept whether or not this gets through. */
async function tellWall(env: RouteContext["env"], row: { id: string; class_id: string }, entries: number) {
  if (entries)
    await classRoomFor(env, row.class_id)
      .answersIn(row.id)
      .catch(() => {});
}

export const workRoutes: readonly Route[] = [
  {
    // A student's own list: titles and where each stands, never the questions.
    method: "GET",
    path: "/api/student/work",
    async handler(context) {
      const student = await requireStudent(context);
      const { env, now } = context;
      const { results } = await env.DB.prepare(
        `${WORK_SELECT} JOIN classes c ON c.id = g.class_id
         JOIN enrollments e ON e.class_id = g.class_id AND e.student_id = w.student_id AND e.removed_at IS NULL
         WHERE w.student_id = ?1 AND c.delete_on >= ?2 ORDER BY g.given_at DESC, w.id LIMIT 200`,
      )
        .bind(student.studentId, todayFor(now))
        .all<WorkRow>();
      const items: StudentWorkItem[] = [];
      for (const work of await loadWorks(env.DB, results, { answers: "stale" })) {
        const { row, settings } = work;
        const minutes = settings.test?.minutes ?? null;
        items.push({
          id: row.id,
          title: row.title,
          due: settings.due,
          test: settings.test ? { minutes: minutes && minutes * Math.max(row.time_factor, row.extra_time) } : null,
          status: statusOf(work),
          mark: mayKnow(work, now) ? withTeacherMarks(await resultOf(env.DB, work), work.questions, work.marks) : null,
        });
      }
      return json({ work: items });
    },
  },
  {
    // The first open starts a test's clock, by the server's time and with the student's extra time.
    method: "POST",
    path: "/api/work/:workId/open",
    async handler(context) {
      const student = await requireStudent(context);
      // Opening again only reads; the first time starts a test's clock.
      const { actor, row } = await theirs(context, "work.write", (work) => work.opened_at !== null);
      if (actor.kind !== "student" || row.student_id !== student.studentId) throw new ApiError("not_found");
      const { env, now } = context;
      await env.DB.prepare(
        "UPDATE works SET opened_at = ?2, time_factor = ?3, rev = rev + 1 WHERE id = ?1 AND opened_at IS NULL",
      )
        .bind(row.id, now, row.extra_time)
        .run();
      return json(await studentView(env.DB, await reload(env.DB, row.id), now));
    },
  },
  {
    method: "GET",
    path: "/api/work/:workId",
    async handler(context) {
      const { actor, row } = await theirs(context, "work.see");
      opened(actor, row);
      const work = await load(context.env.DB, row);
      return json(
        actor.kind === "student"
          ? await studentView(context.env.DB, work, context.now)
          : await teacherView(context, actor, work),
      );
    },
  },
  {
    method: "POST",
    path: "/api/work/:workId/answers",
    maxBodyBytes: ANSWERS_BODY_MAX,
    async handler(context) {
      await context.requireSession();
      const { entries, sentAt } = parseEntries(context.body);
      const { actor, row } = await theirs(context, "work.write");
      opened(actor, row);
      const { env, now } = context;
      const by = actor.kind === "user" ? actor.userId : null;
      const { unknown } = await keep(env.DB, await load(env.DB, row), entries, sentAt, by, now);
      await tellWall(env, row, entries.length);
      if (actor.kind !== "student") return json({ status: "ok", unknown });
      return json({ ...(await studentView(env.DB, await reload(env.DB, row.id), now)), unknown });
    },
  },
  {
    // Carries every answer the device hasn't had confirmed: what is handed in is what the server has at this moment.
    // Once that locks the work, a later hand-in adds nothing.
    method: "POST",
    path: "/api/work/:workId/hand-in",
    maxBodyBytes: ANSWERS_BODY_MAX,
    async handler(context) {
      await context.requireSession();
      const handIn = parseHandIn(context.body);
      const { actor, row } = await theirs(context, "work.write");
      opened(actor, row);
      const { env, now } = context;
      const by = actor.kind === "user" ? actor.userId : null;
      let work = await load(env.DB, row);
      const { unknown } = await keep(env.DB, work, handIn.answers, handIn.sentAt, by, now);
      await tellWall(env, row, handIn.answers.length);
      // One made before the teacher sent the work back says nothing about this round.
      if (handIn.round === row.round) {
        // What was handed in matters only where handing in locks it: nothing else is stored with it.
        const locks = changesLocked(work.settings);
        const [added] = await env.DB.batch([
          env.DB.prepare(
            `INSERT OR IGNORE INTO work_handins (work_id, id, round, made_at, received_at, entries, by_user)
             SELECT ?1, ?2, ?3, ?4, ?5,
               CASE WHEN ?7 THEN (SELECT json_group_array(id) FROM work_answers WHERE work_id = ?1) ELSE '[]' END, ?6
             WHERE (?7 = 0 OR NOT EXISTS (SELECT 1 FROM work_handins WHERE work_id = ?1 AND round = ?3))
               AND (SELECT COUNT(*) FROM work_handins WHERE work_id = ?1) < ?8`,
          ).bind(
            row.id,
            handIn.id,
            row.round,
            madeAt(now, handIn.sentAt, handIn.deviceAt),
            now,
            by,
            Number(locks),
            HAND_INS_PER_WORK,
          ),
          env.DB.prepare(
            `UPDATE works SET first_handed_at = COALESCE(first_handed_at, ?2), rev = rev + 1
             WHERE id = ?1 AND EXISTS (SELECT 1 FROM work_handins WHERE work_id = ?1 AND round = ?3)`,
          ).bind(row.id, now, row.round),
        ]);
        // Not added: sent again, or (locked) after the first; else there are as many as a work may have.
        if (added!.meta.changes === 0) {
          const known = await env.DB.prepare(
            `SELECT 1 AS there FROM work_handins WHERE work_id = ?1 AND (id = ?2 OR (?4 AND round = ?3))`,
          )
            .bind(row.id, handIn.id, row.round, Number(locks))
            .first();
          if (!known) throw new ApiError("limit");
        }
      }
      work = await reload(env.DB, row.id);
      if (actor.kind !== "student") return json({ status: "ok", unknown });
      return json({ ...(await studentView(env.DB, work, now)), unknown });
    },
  },
  {
    method: "GET",
    path: "/api/work/:workId/updates",
    async handler(context) {
      const { actor, row } = await theirs(context, "work.see");
      opened(actor, row);
      const layer = layerOf(context);
      const from = after(context);
      let read: Read = { latest: 0, more: false, updates: [] };
      // The teacher's pen says what is right, so it waits with the answers. Help is never held back.
      if (layer !== "marks" || actor.kind === "user" || maySeeMarks(await load(context.env.DB, row), context.now)) {
        if (layer === "work") await startBoard(context, row);
        read =
          layer !== "work" && actor.kind === "student"
            ? await teachersLayerForStudent(context, row, layer, from)
            : await layerRoom(context, row, layer).readKept(from, PAGE_BYTES);
      }
      await logOpened(context, actor, row);
      return new Response(encodeUpdates(read), {
        headers: { ...API_HEADERS, "Content-Type": "application/octet-stream" },
      });
    },
  },
  {
    // Says when there is something new to read above: the same layer, under the same rule.
    method: "GET",
    path: "/api/work/:workId/live",
    async handler(context) {
      await context.requireSession();
      requireUpgrade(context);
      const { actor, row } = await theirs(context, "work.see");
      opened(actor, row);
      const layer = layerOf(context);
      if (layer === "marks" && actor.kind === "student" && !maySeeMarks(await load(context.env.DB, row), context.now))
        throw new ApiError("not_found");
      return openSocket(layerRoom(context, row, layer), layer, whoIs(actor));
    },
  },
  {
    method: "POST",
    path: "/api/work/:workId/updates",
    binary: true,
    maxBodyBytes: BOARD_BYTES_MAX,
    async handler(context) {
      const { actor, row } = await theirs(context, "work.write");
      opened(actor, row);
      const { env, now } = context;
      const layer = layerOf(context);
      const id = context.url.searchParams.get("id");
      // Digits only, and there: a missing one, or "Infinity", would slip past the lock's comparison.
      const timeOf = (name: string) => {
        const text = context.url.searchParams.get(name) ?? "";
        const value = /^\d{1,16}$/.test(text) ? Number(text) : Number.NaN;
        if (!isTime(value)) throw new ApiError("bad_request");
        return value;
      };
      const deviceAt = timeOf("deviceAt");
      const sentAt = timeOf("sentAt");
      const update = context.body as Uint8Array;
      if (!isClientId(id) || update.byteLength === 0) throw new ApiError("bad_request");
      if (layer !== "work" && actor.kind !== "user") throw new ApiError("not_found");
      const room = layerRoom(context, row, layer);
      const done = (seq: number) => json({ seq });
      // Sent again, and already kept: answered so, locked or full since or not.
      const kept = await room.hasKept(id);
      if (kept !== null) return done(kept);

      let late = false;
      if (layer === "work") {
        const work = await load(env.DB, row);
        const lockedAt = lockedSince(work, now);
        if (lockedAt !== null) {
          // What the student made before it locked still arrives; nothing made after, and no one else's hand.
          if (actor.kind !== "student" || madeAt(now, sentAt, deviceAt) > lockedAt) throw new ApiError("locked");
          late = true;
        }
        // Held back and since seen: the student's changes are kept, and marked as made afterwards.
        const copyable = copyableSince(factsOf(work));
        if (actor.kind === "student" && copyable !== null && now > copyable) late = true;
        await startBoard(context, row);
      } else if (layer === "help" && lockedSince(await load(env.DB, row), now) !== null) {
        // As the work itself: nothing more once it is locked, from anyone.
        throw new ApiError("locked");
      }
      // The room is taken before the update is kept, so saves at once can't pass the limit between them.
      const taken = await env.DB.prepare(
        `UPDATE works SET board_bytes = board_bytes + ?2 WHERE id = ?1 AND ${workFits("?1", "?2")}`,
      )
        .bind(row.id, update.byteLength)
        .run();
      if (taken.meta.changes === 0) throw new ApiError("full");
      const give = (bytes: number) =>
        env.DB.prepare("UPDATE works SET board_bytes = MAX(0, board_bytes + ?2) WHERE id = ?1")
          .bind(row.id, bytes)
          .run();
      const appended = await room.appendKept(id, update, { at: now, deviceAt, by: whoIs(actor), late });
      if (appended.status !== "ok") {
        await give(-update.byteLength);
        return errorResponse("bad_request");
      }
      await give(appended.delta - update.byteLength);
      if (!(await env.DB.prepare("SELECT 1 AS there FROM works WHERE id = ?1").bind(row.id).first())) {
        await room.destroy();
        return errorResponse("not_found");
      }
      // The class's wall, if anyone is watching (classRoom.ts). The change is kept whether or not this gets through.
      if (layer === "work")
        await classRoomFor(env, row.class_id)
          .poke(row.id, appended.seq)
          .catch(() => {});
      if (layer === "help")
        await classRoomFor(env, row.class_id)
          .helped(row.id)
          .catch(() => {});
      return done(appended.seq);
    },
  },
  {
    // Every change in order, for replay: staff only.
    method: "GET",
    path: "/api/work/:workId/history",
    async handler(context) {
      await requireUser(context);
      const { actor, row } = await theirs(context, "work.see");
      const layer = layerOf(context);
      const from = after(context);
      if (layer === "work") await startBoard(context, row);
      const history = await layerRoom(context, row, layer).history(from, HISTORY_BYTES);
      await logOpened(context, actor, row);
      return json({
        latest: history.latest,
        more: history.more,
        entries: history.entries.map(({ data, ...entry }) => ({ ...entry, update: toBase64Url(new Uint8Array(data)) })),
      });
    },
  },
  {
    method: "POST",
    path: "/api/work/:workId/pictures",
    binary: true,
    maxBodyBytes: BOARD_BYTES_MAX,
    async handler(context) {
      const { actor, row } = await theirs(context, "work.write");
      opened(actor, row);
      const id = context.url.searchParams.get("id");
      const bytes = context.body as Uint8Array;
      if (!isClientId(id)) throw new ApiError("bad_request");
      const type = pictureType(bytes);
      if (!type) throw new ApiError("unsupported_type");
      const outcome = await keepPicture(
        context.env,
        { table: "work_pictures", column: "work_id", owner: row.id, fits: workFits("?1", "?4") },
        id,
        type,
        bytes,
        context.now,
      );
      if (outcome === "full") throw new ApiError("full");
      if (outcome === "again") return errorResponse("conflict");
      if (outcome === "gone") return errorResponse("not_found");
      return json({ id }, outcome === "new" ? 201 : 200);
    },
  },
  {
    // The student's own pictures, and those the assignment was given with.
    method: "GET",
    path: "/api/work/:workId/pictures/:pictureId",
    async handler(context) {
      const { actor, row } = await theirs(context, "work.see");
      opened(actor, row);
      const { env, params } = context;
      const found = await env.DB.prepare(
        `SELECT type, work_id AS owner FROM work_pictures WHERE work_id = ?1 AND id = ?3 AND stored = 1
         UNION ALL SELECT type, given_id FROM given_pictures WHERE given_id = ?2 AND id = ?3 LIMIT 1`,
      )
        .bind(row.id, row.given_id, params.pictureId)
        .first<{ type: string; owner: string }>();
      const object = found && (await env.PICTURES.get(picturePrefix(found.owner) + params.pictureId));
      if (!found || !object) return errorResponse("not_found");
      return pictureResponse(object.body, found.type);
    },
  },
  {
    // The teacher's or an aide's marks, beside the computer's. An entry with nothing in it takes a mark away.
    method: "PUT",
    path: "/api/work/:workId/marks",
    maxBodyBytes: ANSWERS_BODY_MAX,
    async handler(context) {
      const userId = await requireUser(context);
      const marks = parseMarks(context.body);
      const { row } = await theirs(context, "work.write");
      const { env, now } = context;
      const questions = new Set((await load(env.DB, row)).questions.map((q) => q.id));
      if (marks.some((m) => m.questionId !== null && !questions.has(m.questionId))) throw new ApiError("not_found");
      if (marks.length) {
        await env.DB.batch(
          marks.map((m) =>
            m.done === null && m.points === null && m.comment === null
              ? env.DB.prepare("DELETE FROM work_marks WHERE work_id = ?1 AND question_id = ?2").bind(
                  row.id,
                  m.questionId ?? "",
                )
              : env.DB.prepare(
                  `INSERT INTO work_marks (work_id, question_id, done, points, comment, by_user, at)
                   VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (work_id, question_id) DO UPDATE SET
                   done = excluded.done, points = excluded.points, comment = excluded.comment,
                   by_user = excluded.by_user, at = excluded.at`,
                ).bind(
                  row.id,
                  m.questionId ?? "",
                  m.done === null ? null : Number(m.done),
                  m.points,
                  m.comment,
                  userId,
                  now,
                ),
          ),
        );
      }
      return json({ status: "ok" });
    },
  },
  {
    // Sent back to fix: the student can change it and hand it in again. Not for a test.
    method: "POST",
    path: "/api/work/:workId/return",
    async handler(context) {
      await requireUser(context);
      const { row } = await theirs(context, "work.see");
      await requireAccess(context, { action: "assignments.manage", classId: row.class_id });
      const { env, now } = context;
      const work = await load(env.DB, row);
      if (work.settings.test || !work.handIn) throw new ApiError("conflict");
      await env.DB.prepare(
        "UPDATE works SET returned_at = ?3, round = round + 1, rev = rev + 1 WHERE id = ?1 AND round = ?2",
      )
        .bind(row.id, row.round, now)
        .run();
      return json({ status: "ok" });
    },
  },
  {
    // Counts (or stops counting) what arrived after a test's time ran out, for a student who was offline.
    method: "POST",
    path: "/api/work/:workId/accept-late",
    async handler(context) {
      await requireUser(context);
      const accept = record(context.body).accept;
      if (typeof accept !== "boolean") throw new ApiError("bad_request");
      const { row } = await theirs(context, "work.see");
      await requireAccess(context, { action: "assignments.manage", classId: row.class_id });
      await context.env.DB.prepare("UPDATE works SET accept_late = ?2, rev = rev + 1 WHERE id = ?1")
        .bind(row.id, Number(accept))
        .run();
      return json({ status: "ok" });
    },
  },
];
