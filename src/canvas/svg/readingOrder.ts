import type { Bounds } from "../../doc/geometry";
import { outlineOrder } from "../../doc/frames";
import type { ObjectId, WorkspaceDocument } from "../../doc/types";
import { boundsOfObjects, drawnBounds } from "./drawing";
import { displayName } from "../../doc/naming";
import { groupName, groupStrokes, type StrokeGroup } from "./strokeGroups";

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
 *
 * Pen strokes written together (strokeGroups.ts, the same groups as the list drawer) are one stop, named by their
 * first stroke and as wide as all of them: "Pen writing, 7 strokes, blue", not seven stops. A group the person has
 * opened (Enter on its stop) lists each stroke again.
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

const NONE: ReadonlySet<ObjectId> = new Set();

interface DocGroups {
  readonly list: readonly StrokeGroup[];
  readonly byId: ReadonlyMap<ObjectId, StrokeGroup>;
}
const groupsCache = new WeakMap<WorkspaceDocument, DocGroups>();

/** The document's pen-stroke groups, the list drawer's own (worked out once per document). */
function groupsOf(doc: WorkspaceDocument): DocGroups {
  let found = groupsCache.get(doc);
  if (!found) {
    const list = groupStrokes(outlineOrder(doc).map((id) => doc.objects[id]!));
    found = { list, byId: new Map(list.flatMap((g) => g.ids.map((id) => [id, g] as const))) };
    groupsCache.set(doc, found);
  }
  return found;
}

/** The group a stroke is in, if it is in one. */
export const strokeGroupOf = (doc: WorkspaceDocument, id: ObjectId): StrokeGroup | undefined =>
  groupsOf(doc).byId.get(id);

/** The first stroke of a group is the one that stands for it on the board. */
export const leadOf = (group: StrokeGroup): ObjectId => group.ids[0]!;

/**
 * What choosing an object selects: all of its group's strokes when it stands for a group that is not open, else just
 * the object.
 */
export function selectionFor(doc: WorkspaceDocument, id: ObjectId, opened: ReadonlySet<ObjectId> = NONE): ObjectId[] {
  const group = strokeGroupOf(doc, id);
  return group && leadOf(group) === id && !opened.has(id) ? [...group.ids] : [id];
}

/** The document's objects in reading order, a closed pen-stroke group as one stop (its first stroke). */
export function readingOrder(doc: WorkspaceDocument, opened: ReadonlySet<ObjectId> = NONE): ObjectId[] {
  const items: Placed[] = [];
  const { byId } = groupsOf(doc);
  for (const id of doc.order) {
    const obj = doc.objects[id];
    if (!obj) continue;
    const group = byId.get(id);
    if (!group || opened.has(leadOf(group))) {
      items.push({ id, box: drawnBounds(obj) });
    } else if (leadOf(group) === id) {
      const members = group.ids.map((m) => doc.objects[m]).filter((m) => m !== undefined);
      items.push({ id, box: boundsOfObjects(members) ?? drawnBounds(obj) });
    }
  }
  return readingOrderOf(items);
}

/** What a stop is called: a closed group's own name ("Pen writing, 7 strokes, blue"), else the object's. */
export function stopName(doc: WorkspaceDocument, id: ObjectId, opened: ReadonlySet<ObjectId> = NONE): string {
  const group = strokeGroupOf(doc, id);
  if (group && leadOf(group) === id && !opened.has(id)) return groupName(group);
  const obj = doc.objects[id];
  return obj ? displayName(obj) : "";
}
