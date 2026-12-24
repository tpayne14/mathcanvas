/**
 * What is kept on this device for online boards, for one person (docs/pm/phase3-handoff.md, step F3). Two databases:
 *
 * - the queue: changes not yet known to be on the server. It is the only thing that must never be lost, and for a
 *   student it stays when the device is cleared (src/persistence/studentDevice.ts);
 * - the cache: a copy of the boards, so they open without internet. It can be thrown away: everything in it is on the
 *   server or in the queue.
 *
 * So a board on this device is always the cache and then the queue. A change is put in the queue before the cache, and
 * leaves the queue only once it is in the cache and the server has said it keeps it.
 */
import Dexie, { type Table } from "dexie";
import * as Y from "yjs";
import { openUpdate, sealUpdate } from "../../../persistence/bytes";
import { newId } from "../../../doc/factories";

export interface Change {
  seq?: number;
  board: string;
  /** Made once and kept with the change, so that sending it again adds nothing. */
  id: string;
  bytes: Uint8Array;
  /** This device's clock when the change was made (students' work sends it). */
  deviceAt: number;
  /** It may have reached the server: its bytes and id never change again. */
  sent: boolean;
  /** The server called it bad: kept, and not sent. */
  bad?: boolean;
  /** A whole board sent to make up for a bad change; a bad one of these is not made up for again. */
  heal?: boolean;
}

export interface CachedRow {
  seq?: number;
  board: string;
  bytes: Uint8Array;
}

/** What is known about a board here. */
export interface CachedBoard {
  board: string;
  /** The server's last change number that is in the cache. */
  after: number;
}

export class QueueDb extends Dexie {
  changes!: Table<Change, number>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ changes: "++seq, board, id" });
  }
}

export interface ListedBoard {
  id: string;
  organizationId: string;
  name: string;
  version: number;
  used: number;
  createdAt: number;
  updatedAt: number;
}

export class CacheDb extends Dexie {
  rows!: Table<CachedRow, number>;
  boards!: Table<CachedBoard, string>;
  /** The list of boards as last heard from the server, for My boards without internet. */
  list!: Table<ListedBoard, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ rows: "++seq, board", boards: "board", list: "id" });
  }
}

/** The largest number of bytes joined into one request. A single change may be larger. */
export const BATCH_BYTES = 1024 * 1024;

export async function addChange(db: QueueDb, change: Omit<Change, "seq" | "sent">): Promise<void> {
  await db.changes.add({ ...change, bytes: sealUpdate(change.bytes), sent: false });
}

export const changesOf = (db: QueueDb, board: string): Promise<Change[]> =>
  db.changes.where("board").equals(board).sortBy("seq");

/**
 * The change to send next: the oldest one that isn't set aside. One never sent is first joined with those after it,
 * and marked sent, in one transaction, so two tabs can't join the same ones and a sent one is never changed.
 */
export async function nextToSend(db: QueueDb, board: string): Promise<Change | null> {
  return db.transaction("rw", db.changes, async () => {
    const waiting = (await changesOf(db, board)).filter((change) => !change.bad);
    const first = waiting[0];
    if (!first) return null;
    if (first.sent) return first;
    const joined = [first];
    let size = first.bytes.byteLength;
    for (const change of waiting.slice(1)) {
      if (change.sent || change.heal || first.heal || size + change.bytes.byteLength > BATCH_BYTES) break;
      joined.push(change);
      size += change.bytes.byteLength;
    }
    let next: Change = { ...first, sent: true };
    if (joined.length > 1) {
      const bytes = joined.map((change) => openUpdate(change.bytes));
      // One that isn't bytes any more is left to be sent (and refused) by itself.
      if (bytes.every((b) => b !== null)) {
        next = { ...next, id: newId(), bytes: sealUpdate(Y.mergeUpdates(bytes as Uint8Array[])) };
        await db.changes.bulkDelete(joined.slice(1).map((change) => change.seq!));
      }
    }
    await db.changes.put(next);
    return next;
  });
}

/** Takes a change out, only if it is still the one that was sent. */
export async function removeSent(db: QueueDb, sent: Change): Promise<void> {
  await db.transaction("rw", db.changes, async () => {
    const now = await db.changes.get(sent.seq!);
    if (now?.id === sent.id) await db.changes.delete(sent.seq!);
  });
}

export async function setAside(db: QueueDb, bad: Change): Promise<void> {
  await db.changes.where("id").equals(bad.id).modify({ bad: true });
}

/** A board's cached rows are joined into one past this many. */
export const COMPACT_AFTER = 100;

export async function addRow(db: CacheDb, board: string, bytes: Uint8Array): Promise<void> {
  await db.rows.add({ board, bytes: sealUpdate(bytes) });
}

/**
 * Replaces a board's rows with one holding their state (as src/persistence/autosave.ts does), in one transaction.
 * What waits for a change not seen yet is kept. Nothing is done if a row can't be read.
 */
export async function compact(db: CacheDb, board: string, after = COMPACT_AFTER): Promise<void> {
  if ((await db.rows.where("board").equals(board).count()) <= after) return;
  await db.transaction("rw", db.rows, async () => {
    const rows = await db.rows.where("board").equals(board).sortBy("seq");
    const scratch = new Y.Doc();
    try {
      for (const row of rows) {
        const bytes = openUpdate(row.bytes);
        if (!bytes) return;
        Y.applyUpdate(scratch, bytes);
      }
    } catch {
      return;
    }
    await db.rows.add({ board, bytes: sealUpdate(Y.encodeStateAsUpdate(scratch)) });
    await db.rows.bulkDelete(rows.map((row) => row.seq!));
  });
}

/** Applies saved bytes to a doc; false for ones that can't be read, which are left where they are. */
export function applySaved(doc: Y.Doc, stored: unknown, origin: unknown): boolean {
  const bytes = stored instanceof Uint8Array ? stored : openUpdate(stored);
  if (!bytes) return false;
  try {
    Y.decodeUpdate(bytes);
    Y.applyUpdate(doc, bytes, origin);
    return true;
  } catch (error) {
    console.warn("A saved change could not be read.", error);
    return false;
  }
}

/** A board as this device holds it: the cache, then the queue. */
export async function deviceCopy(queue: QueueDb, cache: CacheDb, board: string): Promise<Y.Doc> {
  const doc = new Y.Doc();
  for (const row of await cache.rows.where("board").equals(board).sortBy("seq")) applySaved(doc, row.bytes, null);
  for (const change of await changesOf(queue, board)) applySaved(doc, change.bytes, null);
  return doc;
}

/** Drops everything kept here about a board. Only for one that the person has deleted. */
export async function forgetBoard(queue: QueueDb, cache: CacheDb, board: string): Promise<void> {
  await queue.changes.where("board").equals(board).delete();
  await cache.transaction("rw", [cache.rows, cache.boards, cache.list], async () => {
    await cache.rows.where("board").equals(board).delete();
    await cache.boards.delete(board);
    await cache.list.delete(board);
  });
}
