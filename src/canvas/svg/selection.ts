import type { Bounds } from "../../doc/geometry";
import type { ObjectId, WorkspaceDocument } from "../../doc/types";
import { drawnBounds } from "./drawing";

/**
 * Selecting with the pointer on the new board (docs/canvas-plan.md, section 3, step 8): the pure parts.
 */

/** The box between two points, whichever way it was dragged. */
export function boxBetween(a: { x: number; y: number }, b: { x: number; y: number }): Bounds {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

/** Whether `inner` lies wholly inside `outer` (touching the edge counts). */
export function contains(outer: Bounds, inner: Bounds): boolean {
  return inner.minX >= outer.minX && inner.minY >= outer.minY && inner.maxX <= outer.maxX && inner.maxY <= outer.maxY;
}

/**
 * The objects a selection box picks, in canvas units: those drawn wholly inside it (rotation included), as
 * Excalidraw's box picks them, bottom first.
 */
export function objectsInBox(doc: WorkspaceDocument, box: Bounds): ObjectId[] {
  return doc.order.filter((id) => {
    const obj = doc.objects[id];
    return obj ? contains(box, drawnBounds(obj)) : false;
  });
}

/**
 * The selection after a click on an object: Shift adds it or takes it out; a plain click on an object
 * already in the selection keeps the selection (so a drag can move it all, step 9) until the pointer
 * comes up without moving, when `released` makes it the only one.
 */
export function clickSelection(
  selection: readonly ObjectId[],
  id: ObjectId,
  shift: boolean,
  released = false,
): readonly ObjectId[] {
  if (shift) return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
  if (released || !selection.includes(id)) return [id];
  return selection;
}

/** Adds the objects a Shift + drag selection box picked to the selection, keeping its order and leaving none twice. */
export function addToSelection(selection: readonly ObjectId[], ids: readonly ObjectId[]): readonly ObjectId[] {
  const added = ids.filter((id) => !selection.includes(id));
  return added.length ? [...selection, ...added] : selection;
}
