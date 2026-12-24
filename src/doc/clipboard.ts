import { newId } from "./factories";
import { questionSlot } from "./questionSlot";
import { isLineKind, objectOf, type DocObject, type ObjectId, type WorkspaceDocument } from "./types";
import { validateObject } from "./validate";

/**
 * Copy, cut and paste on MathCanvas's own board (the board-only part of 1.8, the owner's decision of
 * 28 November 2026). What's copied goes on the clipboard as text: JSON naming this format and holding the
 * objects, as the board file holds them. What's pasted comes from anywhere (another tab, another app, a
 * person), so every object goes through validateObject, as a loaded board does, and anything that isn't a
 * valid object is left out.
 */

/** The `type` of what the board puts on the clipboard. */
export const BOARD_CLIPBOARD = "mathcanvas/clipboard";

/** How far a pasted copy is put from where it was copied from, in canvas units, so it doesn't hide it. */
export const PASTE_OFFSET = 24;

/**
 * What a copy takes: the selection, with what's inside the frames in it, or the whole board when nothing
 * is selected. In stacking order, bottom first.
 */
export function copiedObjects(doc: WorkspaceDocument, selection: readonly ObjectId[]): DocObject[] {
  const chosen = new Set(selection.filter((id) => objectOf(doc, id)));
  if (chosen.size === 0) return doc.order.map((id) => objectOf(doc, id)!).filter(Boolean);
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    if (obj?.frameId !== undefined && chosen.has(obj.frameId)) chosen.add(id);
  }
  return doc.order.filter((id) => chosen.has(id)).map((id) => objectOf(doc, id)!);
}

/** The clipboard text for these objects. */
export function clipboardText(objects: readonly DocObject[]): string {
  return JSON.stringify({ type: BOARD_CLIPBOARD, objects });
}

/** The objects in clipboard text from the board, each checked; empty for any other text. */
export function readClipboard(text: string): DocObject[] {
  if (!text.includes(BOARD_CLIPBOARD)) return [];
  let data: { type?: unknown; objects?: unknown };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return [];
  }
  if (data?.type !== BOARD_CLIPBOARD || !Array.isArray(data.objects)) return [];
  const objects: DocObject[] = [];
  for (const value of data.objects as unknown[]) {
    const id = (value as { id?: unknown } | null)?.id;
    if (typeof id !== "string") continue;
    try {
      objects.push(validateObject(value, id));
    } catch {
      // Not a valid object: left out.
    }
  }
  return objects;
}

/**
 * A question box's copy gets content of its own, from whoever fills the boxes. With nobody to ask (the free app) the
 * box is copied as it is; a source that says no (a student's copy, a question it doesn't have) leaves the box out.
 */
function withOwnQuestions(objects: readonly DocObject[]): DocObject[] {
  const slot = questionSlot();
  if (!slot) return [...objects];
  return objects.flatMap<DocObject>((o) => {
    if (o.type !== "question") return [o];
    const questionId = slot.copy(o.questionId);
    return questionId === null ? [] : [{ ...o, questionId, label: "" }];
  });
}

/**
 * Copies of `objects` to paste: each with a new id, moved by `offset`, still in the frames and joined to the
 * objects pasted with it (a frame or join to something not pasted is dropped).
 */
export function pasteCopies(
  objects: readonly DocObject[],
  offset: number = PASTE_OFFSET,
  makeId: () => ObjectId = newId,
): DocObject[] {
  const kept = withOwnQuestions(objects);
  const ids = new Map(kept.map((o) => [o.id, makeId()]));
  return kept.map((o) => {
    const copy: Record<string, unknown> = {
      ...o,
      id: ids.get(o.id)!,
      position: { x: o.position.x + offset, y: o.position.y + offset },
    };
    delete copy.frameId;
    // A pasted copy goes on the page being looked at (the store gives it that as it is added).
    delete copy.page;
    delete copy.byStudent;
    if (o.frameId !== undefined && ids.has(o.frameId)) copy.frameId = ids.get(o.frameId);
    if (o.type === "shape" && isLineKind(o.kind)) {
      delete copy.from;
      delete copy.to;
      if (o.from !== undefined && ids.has(o.from)) copy.from = ids.get(o.from);
      if (o.to !== undefined && ids.has(o.to)) copy.to = ids.get(o.to);
    }
    // A pasted table or equation stays linked only to a graph pasted with it.
    delete copy.graphLink;
    if (
      (o.type === "table" || o.type === "equation" || o.type === "system") &&
      o.graphLink !== undefined &&
      ids.has(o.graphLink)
    )
      copy.graphLink = ids.get(o.graphLink);
    return copy as unknown as DocObject;
  });
}
