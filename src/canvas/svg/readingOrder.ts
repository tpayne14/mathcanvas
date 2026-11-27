import type { Bounds } from "../../doc/geometry";
import type { ObjectId, WorkspaceDocument } from "../../doc/types";
import { drawnBounds } from "./drawing";

/**
 * The order Tab walks the board's objects in (docs/canvas-plan.md, section 4; the prototype's `bands`):
 * rows from the top, then left to right within a row, and top to bottom where objects in a row also
 * overlap from side to side (a frame and what's in it, a label under its shape).
 *
 * A row is a run of objects whose heights overlap: sorted by their top edge, an object joins the row
 * when its top is above the lowest bottom in the row so far (touching edges don't overlap). Within a
 * row, columns are found the same way across, by left and right edges, and each column is read by
 * top edge. Each object counts as the box it takes up as drawn, rotation included. Ties keep the
 * stacking order (`doc.order`), so the order never depends on anything but the document.
 */

export interface Placed {
  readonly id: ObjectId;
  readonly box: Bounds;
}

/** Groups things whose spans overlap, in order of where they start. The sort is stable. */
function bands(items: readonly Placed[], start: (b: Bounds) => number, end: (b: Bounds) => number): Placed[][] {
  const groups: { end: number; items: Placed[] }[] = [];
  for (const it of [...items].sort((a, b) => start(a.box) - start(b.box))) {
    const g = groups[groups.length - 1];
    if (g && start(it.box) < g.end) {
      g.items.push(it);
      g.end = Math.max(g.end, end(it.box));
    } else groups.push({ end: end(it.box), items: [it] });
  }
  return groups.map((g) => g.items);
}

/** Boxes in reading order: rows from the top, columns left to right in each, each column top down. */
export function readingOrderOf(items: readonly Placed[]): ObjectId[] {
  return bands(
    items,
    (b) => b.minY,
    (b) => b.maxY,
  ).flatMap((row) =>
    bands(
      row,
      (b) => b.minX,
      (b) => b.maxX,
    ).flatMap((column) => [...column].sort((a, b) => a.box.minY - b.box.minY).map((it) => it.id)),
  );
}

/** The document's objects in reading order. */
export function readingOrder(doc: WorkspaceDocument): ObjectId[] {
  const items: Placed[] = [];
  for (const id of doc.order) {
    const obj = doc.objects[id];
    if (obj) items.push({ id, box: drawnBounds(obj) });
  }
  return readingOrderOf(items);
}
