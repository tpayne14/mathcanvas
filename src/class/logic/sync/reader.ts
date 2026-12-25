/**
 * A board's layer that is looked at and never written (a student's work under a teacher's marks, the marks over the
 * student's work): fetched into memory, nothing kept on the device and nothing ever sent.
 */
import * as Y from "yjs";
import { fromYDoc } from "../../../doc/ydoc";
import type { WorkspaceDocument } from "../../../doc/types";
import type { Transport } from "./transport";

export interface Reader {
  /** Fetches what changed. False: it couldn't be fetched, and what was read before stays. */
  pull(): Promise<boolean>;
  /** What the layer holds now; null when it holds nothing. The same object until something changes. */
  doc(): WorkspaceDocument | null;
}

export interface ReaderOptions {
  /**
   * The server answers a change with the whole layer anew, not with what was added (a student reading marks: rebuilt
   * without anything erased). Each answer then replaces what was read.
   */
  whole?: boolean;
}

export function createReader(transport: Pick<Transport, "pull">, { whole = false }: ReaderOptions = {}): Reader {
  let ydoc = new Y.Doc();
  let after = 0;
  let read: WorkspaceDocument | null = null;
  let pulling: Promise<boolean> = Promise.resolve(true);

  async function fetch(): Promise<boolean> {
    let changed = false;
    for (let more = true; more;) {
      const answer = await transport.pull(after);
      if (answer.kind !== "updates") break;
      const { updates, latest } = answer.updates;
      // Nothing there (or not to be seen): what was read is gone.
      if (latest === 0 && after > 0) {
        ydoc = new Y.Doc();
        after = 0;
        read = null;
        return true;
      }
      if (updates.length) {
        if (whole) ydoc = new Y.Doc();
        for (const update of updates) Y.applyUpdate(ydoc, update.data);
        after = updates.at(-1)!.seq;
        changed = true;
      }
      more = answer.updates.more && updates.length > 0 && after < latest;
      if (!more) {
        if (changed) read = readDoc(ydoc);
        return true;
      }
    }
    if (changed) read = readDoc(ydoc);
    return false;
  }

  return {
    pull() {
      pulling = pulling.then(() =>
        fetch().catch((error: unknown) => {
          console.warn("A board could not be read.", error);
          return false;
        }),
      );
      return pulling;
    },
    doc: () => read,
  };
}

function readDoc(ydoc: Y.Doc): WorkspaceDocument | null {
  try {
    const doc = fromYDoc(ydoc);
    return doc.order.length || doc.pages ? doc : null;
  } catch {
    // Nothing written yet (no format version), or a format this app can't read.
    return null;
  }
}
