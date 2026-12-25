/**
 * An assignment's board and its questions, made to agree: which boxes have no question and which questions no box, the
 * order they are saved in, where a new box goes, and the changes that move, renumber and clear marks.
 */
import { readingOrder } from "../../../canvas/svg/readingOrder";
import { boundsOfObjects } from "../../../canvas/svg/drawing";
import { objectOf, pageOf, pagesOf, type DocObject, type ObjectId, type WorkspaceDocument } from "../../../doc/types";
import type { ObjectChange } from "../../../doc/actions";
import { boardQuestions } from "../questions/saving";
import type { Content } from "./content";

export type Box = Extract<DocObject, { type: "question" }>;

/** The question boxes, page by page, each page in reading order. */
export function boxes(doc: WorkspaceDocument): Box[] {
  return pagesOf(doc).flatMap((page) => {
    const order = doc.order.filter((id) => pageOf(doc, objectOf(doc, id)!) === page.id);
    const objects = Object.fromEntries(order.map((id) => [id, objectOf(doc, id)!]));
    return readingOrder({ ...doc, objects, order }).flatMap((id) => {
      const obj = objects[id]!;
      return obj.type === "question" ? [obj] : [];
    });
  });
}

export interface Audit {
  /** Boxes whose question isn't part of the assignment (not here yet, or deleted). */
  empty: Box[];
  /** Questions with no box on the board. */
  unplaced: string[];
}

export function audit(doc: WorkspaceDocument, content: Content): Audit {
  const all = boxes(doc);
  const placed = new Set(all.map((box) => box.questionId));
  return {
    empty: all.filter((box) => !Object.hasOwn(content.items, box.questionId)),
    unplaced: content.order.filter((id) => Object.hasOwn(content.items, id) && !placed.has(id)),
  };
}

/** The order to save them in: as they read on the board, then those with no box. */
export function savingOrder(doc: WorkspaceDocument, content: Content): string[] {
  const onBoard = boardQuestions(doc).filter((id) => Object.hasOwn(content.items, id));
  return [...onBoard, ...content.order.filter((id) => Object.hasOwn(content.items, id) && !onBoard.includes(id))];
}

const GAP = 24;
const LEFT = 80;

/** Below everything on the page, so a box laid out by the app covers nothing. */
export function freeSpot(doc: WorkspaceDocument, page: ObjectId): { x: number; y: number } {
  const here = doc.order.map((id) => objectOf(doc, id)!).filter((obj) => pageOf(doc, obj) === page);
  const bounds = boundsOfObjects(here);
  return { x: LEFT, y: bounds ? bounds.maxY + GAP : LEFT };
}

/**
 * Two questions change places, names and all: each box stays where it is (and on its page) and shows the other one.
 */
export function swap(a: Box, b: Box): ObjectChange[] {
  return [
    { kind: "update", id: a.id, patch: { questionId: b.questionId, label: b.label } },
    { kind: "update", id: b.id, patch: { questionId: a.questionId, label: a.label } },
  ] as ObjectChange[];
}

/** "Question 1", "Question 2"… as the boxes read. */
export function renumbered(doc: WorkspaceDocument): ObjectChange[] {
  return boxes(doc).flatMap((box, i) =>
    box.label === `Question ${i + 1}`
      ? []
      : [{ kind: "update", id: box.id, patch: { label: `Question ${i + 1}` } } as ObjectChange],
  );
}

/** Nothing on a teacher's assignment board is a student's: marks left from a copy are taken off. */
export function withoutStudentMarks(doc: WorkspaceDocument): ObjectChange[] {
  return doc.order.flatMap((id) =>
    objectOf(doc, id)!.byStudent ? [{ kind: "update", id, patch: { byStudent: null } } as unknown as ObjectChange] : [],
  );
}
