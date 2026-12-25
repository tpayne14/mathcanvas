/**
 * The workspace store: the document, the selection and undo history
 * (docs/yjs-plan.md, section 3).
 *
 * The document lives in a Y.Doc. `execute` works out a command's result with
 * applyCommand (the one tested place for what a command does), then writes the
 * difference into the Y.Doc with writeDiff in one transaction with this
 * store's own origin, so one command is one Yjs update and one undo step.
 * Undo and redo go through a Y.UndoManager that tracks only that origin.
 *
 * The plain `doc` every view reads is rebuilt from the Y.Doc after each
 * transaction (this store's, or anyone else's), for the objects that changed
 * only, and every object read back is validated. Objects that didn't change,
 * and objects that read back equal to what was expected, keep their
 * references, so the canvas still skips them.
 */
import * as Y from "yjs";
import { announce } from "../a11y/announcer";
import { createStore, type StoreApi } from "zustand/vanilla";
import { applyCommand, graphLinkOf, type Command } from "./commands";
import { deepEqual } from "./equality";
import { currentPageId, stampAuthor } from "./pages";
import { keepsTeachersWork, teacherLockOf, TEACHERS_SAYS, type TeacherLock } from "./teacherLock";
import {
  DEFAULT_PAGE_ID,
  type DocObject,
  emptyDocument,
  type ObjectId,
  objectOf,
  pagesOf,
  withoutGraphLink,
  withPages,
  type WorkspaceDocument,
} from "./types";
import { DocumentFormatError } from "./validate";
import { writeDiff } from "./ydiff";
import {
  compareOrder,
  LOAD_ORIGIN,
  linksMapOf,
  objectEntries,
  objectsOf,
  pagesMapOf,
  readObject,
  readPages,
  toYDoc,
} from "./ydoc";
import { withValidLinks } from "./connections";

export interface HistoryEntry {
  /** The command (for a merged burst, the latest one). */
  readonly command: Command;
  /** Human-readable, e.g. "Moved Rectangle 1". Spoken after do, undo and redo. */
  readonly label: string;
  /** Entries with the same key made in quick succession merge into one undo step (e.g. a slider). */
  readonly coalesce?: string;
  readonly at?: number;
}

export interface WorkspaceEvent {
  /** Increments on every event so identical messages are still noticed. */
  readonly seq: number;
  readonly kind: "do" | "undo" | "redo" | "load";
  readonly label: string;
}

export interface LogEntry {
  readonly at: number;
  readonly kind: WorkspaceEvent["kind"];
  readonly label: string;
  /** The type of the command that was run (for an undo, of the command that takes it back). */
  readonly command: Command["type"];
}

export interface WorkspaceState {
  readonly doc: WorkspaceDocument;
  readonly selection: readonly ObjectId[];
  /**
   * The page being looked at (Track D). View state, not part of the document, so two people on one board can be on
   * different pages. It may name a page that's gone (another device deleted it): read it with `currentPageId`.
   */
  readonly page: ObjectId;
  /**
   * Whether the page's background is unlocked for editing (Track D, step D2): a teacher's view state, so it
   * is not in the document. Off: the background is drawn under everything and nothing reaches it.
   */
  readonly editBackground: boolean;
  /**
   * An assignment's board as a student has it (teacherLock.ts): what the teacher placed can't be changed. Null:
   * an ordinary board. View state, not part of the document.
   */
  readonly teacherLock: TeacherLock | null;
  /**
   * The board can't be changed from here at all (a student's work that is handed in and locked). View state: changes
   * arriving from the server still come in. Every way to change the board goes through `execute`, `undo`, `redo`
   * or `discard`, and each refuses while this is on (`load` is the app's startup restore and isn't used for this).
   */
  readonly readOnly: boolean;
  /** Undo steps, oldest first, in step with the UndoManager's undo stack. */
  readonly past: readonly HistoryEntry[];
  /** Redo steps, the next one to redo last, in step with its redo stack. */
  readonly future: readonly HistoryEntry[];
  readonly lastEvent: WorkspaceEvent | null;
  /** Recent commands, newest last. In memory only. */
  readonly log: readonly LogEntry[];
  /** The board's Y.Doc, which `doc` is read from. The same one for the store's whole life. */
  readonly ydoc: Y.Doc;

  /** Applies a command and records it for undo. Returns false if it changed nothing. */
  execute(command: Command, label: string, options?: { select?: readonly ObjectId[]; coalesce?: string }): boolean;
  undo(): boolean;
  redo(): boolean;
  /**
   * Takes back the last change and forgets it, so it can't be redone, said as
   * `label`: for something added and given up on straight away (an empty
   * geometry closed unused), so nothing about it is left in the history.
   */
  discard(label: string): boolean;
  select(ids: readonly ObjectId[]): void;
  /** Looks at another page of the board (nothing selected there). False if the board has no such page. */
  setPage(id: ObjectId): boolean;
  /** Unlocks (true) or locks (false) the background for editing. Nothing is selected afterwards. */
  setEditBackground(on: boolean): void;
  /**
   * Turns the student's locks on or off. The history is cleared, so undo can't reach what came before them, and the
   * background is locked again.
   */
  setTeacherLock(on: boolean): void;
  /** Turns the whole-board lock on or off (`readOnly`). */
  setReadOnly(on: boolean): void;
  /** Replaces the document without recording history (startup restore). */
  load(doc: WorkspaceDocument): void;
  /**
   * Takes saved Yjs state into the store's own Y.Doc with `origin` (startup
   * restore from storage), so later updates refer to the same Yjs items. Not
   * recorded as a step; clears the history, and says so if the board isn't empty.
   */
  restore(update: Uint8Array, origin: unknown): void;
}

export type WorkspaceStore = StoreApi<WorkspaceState>;

export const HISTORY_LIMIT = 200;
export const LOG_LIMIT = 500;
/** How close together (ms) two edits with the same coalesce key must be to merge. */
export const COALESCE_MS = 1500;

/** Keys of a stack item's `meta`. */
const ENTRY = "entry";
/** The document before the step: what undoing it should give back, so its objects keep their references. */
const BEFORE = "before";
/** The document after the step: what redoing it should give back. */
const AFTER = "after";

/**
 * The origin of a repair after undo or redo (see `repair` in the store): not a
 * step of its own, so the UndoManager doesn't record it.
 */
export const REPAIR_ORIGIN = Symbol("mathcanvas repair");
/** The type of the command that takes the step back, for the log. */
const UNDO_TYPE = "undoType";

function pruneSelection(selection: readonly ObjectId[], doc: WorkspaceDocument): readonly ObjectId[] {
  const kept = selection.filter((id) => objectOf(doc, id));
  return kept.length === selection.length ? selection : kept;
}

function appendLog(log: readonly LogEntry[], entry: LogEntry): readonly LogEntry[] {
  const next = [...log, entry];
  return next.length > LOG_LIMIT ? next.slice(next.length - LOG_LIMIT) : next;
}

/** `objects[id]`, only if it's the record's own entry (so "constructor" is only ever an id). */
function own(objects: Readonly<Record<ObjectId, DocObject>>, id: ObjectId): DocObject | undefined {
  return Object.hasOwn(objects, id) ? objects[id] : undefined;
}

function sameIds(a: readonly ObjectId[], b: readonly ObjectId[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Whether every object of `a` is the same reference in `b`, and nothing else is in `b`. */
function sameObjects(a: Readonly<Record<ObjectId, DocObject>>, b: Readonly<Record<ObjectId, DocObject>>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((id) => own(b, id) === a[id]);
}

type StackItem = NonNullable<ReturnType<Y.UndoManager["undo"]>>;

/** What one undo step remembers. */
interface StepMeta {
  entry: HistoryEntry;
  before: WorkspaceDocument;
  after: WorkspaceDocument;
  undoType: Command["type"];
}

export interface WorkspaceStoreOptions {
  /** The Y.Doc's client id, for tests that replay a merge from a seed (Yjs picks one at random otherwise). */
  clientID?: number;
}

export function createWorkspaceStore(
  initial: WorkspaceDocument = emptyDocument(),
  options: WorkspaceStoreOptions = {},
): WorkspaceStore {
  const ydoc = new Y.Doc();
  if (options.clientID !== undefined) ydoc.clientID = options.clientID;
  const objects = objectsOf(ydoc);
  const pagesMap = pagesMapOf(ydoc);
  const linksMap = linksMapOf(ydoc);
  /** This store's own changes: the only ones its UndoManager records. */
  const localOrigin = { store: "local" };
  // captureTimeout is never reached: steps merge only when execute doesn't call stopCapturing.
  const undoManager = new Y.UndoManager([objects, pagesMap, linksMap], {
    trackedOrigins: new Set([localOrigin]),
    captureTimeout: Number.POSITIVE_INFINITY,
  });

  /** Each object as read from the Y.Doc and validated, before frames are resolved, with its `z`. */
  const read = new Map<ObjectId, { obj: DocObject; z: string | null }>();
  /** Ids whose Y.Map changed (or appeared or went) since the plain document was last rebuilt. */
  const dirty = new Set<ObjectId>();
  let orderDirty = false;
  /** Whether the pages' Y.Map changed since the plain document was last rebuilt. */
  let pagesDirty = false;
  /** Whether the links' Y.Map changed since the plain document was last rebuilt. */
  let linksDirty = false;
  /** True while the store itself is changing the Y.Doc: it rebuilds `doc` when it's done, in the same `set`. */
  let busy = false;
  /** The step execute is writing: put on the stack item the UndoManager adds or updates. */
  let pending: StepMeta | null = null;

  objects.observeDeep((events) => {
    for (const event of events) {
      if (!(event instanceof Y.YMapEvent)) continue;
      if (event.target === objects) {
        for (const id of event.keysChanged) dirty.add(id);
        orderDirty = true;
      } else {
        const id = event.path[0];
        if (typeof id !== "string") continue;
        dirty.add(id);
        if (event.keysChanged.has("z")) orderDirty = true;
      }
    }
    showOthers();
  });
  pagesMap.observeDeep(() => {
    pagesDirty = true;
    showOthers();
  });
  linksMap.observeDeep(() => {
    linksDirty = true;
    showOthers();
  });

  /** Someone else's change (later: storage, other people): show it now. */
  function showOthers() {
    if (busy) return;
    const state = store.getState();
    const doc = rebuild(state.doc);
    if (doc !== state.doc) store.setState({ doc, selection: pruneSelection(state.selection, doc) });
  }

  undoManager.on("stack-item-added", ({ stackItem }) => {
    // Undo and redo move a step from one stack to the other: it keeps what it remembers.
    const moved = undoManager.currStackItem;
    if (moved) {
      for (const [key, value] of moved.meta) stackItem.meta.set(key, value);
    } else if (pending) {
      stackItem.meta.set(ENTRY, pending.entry);
      stackItem.meta.set(BEFORE, pending.before);
      stackItem.meta.set(AFTER, pending.after);
      stackItem.meta.set(UNDO_TYPE, pending.undoType);
      pending = null;
    }
  });
  undoManager.on("stack-item-updated", ({ stackItem }) => {
    // A coalesced edit merged into the last step: it keeps the step's `before`, with the latest command and label.
    if (!pending) return;
    stackItem.meta.set(ENTRY, pending.entry);
    stackItem.meta.set(AFTER, pending.after);
    pending = null;
  });

  /**
   * The plain document after the Y.Doc changed: only the objects that changed
   * (and those in a frame that changed) are read again. Each is validated; one
   * that fails is left out. An object that reads back equal to the one in
   * `expected` (or else in `previous`) keeps that reference, and so does the
   * whole document when nothing in it differs.
   */
  function rebuild(previous: WorkspaceDocument, expected?: WorkspaceDocument): WorkspaceDocument {
    const base = rebuildObjects(previous, expected);
    const { links: held, ...bare } = base;
    // The links are the Y.Doc's, never a saved copy's (`expected` may be from before a link arrived): none stored,
    // none shown; the same objects as now and no change to the links' Y.Map, the links as they are; otherwise
    // read again, since they hold only while both of their ends are there.
    let links: WorkspaceDocument["links"];
    if (!linksDirty && linksMap.size === 0) links = undefined;
    else if (!linksDirty && base.objects === previous.objects) links = previous.links;
    else links = withValidLinks(bare, linksMap.values()).links;
    linksDirty = false;
    if (expected && deepEqual(expected.links, links)) links = expected.links;
    else if (deepEqual(previous.links, links)) links = previous.links;
    if (links === held) return base;
    return links ? { ...bare, links } : (bare as WorkspaceDocument);
  }

  function rebuildObjects(previous: WorkspaceDocument, expected?: WorkspaceDocument): WorkspaceDocument {
    if (dirty.size === 0 && !orderDirty && !pagesDirty) return previous;
    let framesChanged = false;
    let graphsChanged = false;
    for (const id of dirty) {
      const had = read.get(id);
      if (had?.obj.type === "frame") framesChanged = true;
      if (had?.obj.type === "graph") graphsChanged = true;
      const value = objects.get(id);
      read.delete(id);
      if (value !== undefined) {
        try {
          const entry = readObject(value, id);
          read.set(id, entry);
          if (entry.obj.type === "frame") framesChanged = true;
          if (entry.obj.type === "graph") graphsChanged = true;
        } catch (error) {
          if (!(error instanceof DocumentFormatError)) throw error;
          console.warn(`An object on the board couldn't be read and was left out (${id}).`, error);
        }
      }
      // An object that stopped (or started) reading as valid leaves (or joins) the order, though no `z` changed.
      if ((had === undefined) !== !read.has(id)) orderDirty = true;
    }
    // A frame that came or went changes whether what names it is in it.
    const affected = new Set(dirty);
    if (framesChanged) {
      for (const [id, { obj }] of read) if (obj.frameId !== undefined && dirty.has(obj.frameId)) affected.add(id);
    }
    // A graph that came or went changes whether the tables and equations linked to it are.
    if (graphsChanged) {
      for (const [id, { obj }] of read) {
        const graph = graphLinkOf(obj);
        if (graph !== undefined && dirty.has(graph)) affected.add(id);
      }
    }
    dirty.clear();

    // A Map, then Object.fromEntries, so ids like "__proto__" are only ever ids.
    const next = new Map(Object.entries(previous.objects));
    for (const id of affected) {
      const entry = read.get(id);
      if (!entry) {
        next.delete(id);
        continue;
      }
      let obj = entry.obj;
      if (obj.frameId !== undefined && read.get(obj.frameId)?.obj.type !== "frame") {
        const { frameId: _missing, ...rest } = obj;
        obj = rest as DocObject;
      }
      const link = graphLinkOf(obj);
      if (link !== undefined && read.get(link)?.obj.type !== "graph") {
        obj = withoutGraphLink(obj);
      }
      const hoped = expected && own(expected.objects, id);
      const was = own(previous.objects, id);
      if (hoped && (hoped === obj || deepEqual(hoped, obj))) obj = hoped;
      else if (was && deepEqual(was, obj)) obj = was;
      next.set(id, obj);
    }

    let order = previous.order;
    if (orderDirty) {
      const sorted = [...read].map(([id, { z }]) => ({ id, z })).sort(compareOrder);
      const ids = sorted.map(({ id }) => id);
      if (expected && sameIds(ids, expected.order)) order = expected.order;
      else if (!sameIds(ids, previous.order)) order = ids;
      orderDirty = false;
    }

    let pages = previous.pages;
    if (pagesDirty) {
      const stored = withPages(previous, readPages(pagesMap)).pages;
      if (!deepEqual(stored, pages)) pages = stored;
      pagesDirty = false;
    }
    if (expected && deepEqual(expected.pages, pages)) pages = expected.pages;

    const objectsRecord = Object.fromEntries(next) as Record<ObjectId, DocObject>;
    if (
      expected &&
      order === expected.order &&
      pages === expected.pages &&
      sameObjects(objectsRecord, expected.objects)
    )
      return expected;
    if (order === previous.order && pages === previous.pages && sameObjects(objectsRecord, previous.objects))
      return previous;
    return { schemaVersion: 1, objects: objectsRecord, order, ...(pages ? { pages } : {}) };
  }

  /** Runs `change` on the Y.Doc, then rebuilds the document once, sharing references with `expected`. */
  function changing(change: () => void, expected?: WorkspaceDocument): WorkspaceDocument {
    busy = true;
    try {
      change();
    } finally {
      busy = false;
    }
    return rebuild(store.getState().doc, expected);
  }

  /**
   * Undoes (or redoes) the latest step that still changes something, and
   * returns it. A step whose every change someone else has since overwritten
   * or deleted has nothing left to do: it's dropped. Y.UndoManager does that
   * itself, but would carry on into the next step in the same call without
   * saying which it undid; one step at a time, the store knows which it was.
   */
  function popStep(kind: "undo" | "redo"): StackItem | null {
    const key = kind === "undo" ? "undoStack" : "redoStack";
    while (undoManager[key].length > 0) {
      const all = undoManager[key];
      const item = all.at(-1)!;
      undoManager[key] = [item];
      let done: StackItem | null;
      busy = true;
      try {
        done = kind === "undo" ? undoManager.undo() : undoManager.redo();
      } finally {
        busy = false;
        undoManager[key] = [...all.slice(0, -1), ...undoManager[key]];
      }
      if (done) return item;
    }
    return null;
  }

  /**
   * After an undo or redo: an object it brought back whose Y.Map doesn't read
   * as valid gets its missing fields back from `snapshot` (the document the
   * step was undone or redone to). That happens when someone else changed the
   * object while it was deleted here: their change went into the deleted
   * Y.Map, and Y.UndoManager won't bring back a field another person changed
   * after it, so the field comes back missing. Only missing keys are written,
   * so nothing anyone else changed is overwritten.
   */
  function repair(snapshot: WorkspaceDocument | undefined) {
    if (!snapshot) return;
    const fixes: [Y.Map<unknown>, DocObject][] = [];
    for (const id of dirty) {
      const value = objects.get(id);
      const wanted = own(snapshot.objects, id);
      if (!(value instanceof Y.Map) || !wanted) continue;
      try {
        readObject(value, id);
      } catch (error) {
        if (!(error instanceof DocumentFormatError)) throw error;
        fixes.push([value as Y.Map<unknown>, wanted]);
      }
    }
    if (fixes.length === 0) return;
    busy = true;
    try {
      ydoc.transact(() => {
        for (const [ymap, wanted] of fixes)
          for (const [key, value] of objectEntries(wanted)) if (!ymap.has(key)) ymap.set(key, value);
      }, REPAIR_ORIGIN);
    } finally {
      busy = false;
    }
  }

  const history = () => ({
    past: undoManager.undoStack.map((item) => item.meta.get(ENTRY) as HistoryEntry),
    future: undoManager.redoStack.map((item) => item.meta.get(ENTRY) as HistoryEntry),
  });

  /** Drops the oldest undo steps past the cap, letting Yjs forget what they kept. */
  function capHistory() {
    const extra = undoManager.undoStack.length - HISTORY_LIMIT;
    if (extra <= 0) return;
    const kept = undoManager.undoStack.slice(extra);
    const redo = undoManager.redoStack;
    // UndoManager.clear is the public way to release a stack item's deleted content for garbage collection.
    undoManager.undoStack = undoManager.undoStack.slice(0, extra);
    undoManager.redoStack = [];
    undoManager.clear(true, false);
    undoManager.undoStack = kept;
    undoManager.redoStack = redo;
  }

  const store = createStore<WorkspaceState>()((set, get) => {
    let seq = 0;
    const event = (kind: WorkspaceEvent["kind"], label: string): WorkspaceEvent => ({ seq: ++seq, kind, label });

    /**
     * Takes back the last step that still changes something through the
     * UndoManager; returns its entry and the new document. Null if none did
     * (steps with nothing left to undo are dropped all the same).
     */
    function takeBack(): { entry: HistoryEntry; undoType: Command["type"]; doc: WorkspaceDocument } | null {
      const item = popStep("undo");
      if (!item) return null;
      const entry = item.meta.get(ENTRY) as HistoryEntry;
      const undoType = (item.meta.get(UNDO_TYPE) as Command["type"] | undefined) ?? entry.command.type;
      const before = item.meta.get(BEFORE) as WorkspaceDocument | undefined;
      repair(before);
      const doc = rebuild(get().doc, before);
      return { entry, undoType, doc };
    }

    /** After an undo or redo that found nothing left to do: the dropped steps leave the history. */
    function nothingLeft(): false {
      const state = get();
      const { past, future } = history();
      if (past.length !== state.past.length || future.length !== state.future.length) set({ past, future });
      return false;
    }

    return {
      doc: initial,
      selection: [],
      page: DEFAULT_PAGE_ID,
      editBackground: false,
      teacherLock: null,
      readOnly: false,
      past: [],
      future: [],
      lastEvent: null,
      log: [],
      ydoc,

      execute(command, label, options) {
        const state = get();
        if (state.readOnly) return false;
        // A student's additions are the student's, whatever the app's mode.
        if (state.teacherLock) command = stampAuthor(command, true);
        const result = applyCommand(state.doc, command);
        if (!result.changed) return false;
        if (state.teacherLock && !keepsTeachersWork(state.doc, result.doc, state.teacherLock)) {
          announce(TEACHERS_SAYS);
          return false;
        }
        const now = Date.now();
        const last = state.past[state.past.length - 1];
        const merge =
          options?.coalesce !== undefined &&
          last?.coalesce === options.coalesce &&
          last.at !== undefined &&
          now - last.at < COALESCE_MS &&
          state.future.length === 0;
        // Without this the UndoManager adds the change to the last step: what coalescing wants, and only that.
        if (!merge) undoManager.stopCapturing();
        pending = {
          entry: { command, label, coalesce: options?.coalesce, at: now },
          before: state.doc,
          after: result.doc,
          undoType: result.inverse.type,
        };
        const doc = changing(() => writeDiff(ydoc, state.doc, result.doc, localOrigin), result.doc);
        // Nothing reached the Y.Doc (a change that stores the same): no step.
        const recorded = pending === null;
        pending = null;
        if (!recorded) {
          if (doc !== state.doc) set({ doc, selection: pruneSelection(state.selection, doc) });
          return false;
        }
        capHistory();
        const selection = options?.select ?? state.selection;
        set({
          doc,
          ...history(),
          selection: pruneSelection(selection, doc),
          lastEvent: event("do", label),
          log: appendLog(state.log, { at: Date.now(), kind: "do", label, command: command.type }),
        });
        return true;
      },

      undo() {
        const state = get();
        if (state.readOnly) return false;
        const undone = takeBack();
        if (!undone) return nothingLeft();
        const { entry, undoType, doc } = undone;
        set({
          doc,
          ...history(),
          selection: pruneSelection(state.selection, doc),
          lastEvent: event("undo", entry.label),
          log: appendLog(state.log, { at: Date.now(), kind: "undo", label: entry.label, command: undoType }),
        });
        return true;
      },

      discard(label) {
        const state = get();
        if (state.readOnly) return false;
        const undone = takeBack();
        if (!undone) return nothingLeft();
        // What could be redone came after it, so it can't be any more.
        undoManager.clear(false, true);
        const { undoType, doc } = undone;
        set({
          doc,
          ...history(),
          selection: pruneSelection(state.selection, doc),
          lastEvent: event("do", label),
          log: appendLog(state.log, { at: Date.now(), kind: "do", label, command: undoType }),
        });
        return true;
      },

      redo() {
        const state = get();
        if (state.readOnly) return false;
        const item = popStep("redo");
        if (!item) return nothingLeft();
        const entry = item.meta.get(ENTRY) as HistoryEntry;
        const after = item.meta.get(AFTER) as WorkspaceDocument | undefined;
        repair(after);
        const doc = rebuild(state.doc, after);
        set({
          doc,
          ...history(),
          selection: pruneSelection(state.selection, doc),
          lastEvent: event("redo", entry.label),
          log: appendLog(state.log, { at: Date.now(), kind: "redo", label: entry.label, command: entry.command.type }),
        });
        return true;
      },

      select(ids) {
        const next = pruneSelection(ids, get().doc);
        const current = get().selection;
        if (next.length === current.length && next.every((id, i) => id === current[i])) return;
        set({ selection: [...next] });
      },

      setPage(id) {
        const state = get();
        if (!pagesOf(state.doc).some((p) => p.id === id)) return false;
        if (id === currentPageId(state.doc, state.page)) return true;
        set({ page: id, selection: [] });
        return true;
      },

      setEditBackground(on) {
        if (get().editBackground === on) return;
        if (on && get().teacherLock) return announce(TEACHERS_SAYS);
        set({ editBackground: on, selection: [] });
      },

      setTeacherLock(on) {
        if (on === Boolean(get().teacherLock)) return;
        undoManager.clear();
        set({
          teacherLock: on ? teacherLockOf(get().doc) : null,
          editBackground: false,
          selection: [],
          ...history(),
        });
      },

      setReadOnly(on) {
        if (on === get().readOnly) return;
        set({ readOnly: on, selection: [] });
      },

      load(doc) {
        const state = get();
        // Written with its own origin, which the UndoManager doesn't record.
        const loaded = changing(() => writeDiff(ydoc, state.doc, doc, LOAD_ORIGIN), doc);
        undoManager.clear();
        set({
          doc: loaded,
          selection: [],
          ...history(),
          lastEvent: event("load", "Loaded your saved work"),
        });
      },

      restore(update, origin) {
        const state = get();
        const doc = changing(() => Y.applyUpdate(ydoc, update, origin));
        undoManager.clear();
        set({
          doc,
          selection: pruneSelection(state.selection, doc),
          ...history(),
          lastEvent: doc.order.length > 0 ? event("load", "Loaded your saved work") : state.lastEvent,
        });
      },
    };
  });

  // The starting document, written with the load origin, so it isn't a step to undo.
  busy = true;
  try {
    toYDoc(initial, ydoc);
  } finally {
    busy = false;
  }
  const start = rebuild(emptyDocument(), initial);
  store.setState({ doc: start.order.length === 0 && initial.order.length === 0 ? initial : start });
  return store;
}
