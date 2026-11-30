import type { ObjectChange } from "../../doc/actions";
import { frameContents } from "../../doc/frames";
import { objectOf, type ObjectId, type WorkspaceDocument } from "../../doc/types";

/**
 * Moving objects on the new board (docs/canvas-plan.md, section 3, step 9): the pure parts.
 */

/** How far an arrow key moves the focused object, in canvas units; with Shift, the fine step. */
export const ARROW_STEP = 10;
export const FINE_STEP = 1;

/** What an arrow key moves by, or null for any other key. */
export function arrowDelta(key: string, shift: boolean): { dx: number; dy: number } | null {
  const step = shift ? FINE_STEP : ARROW_STEP;
  switch (key) {
    case "ArrowLeft":
      return { dx: -step, dy: 0 };
    case "ArrowRight":
      return { dx: step, dy: 0 };
    case "ArrowUp":
      return { dx: 0, dy: -step };
    case "ArrowDown":
      return { dx: 0, dy: step };
    default:
      return null;
  }
}

/**
 * What moves with these objects: each of them that's on the board, and what's in any frame among them
 * (a frame carries its contents, as on the Excalidraw board), bottom first.
 */
export function movingIds(doc: WorkspaceDocument, ids: readonly ObjectId[]): ObjectId[] {
  // Locked objects stay put (the owner's request, 30 November 2026), in a moving frame too.
  const moving = new Set(ids.filter((id) => objectOf(doc, id) && !objectOf(doc, id)!.locked));
  for (const id of [...moving]) {
    if (objectOf(doc, id)?.type === "frame")
      for (const inside of frameContents(doc, id)) if (!inside.locked) moving.add(inside.id);
  }
  return doc.order.filter((id) => moving.has(id));
}

/** The changes that move these objects by (dx, dy) canvas units: one position update each. */
export function moveChanges(doc: WorkspaceDocument, ids: readonly ObjectId[], dx: number, dy: number): ObjectChange[] {
  if (!dx && !dy) return [];
  return ids.flatMap((id) => {
    const obj = objectOf(doc, id);
    if (!obj) return [];
    const position = { x: tidy(obj.position.x + dx), y: tidy(obj.position.y + dy) };
    return [{ kind: "update" as const, id, patch: { position } }];
  });
}

/** Positions kept to a hundredth of a unit, so a drag at any zoom doesn't leave long decimals in the file. */
const tidy = (n: number) => Math.round(n * 100) / 100;

/** How near the board's edge, in screen pixels, a dragged object starts moving the view. */
export const EDGE_ZONE = 48;
/** The fastest the view moves then, in screen pixels a frame (at the very edge, or past it). */
export const EDGE_SPEED = 12;

/**
 * How fast the view moves while something is dragged near the board's edge (the owner's request, 30 November
 * 2026), in screen pixels a frame each way: nothing until the pointer is EDGE_ZONE from an edge, then faster
 * the closer it gets, toward that edge (positive: right or down).
 */
export function edgeSpeed(
  at: { x: number; y: number },
  board: { left: number; top: number; right: number; bottom: number },
): { x: number; y: number } {
  const along = (p: number, min: number, max: number) => {
    if (p < min + EDGE_ZONE) return -EDGE_SPEED * Math.min(1, (min + EDGE_ZONE - p) / EDGE_ZONE);
    if (p > max - EDGE_ZONE) return EDGE_SPEED * Math.min(1, (p - (max - EDGE_ZONE)) / EDGE_ZONE);
    return 0;
  };
  return { x: along(at.x, board.left, board.right), y: along(at.y, board.top, board.bottom) };
}
