import { createStore, type StoreApi } from "zustand/vanilla";
import { applyCommand, type Command } from "./commands";
import { emptyDocument, type ObjectId, type WorkspaceDocument } from "./types";

export interface HistoryEntry {
  readonly command: Command;
  readonly inverse: Command;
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
  readonly command: Command["type"];
}

export interface WorkspaceState {
  readonly doc: WorkspaceDocument;
  readonly selection: readonly ObjectId[];
  readonly past: readonly HistoryEntry[];
  readonly future: readonly HistoryEntry[];
  readonly lastEvent: WorkspaceEvent | null;
  /** Recent commands, newest last. In memory only. */
  readonly log: readonly LogEntry[];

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
  /** Replaces the document without recording history (startup restore). */
  load(doc: WorkspaceDocument): void;
}

export type WorkspaceStore = StoreApi<WorkspaceState>;

export const HISTORY_LIMIT = 200;
export const LOG_LIMIT = 500;
/** How close together (ms) two edits with the same coalesce key must be to merge. */
export const COALESCE_MS = 1500;

function pruneSelection(selection: readonly ObjectId[], doc: WorkspaceDocument): readonly ObjectId[] {
  const kept = selection.filter((id) => doc.objects[id]);
  return kept.length === selection.length ? selection : kept;
}

function appendLog(log: readonly LogEntry[], entry: LogEntry): readonly LogEntry[] {
  const next = [...log, entry];
  return next.length > LOG_LIMIT ? next.slice(next.length - LOG_LIMIT) : next;
}

export function createWorkspaceStore(initial: WorkspaceDocument = emptyDocument()): WorkspaceStore {
  return createStore<WorkspaceState>()((set, get) => {
    let seq = 0;
    const event = (kind: WorkspaceEvent["kind"], label: string): WorkspaceEvent => ({ seq: ++seq, kind, label });

    return {
      doc: initial,
      selection: [],
      past: [],
      future: [],
      lastEvent: null,
      log: [],

      execute(command, label, options) {
        const state = get();
        const result = applyCommand(state.doc, command);
        if (!result.changed) return false;
        const now = Date.now();
        const last = state.past[state.past.length - 1];
        const merge =
          options?.coalesce !== undefined &&
          last?.coalesce === options.coalesce &&
          last.at !== undefined &&
          now - last.at < COALESCE_MS &&
          state.future.length === 0;
        // A merged entry keeps the first inverse (back to before the burst) and the
        // latest command, which is safe because coalesced edits set absolute values.
        const entry: HistoryEntry = merge
          ? { command, inverse: last.inverse, label, coalesce: options.coalesce, at: now }
          : { command, inverse: result.inverse, label, coalesce: options?.coalesce, at: now };
        const past = merge ? [...state.past.slice(0, -1), entry] : [...state.past, entry];
        const selection = options?.select ?? state.selection;
        set({
          doc: result.doc,
          past: past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past,
          future: [],
          selection: pruneSelection(selection, result.doc),
          lastEvent: event("do", label),
          log: appendLog(state.log, { at: Date.now(), kind: "do", label, command: command.type }),
        });
        return true;
      },

      undo() {
        const state = get();
        const entry = state.past[state.past.length - 1];
        if (!entry) return false;
        const result = applyCommand(state.doc, entry.inverse);
        set({
          doc: result.doc,
          past: state.past.slice(0, -1),
          future: [...state.future, entry],
          selection: pruneSelection(state.selection, result.doc),
          lastEvent: event("undo", entry.label),
          log: appendLog(state.log, { at: Date.now(), kind: "undo", label: entry.label, command: entry.inverse.type }),
        });
        return true;
      },

      discard(label) {
        const state = get();
        const entry = state.past[state.past.length - 1];
        if (!entry) return false;
        const result = applyCommand(state.doc, entry.inverse);
        set({
          doc: result.doc,
          past: state.past.slice(0, -1),
          // What could be redone came after it, so it can't be any more.
          future: [],
          selection: pruneSelection(state.selection, result.doc),
          lastEvent: event("do", label),
          log: appendLog(state.log, { at: Date.now(), kind: "do", label, command: entry.inverse.type }),
        });
        return true;
      },

      redo() {
        const state = get();
        const entry = state.future[state.future.length - 1];
        if (!entry) return false;
        const result = applyCommand(state.doc, entry.command);
        set({
          doc: result.doc,
          // The redo may produce a different inverse than the first run if
          // the document shifted, so keep the fresh one.
          past: [...state.past, { ...entry, inverse: result.inverse }],
          future: state.future.slice(0, -1),
          selection: pruneSelection(state.selection, result.doc),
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

      load(doc) {
        set({ doc, selection: [], past: [], future: [], lastEvent: event("load", "Loaded your saved work") });
      },
    };
  });
}
