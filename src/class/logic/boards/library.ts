/**
 * My boards: a teacher's own boards saved online, as this device knows them. Without internet the list is the last one
 * heard, and the boards with a copy here open. Nothing is removed from the device except what the teacher deletes or
 * removes themself, and, on signing out, copies of what is all online.
 */
import Dexie from "dexie";
import * as Y from "yjs";
import { BOARD_BYTES_MAX, type BoardBody, type BoardList } from "../../../../shared/boards";
import { fromYDoc } from "../../../doc/ydoc";
import type { WorkspaceDocument } from "../../../doc/types";
import { ApiFailure, failureOf, type Failure } from "../api";
import { api } from "../endpoints";
import { CacheDb, deviceCopy, forgetBoard, QueueDb } from "../sync/db";
import { createSync } from "../sync/sync";
import { boardTransport, browserParts, namesFor } from "./device";
import { sendWaiting, waitingBoards } from "./outbox";

export interface Listed extends BoardBody {
  /** It opens without internet. */
  onDevice: boolean;
  /** Changes here that the server doesn't have. */
  waiting: number;
}

export interface Library {
  boards: Listed[];
  /** Listed before and not now (deleted elsewhere), and still on this device. */
  gone: Listed[];
  /** Room taken and allowed, or null when the server couldn't be asked. */
  room: { used: number; limit: number; boardLimit: number } | null;
  /** Why the list is the one kept here. */
  failure: Failure | null;
}

/** From here on the room left is told of. */
export const NEARLY_FULL = 0.8;
export const nearlyFull = (room: { used: number; limit: number }) => room.used >= room.limit * NEARLY_FULL;

async function open(userId: string) {
  const names = namesFor(userId);
  return { names, queue: new QueueDb(names.queue), cache: new CacheDb(names.cache) };
}

async function hasCopy(cache: CacheDb, board: string): Promise<boolean> {
  return Boolean((await cache.boards.get(board)) || (await cache.rows.where("board").equals(board).count()));
}

export async function loadLibrary(userId: string): Promise<Library> {
  const { names, queue, cache } = await open(userId);
  try {
    let heard: BoardList | null = null;
    let failure: Failure | null = null;
    try {
      heard = await api.boards(userId);
    } catch (caught) {
      failure = failureOf(caught);
    }
    const waiting = await waitingBoards(names);
    const known = await cache.list.toArray();
    const listed = async (board: BoardBody): Promise<Listed> => ({
      ...board,
      waiting: waiting.get(board.id) ?? 0,
      onDevice: (await hasCopy(cache, board.id)) || waiting.has(board.id),
    });
    const now = heard?.boards ?? known;
    const ids = new Set(now.map((board) => board.id));
    const gone: Listed[] = [];
    if (heard) {
      // Kept in the list here, so it can still be found, saved or removed.
      for (const board of known.filter((b) => !ids.has(b.id))) {
        const entry = await listed(board);
        if (entry.onDevice) gone.push(entry);
        else await cache.list.delete(board.id);
      }
      await cache.list.bulkPut(heard.boards);
    }
    const boards = await Promise.all(now.map(listed));
    boards.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
    return {
      boards,
      gone,
      room: heard && { used: heard.used, limit: heard.limit, boardLimit: heard.boardLimit },
      failure,
    };
  } finally {
    queue.close();
    cache.close();
  }
}

const sending = new Map<string, Promise<void>>();

/** Sends what waits for any of this teacher's boards. Asked for again while it runs, it is the same run. */
export function sendAll(userId: string): Promise<void> {
  let run = sending.get(userId);
  if (!run) {
    run = sendWaiting(namesFor(userId), (board) => boardTransport(userId, board), browserParts()).finally(() =>
      sending.delete(userId),
    );
    sending.set(userId, run);
  }
  return run;
}

async function remember(userId: string, board: BoardBody) {
  const { queue, cache } = await open(userId);
  try {
    await cache.list.put(board);
  } finally {
    queue.close();
    cache.close();
  }
}

/** Puts a board's content into a new board: written here first, then sent like any change. */
export async function fill(userId: string, boardId: string, content: Uint8Array): Promise<void> {
  const doc = new Y.Doc();
  const sync = createSync({
    ...browserParts(),
    board: boardId,
    names: namesFor(userId),
    doc,
    transport: boardTransport(userId, boardId),
    auto: false,
  });
  try {
    await sync.ready;
    Y.applyUpdate(doc, content);
    // Not on this device: said, so the empty board isn't taken for the copy.
    if (!(await sync.kept())) throw new ApiFailure("full");
    await sync.send();
  } finally {
    await sync.close();
  }
}

export async function newBoard(
  userId: string,
  organizationId: string,
  name: string,
  content?: Uint8Array,
): Promise<BoardBody> {
  if (content && content.byteLength > BOARD_BYTES_MAX) throw new ApiFailure("too_large");
  const board = await api.createBoard(userId, organizationId, name);
  await remember(userId, board);
  if (content) await fill(userId, board.id, content);
  return board;
}

export async function renameBoard(userId: string, board: BoardBody, name: string): Promise<BoardBody> {
  const renamed = await api.renameBoard(userId, board.id, name, board.version);
  await remember(userId, renamed);
  return renamed;
}

/** What a board holds: the copy here, brought up to date from the server. */
export async function contentOf(userId: string, boardId: string): Promise<Uint8Array> {
  const doc = new Y.Doc();
  const sync = createSync({
    ...browserParts(),
    board: boardId,
    names: namesFor(userId),
    doc,
    transport: boardTransport(userId, boardId),
    auto: false,
  });
  try {
    await sync.pull();
    const { server } = sync.status();
    // A copy of what is only partly here would look like the whole board.
    if (server === "offline") throw new ApiFailure("offline");
    if (server === "signed_out") throw new ApiFailure("signed_out");
    if (server === "gone") throw new ApiFailure("not_found");
    if (server === "server") throw new ApiFailure("internal");
    return Y.encodeStateAsUpdate(doc);
  } finally {
    await sync.close();
  }
}

export async function duplicateBoard(userId: string, board: BoardBody, name: string): Promise<BoardBody> {
  return newBoard(userId, board.organizationId, name, await contentOf(userId, board.id));
}

/** Takes a board off this device, with anything on it that was never sent. */
export async function removeFromDevice(userId: string, boardId: string): Promise<void> {
  const { queue, cache } = await open(userId);
  try {
    await forgetBoard(queue, cache, boardId);
  } finally {
    queue.close();
    cache.close();
  }
}

/** Deletes it online, and then here. Asked for, with what goes with it said first. */
export async function deleteBoard(userId: string, boardId: string): Promise<void> {
  try {
    await api.deleteBoard(userId, boardId);
  } catch (caught) {
    // Deleted already, elsewhere.
    if (failureOf(caught) !== "not_found") throw caught;
  }
  await removeFromDevice(userId, boardId);
}

/** The board as this device holds it, to save to a file. */
export async function copyOnDevice(userId: string, boardId: string): Promise<WorkspaceDocument> {
  const { queue, cache } = await open(userId);
  try {
    return fromYDoc(await deviceCopy(queue, cache, boardId));
  } finally {
    queue.close();
    cache.close();
  }
}

/** On signing out: copies of boards go, unless something here was never sent. */
export async function clearCopies(userId: string): Promise<void> {
  const names = namesFor(userId);
  if ((await waitingBoards(names)).size > 0) return;
  await Dexie.delete(names.cache);
}
