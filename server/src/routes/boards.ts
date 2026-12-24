/** A teacher's own boards saved online (docs/phase3-plan.md, step B5). Students' boards stay on their device. */
import { API_HEADERS } from "../../../shared/api";
import {
  BOARD_BYTES_MAX,
  BOARDS_MAX,
  encodeUpdates,
  isClientId,
  parseBoardName,
  parseNewBoard,
  PICTURES_PER_BOARD_MAX,
  type BoardBody,
} from "../../../shared/boards";
import { parseVersion } from "../../../shared/classes";
import { ApiError, errorResponse, json, type Route, type RouteContext } from "../app";
import { deleteBoard, fits, picturePrefix, usage } from "../boards";
import { requireAccess, requireUser } from "../http";
import { newId } from "../ids";
import { pictureType } from "../pictures";
import { roomFor } from "../rooms";

/** About how much one read gives. */
const PAGE_BYTES = 4 * 1024 * 1024;

const SELECT = `SELECT id, organization_id AS organizationId, name, version, update_bytes +
    (SELECT COALESCE(SUM(bytes), 0) FROM board_pictures p WHERE p.board_id = boards.id) AS used,
  created_at AS createdAt, updated_at AS updatedAt FROM boards`;

const findBoard = async (db: D1Database, boardId: string) => {
  const board = await db.prepare(`${SELECT} WHERE id = ?1`).bind(boardId).first<BoardBody>();
  if (!board) throw new ApiError("not_found");
  return board;
};

/** The signed-in teacher, once the rules say this board is theirs to see or change. */
async function ownBoard(context: RouteContext, action: "board.see" | "board.change") {
  const userId = await requireUser(context);
  const boardId = context.params.boardId!;
  await requireAccess(context, { action, boardId });
  return { userId, boardId };
}

const sentBytes = (context: RouteContext): Uint8Array => context.body as Uint8Array;

export const boardRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/boards",
    async handler(context) {
      const userId = await requireUser(context);
      const { env } = context;
      // Those of organizations they belong to now; each is theirs alone.
      const { results } = await env.DB.prepare(
        `${SELECT} WHERE owner_id = ?1 AND organization_id IN
           (SELECT organization_id FROM organization_members WHERE user_id = ?1 AND removed_at IS NULL)
         ORDER BY updated_at DESC, id LIMIT ?2`,
      )
        .bind(userId, BOARDS_MAX)
        .all<BoardBody>();
      const { used, limit, boardLimit } = await usage(env.DB, userId, null);
      return json({ boards: results, used, limit, boardLimit });
    },
  },
  {
    method: "POST",
    path: "/api/boards",
    async handler(context) {
      const userId = await requireUser(context);
      const { organizationId, name } = parseNewBoard(context.body);
      await requireAccess(context, { action: "board.create", organizationId });
      const { env, now } = context;
      const boardId = newId();
      const made = await env.DB.prepare(
        `INSERT INTO boards (id, organization_id, owner_id, name, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE (SELECT COUNT(*) FROM boards WHERE owner_id = ?3) < ?6`,
      )
        .bind(boardId, organizationId, userId, name, now, BOARDS_MAX)
        .run();
      if (made.meta.changes === 0) throw new ApiError("limit");
      return json(await findBoard(env.DB, boardId), 201);
    },
  },
  {
    method: "PATCH",
    path: "/api/boards/:boardId",
    async handler(context) {
      await requireUser(context);
      const name = parseBoardName(context.body);
      const version = parseVersion(context.body);
      const { boardId } = await ownBoard(context, "board.change");
      const result = await context.env.DB.prepare(
        "UPDATE boards SET name = ?3, version = version + 1, updated_at = ?4 WHERE id = ?1 AND version = ?2",
      )
        .bind(boardId, version, name, context.now)
        .run();
      if (result.meta.changes === 0) throw new ApiError("conflict");
      return json(await findBoard(context.env.DB, boardId));
    },
  },
  {
    method: "DELETE",
    path: "/api/boards/:boardId",
    async handler(context) {
      const { boardId } = await ownBoard(context, "board.change");
      await deleteBoard(context.env, boardId, context.now);
      return json({ status: "ok" });
    },
  },
  {
    method: "GET",
    path: "/api/boards/:boardId/updates",
    async handler(context) {
      const { boardId } = await ownBoard(context, "board.see");
      const after = Number(context.url.searchParams.get("after") ?? 0);
      if (!Number.isSafeInteger(after) || after < 0) throw new ApiError("bad_request");
      const read = await roomFor(context.env, boardId).read(after, PAGE_BYTES);
      return new Response(encodeUpdates(read), {
        headers: { ...API_HEADERS, "Content-Type": "application/octet-stream" },
      });
    },
  },
  {
    method: "POST",
    path: "/api/boards/:boardId/updates",
    binary: true,
    maxBodyBytes: BOARD_BYTES_MAX,
    async handler(context) {
      const { userId, boardId } = await ownBoard(context, "board.change");
      const { env, now } = context;
      const id = context.url.searchParams.get("id");
      const update = sentBytes(context);
      if (!isClientId(id) || update.byteLength === 0) throw new ApiError("bad_request");
      const room = roomFor(env, boardId);
      const done = async (seq: number) => json({ seq, ...(await usage(env.DB, userId, boardId)) });
      const give = (bytes: number) =>
        env.DB.prepare("UPDATE boards SET update_bytes = MAX(0, update_bytes + ?2) WHERE id = ?1")
          .bind(boardId, bytes)
          .run();

      // The room is taken before the update is kept, so saves at once can't pass the limit between them.
      const taken = await env.DB.prepare(
        `UPDATE boards SET update_bytes = update_bytes + ?2, updated_at = ?3 WHERE id = ?1 AND ${fits("?1", "?2")}`,
      )
        .bind(boardId, update.byteLength, now)
        .run();
      if (taken.meta.changes === 0) {
        // Sent again, and already kept: nothing to take.
        const seq = await room.has(id);
        if (seq !== null) return done(seq);
        throw new ApiError("full");
      }
      // If this throws, the room stays taken: it may have been kept, and the limit is never passed.
      const appended = await room.append(id, update);
      if (appended.status !== "ok") {
        await give(-update.byteLength);
        return errorResponse("bad_request");
      }
      await give(appended.delta - update.byteLength);
      // Deleted while this was on its way: the room is emptied again.
      if (!(await env.DB.prepare("SELECT 1 AS there FROM boards WHERE id = ?1").bind(boardId).first())) {
        await room.destroy();
        return errorResponse("not_found");
      }
      return done(appended.seq);
    },
  },
  {
    method: "POST",
    path: "/api/boards/:boardId/pictures",
    binary: true,
    maxBodyBytes: BOARD_BYTES_MAX,
    async handler(context) {
      const { userId, boardId } = await ownBoard(context, "board.change");
      const { env, now } = context;
      const id = context.url.searchParams.get("id");
      const bytes = sentBytes(context);
      if (!isClientId(id)) throw new ApiError("bad_request");
      const type = pictureType(bytes);
      if (!type) throw new ApiError("unsupported_type");
      // Known means stored: a row whose object isn't there yet may still be taken back.
      const row = () =>
        env.DB.prepare("SELECT stored, bytes, type FROM board_pictures WHERE board_id = ?1 AND id = ?2")
          .bind(boardId, id)
          .first<{ stored: number; bytes: number; type: string }>();
      const done = async (status: number) => json({ id, ...(await usage(env.DB, userId, boardId)) }, status);
      if ((await row())?.stored) return done(200);
      const added = await env.DB.prepare(
        `INSERT INTO board_pictures (board_id, id, type, bytes, created_at) SELECT ?1, ?2, ?3, ?4, ?5
         WHERE ${fits("?1", "?4")} AND (SELECT COUNT(*) FROM board_pictures WHERE board_id = ?1) < ?6
         ON CONFLICT (board_id, id) DO NOTHING`,
      )
        .bind(boardId, id, type, bytes.byteLength, now, PICTURES_PER_BOARD_MAX)
        .run();
      if (added.meta.changes === 0) {
        const there = await row();
        if (!there) throw new ApiError("full");
        if (there.stored) return done(200);
        // Another request made the row and its object isn't in yet (or never got in): put it too, if it is the same.
        if (there.bytes !== bytes.byteLength || there.type !== type) throw new ApiError("conflict");
      }
      const key = picturePrefix(boardId) + id;
      try {
        await env.PICTURES.put(key, bytes);
      } catch (error) {
        // Only a row nobody has stored: a sibling request may have succeeded.
        await env.DB.prepare("DELETE FROM board_pictures WHERE board_id = ?1 AND id = ?2 AND stored = 0")
          .bind(boardId, id)
          .run();
        throw error;
      }
      const kept = await env.DB.prepare("UPDATE board_pictures SET stored = 1 WHERE board_id = ?1 AND id = ?2")
        .bind(boardId, id)
        .run();
      if (kept.meta.changes === 0) {
        // The board was deleted while this was on its way, or a sibling request failed and took the row back. The
        // object goes; in the second case the device sends it again.
        await env.PICTURES.delete(key);
        const board = await env.DB.prepare("SELECT 1 AS there FROM boards WHERE id = ?1").bind(boardId).first();
        return errorResponse(board ? "conflict" : "not_found");
      }
      return done(added.meta.changes === 0 ? 200 : 201);
    },
  },
  {
    method: "GET",
    path: "/api/boards/:boardId/pictures/:pictureId",
    async handler(context) {
      const { boardId } = await ownBoard(context, "board.see");
      const { env, params } = context;
      const type = await env.DB.prepare(
        "SELECT type FROM board_pictures WHERE board_id = ?1 AND id = ?2 AND stored = 1",
      )
        .bind(boardId, params.pictureId)
        .first<string>("type");
      const object = type && (await env.PICTURES.get(picturePrefix(boardId) + params.pictureId));
      if (!object) return errorResponse("not_found");
      return new Response(object.body, {
        headers: {
          ...API_HEADERS,
          "Content-Type": type,
          // Opened by itself, it can do nothing.
          "Content-Security-Policy": "sandbox; default-src 'none'",
          "Cache-Control": "private, max-age=3600",
        },
      });
    },
  },
];
