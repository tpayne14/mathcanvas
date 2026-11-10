import Dexie, { type Table } from "dexie";
import { create } from "zustand";
import type { WorkspaceStore } from "../doc/store";
import type { WorkspaceDocument } from "../doc/types";
import { validateDocument } from "../doc/validate";

interface StoredDocument {
  id: string;
  doc: unknown;
  savedAt: number;
}

/** Everything lives in this browser's IndexedDB. Nothing is sent anywhere. */
export class MathCanvasDB extends Dexie {
  documents!: Table<StoredDocument, string>;

  constructor(name = "mathcanvas") {
    super(name);
    this.version(1).stores({ documents: "id" });
  }
}

const CURRENT = "current";

export type SaveStatus = "idle" | "saving" | "saved" | "unavailable";

export const useSaveStatus = create<{ status: SaveStatus; savedAt: number | null }>(() => ({
  status: "idle",
  savedAt: null,
}));

/**
 * IndexedDB writes are asynchronous and can be cut off when a tab closes, so
 * unsaved work is also written synchronously to localStorage as the page hides.
 * It's removed once IndexedDB has the same or newer work.
 */
const BACKUP_KEY = "mathcanvas-unsaved";

function writeBackup(doc: WorkspaceDocument) {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: Date.now(), doc }));
  } catch {
    // Storage full or blocked: IndexedDB is still trying.
  }
}

function readBackup(): StoredDocument | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: unknown; doc?: unknown };
    return typeof parsed.savedAt === "number" ? { id: CURRENT, savedAt: parsed.savedAt, doc: parsed.doc } : null;
  } catch {
    return null;
  }
}

function clearBackup() {
  try {
    localStorage.removeItem(BACKUP_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Returns the saved document, or null if there is none. A saved document that
 * no longer validates is moved aside (not deleted) so it can be recovered.
 */
export async function loadSavedDocument(db: MathCanvasDB): Promise<WorkspaceDocument | null> {
  const stored = await db.documents.get(CURRENT);
  const backup = readBackup();
  if (backup && (!stored || backup.savedAt > stored.savedAt)) {
    try {
      const doc = validateDocument(backup.doc);
      await db.documents.put({ id: CURRENT, doc, savedAt: backup.savedAt });
      clearBackup();
      return doc;
    } catch (error) {
      console.warn("Unsaved backup could not be read; using the last full save.", error);
    }
  }
  clearBackup();
  if (!stored) return null;
  try {
    return validateDocument(stored.doc);
  } catch (error) {
    await db.documents.put({ ...stored, id: `unreadable-${stored.savedAt}` });
    await db.documents.delete(CURRENT);
    console.warn("Saved document could not be read and was set aside.", error);
    return null;
  }
}

export async function saveDocument(db: MathCanvasDB, doc: WorkspaceDocument): Promise<void> {
  await db.documents.put({ id: CURRENT, doc, savedAt: Date.now() });
}

/**
 * Saves the document shortly after each change, and right away when the page
 * is hidden or closed. Returns a function that stops autosaving.
 */
export function startAutosave(store: WorkspaceStore, db: MathCanvasDB, delayMs = 400): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: WorkspaceDocument | null = null;

  const flush = async () => {
    clearTimeout(timer);
    timer = undefined;
    const doc = pending;
    pending = null;
    if (!doc) return;
    try {
      await saveDocument(db, doc);
      if (!pending) clearBackup();
      useSaveStatus.setState({ status: "saved", savedAt: Date.now() });
    } catch (error) {
      console.warn("Autosave failed.", error);
      useSaveStatus.setState({ status: "unavailable" });
    }
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.doc === prev.doc) return;
    pending = state.doc;
    useSaveStatus.setState({ status: "saving" });
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delayMs);
  });

  const saveNow = () => {
    if (pending) writeBackup(pending);
    void flush();
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") saveNow();
  };
  const onPageHide = saveNow;
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", onPageHide);

  return () => {
    unsubscribe();
    void flush();
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", onPageHide);
  };
}
