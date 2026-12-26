/**
 * A teacher's own assignments and giving them out (docs/phase3-plan.md, steps C1 to C5). An assignment is its owner's
 * alone, as its board is (the rules' board.see and board.change on that board). Giving it freezes a copy.
 */
import * as Y from "yjs";
import { BOARD_BYTES_MAX, BOARDS_MAX } from "../../../shared/boards";
import { parseVersion } from "../../../shared/classes";
import { ROSTER_MAX } from "../../../shared/roster";
import { parseAssignmentEdit, parseGive, parseNewAssignment, type AssignmentBody } from "../../../shared/work";
import { record } from "../../../shared/api";
import { visibleRoster } from "../access/lists";
import { logStatement } from "../accessLog";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { classHasRoom, deleteBoard, retryCleanups } from "../boards";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { picturePrefix } from "../pictures";
import type { Read } from "../boardLog";
import { roomFor } from "../rooms";
import type { Env } from "../env";
import { addWorks } from "./given";

/** Questions and keys are text; more than the usual body. */
export const ASSIGNMENT_BODY_MAX = 256 * 1024;
const GIVEN_MAX = 100;

interface Row {
  id: string;
  organization_id: string;
  board_id: string;
  owner_id: string;
  title: string;
  settings: string;
  questions: string;
  version: number;
  created_at: number;
  updated_at: number;
}

const body = (row: Row): AssignmentBody => ({
  id: row.id,
  organizationId: row.organization_id,
  boardId: row.board_id,
  title: row.title,
  settings: JSON.parse(row.settings),
  questions: JSON.parse(row.questions),
  version: row.version,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const find = (db: D1Database, id: string) =>
  db.prepare("SELECT * FROM assignments WHERE id = ?1").bind(id).first<Row>();

/** The signed-in teacher's own assignment, by the rules of its board. */
export async function ownAssignment(context: RouteContext, action: "board.see" | "board.change") {
  const userId = await requireUser(context);
  const row = await find(context.env.DB, context.params.assignmentId!);
  if (!row) throw new ApiError("not_found");
  await requireAccess(context, { action, boardId: row.board_id });
  return { userId, row };
}

/**
 * What a list of updates comes to, as one update; null for none. Built through a document that throws deleted content
 * away, so nothing erased or written over goes along: merging the updates would keep it, and an answer a teacher
 * wrote and erased would reach every student's device. Changes still waiting for one they build on are left out too.
 */
export async function withoutErased(read: (after: number) => Promise<Read>): Promise<Uint8Array | null> {
  const doc = new Y.Doc({ gc: true });
  let after = 0;
  for (let more = true; more;) {
    const page = await read(after);
    for (const update of page.updates) Y.applyUpdate(doc, update.data);
    after = page.updates.at(-1)?.seq ?? after;
    more = page.more && page.updates.length > 0;
  }
  if (after === 0) return null;
  // What is waiting for a missing change would be written out as it arrived, deleted content and all.
  doc.store.pendingStructs = null;
  doc.store.pendingDs = null;
  return Y.encodeStateAsUpdate(doc);
}

/** What a board holds now, as one update; null for an empty one. */
export async function boardContent(env: Env, roomId: string): Promise<Uint8Array | null> {
  const room = roomFor(env, roomId);
  return withoutErased((after) => room.read(after, 4 * 1024 * 1024));
}

export const assignmentRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/assignments",
    async handler(context) {
      const userId = await requireUser(context);
      const { results } = await context.env.DB.prepare(
        `SELECT * FROM assignments WHERE owner_id = ?1 AND organization_id IN
           (SELECT organization_id FROM organization_members WHERE user_id = ?1 AND removed_at IS NULL)
         ORDER BY updated_at DESC, id LIMIT ?2`,
      )
        .bind(userId, BOARDS_MAX)
        .all<Row>();
      return json({
        assignments: results.map((row) => ({
          id: row.id,
          boardId: row.board_id,
          title: row.title,
          version: row.version,
          updatedAt: row.updated_at,
        })),
      });
    },
  },
  {
    method: "POST",
    path: "/api/assignments",
    maxBodyBytes: ASSIGNMENT_BODY_MAX,
    async handler(context) {
      const userId = await requireUser(context);
      const wanted = parseNewAssignment(context.body);
      const { organizationId } = wanted;
      await requireAccess(context, { action: "board.create", organizationId });
      const { env, now } = context;
      const [id, boardId] = [newId(), newId()];
      const [made] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO boards (id, organization_id, owner_id, name, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE (SELECT COUNT(*) FROM boards WHERE owner_id = ?3) < ?6`,
        ).bind(boardId, organizationId, userId, wanted.title, now, BOARDS_MAX),
        env.DB.prepare(
          `INSERT INTO assignments (id, organization_id, owner_id, board_id, title, settings, questions, created_at,
             updated_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8 WHERE EXISTS (SELECT 1 FROM boards WHERE id = ?4)`,
        ).bind(
          id,
          organizationId,
          userId,
          boardId,
          wanted.title,
          JSON.stringify(wanted.settings),
          JSON.stringify(wanted.questions),
          now,
        ),
        env.DB.prepare(
          "INSERT INTO assignment_keys SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM assignments WHERE id = ?1)",
        ).bind(id, JSON.stringify(wanted.keys)),
      ]);
      if (made!.meta.changes === 0) throw new ApiError("limit");
      return json(body((await find(env.DB, id))!), 201);
    },
  },
  {
    method: "GET",
    path: "/api/assignments/:assignmentId",
    async handler(context) {
      const { row } = await ownAssignment(context, "board.see");
      const { results } = await context.env.DB.prepare(
        "SELECT id, class_id AS classId, given_at AS givenAt FROM givens WHERE assignment_id = ?1 ORDER BY given_at",
      )
        .bind(row.id)
        .all();
      // Whether a share link works; the link itself can't be shown again (only its hash is kept).
      const shared = await context.env.DB.prepare(
        "SELECT 1 AS there FROM assignment_shares WHERE assignment_id = ?1 AND cancelled_at IS NULL",
      )
        .bind(row.id)
        .first();
      return json({ ...body(row), given: results, shared: shared !== null });
    },
  },
  {
    // The only way to read an assignment's key (a given's: routes/given.ts, by answerkey.get).
    method: "GET",
    path: "/api/assignments/:assignmentId/key",
    async handler(context) {
      const { row } = await ownAssignment(context, "board.see");
      const keys = await context.env.DB.prepare("SELECT keys FROM assignment_keys WHERE assignment_id = ?1")
        .bind(row.id)
        .first<string>("keys");
      return json({ keys: JSON.parse(keys ?? "{}") });
    },
  },
  {
    method: "PATCH",
    path: "/api/assignments/:assignmentId",
    maxBodyBytes: ASSIGNMENT_BODY_MAX,
    async handler(context) {
      await requireUser(context);
      const wanted = parseAssignmentEdit(context.body);
      const version = parseVersion(context.body);
      const { row } = await ownAssignment(context, "board.change");
      const { env, now } = context;
      // The key changes only with the version it was made from, in one transaction.
      const [edited] = await env.DB.batch([
        env.DB.prepare(
          `UPDATE assignments SET title = ?3, settings = ?4, questions = ?5, version = version + 1, updated_at = ?6
           WHERE id = ?1 AND version = ?2`,
        ).bind(row.id, version, wanted.title, JSON.stringify(wanted.settings), JSON.stringify(wanted.questions), now),
        env.DB.prepare(
          `UPDATE assignment_keys SET keys = ?3 WHERE assignment_id = ?1
             AND EXISTS (SELECT 1 FROM assignments WHERE id = ?1 AND version = ?2 + 1 AND updated_at = ?4)`,
        ).bind(row.id, version, JSON.stringify(wanted.keys), now),
      ]);
      if (edited!.meta.changes === 0) throw new ApiError("conflict");
      return json(body((await find(env.DB, row.id))!));
    },
  },
  {
    method: "DELETE",
    path: "/api/assignments/:assignmentId",
    async handler(context) {
      // By default only the original goes: what was given stays with its classes. `withGiven` takes that too.
      const withGiven = record(context.body ?? {}).withGiven === true;
      const { userId, row } = await ownAssignment(context, "board.change");
      const { env, now } = context;
      if (withGiven) {
        const { results } = await env.DB.prepare("SELECT DISTINCT class_id FROM givens WHERE assignment_id = ?1")
          .bind(row.id)
          .all<{ class_id: string }>();
        const classes = results.map((g) => g.class_id);
        // Students' work goes with it, so it takes the right to delete class work in every one of those classes.
        // Asked of all of them before anything changes.
        for (const classId of classes) await requireAccess(context, { action: "class.delete", classId });
        await env.DB.batch([
          ...classes.map((classId) =>
            logStatement(
              env.DB,
              {
                organizationId: row.organization_id,
                classId,
                userId,
                action: "delete",
                targetKind: "board",
                targetId: null,
              },
              now,
            ),
          ),
          // Only of the classes just asked about; the students' work goes with each (ON DELETE CASCADE).
          env.DB.prepare(
            "DELETE FROM givens WHERE assignment_id = ?1 AND class_id IN (SELECT value FROM json_each(?2))",
          ).bind(row.id, JSON.stringify(classes)),
        ]);
      }
      // The assignment goes with its board; what was given and is left no longer points to it (ON DELETE SET NULL).
      await deleteBoard(env, row.board_id, now);
      await retryCleanups(env, 40);
      return json({ status: "ok" });
    },
  },
  {
    method: "POST",
    path: "/api/assignments/:assignmentId/give",
    async handler(context) {
      await requireUser(context);
      const give = parseGive(context.body);
      const { userId, row } = await ownAssignment(context, "board.change");
      await requireAccess(context, { action: "assignments.manage", classId: give.classId });
      const { env, now } = context;
      const organizationId = await env.DB.prepare("SELECT organization_id FROM classes WHERE id = ?1")
        .bind(give.classId)
        .first<string>("organization_id");
      if (organizationId !== row.organization_id) throw new ApiError("not_found");
      const questions = JSON.parse(row.questions) as unknown[];
      if (questions.length === 0) throw new ApiError("bad_request");
      const already = await env.DB.prepare("SELECT COUNT(*) AS n FROM givens WHERE assignment_id = ?1")
        .bind(row.id)
        .first<number>("n");
      if (already! >= GIVEN_MAX) throw new ApiError("limit");

      const roster = (await visibleRoster(env.DB, userId, give.classId, now)).map((s) => s.id);
      const students = give.studentIds ?? roster;
      if (students.length === 0 || students.length > ROSTER_MAX) throw new ApiError("bad_request");
      if (students.some((id) => !roster.includes(id))) throw new ApiError("not_found");

      // The frozen copy: the board's content, its pictures, the questions, the key and the settings.
      const content = await boardContent(env, row.board_id);
      const pictures = (
        await env.DB.prepare("SELECT id, type, bytes FROM board_pictures WHERE board_id = ?1 AND stored = 1")
          .bind(row.board_id)
          .all<{ id: string; type: string; bytes: number }>()
      ).results;
      const size = (content?.byteLength ?? 0) + pictures.reduce((sum, p) => sum + p.bytes, 0);
      if ((content?.byteLength ?? 0) > BOARD_BYTES_MAX || !(await classHasRoom(env.DB, give.classId, size))) {
        throw new ApiError("full");
      }
      const givenId = newId();
      try {
        let boardBytes = 0;
        if (content) {
          const appended = await roomFor(env, givenId).append("given-start", content);
          if (appended.status !== "ok") throw new ApiError("internal");
          boardBytes = appended.delta;
        }
        for (const picture of pictures) {
          const object = await env.PICTURES.get(picturePrefix(row.board_id) + picture.id);
          if (object) await env.PICTURES.put(picturePrefix(givenId) + picture.id, await object.arrayBuffer());
        }
        const settings = JSON.parse(row.settings) as { due: number | null };
        if (give.due !== undefined) settings.due = give.due;
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO givens (id, assignment_id, class_id, organization_id, title, settings, questions, board_bytes,
               given_by, given_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
          ).bind(
            givenId,
            row.id,
            give.classId,
            organizationId,
            row.title,
            JSON.stringify(settings),
            row.questions,
            boardBytes,
            userId,
            now,
          ),
          env.DB.prepare("INSERT INTO given_keys SELECT ?1, keys FROM assignment_keys WHERE assignment_id = ?2").bind(
            givenId,
            row.id,
          ),
          env.DB.prepare(
            `INSERT INTO given_pictures (given_id, id, type, bytes) SELECT ?1, json_extract(value, '$.id'),
               json_extract(value, '$.type'), json_extract(value, '$.bytes') FROM json_each(?2)`,
          ).bind(givenId, JSON.stringify(pictures)),
          addWorks(env.DB, givenId, organizationId, students, give.leaveOut, JSON.parse(row.questions)),
        ]);
      } catch (error) {
        // The room and pictures already copied are owed a clean-up.
        await env.DB.prepare("INSERT OR IGNORE INTO board_cleanups (board_id, deleted_at) VALUES (?1, ?2)")
          .bind(givenId, now)
          .run();
        throw error;
      }
      return json({ id: givenId, students: students.length }, 201);
    },
  },
];
