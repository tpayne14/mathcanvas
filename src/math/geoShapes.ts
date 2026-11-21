/**
 * The shapes the Geometry sidebar drops: their corners, sized to the view with
 * whole-number sides wherever the view leaves room for them. Pure.
 */
import type { Point } from "../doc/types";
import { boxCenter } from "./geoMeasure";

/** The shapes dropped whole from the sidebar. */
export const SHAPE_TOOLS = ["triangle", "quadrilateral", "pentagon", "hexagon"] as const;
export type ShapeTool = (typeof SHAPE_TOOLS)[number];

/** How many corners each shape has. */
export const SHAPE_CORNERS: Record<ShapeTool, number> = { triangle: 3, quadrilateral: 4, pentagon: 5, hexagon: 6 };

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Where two circles meet: the crossing above the line from `a` to `b` (to its left). */
function above(a: Point, ra: number, b: Point, rb: number): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const along = (ra * ra - rb * rb + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, ra * ra - along * along));
  return { x: a.x + (along * dx - h * dy) / d, y: a.y + (along * dy + h * dx) / d };
}

/** A regular polygon with sides of 1, its bottom side flat, corners counterclockwise from the bottom left. */
function regular(corners: number): Point[] {
  const out: Point[] = [{ x: 0, y: 0 }];
  for (let i = 1; i < corners; i++) {
    const prev = out[i - 1]!;
    const heading = radians((360 / corners) * (i - 1));
    out.push({ x: prev.x + Math.cos(heading), y: prev.y + Math.sin(heading) });
  }
  return out;
}

/**
 * Each shape at its smallest whole-number size, corners counterclockwise from
 * the bottom left (A), the bottom side flat:
 * - a triangle with sides 6, 4 and 5 (the smallest whole sides with no two the
 *   same and no angle 90 or more, so it doesn't look like a special triangle);
 * - a quadrilateral with sides 5, 4, 3 and 4, its angles all different, with
 *   no sides parallel;
 * - a regular pentagon and hexagon with sides of 1.
 */
const TEMPLATES: Record<ShapeTool, readonly Point[]> = {
  triangle: [{ x: 0, y: 0 }, { x: 6, y: 0 }, above({ x: 0, y: 0 }, 5, { x: 6, y: 0 }, 4)],
  quadrilateral: (() => {
    const a = { x: 0, y: 0 };
    const b = { x: 5, y: 0 };
    const d = { x: 4 * Math.cos(radians(80)), y: 4 * Math.sin(radians(80)) };
    return [a, b, above(d, 3, b, 4), d];
  })(),
  pentagon: regular(5),
  hexagon: regular(6),
};

/** Scales tried for a shape, biggest first: whole numbers wherever the view has room for them. */
const SCALES = [1000, 500, 200, 100, 50, 20, 10, 5, 4, 3, 2, 1, 0.5, 0.25, 0.2, 0.1, 0.05, 0.02, 0.01];

/** The view, in a geometry's own units: how wide and tall it is. */
export interface ViewSpan {
  readonly width: number;
  readonly height: number;
}

/**
 * How much to scale a shape's template so it takes about a quarter of the view:
 * no more than half its width and 60% of its height. The biggest scale that
 * fits, from whole numbers down to fractions only when the view is zoomed in.
 */
export function shapeScale(tool: ShapeTool, view: ViewSpan): number {
  const corners = TEMPLATES[tool];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  return SCALES.find((k) => k * w <= view.width * 0.5 && k * h <= view.height * 0.6) ?? SCALES[SCALES.length - 1]!;
}

/**
 * A new shape's corners, counterclockwise from the bottom left, centered on
 * `at`. When `grid` is given, the first corner is moved onto the nearest
 * gridline crossing, so the bottom side lies along a gridline.
 */
export function shapeCorners(tool: ShapeTool, at: Point, view: ViewSpan, grid?: number): Point[] {
  const k = shapeScale(tool, view);
  const scaled = TEMPLATES[tool].map((p) => ({ x: p.x * k, y: p.y * k }));
  const middle = boxCenter(scaled);
  let shift = { x: at.x - middle.x, y: at.y - middle.y };
  if (grid && grid > 0) {
    const first = { x: scaled[0]!.x + shift.x, y: scaled[0]!.y + shift.y };
    const snapped = { x: Math.round(first.x / grid) * grid, y: Math.round(first.y / grid) * grid };
    shift = { x: shift.x + snapped.x - first.x, y: shift.y + snapped.y - first.y };
  }
  return scaled.map((p) => ({ x: clean(p.x + shift.x), y: clean(p.y + shift.y) }));
}

/** Rounds away floating-point dust (2.0000000000004 is 2), keeping real fractions. */
export function clean(n: number): number {
  const r = Math.round(n * 1e9) / 1e9;
  return r === 0 ? 0 : r;
}

/**
 * The step a geometry's gridlines (or dots) are drawn at, in its own units,
 * for `unit` board units per unit: 1 at the usual zoom, 0.5, 0.2… zoomed in,
 * 2, 5, 10… zoomed out, so they're never closer than about 32 board units
 * apart, or further than about 80. Arrow keys move a corner this far.
 */
export function geoGridStep(unit: number): number {
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  return steps.find((s) => s * unit >= 32) ?? steps[steps.length - 1]!;
}
