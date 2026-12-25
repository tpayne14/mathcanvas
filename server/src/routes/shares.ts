/**
 * Share links (docs/phase3-plan.md, step C11). The assignment's maker makes a link; whoever signed in as a teacher
 * holds it gets a copy of the assignment as it is then: title, settings, questions, key, board and pictures. Nothing
 * about students, what was given out, marks or the maker goes with it. The token is 256 random bits, shown once, after
 * the `#` of the link (so it reaches no log) and sent only in a body; only its SHA-256 is kept.
 *
 * A copy may go to another organization on purpose: it holds the maker's own teaching material, which they chose to
 * hand over with the link, and nothing about any student or class. The person copying must still belong to the
 * organization the copy goes to.
 */
import { BOARD_BYTES_MAX, BOARDS_MAX } from "../../../shared/boards";
import { parseShareCopy } from "../../../shared/work";
import { ApiError, json, type Route, type RouteContext } from "../app";
import { deleteBoard, teacherFits, teacherHasRoom } from "../boards";
import { requireAccess, requireUser } from "../http";
import { newId, newToken } from "../ids";
import { picturePrefix } from "../pictures";
import { roomFor } from "../rooms";
import { hashToken } from "../sessions";
import { boardContent, ownAssignment } from "./assignments";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const COPY = " (copy)";

/** Guessing is hopeless, but it is limited like the codes are, apart from them. The address is not kept or logged. */
async function limit({ env, request }: RouteContext): Promise<void> {
  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.JOIN_LIMIT.limit({ key: `share:${address}` });
  if (!success) throw new ApiError("rate_limited");
}

interface Source {
  id: string;
  board_id: string;
  title: string;
  settings: string;
  questions: string;
  keys: string;
}

/** The assignment a working link leads to. Its maker must still belong to where it was made. */
function sourceOf(db: D1Database, tokenHash: string) {
  return db
    .prepare(
      `SELECT a.id, a.board_id, a.title, a.settings, a.questions, k.keys FROM assignment_shares s
       JOIN assignments a ON a.id = s.assignment_id
       JOIN assignment_keys k ON k.assignment_id = a.id
       JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.owner_id
       WHERE s.token_hash = ?1 AND s.cancelled_at IS NULL AND m.removed_at IS NULL`,
    )
    .bind(tokenHash)
    .first<Source>();
}

/** A due date belongs to the maker's class: the copier sets their own when they give it. */
function withoutDue(settings: string): string {
  return JSON.stringify({ ...(JSON.parse(settings) as object), due: null, lockAfterDue: false });
}

export const shareRoutes: readonly Route[] = [
  {
    // A new link, answered once. It takes the place of the one before.
    method: "POST",
    path: "/api/assignments/:assignmentId/share",
    async handler(context) {
      await requireUser(context);
      const { userId, row } = await ownAssignment(context, "board.change");
      const { env, now } = context;
      const token = newToken();
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE assignment_shares SET cancelled_at = ?2 WHERE assignment_id = ?1 AND cancelled_at IS NULL",
        ).bind(row.id, now),
        env.DB.prepare(
          "INSERT INTO assignment_shares (token_hash, assignment_id, made_by, made_at) VALUES (?1, ?2, ?3, ?4)",
        ).bind(await hashToken(token), row.id, userId, now),
      ]);
      return json({ token }, 201);
    },
  },
  {
    method: "DELETE",
    path: "/api/assignments/:assignmentId/share",
    async handler(context) {
      await requireUser(context);
      const { row } = await ownAssignment(context, "board.change");
      await context.env.DB.prepare(
        "UPDATE assignment_shares SET cancelled_at = ?2 WHERE assignment_id = ?1 AND cancelled_at IS NULL",
      )
        .bind(row.id, context.now)
        .run();
      return json({ status: "ok" });
    },
  },
  {
    // The token comes in the body, never the address.
    method: "POST",
    path: "/api/shared/copy",
    async handler(context) {
      await limit(context);
      const userId = await requireUser(context);
      const { token, organizationId } = parseShareCopy(context.body);
      await requireAccess(context, { action: "board.create", organizationId });
      const { env, now } = context;
      // Something that couldn't be a token is looked up all the same.
      const source = await sourceOf(env.DB, await hashToken(TOKEN.test(token) ? token : ""));
      if (!source) throw new ApiError("not_found");

      const content = await boardContent(env, source.board_id);
      const pictures = (
        await env.DB.prepare("SELECT id, type, bytes FROM board_pictures WHERE board_id = ?1 AND stored = 1")
          .bind(source.board_id)
          .all<{ id: string; type: string; bytes: number }>()
      ).results;
      const boardBytes = content?.byteLength ?? 0;
      const size = boardBytes + pictures.reduce((sum, p) => sum + p.bytes, 0);
      if (size > BOARD_BYTES_MAX) throw new ApiError("full");

      const [id, boardId] = [newId(), newId()];
      const title = source.title.slice(0, 200 - COPY.length) + COPY;
      // The board, with its pictures: the room is checked and taken in one transaction.
      const [made] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO boards (id, organization_id, owner_id, name, update_bytes, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6 WHERE (SELECT COUNT(*) FROM boards WHERE owner_id = ?3) < ?7
             AND ${teacherFits("?3", "?8")}`,
        ).bind(boardId, organizationId, userId, title, boardBytes, now, BOARDS_MAX, size),
        env.DB.prepare(
          `INSERT INTO board_pictures (board_id, id, type, bytes, created_at, stored)
           SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.type'), json_extract(value, '$.bytes'), ?3, 1
           FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM boards WHERE id = ?1)`,
        ).bind(boardId, JSON.stringify(pictures), now),
      ]);
      if (made!.meta.changes === 0) {
        throw new ApiError((await teacherHasRoom(env.DB, userId, size)) ? "limit" : "full");
      }
      try {
        if (content) {
          const appended = await roomFor(env, boardId).append("copy-start", content);
          if (appended.status !== "ok") throw new ApiError("internal");
          await env.DB.prepare("UPDATE boards SET update_bytes = ?2 WHERE id = ?1").bind(boardId, appended.delta).run();
        }
        for (const picture of pictures) {
          const object = await env.PICTURES.get(picturePrefix(source.board_id) + picture.id);
          if (object) await env.PICTURES.put(picturePrefix(boardId) + picture.id, await object.arrayBuffer());
        }
        // Last, so a copy is never listed before its board is whole.
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO assignments (id, organization_id, owner_id, board_id, title, settings, questions, created_at,
               updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
          ).bind(id, organizationId, userId, boardId, title, withoutDue(source.settings), source.questions, now),
          env.DB.prepare("INSERT INTO assignment_keys (assignment_id, keys) VALUES (?1, ?2)").bind(id, source.keys),
        ]);
      } catch (error) {
        await deleteBoard(env, boardId, now);
        throw error;
      }
      return json({ id }, 201);
    },
  },
];
