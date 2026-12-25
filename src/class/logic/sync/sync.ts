/**
 * One board kept on this device and on the server (step F3; students' work uses it too, with another address). It
 * works on a Y.Doc and knows nothing of what is in it, and nothing of the page: whoever opens it says when the page is
 * hidden, shown or back online.
 *
 * A change goes into the queue on this device first; only then is it called kept. It is sent in order, each with its
 * id, and leaves the queue only once the server says it keeps it. Changes from elsewhere are fetched and applied to
 * the same doc.
 */
import * as Y from "yjs";
import type { Usage } from "../../../../shared/boards";
import { newId } from "../../../doc/factories";
import { fromBase64, toBase64 } from "../../../persistence/bytes";
import {
  addChange,
  addRow,
  applySaved,
  CacheDb,
  changesOf,
  compact,
  nextToSend,
  QueueDb,
  removeSent,
  setAside,
  type Change,
} from "./db";
import type { Problem, Sent, Transport } from "./transport";

/** The origins of what comes into the doc from storage or the server: none of it is a change to send. */
export const FROM_DEVICE = Symbol("mathcanvas online, device");
export const FROM_SERVER = Symbol("mathcanvas online, server");

export interface Status {
  /** "failed": the newest changes couldn't be written on this device. */
  device: "saving" | "saved" | "failed";
  /** "checking": not heard from the server yet. "waiting": changes still to send. */
  server: "checking" | "synced" | "waiting" | Problem;
  /** Changes on this device that the server doesn't have. */
  unsent: number;
  /** Of those, ones the server called bad: kept here, not sent. */
  bad: number;
  usage?: Usage;
}

export interface Names {
  queue: string;
  cache: string;
}

/** Just what is used of `localStorage`. */
export type Backup = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** Just what is used of the Web Locks API (the server's tests run this without the page's types). */
export interface Locks {
  request(name: string, options: { ifAvailable: boolean }, run: (lock: unknown) => Promise<void>): Promise<unknown>;
}

export interface SyncOptions {
  board: string;
  names: Names;
  doc: Y.Doc;
  transport: Transport;
  /** For what isn't written yet when the page closes. */
  backup?: Backup | null;
  /** One tab sends at a time where there are Web Locks; without them both may, which is safe. */
  locks?: Locks | null;
  /** False in tests, which call `send` and `pull` themselves. */
  auto?: boolean;
  /** How long after a change to send it, so that changes close together go as one (ms). */
  settle?: number;
}

export interface Sync {
  /** The device's copy is in the doc. False: there was none, so the board isn't here until it is fetched. */
  readonly ready: Promise<boolean>;
  status(): Status;
  subscribe(listener: () => void): () => void;
  /** Waits for every change so far to be written here. False if one couldn't be. */
  kept(): Promise<boolean>;
  /** Sends what is waiting, one batch after another, until there is none or something is wrong. */
  send(): Promise<void>;
  /** Fetches what was changed elsewhere. */
  pull(): Promise<void>;
  /** Reads what another tab wrote. */
  refresh(): Promise<void>;
  /** Back online, back on the tab, or asked to try again. */
  wake(): void;
  /**
   * Work sent back is no longer locked: the caller says so (it reads that from the server's view of the work), and
   * what waited is sent. Nothing happens unless the queue stopped on "locked".
   */
  unlock(): Promise<void>;
  /** The page may be closing: what isn't written yet is put where it will be found. */
  backup(): void;
  close(): Promise<void>;
}

/** The waits after a failure that may pass (ms), and for one that needs someone to do something. */
export const RETRY_FIRST = 1000;
export const RETRY_MOST = 60_000;
export const RETRY_STOPPED = 30_000;

interface Waiting {
  id: string;
  bytes: Uint8Array;
  deviceAt: number;
}

const backupPrefix = (names: Names, board: string) => `${names.queue}:backup:${board}:`;

/** What a closed tab left in storage, put into the queue. An id already there is the same change. */
async function takeBackups(queue: QueueDb, names: Names, board: string, storage: Backup): Promise<void> {
  const prefix = backupPrefix(names, board);
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  for (const key of keys) {
    try {
      const saved = JSON.parse(storage.getItem(key) ?? "[]") as { id: string; update: string; deviceAt: number }[];
      for (const { id, update, deviceAt } of saved) {
        if (!(await queue.changes.where("id").equals(id).count()))
          await addChange(queue, { board, id, deviceAt, bytes: fromBase64(update) });
      }
      storage.removeItem(key);
    } catch (error) {
      console.warn("Changes left by a closed page could not be read.", error);
    }
  }
}

export function createSync(options: SyncOptions): Sync {
  const { board, names, doc, transport, backup = null, locks = null, auto = true, settle = 1000 } = options;
  const queue = new QueueDb(names.queue);
  const cache = new CacheDb(names.cache);
  const backupKey = `${backupPrefix(names, board)}${newId()}`;
  /** What the doc held before anything: later changes build on it, so it goes with the first of them. */
  let base: Uint8Array | null = Y.encodeStateAsUpdate(doc);
  /** Changes not written on this device yet. */
  let waiting: Waiting[] = [];
  let writing: Promise<void> = Promise.resolve();
  let sending: Promise<void> = Promise.resolve();
  let pulling: Promise<void> = Promise.resolve();
  let closed = false;
  let failedToWrite = false;
  let problem: Problem | null = null;
  let heard = false;
  let unsent = 0;
  let bad = 0;
  let usage: Usage | undefined;
  let lastRow = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = RETRY_FIRST;
  const listeners = new Set<() => void>();

  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(`${names.queue}:${board}`);
  const tell = () => {
    try {
      channel?.postMessage("changed");
    } catch {
      // Closed meanwhile: the other tab reads when it next looks.
    }
  };

  let now: Status = { device: "saved", server: "checking", unsent: 0, bad: 0 };
  function emit() {
    const next: Status = {
      device: failedToWrite ? "failed" : waiting.length ? "saving" : "saved",
      // Only an empty queue, and an answer heard, is "synced".
      server: problem ?? (unsent - bad > 0 || waiting.length ? "waiting" : heard ? "synced" : "checking"),
      unsent: unsent + waiting.length,
      bad,
      usage,
    };
    if (JSON.stringify(next) === JSON.stringify(now)) return;
    now = next;
    listeners.forEach((listener) => listener());
  }

  async function recount() {
    const all = await changesOf(queue, board);
    unsent = all.length;
    bad = all.filter((change) => change.bad).length;
  }

  function later(after: number) {
    if (!auto || closed) return;
    clearTimeout(retry);
    retry = setTimeout(() => {
      retry = undefined;
      void write().then(() => send());
    }, after);
  }

  /** Writes what is waiting, as one change, to the queue and then to the cache. */
  function write(): Promise<void> {
    writing = writing.then(async () => {
      if (!waiting.length) return;
      // A copy: edits made while this is written are added to `waiting`, and are the next write's.
      const taken = [...waiting];
      const change = {
        board,
        id: taken[0]!.id,
        deviceAt: taken.at(-1)!.deviceAt,
        bytes: taken.length === 1 ? taken[0]!.bytes : Y.mergeUpdates(taken.map((w) => w.bytes)),
      };
      try {
        await addChange(queue, change);
      } catch (error) {
        console.warn("A change could not be written on this device.", error);
        failedToWrite = true;
        emit();
        return;
      }
      failedToWrite = false;
      waiting = waiting.slice(taken.length);
      try {
        if (!waiting.length) backup?.removeItem(backupKey);
        await addRow(cache, board, change.bytes);
      } catch (error) {
        // The queue has it, and the cache is made up for when it is sent.
        console.warn("A change could not be copied on this device.", error);
      }
      await recount();
      tell();
      emit();
    });
    return writing;
  }

  const onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === FROM_DEVICE || origin === FROM_SERVER) return;
    const bytes = base ? Y.mergeUpdates([base, update]) : update;
    base = null;
    waiting.push({ id: newId(), bytes, deviceAt: Date.now() });
    emit();
    void write().then(() => {
      // A wait already running (a failure) is kept to.
      if (!retry) later(settle);
    });
  };
  doc.on("update", onUpdate);

  /** Takes in the rows the cache has that the doc hasn't seen (another tab's). */
  async function readRows() {
    const rows = await cache.rows.where("seq").above(lastRow).toArray();
    for (const row of rows) {
      lastRow = Math.max(lastRow, row.seq!);
      if (row.board === board) applySaved(doc, row.bytes, FROM_DEVICE);
    }
  }

  const ready = (async () => {
    let here = false;
    try {
      if (backup) await takeBackups(queue, names, board, backup);
      await readRows();
      for (const change of await changesOf(queue, board)) applySaved(doc, change.bytes, FROM_DEVICE);
      await recount();
      here = Boolean(
        unsent || (await cache.boards.get(board)) || (await cache.rows.where("board").equals(board).count()),
      );
    } catch (error) {
      console.warn("The board on this device could not be read.", error);
      failedToWrite = true;
    }
    emit();
    return here;
  })();

  async function sent(change: Change, outcome: Sent) {
    if (outcome.kind === "kept") {
      // In the cache before it leaves the queue, so it can be read here without the server.
      await addRow(cache, board, change.bytes);
      await removeSent(queue, change);
      usage = outcome.usage ?? usage;
    } else if (outcome.kind === "bad") {
      await setAside(queue, change);
      // What came after may build on it: the whole board, as it is here, makes up for it (once).
      if (!change.heal)
        await addChange(queue, {
          board,
          id: newId(),
          deviceAt: Date.now(),
          bytes: Y.encodeStateAsUpdate(doc),
          heal: true,
        });
    }
  }

  /** Sends batches until the queue is empty or an answer says to stop. */
  async function drain() {
    while (!closed && problem !== "gone" && problem !== "locked") {
      let change = await nextToSend(queue, board);
      // A device that can't write still sends what it has in hand.
      const inHand = !change && failedToWrite && waiting.length > 0;
      if (inHand) {
        const all = waiting.map((w) => w.bytes);
        change = { board, id: newId(), bytes: Y.mergeUpdates(all), deviceAt: Date.now(), sent: true };
      }
      if (!change) break;
      const bytes = change.bytes instanceof Uint8Array ? change.bytes : new Uint8Array(change.bytes);
      const outcome = await transport.send({ id: change.id, bytes, deviceAt: change.deviceAt });
      if (outcome.kind === "kept" || outcome.kind === "bad") {
        problem = null;
        heard = true;
        delay = RETRY_FIRST;
        if (inHand) break;
        await sent(change, outcome);
        await recount();
        tell();
        emit();
        continue;
      }
      problem = outcome.kind;
      if (outcome.kind === "offline" || outcome.kind === "server") {
        later(delay);
        delay = Math.min(delay * 2, RETRY_MOST);
      } else if (outcome.kind === "signed_out" || outcome.kind === "full") later(RETRY_STOPPED);
      break;
    }
    await recount();
    await compact(cache, board);
    emit();
  }

  /**
   * What the server refuses as "locked" stays in the queue, whole and in order, and sending stops there: nothing is
   * dropped or set aside (setAside is for changes the server called bad, which no later try can mend). The server
   * keeps what was made before the lock, and a change refused was made after it, which only a teacher sending the
   * work back can allow; `unlock` then sends it. Until then it is on this device, and counted as unsent.
   */
  function unlock(): Promise<void> {
    if (problem !== "locked") return Promise.resolve();
    problem = null;
    clearTimeout(retry);
    retry = undefined;
    delay = RETRY_FIRST;
    emit();
    return send();
  }

  function send(): Promise<void> {
    sending = sending.then(async () => {
      await ready;
      await writing;
      if (closed) return;
      try {
        if (locks) {
          await locks.request(`${names.queue}:${board}`, { ifAvailable: true }, async (lock) => {
            if (lock) await drain();
            // Another tab is sending: look again shortly.
            else {
              await recount();
              emit();
              if (unsent - bad > 0) later(settle);
            }
          });
        } else await drain();
      } catch (error) {
        console.warn("Changes could not be sent.", error);
        later(delay);
        delay = Math.min(delay * 2, RETRY_MOST);
      }
    });
    return sending;
  }

  function pull(): Promise<void> {
    pulling = pulling.then(async () => {
      await ready;
      try {
        let after = (await cache.boards.get(board))?.after ?? 0;
        for (let more = true; more && !closed;) {
          const answer = await transport.pull(after);
          if (answer.kind !== "updates") {
            // Not over one that stops sending: that one says more.
            if (!problem || problem === "offline" || problem === "server") problem = answer.kind;
            break;
          }
          heard = true;
          if (problem === "offline" || problem === "server" || problem === "signed_out" || problem === "gone")
            problem = null;
          const { updates, latest } = answer.updates;
          // Heard from, so the board is here from now on, even one with nothing on it yet.
          await cache.boards.put({ board, after });
          for (const update of updates) {
            // Written here before the cursor moves past it.
            if (applySaved(doc, update.data, FROM_SERVER)) await addRow(cache, board, update.data);
            after = update.seq;
            await cache.boards.put({ board, after });
          }
          more = answer.updates.more && updates.length > 0 && after < latest;
        }
        await compact(cache, board);
      } catch (error) {
        console.warn("Changes from elsewhere could not be taken in.", error);
      }
      emit();
    });
    return pulling;
  }

  function refresh(): Promise<void> {
    pulling = pulling.then(async () => {
      await ready;
      try {
        await readRows();
        await recount();
      } catch (error) {
        console.warn("Changes from another tab could not be read.", error);
      }
      emit();
    });
    return pulling;
  }
  if (channel) channel.onmessage = () => void refresh();

  return {
    ready,
    status: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async kept() {
      await ready;
      await write();
      return waiting.length === 0;
    },
    send,
    pull,
    refresh,
    wake() {
      clearTimeout(retry);
      retry = undefined;
      delay = RETRY_FIRST;
      // Fetched first: what says a board is gone, or back, comes with the answer.
      void write()
        .then(() => pull())
        .then(() => send());
    },
    unlock,
    backup() {
      if (!waiting.length) return;
      try {
        backup?.setItem(
          backupKey,
          JSON.stringify(waiting.map((w) => ({ id: w.id, deviceAt: w.deviceAt, update: toBase64(w.bytes) }))),
        );
      } catch {
        // Full or blocked: the write to the database is still going.
      }
    },
    async close() {
      closed = true;
      clearTimeout(retry);
      doc.off("update", onUpdate);
      listeners.clear();
      channel?.close();
      await ready;
      await write();
      await Promise.allSettled([sending, pulling]);
      queue.close();
      cache.close();
    },
  };
}
