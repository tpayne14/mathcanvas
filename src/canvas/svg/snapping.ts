import type { ObjectChange } from "../../doc/actions";
import { objectOf, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import type { Box } from "./aligning";
import { boundsOfObjects } from "./drawing";
import { moveChanges } from "./moving";

/**
 * Snapping to the board grid (owner's list of 16 December 2026, item 20): the pure parts. When Snap to grid
 * is on and the grid is shown, objects land on gridlines as they are moved, drawn, placed, resized and
 * nudged. Holding Alt turns it off for one drag.
 */

/** The board grid's step, in board units, as Excalidraw's. */
export const GRID_STEP = 20;

/** A nudge with Shift moves this many grid steps. */
export const BIG_GRID_STEPS = 5;

/** Which part of an object lands on a gridline: its top-left corner, or its center (an ellipse). */
export type SnapMode = "corner" | "center";

/** A rectangle in board units. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What snaps, by type, in one table: round things by their center, everything else by its top-left corner. */
const SNAP_MODES: { [K in DocObject["type"]]?: (obj: Extract<DocObject, { type: K }>) => SnapMode } = {
  shape: (obj) => (obj.kind === "ellipse" ? "center" : "corner"),
};

export function snapModeFor(obj: DocObject): SnapMode {
  const rule = SNAP_MODES[obj.type] as ((o: DocObject) => SnapMode) | undefined;
  return rule ? rule(obj) : "corner";
}

/** How a group of objects snaps: a lone ellipse by its center, anything else by its box's corner. */
export function snapModeOf(objects: readonly DocObject[]): SnapMode {
  return objects.length === 1 ? snapModeFor(objects[0]!) : "corner";
}

/** The nearest gridline to a coordinate. */
export function snapValue(n: number, gridSize: number): number {
  const snapped = Math.round(n / gridSize) * gridSize;
  return snapped === 0 ? 0 : snapped; // never -0
}

export function snapPoint(p: { x: number; y: number }, gridSize: number): { x: number; y: number } {
  return { x: snapValue(p.x, gridSize), y: snapValue(p.y, gridSize) };
}

/** The rectangle moved so its top-left corner (or its center) is on the nearest gridline crossing. */
export function snapToGrid(rect: Rect, gridSize: number, mode: SnapMode): Rect {
  if (mode === "center") {
    const cx = snapValue(rect.x + rect.width / 2, gridSize);
    const cy = snapValue(rect.y + rect.height / 2, gridSize);
    return { ...rect, x: cx - rect.width / 2, y: cy - rect.height / 2 };
  }
  return { ...rect, x: snapValue(rect.x, gridSize), y: snapValue(rect.y, gridSize) };
}

const toRect = (b: Box): Rect => ({ x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY });

/**
 * A move of `box` by (dx, dy), changed so the box lands on the grid. `lock` keeps a Shift + drag on its one
 * direction: the other isn't snapped.
 */
export function snapMove(
  box: Box,
  dx: number,
  dy: number,
  gridSize: number,
  mode: SnapMode,
  lock?: "x" | "y",
): { dx: number; dy: number } {
  const from = toRect(box);
  const to = snapToGrid({ ...from, x: from.x + dx, y: from.y + dy }, gridSize, mode);
  return { dx: lock === "y" ? dx : to.x - from.x, dy: lock === "x" ? dy : to.y - from.y };
}

/**
 * A nudge of `box` in the direction of (dx, dy), as a move to the gridline `steps` away in that direction
 * (the next one, when it's off the grid), so the keys move a grid step and leave it on the grid.
 */
export function nudgeOnGrid(
  box: Box,
  dx: number,
  dy: number,
  gridSize: number,
  mode: SnapMode,
  steps = 1,
): { dx: number; dy: number } {
  const along = (min: number, max: number, d: number) => {
    if (!d) return 0;
    const at = mode === "center" ? (min + max) / 2 : min;
    const q = at / gridSize;
    const target = d > 0 ? (Math.floor(q + 1e-6) + steps) * gridSize : (Math.ceil(q - 1e-6) - steps) * gridSize;
    return target - at;
  };
  return { dx: along(box.minX, box.maxX, dx), dy: along(box.minY, box.maxY, dy) };
}

/**
 * The changes for a nudge of these objects (one arrow key press, or a Move and resize step): by (dx, dy) as
 * given, or, with `onGrid`, to the gridline `steps` away in that direction.
 */
export function nudgeChanges(
  doc: WorkspaceDocument,
  ids: readonly ObjectId[],
  dx: number,
  dy: number,
  onGrid: boolean,
  steps = 1,
): ObjectChange[] {
  if (!onGrid) return moveChanges(doc, ids, dx, dy);
  const objects = ids.flatMap((id) => objectOf(doc, id) ?? []);
  const box = boundsOfObjects(objects);
  if (!box) return moveChanges(doc, ids, dx, dy);
  const d = nudgeOnGrid(box, dx, dy, GRID_STEP, snapModeOf(objects), steps);
  return moveChanges(doc, ids, d.dx, d.dy);
}
