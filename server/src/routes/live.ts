/**
 * The class's live screens (docs/pm/phase3-handoff.md, step L1b): the socket, the changes to what the class's room
 * holds, and reading what is shown. Who may is the rules' live.run (the class's teachers and aides) and live.join (a
 * student, for themself). Content never travels over the socket: what is shown is read here.
 */
import { API_HEADERS } from "../../../shared/api";
import { encodeUpdates } from "../../../shared/boards";
import {
  parseAsk,
  parseClearStuck,
  parsePause,
  parseQuickAnswer,
  parseShow,
  parseStuck,
  parseTools,
} from "../../../shared/live";
import { ApiError, json, type Route, type RouteContext } from "../app";
import type { Read } from "../boardLog";
import { requireAccess, requireStudent, requireUser } from "../http";
import { classRoomFor, roomFor, WHO_HEADER, type Who } from "../rooms";
import { findWork, latestAnswers, loadWorks } from "../work";
import { withoutErased } from "./assignments";
import { logOpened } from "./work";

const PAGE_BYTES = 4 * 1024 * 1024;

const room = (context: RouteContext) => classRoomFor(context.env, context.params.classId!);

/** The signed-in teacher or aide, once they may run this class's live screens. */
async function staff(context: RouteContext): Promise<string> {
  const userId = await requireUser(context);
  await requireAccess(context, { action: "live.run", classId: context.params.classId! });
  return userId;
}

/** The signed-in student, once they may take part in this class. Only ever themself. */
async function student(context: RouteContext): Promise<string> {
  const { studentId } = await requireStudent(context);
  await requireAccess(context, { action: "live.join", classId: context.params.classId!, studentId });
  return studentId;
}

const ok = () => json({ status: "ok" });

/** A change by staff: the body is checked once they are signed in, then whether they may. */
function staffChange<T>(
  path: string,
  parse: (body: unknown) => T,
  apply: (context: RouteContext, value: T, userId: string) => Promise<unknown>,
): Route {
  return {
    method: "POST",
    path: `/api/classes/:classId/live/${path}`,
    async handler(context) {
      await context.requireSession();
      const value = parse(context.body);
      await apply(context, value, await staff(context));
      return ok();
    },
  };
}

/** What is shown, if it is still this class's to show: its updates from `from`, and the student whose work it is. */
async function shownContent(context: RouteContext, from: number) {
  const { env } = context;
  const classId = context.params.classId!;
  const shown = await room(context).shownNow();
  if (!shown) throw new ApiError("not_found");
  if (shown.kind === "board") {
    // Still the board of someone who teaches or helps in this class, in its school.
    const still = await env.DB.prepare(
      `SELECT 1 AS there FROM boards b JOIN classes c ON c.id = ?2 AND c.organization_id = b.organization_id
       JOIN class_staff cs ON cs.class_id = c.id AND cs.user_id = b.owner_id AND cs.removed_at IS NULL
       WHERE b.id = ?1`,
    )
      .bind(shown.boardId, classId)
      .first();
    if (!still) throw new ApiError("not_found");
    const board = roomFor(env, shown.boardId);
    return { work: null, read: (after: number): Promise<Read> => board.read(after, PAGE_BYTES), from };
  }
  const work = await findWork(env.DB, shown.workId);
  const enrolled =
    work?.class_id === classId &&
    (await env.DB.prepare(
      "SELECT 1 AS there FROM enrollments WHERE class_id = ?1 AND student_id = ?2 AND removed_at IS NULL",
    )
      .bind(classId, work.student_id)
      .first());
  if (!work || !enrolled) throw new ApiError("not_found");
  const board = roomFor(env, work.id);
  return { work, read: (after: number): Promise<Read> => board.readKept(after, PAGE_BYTES), from };
}

export const liveRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/classes/:classId/live",
    async handler(context) {
      const { request, url } = context;
      if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        throw new ApiError("bad_request");
      }
      // A socket isn't covered by SameSite, so this is what stops another site opening one with the cookie.
      if (request.headers.get("Origin") !== url.origin) throw new ApiError("forbidden");
      const { actor, expiresAt } = await context.requireSession();
      const who: Who =
        actor.kind === "user"
          ? { role: "staff", id: await staff(context) }
          : { role: "student", id: await student(context) };
      // A request of our own: nothing the browser sent goes on to the room.
      return room(context).fetch("https://class-room/live", {
        headers: { Upgrade: "websocket", [WHO_HEADER]: JSON.stringify({ ...who, expiresAt }) },
      });
    },
  },
  staffChange("pause", parsePause, (context, { paused, words }) =>
    room(context).pause(context.params.classId!, paused, words),
  ),
  staffChange("tools", parseTools, (context, tools) => room(context).setTools(tools)),
  staffChange("question", parseAsk, (context, { question }) => room(context).ask(question)),
  staffChange("clear-stuck", parseClearStuck, (context, { studentId }) => room(context).setStuck(studentId, false)),
  staffChange("show", parseShow, async (context, { shown }) => {
    const { env, params } = context;
    if (shown?.kind === "board") {
      // One's own board (board.see is its owner's alone), in the class's school.
      await requireAccess(context, { action: "board.see", boardId: shown.boardId });
      const here = await env.DB.prepare(
        `SELECT 1 AS there FROM boards b JOIN classes c ON c.organization_id = b.organization_id
         WHERE b.id = ?1 AND c.id = ?2`,
      )
        .bind(shown.boardId, params.classId)
        .first();
      if (!here) throw new ApiError("not_found");
    } else if (shown) {
      const work = await findWork(env.DB, shown.workId);
      if (work?.class_id !== params.classId) throw new ApiError("not_found");
      await requireAccess(context, { action: "work.see", classId: work!.class_id, studentId: work!.student_id });
    }
    const since = await room(context).show(shown);
    // While a teacher's board is shown, saving to it pokes the class (liveRooms.ts). Work is poked as it is saved.
    await (
      shown?.kind === "board"
        ? env.DB.prepare(
            `INSERT INTO live_shown (class_id, board_id, since) VALUES (?1, ?2, ?3)
           ON CONFLICT (class_id) DO UPDATE SET board_id = excluded.board_id, since = excluded.since`,
          ).bind(params.classId, shown.boardId, since)
        : env.DB.prepare("DELETE FROM live_shown WHERE class_id = ?1").bind(params.classId)
    ).run();
  }),
  {
    method: "POST",
    path: "/api/classes/:classId/live/stuck",
    async handler(context) {
      await context.requireSession();
      const { stuck } = parseStuck(context.body);
      const studentId = await student(context);
      // Said only while their page is connected: it is kept on the socket and nowhere else.
      if (!(await room(context).setStuck(studentId, stuck))) throw new ApiError("conflict");
      return ok();
    },
  },
  {
    method: "POST",
    path: "/api/classes/:classId/live/answer",
    maxBodyBytes: 32 * 1024,
    async handler(context) {
      await context.requireSession();
      const { asked, answer } = parseQuickAnswer(context.body);
      const studentId = await student(context);
      if ((await room(context).answer(studentId, asked, answer)) !== "ok") throw new ApiError("conflict");
      return ok();
    },
  },
  {
    // For anyone in the class while something is shown. Nothing in the answer says whose it is, and what was erased
    // from it doesn't come with it (which could be a name).
    method: "GET",
    path: "/api/classes/:classId/shown/updates",
    async handler(context) {
      const { actor } = await context.requireSession();
      if (actor.kind === "user") await staff(context);
      else await student(context);
      const from = Number(context.url.searchParams.get("after") ?? 0);
      if (!Number.isSafeInteger(from) || from < 0) throw new ApiError("bad_request");
      const shown = await shownContent(context, from);
      let latest = (await shown.read(from)).latest;
      let updates: Read["updates"] = [];
      if (latest > from) {
        const content = await withoutErased(async (after) => {
          const page = await shown.read(after);
          latest = page.latest;
          return page;
        });
        if (content) updates = [{ seq: latest, data: content }];
      }
      if (shown.work) await logOpened(context, actor, shown.work);
      return new Response(encodeUpdates({ latest, more: false, updates }), {
        headers: { ...API_HEADERS, "Content-Type": "application/octet-stream" },
      });
    },
  },
  {
    // The answers that go with shown work: its questions, as its student has them, and what was last answered. No
    // key, verdict, points, comment or anything naming them. A teacher's board has none.
    method: "GET",
    path: "/api/classes/:classId/shown/answers",
    async handler(context) {
      const { actor } = await context.requireSession();
      if (actor.kind === "user") await staff(context);
      else await student(context);
      const { work } = await shownContent(context, 0);
      if (!work) throw new ApiError("not_found");
      const { questions, entries } = (await loadWorks(context.env.DB, [work]))[0]!;
      await logOpened(context, actor, work);
      return json({
        questions: questions.map((question) => {
          const shown = { ...question, points: null };
          delete shown.variables;
          return shown;
        }),
        answers: latestAnswers(entries),
      });
    },
  },
];
