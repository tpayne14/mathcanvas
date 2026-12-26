import { API_HEADERS } from "../../shared/api";
import { PICTURES_PER_BOARD_MAX } from "../../shared/boards";

/** Where a board's, a given's or a work's pictures are in the bucket. */
export const picturePrefix = (boardId: string) => `boards/${boardId}/`;

/** The picture types the app makes, told from the file's own first bytes. Never SVG, which can carry script. */
export type PictureType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

export function pictureType(bytes: Uint8Array): PictureType | null {
  const is = (at: number, ...wanted: number[]) => wanted.every((byte, i) => bytes[at + i] === byte);
  const word = (at: number, text: string) => is(at, ...[...text].map((c) => c.charCodeAt(0)));
  if (is(0, 0x89) && word(1, "PNG") && is(4, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (is(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (word(0, "GIF87a") || word(0, "GIF89a")) return "image/gif";
  if (word(0, "RIFF") && word(8, "WEBP")) return "image/webp";
  return null;
}

export interface PictureStore {
  table: "board_pictures" | "work_pictures";
  column: "board_id" | "work_id";
  /** The board or work the picture belongs to. */
  owner: string;
  /** SQL, with ?1 the owner and ?4 the bytes: true while they fit. */
  fits: string;
}

/**
 * Keeps a picture. "kept" is answered only once its bytes are in storage (the app drops its copy then): the row is made
 * first, to take the room, and marked after. "again": a request that failed took the row back, so send it once more.
 */
export async function keepPicture(
  env: { DB: D1Database; PICTURES: R2Bucket },
  store: PictureStore,
  id: string,
  type: PictureType,
  bytes: Uint8Array,
  now: number,
): Promise<"new" | "known" | "full" | "again" | "gone"> {
  const { table, column, owner } = store;
  const row = () =>
    env.DB.prepare(`SELECT stored, bytes, type FROM ${table} WHERE ${column} = ?1 AND id = ?2`)
      .bind(owner, id)
      .first<{ stored: number; bytes: number; type: string }>();
  if ((await row())?.stored) return "known";
  const added = await env.DB.prepare(
    `INSERT INTO ${table} (${column}, id, type, bytes, created_at) SELECT ?1, ?2, ?3, ?4, ?5
     WHERE ${store.fits} AND (SELECT COUNT(*) FROM ${table} WHERE ${column} = ?1) < ?6
     ON CONFLICT (${column}, id) DO NOTHING`,
  )
    .bind(owner, id, type, bytes.byteLength, now, PICTURES_PER_BOARD_MAX)
    .run();
  if (added.meta.changes === 0) {
    const there = await row();
    if (!there) return "full";
    if (there.stored) return "known";
    // Another request made the row and its object isn't in yet (or never got in): put it too, if it is the same.
    if (there.bytes !== bytes.byteLength || there.type !== type) return "again";
  }
  const key = picturePrefix(owner) + id;
  try {
    await env.PICTURES.put(key, bytes);
  } catch (error) {
    // Only a row nobody has stored: a sibling request may have succeeded.
    await env.DB.prepare(`DELETE FROM ${table} WHERE ${column} = ?1 AND id = ?2 AND stored = 0`).bind(owner, id).run();
    throw error;
  }
  const kept = await env.DB.prepare(`UPDATE ${table} SET stored = 1 WHERE ${column} = ?1 AND id = ?2`)
    .bind(owner, id)
    .run();
  if (kept.meta.changes === 0) {
    // Deleted while this was on its way, or a sibling request failed and took the row back. The object goes; in the
    // second case the device sends it again.
    await env.PICTURES.delete(key);
    return (await env.DB.prepare(
      `SELECT 1 AS there FROM ${table === "board_pictures" ? "boards" : "works"} WHERE id = ?1`,
    )
      .bind(owner)
      .first())
      ? "again"
      : "gone";
  }
  return added.meta.changes === 0 ? "known" : "new";
}

export function pictureResponse(body: ReadableStream, type: string): Response {
  return new Response(body, {
    headers: {
      ...API_HEADERS,
      "Content-Type": type,
      // Opened by itself, it can do nothing, and is saved rather than shown. It may be a student's photo, so no copy
      // is left in the browser's cache after signing out.
      "Content-Security-Policy": "sandbox; default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      "Content-Disposition": `attachment; filename="picture.${type.slice("image/".length)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
