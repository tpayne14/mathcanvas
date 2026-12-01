import { createFreehand } from "../../doc/factories";
import type { Freehand, ObjectStyle, Point } from "../../doc/types";

/**
 * The pen on the new board (docs/canvas-plan.md, section 3, step 12): the pure parts. A stroke is the
 * points the pointer passed through, every coalesced event included, kept relative to where it started;
 * `perfect-freehand` smooths and outlines it as it's drawn and after (drawing.ts, `freehandPath`).
 */

/** Points closer than this (canvas units) to the last one add nothing a student could see. */
export const MIN_STEP = 0.5;

const tidy = (n: number) => Math.round(n * 100) / 100;

/** The stroke so far with `next` (canvas units) added, relative to `origin`, unless it's too close to the last point. */
export function addPoint(points: readonly Point[], origin: Point, next: Point): readonly Point[] {
  const p = { x: tidy(next.x - origin.x), y: tidy(next.y - origin.y) };
  const last = points[points.length - 1];
  if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN_STEP) return points;
  return [...points, p];
}

/**
 * The pen stroke drawn from `origin` through `points`, in the drawing's color and width. A pen stroke has no
 * fill, whatever the shapes' fill is.
 */
export function strokeFrom(
  origin: Point,
  points: readonly Point[],
  style: Partial<ObjectStyle>,
  id?: string,
  highlighter = false,
): Freehand {
  const stroke = createFreehand({
    position: { x: tidy(origin.x), y: tidy(origin.y) },
    points,
    highlighter,
    ...(id ? { id } : {}),
  });
  return { ...stroke, style: { ...stroke.style, ...style, fill: null } };
}

/**
 * Whether a finger should move the board instead of drawing: when "Only a stylus draws" is on and a stylus
 * has drawn on this board, as the Excalidraw board's pen mode.
 */
export function fingerPans(pointerType: string, stylusOnly: boolean, stylusSeen: boolean): boolean {
  return pointerType === "touch" && stylusOnly && stylusSeen;
}
