/**
 * Changes waiting on boards that aren't open: sent whenever their owner is in the class area, so that nothing waits
 * until its board happens to be opened again. Also what is waiting, to warn about before signing out.
 */
import Dexie from "dexie";
import * as Y from "yjs";
import { QueueDb } from "../sync/db";
import { createSync, type Names, type SyncOptions } from "../sync/sync";
import type { Transport } from "../sync/transport";

/** Boards with changes not on the server, and how many changes each. */
export async function waitingBoards(names: Names): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!(await Dexie.exists(names.queue))) return counts;
  const queue = new QueueDb(names.queue);
  try {
    await queue.changes.each((change) => void counts.set(change.board, (counts.get(change.board) ?? 0) + 1));
  } finally {
    queue.close();
  }
  return counts;
}

/** Sends what waits for every board, one board after another. */
export async function sendWaiting(
  names: Names,
  transport: (board: string) => Transport,
  parts: Pick<SyncOptions, "backup" | "locks"> = {},
): Promise<void> {
  for (const board of (await waitingBoards(names)).keys()) {
    const sync = createSync({ ...parts, board, names, doc: new Y.Doc(), transport: transport(board), auto: false });
    try {
      await sync.send();
    } finally {
      await sync.close();
    }
  }
}
