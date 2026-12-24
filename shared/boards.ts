/** Boards saved online, as they cross the network. */
import { ApiFormatError, record, textField } from "./api";

const MB = 1024 * 1024;
/** One board, its pictures included. */
export const BOARD_BYTES_MAX = 20 * MB;
/** All of one teacher's boards. */
export const TEACHER_BYTES_MAX = 1024 * MB;
export const BOARDS_MAX = 500;
export const PICTURES_PER_BOARD_MAX = 500;

export interface Usage {
  /** All the teacher's boards. */
  used: number;
  limit: number;
  /** This board. */
  boardUsed: number;
  boardLimit: number;
}

export interface BoardList {
  boards: BoardBody[];
  /** All of this teacher's boards, the most they may take, and the most one may. */
  used: number;
  limit: number;
  boardLimit: number;
}

export interface BoardBody {
  id: string;
  organizationId: string;
  name: string;
  version: number;
  used: number;
  createdAt: number;
  updatedAt: number;
}

/** An id the app makes, for an update or a picture, so that sending it again adds nothing. */
export function isClientId(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

export function parseNewBoard(value: unknown): { organizationId: string; name: string } {
  const body = record(value);
  return { organizationId: textField(body, "organizationId", 64), name: textField(body, "name", 200) };
}

export function parseBoardName(value: unknown): string {
  return textField(record(value), "name", 200);
}

export interface Updates {
  /** The last change's number. */
  latest: number;
  /** There is more after these: ask again from the last one here. */
  more: boolean;
  updates: { seq: number; data: Uint8Array }[];
}

/** latest (4 bytes), more (1), then for each: its number (4), its length (4) and the Yjs update. */
export function encodeUpdates({ latest, more, updates }: Updates): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(5 + updates.reduce((sum, u) => sum + 8 + u.data.byteLength, 0));
  const view = new DataView(out.buffer);
  view.setUint32(0, latest);
  view.setUint8(4, more ? 1 : 0);
  let at = 5;
  for (const { seq, data } of updates) {
    view.setUint32(at, seq);
    view.setUint32(at + 4, data.byteLength);
    out.set(data, at + 8);
    at += 8 + data.byteLength;
  }
  return out;
}

export function decodeUpdates(bytes: Uint8Array): Updates {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const wrong = () => new ApiFormatError("is not a list of updates.");
  if (bytes.byteLength < 5 || view.getUint8(4) > 1) throw wrong();
  const result: Updates = { latest: view.getUint32(0), more: view.getUint8(4) === 1, updates: [] };
  let at = 5;
  while (at < bytes.byteLength) {
    if (at + 8 > bytes.byteLength) throw wrong();
    const length = view.getUint32(at + 4);
    if (at + 8 + length > bytes.byteLength) throw wrong();
    result.updates.push({ seq: view.getUint32(at), data: bytes.slice(at + 8, at + 8 + length) });
    at += 8 + length;
  }
  return result;
}
