/**
 * Saving the board on this device (docs/yjs-plan.md, section 4).
 *
 * The board's Y.Doc is saved as Yjs updates, appended to the Dexie table
 * `updates`: autosave collects the store's updates for 400 ms, merges them and
 * adds one row. Loading applies every row to a scratch Y.Doc first, inside
 * `try`; a row that can't be read is set aside (moved to `setAside`), the rest
 * load, and the result is validated before the store takes it in. When the page
 * is hidden or closed, what isn't in IndexedDB yet is also written synchronously
 * to localStorage, since IndexedDB can be cut off.
 *
 * Several tabs on one board each append their own rows. When a tab's row has
 * landed it tells the others on a BroadcastChannel, and they read the new rows,
 * so changes reach every open tab and all of them converge. Everything stays in
 * this browser: nothing is sent anywhere.
 *
 * After each load, and when a board passes 100 rows, its rows are compacted:
 * replaced, in one transaction, by one row with their state (`compactBoard`).
 */
import Dexie, { type Table } from "dexie";
import * as Y from "yjs";
import { create } from "zustand";
import type { WorkspaceStore } from "../doc/store";
import type { WorkspaceDocument } from "../doc/types";
import { DocumentFormatError, validateDocument } from "../doc/validate";
import { fromYDoc, metaOf, toYDoc } from "../doc/ydoc";
import { fromBase64, openUpdate, sealUpdate, toBase64 } from "./bytes";

/** A whole document as version 1 saved it (one row, `current`). Read only to move it into `updates`. */
interface StoredDocument {
  id: string;
  doc: unknown;
  savedAt: number;
}

/** One saved Yjs update. `seq` orders a board's rows; `bytes` go through sealUpdate and openUpdate. */
export interface UpdateRow {
  seq?: number;
  board: string;
  bytes: Uint8Array;
  savedAt: number;
}

/** A row that couldn't be read, kept (not deleted) so it can be recovered. */
export interface SetAsideRow {
  id?: number;
  board: string;
  /** The row's `seq` in `updates`. */
  seq: number | undefined;
  bytes: unknown;
  savedAt: unknown;
  reason: string;
  setAsideAt: number;
}

/** Everything lives in this browser's IndexedDB. Nothing is sent anywhere. */
export class MathCanvasDB extends Dexie {
  documents!: Table<StoredDocument, string>;
  updates!: Table<UpdateRow, number>;
  setAside!: Table<SetAsideRow, number>;

  constructor(name = "mathcanvas") {
    super(name);
    this.version(1).stores({ documents: "id" });
    // Adding tables keeps `documents`, so a version 1 board is still there to move over.
    this.version(2).stores({ documents: "id", updates: "++seq, board", setAside: "++id, board" });
  }
}

/** The one board the app has for now. Rows carry it so several boards can share the tables later. */
export const BOARD = "current";

/** The origin of changes read from storage (this tab's rows, or another tab's): never saved again. */
export const STORAGE_ORIGIN = Symbol("mathcanvas storage");

export type SaveStatus = "idle" | "saving" | "saved" | "unavailable";

export const useSaveStatus = create<{ status: SaveStatus; savedAt: number | null }>(() => ({
  status: "idle",
  savedAt: null,
}));

// --- The page-close backup ---------------------------------------------------

/** Version 1's backup: a whole document as JSON. Read once, when its board moves over. */
const LEGACY_BACKUP_KEY = "mathcanvas-unsaved";
/** Each tab's backup: its unsaved Yjs updates, merged, as base64. One key per tab, so tabs don't overwrite each other's. */
const BACKUP_PREFIX = "mathcanvas-unsaved-updates:";

function backupPrefix(db: MathCanvasDB, board: string): string {
  return `${BACKUP_PREFIX}${db.name}:${board}:`;
}

function writeBackup(key: string, update: Uint8Array) {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), update: toBase64(sealUpdate(update)) }));
  } catch {
    // Storage full or blocked: IndexedDB is still trying.
  }
}

/** Every tab's backup for the board (a closed tab's, or one still open), with null for one that can't be read. */
function readBackups(prefix: string): { key: string; update: Uint8Array | null }[] {
  const found: { key: string; update: Uint8Array | null }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      let update: Uint8Array | null = null;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) ?? "") as { update?: unknown };
        if (typeof parsed.update === "string") update = openUpdate(fromBase64(parsed.update));
      } catch {
        // Not JSON or not base64: reported as unreadable below.
      }
      found.push({ key, update });
    }
  } catch {
    // localStorage blocked: there's no backup.
  }
  return found;
}

function removeKey(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}

// --- Loading -------------------------------------------------------------------

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Applies each update to `doc` in turn. One that isn't Yjs bytes, or that
 * throws, is skipped and its reason recorded. An update that throws part way
 * may have half-applied, so the doc is then rebuilt from what came before it.
 */
function applyEach(doc: Y.Doc, updates: readonly (Uint8Array | null)[]): { doc: Y.Doc; failed: Map<number, string> } {
  const failed = new Map<number, string>();
  const applied = [Y.encodeStateAsUpdate(doc)];
  updates.forEach((update, i) => {
    if (!update) {
      failed.set(i, "not saved bytes");
      return;
    }
    try {
      // Reads every struct without touching the doc: most bad bytes stop here.
      Y.decodeUpdate(update);
      Y.applyUpdate(doc, update, STORAGE_ORIGIN);
      applied.push(update);
    } catch (error) {
      failed.set(i, message(error));
      doc = new Y.Doc();
      for (const good of applied) Y.applyUpdate(doc, good, STORAGE_ORIGIN);
    }
  });
  return { doc, failed };
}

/**
 * Version 1's save (`documents.current` and its JSON backup): the newer of the
 * two, validated. A saved document that doesn't validate is moved aside to
 * `unreadable-<savedAt>`, as version 1 did. Null if there's nothing to load.
 */
async function readVersion1(db: MathCanvasDB): Promise<{ doc: WorkspaceDocument; stored?: StoredDocument } | null> {
  const stored = await db.documents.get(BOARD);
  let backup: { savedAt: number; doc: unknown } | null = null;
  try {
    const raw = localStorage.getItem(LEGACY_BACKUP_KEY);
    const parsed = raw ? (JSON.parse(raw) as { savedAt?: unknown; doc?: unknown }) : null;
    if (parsed && typeof parsed.savedAt === "number") backup = { savedAt: parsed.savedAt, doc: parsed.doc };
  } catch {
    // An unreadable backup is ignored, as before.
  }
  if (backup && (!stored || backup.savedAt > stored.savedAt)) {
    try {
      return { doc: validateDocument(backup.doc), stored };
    } catch (error) {
      console.warn("Unsaved backup could not be read; using the last full save.", error);
    }
  }
  if (!stored) return null;
  try {
    return { doc: validateDocument(stored.doc), stored };
  } catch (error) {
    await db.transaction("rw", db.documents, async () => {
      await db.documents.put({ ...stored, id: `unreadable-${stored.savedAt}` });
      await db.documents.delete(BOARD);
    });
    console.warn("Saved document could not be read and was set aside.", error);
    return null;
  }
}

export interface LoadResult {
  /**
   * The highest `seq` this load read: autosave reads every row after it. Not
   * the catch-up row's own `seq`, since another tab may have added a row
   * between the read and that write, and it must still be read in.
   */
  readonly lastSeq: number;
  /** Rows that couldn't be read and were moved to `setAside`. */
  readonly setAside: number;
  /** Objects that didn't read as valid and were left out of the board (their rows are kept). */
  readonly leftOut: number;
  /** Whether version 1's saved board (or its backup) was moved into `updates`. */
  readonly moved: boolean;
  /** How many rows the compaction after loading replaced with one (0 if it didn't run). */
  readonly compacted: number;
}

/**
 * Loads the saved board into the store's own Y.Doc. Every row, then every
 * tab's page-close backup, is applied to a scratch Y.Doc; rows that can't be
 * read are set aside, and backups that can't be read are dropped. The result is
 * validated: if it isn't a version 1 board at all, every row is set aside and
 * the board starts empty, as version 1 did. Objects that fail validation are
 * left out of the board, with a warning, but their rows stay: later rows build
 * on earlier ones, and the object comes back once a valid value is written.
 *
 * If the board has no rows yet, version 1's save is read instead and moved over.
 * Last, what the store has that the rows don't (the backups, version 1's board,
 * and the `meta` the store wrote when it was made, which later updates build
 * on) is added as one row, and only then are the backups removed.
 */
export async function loadSavedBoard(store: WorkspaceStore, db: MathCanvasDB, board = BOARD): Promise<LoadResult> {
  const rows = await db.updates.where("board").equals(board).sortBy("seq");
  const read = applyEach(
    new Y.Doc(),
    rows.map((row) => openUpdate(row.bytes)),
  );
  let scratch = read.doc;
  const bad = [...read.failed].map(([i, reason]) => ({ row: rows[i]!, reason }));
  let good = rows.filter((_, i) => !read.failed.has(i));

  if (good.length > 0) {
    try {
      fromYDoc(scratch);
    } catch (error) {
      if (!(error instanceof DocumentFormatError)) throw error;
      for (const row of good) bad.push({ row, reason: error.message });
      good = [];
      scratch = new Y.Doc();
    }
  }
  /** What the rows already hold: everything past it goes into the catch-up row. */
  const storedVector = Y.encodeStateVector(scratch);

  let version1: Awaited<ReturnType<typeof readVersion1>> = null;
  if (rows.length === 0) {
    version1 = await readVersion1(db);
    if (version1) toYDoc(version1.doc, scratch);
  }

  const backups = readBackups(backupPrefix(db, board));
  if (backups.length > 0) {
    const before = Y.encodeStateAsUpdate(scratch);
    const withBackups = applyEach(
      scratch,
      backups.map((b) => b.update),
    );
    for (const reason of withBackups.failed.values())
      console.warn(`Unsaved changes could not be read and were dropped (${reason}).`);
    scratch = withBackups.doc;
    try {
      fromYDoc(scratch);
    } catch (error) {
      if (!(error instanceof DocumentFormatError)) throw error;
      console.warn("Unsaved changes could not be read and were dropped.", error);
      scratch = new Y.Doc();
      Y.applyUpdate(scratch, before, STORAGE_ORIGIN);
    }
  }

  let leftOut = 0;
  if (good.length > 0 || version1 || backups.length > 0) {
    try {
      fromYDoc(scratch, (id, error) => {
        leftOut++;
        console.warn(`An object on the saved board couldn't be read and was left out (${id}).`, error);
      });
      store.getState().restore(Y.encodeStateAsUpdate(scratch), STORAGE_ORIGIN);
    } catch (error) {
      // Only an empty scratch doc (nothing readable) gets here: there's nothing to restore.
      if (!(error instanceof DocumentFormatError)) throw error;
    }
  }

  const catchUp = Y.encodeStateAsUpdate(store.getState().ydoc, storedVector);
  const now = Date.now();
  const lastSeq = rows.reduce((max, row) => Math.max(max, row.seq ?? 0), 0);
  await db.transaction("rw", [db.updates, db.setAside, db.documents], async () => {
    for (const { row, reason } of bad) {
      await db.setAside.add({
        board,
        seq: row.seq,
        bytes: row.bytes,
        savedAt: row.savedAt,
        reason,
        setAsideAt: now,
      });
      if (row.seq !== undefined) await db.updates.delete(row.seq);
    }
    await db.updates.add({ board, bytes: sealUpdate(catchUp), savedAt: now });
    // Version 1's row is kept, under another id, so it isn't read again.
    const old = version1?.stored;
    if (old) {
      await db.documents.put({ ...old, id: `moved-${old.savedAt}` });
      await db.documents.delete(BOARD);
    }
  });
  for (const { key } of backups) removeKey(key);
  if (rows.length === 0) removeKey(LEGACY_BACKUP_KEY);
  if (bad.length > 0) console.warn(`${bad.length} saved change(s) could not be read and were set aside.`);
  let compacted = 0;
  try {
    compacted = (await compactBoard(db, board))?.replaced ?? 0;
  } catch (error) {
    // The rows are as they were: the next load tries again.
    console.warn("Could not compact the saved board.", error);
  }
  return { lastSeq, setAside: bad.length, leftOut, moved: version1 !== null, compacted };
}

// --- Compacting ----------------------------------------------------------------

/** A board with more rows than this is compacted after the next save. */
export const COMPACT_AFTER = 100;

export interface CompactResult {
  /** How many rows were replaced. */
  readonly replaced: number;
  /** The new row's `seq`: higher than every row it replaced. */
  readonly seq: number;
}

/**
 * Replaces every row of a board with one row holding their state, in one
 * read-write transaction, so no other tab can add or delete a row in between
 * (IndexedDB runs read-write transactions on one table one at a time).
 *
 * The rows are applied to a scratch Y.Doc (`gc` on, as by default), and the new
 * row is its `Y.encodeStateAsUpdate`: every item every row made, with the
 * content of deleted ones dropped (an old picture's data), but their ids kept,
 * so updates from tabs still open that build on them still apply. The new row
 * is added (a new, higher `seq`) before the old ones are deleted, so a tab
 * reading rows after the last `seq` it saw always finds either the old rows or
 * the new one, never neither. Applying it again in a tab that already has it
 * changes nothing.
 *
 * Nothing is compacted (null) if the board has fewer than two rows, or if any
 * row can't be read or the rows aren't a board this app reads: those are left
 * for the next load to set aside.
 */
export async function compactBoard(db: MathCanvasDB, board = BOARD): Promise<CompactResult | null> {
  return db.transaction("rw", db.updates, async () => {
    const rows = await db.updates.where("board").equals(board).sortBy("seq");
    if (rows.length < 2) return null;
    const scratch = new Y.Doc();
    try {
      for (const row of rows) {
        const bytes = openUpdate(row.bytes);
        if (!bytes) return null;
        Y.decodeUpdate(bytes);
        Y.applyUpdate(scratch, bytes, STORAGE_ORIGIN);
      }
    } catch {
      return null;
    }
    // Not a version 1 board: loading sets these rows aside. (An object that
    // doesn't read as valid is kept as it is: loading leaves it out.)
    if (metaOf(scratch).get("schemaVersion") !== 1) return null;
    const seq = await db.updates.add({
      board,
      bytes: sealUpdate(Y.encodeStateAsUpdate(scratch)),
      savedAt: Date.now(),
    });
    await db.updates.bulkDelete(rows.map((row) => row.seq!));
    return { replaced: rows.length, seq };
  });
}

// --- Saving ----------------------------------------------------------------------

export interface AutosaveOptions {
  /** How long after a change to save (ms). */
  readonly delayMs?: number;
  readonly board?: string;
  /** Rows up to this `seq` are already in the store (from loadSavedBoard). */
  readonly after?: number;
  /** Compact the board after a save once it has more rows than this. */
  readonly compactAfter?: number;
}

/** Tells other tabs (and other stores in this one) that a board has new rows. */
function channelName(db: MathCanvasDB) {
  return `mathcanvas-updates:${db.name}`;
}

/**
 * Saves the store's changes shortly after each one, and right away when the
 * page is hidden or closed, and reads in the rows other tabs add. Returns a
 * function that stops it, saving what's waiting (resolved once that's written).
 */
export function startAutosave(
  store: WorkspaceStore,
  db: MathCanvasDB,
  options: AutosaveOptions = {},
): () => Promise<void> {
  const { delayMs = 400, board = BOARD, compactAfter = COMPACT_AFTER } = options;
  const ydoc = store.getState().ydoc;
  const backupKey = `${backupPrefix(db, board)}${Math.random().toString(36).slice(2)}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Updates since the last save started. */
  let pending: Uint8Array[] = [];
  /** Merged updates being written, not in IndexedDB yet. */
  const writing = new Set<Uint8Array>();
  /** Rows read or written: other tabs' rows after this are read in. */
  let lastSeq = options.after ?? 0;
  const own = new Set<number>();
  let stopped = false;

  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(channelName(db));

  /**
   * Writes what's pending as one row, then compacts the board if it has passed
   * `compactAfter` rows. Saves run one after another, so rows keep their order.
   */
  let saving: Promise<void> = Promise.resolve();
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    saving = saving.then(write).then(compactIfLong);
    return saving;
  };
  /** Whether a row was written since the last look at the board's length. */
  let wrote = false;
  const compactIfLong = async () => {
    if (!wrote) return;
    wrote = false;
    try {
      if ((await db.updates.where("board").equals(board).count()) > compactAfter) await compactBoard(db, board);
    } catch (error) {
      console.warn("Could not compact the saved board.", error);
    }
  };
  const write = async () => {
    if (pending.length === 0) return;
    const merged = pending.length === 1 ? pending[0]! : Y.mergeUpdates(pending);
    pending = [];
    writing.add(merged);
    try {
      const seq = await db.updates.add({ board, bytes: sealUpdate(merged), savedAt: Date.now() });
      own.add(seq);
      wrote = true;
      writing.delete(merged);
      if (writing.size === 0 && pending.length === 0) removeKey(backupKey);
      try {
        channel?.postMessage({ board, seq });
      } catch {
        // Closed while stopping: other tabs read the row when they next look.
      }
      useSaveStatus.setState({ status: "saved", savedAt: Date.now() });
    } catch (error) {
      // Kept for the next save, and for the backup meanwhile.
      writing.delete(merged);
      pending.unshift(merged);
      console.warn("Autosave failed.", error);
      useSaveStatus.setState({ status: "unavailable" });
    }
  };

  const onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === STORAGE_ORIGIN) return;
    pending.push(update);
    useSaveStatus.setState({ status: "saving" });
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delayMs);
  };
  ydoc.on("update", onUpdate);

  /** Reads in rows added since `lastSeq` by other tabs, one read at a time. */
  let reading: Promise<void> = Promise.resolve();
  const pull = () => {
    reading = reading
      .then(async () => {
        if (stopped) return;
        const rows = await db.updates.where("seq").above(lastSeq).toArray();
        for (const row of rows) {
          if (row.seq !== undefined) lastSeq = Math.max(lastSeq, row.seq);
          if (row.board !== board || (row.seq !== undefined && own.has(row.seq))) continue;
          const bytes = openUpdate(row.bytes);
          try {
            if (!bytes) throw new Error("not saved bytes");
            Y.decodeUpdate(bytes);
            Y.applyUpdate(ydoc, bytes, STORAGE_ORIGIN);
          } catch (error) {
            // Set aside on the next load.
            console.warn("Changes from another tab could not be read.", error);
          }
        }
      })
      .catch((error: unknown) => console.warn("Could not read changes from another tab.", error));
    return reading;
  };
  if (channel) {
    channel.onmessage = (event: MessageEvent<{ board?: unknown }>) => {
      if (event.data?.board === board) void pull();
    };
  }
  // Rows another tab added while this one was loading.
  void pull();

  const saveNow = () => {
    const unsaved = [...writing, ...pending];
    if (unsaved.length > 0) writeBackup(backupKey, unsaved.length === 1 ? unsaved[0]! : Y.mergeUpdates(unsaved));
    void flush();
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") saveNow();
    else void pull();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", saveNow);

  return async () => {
    stopped = true;
    ydoc.off("update", onUpdate);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", saveNow);
    await flush();
    await reading;
    channel?.close();
  };
}
