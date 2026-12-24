/**
 * The board already on this device, the one the app keeps without an account (src/persistence/autosave.ts). It is only
 * ever read here: a copy of it goes online when the teacher asks for that, and never otherwise, because on a shared
 * computer it may be a student's or a family's.
 */
import Dexie from "dexie";
import * as Y from "yjs";
import { validateDocument } from "../../../doc/validate";
import { fromYDoc, toYDoc } from "../../../doc/ydoc";
import { BOARD, MathCanvasDB } from "../../../persistence/autosave";
import { openUpdate } from "../../../persistence/bytes";

/** The local board as one update, or null if there is none with anything on it. Nothing is written. */
export async function localBoard(name = "mathcanvas"): Promise<Uint8Array | null> {
  if (!(await Dexie.exists(name))) return null;
  const db = new MathCanvasDB(name);
  try {
    let doc = new Y.Doc();
    const rows = await db.updates.where("board").equals(BOARD).sortBy("seq");
    for (const row of rows) {
      const bytes = openUpdate(row.bytes);
      try {
        if (bytes) Y.applyUpdate(doc, bytes);
      } catch {
        // The app sets this one aside when it next loads.
      }
    }
    if (rows.length === 0) {
      // As saved before the app kept changes one by one.
      const stored = await db.documents.get(BOARD);
      if (stored) doc = toYDoc(validateDocument(stored.doc));
    }
    return fromYDoc(doc).order.length > 0 ? Y.encodeStateAsUpdate(doc) : null;
  } catch (error) {
    console.warn("The board on this device could not be read.", error);
    return null;
  } finally {
    db.close();
  }
}

const told = (userId: string) => `mathcanvas-class-told-local:${userId}`;

/** Whether this teacher has been told about the board on this device. */
export const wasTold = (userId: string) => localStorage.getItem(told(userId)) !== null;
export const noteTold = (userId: string) => localStorage.setItem(told(userId), "1");
