import { createShape, DEFAULT_BOX_SIZE, DEFAULT_LINE_LENGTH } from "../../doc/factories";
import type { ObjectStyle, Point, Shape, ShapeKind } from "../../doc/types";
import type { CanvasTool } from "../types";

/**
 * Drawing shapes on the new board (docs/canvas-plan.md, section 3, step 11): the pure parts. Drag out a
 * rectangle, oval or diamond, or tap to place one at the default size; drag a line or arrow, or tap its
 * start and then its end.
 */

const KINDS: Partial<Record<CanvasTool, ShapeKind>> = {
  rectangle: "rectangle",
  ellipse: "ellipse",
  diamond: "diamond",
  line: "line",
  arrow: "arrow",
};

/** The shape a tool draws, or null for a tool that doesn't draw one. */
export function shapeKindFor(tool: CanvasTool): ShapeKind | null {
  return KINDS[tool] ?? null;
}

export const isLineTool = (tool: CanvasTool) => tool === "line" || tool === "arrow";

const tidy = (n: number) => Math.round(n * 100) / 100;

/**
 * The shape a drag from `start` to `end` draws (canvas units), in the drawing style. A box goes between
 * the two corners, whichever way it was dragged; a line or arrow from `start` to `end`. With no `end` (a
 * tap), a box of the default size centered where it was tapped, or a line of the default length to the
 * right, starting there. With `even` (Shift, the owner's request of 30 November 2026), a box's width and
 * height are equal (a square, a circle) and a line or arrow points across, up or down, or at 45°.
 */
export function shapeFromDrag(
  kind: ShapeKind,
  start: Point,
  dragEnd: Point | null,
  style: Partial<ObjectStyle>,
  id?: string,
  even = false,
): Shape {
  const base = { kind, style, ...(id ? { id } : {}) };
  const end = dragEnd && even ? evenEnd(kind, start, dragEnd) : dragEnd;
  if (kind === "line" || kind === "arrow") {
    const to = end ?? { x: start.x + DEFAULT_LINE_LENGTH, y: start.y };
    return createShape({
      ...base,
      position: { x: tidy(start.x), y: tidy(start.y) },
      points: [
        { x: 0, y: 0 },
        { x: tidy(to.x - start.x), y: tidy(to.y - start.y) },
      ],
    });
  }
  if (!end) {
    const { width, height } = DEFAULT_BOX_SIZE;
    return createShape({
      ...base,
      position: { x: tidy(start.x - width / 2), y: tidy(start.y - height / 2) },
      size: { width, height },
    });
  }
  return createShape({
    ...base,
    position: { x: tidy(Math.min(start.x, end.x)), y: tidy(Math.min(start.y, end.y)) },
    size: { width: tidy(Math.max(1, Math.abs(end.x - start.x))), height: tidy(Math.max(1, Math.abs(end.y - start.y))) },
  });
}

/** Where a Shift drag ends: a box's far corner as far both ways, or a line's end on the nearest 45° step. */
export function evenEnd(kind: ShapeKind, start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (kind === "line" || kind === "arrow") {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    // As long as the drag's length along that direction.
    const length = dx * Math.cos(angle) + dy * Math.sin(angle);
    const round = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);
    return { x: start.x + round(Math.cos(angle) * length), y: start.y + round(Math.sin(angle) * length) };
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: start.x + (dx < 0 ? -side : side), y: start.y + (dy < 0 ? -side : side) };
}
