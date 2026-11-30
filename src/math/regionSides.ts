import type { GraphFunction, Point } from "../doc/types";
import { parseFunction, type ParameterValues } from "./functions";

/**
 * A shaded region's edges from the graph's own functions (the owner's request, 30 November 2026): a region
 * placed in Interactive graphing stays on the same side of each function's curve as the point it was placed
 * at, as it stays on the same side of each placed line (pieces.ts, regionPolygon). Equations and
 * inequalities alike count by their curve (an inequality's edge). Where a function isn't defined (√x left
 * of 0), or is undefined at the placed point, it doesn't cut the region there.
 */

/** Each function's level (0 on its curve) and the side of it the region keeps: +1 or -1. */
export interface CurveSide {
  readonly level: (x: number, y: number) => number;
  readonly side: 1 | -1;
}

/** The sides of the graph's curves the region placed at `at` keeps (none when it sits on a curve). */
export function curveSides(at: Point, functions: readonly GraphFunction[], parameters: ParameterValues): CurveSide[] {
  const sides: CurveSide[] = [];
  for (const fn of functions) {
    const parsed = parseFunction(fn.latex);
    if (!parsed.ok) continue;
    const level = parsed.level(parameters);
    const here = level(at.x, at.y);
    if (!Number.isFinite(here) || here === 0) continue;
    sides.push({ level, side: here > 0 ? 1 : -1 });
  }
  return sides;
}

/** Whether (x, y) is on the kept side of every curve (true where a curve isn't defined). */
export function onKeptSides(sides: readonly CurveSide[], x: number, y: number): boolean {
  for (const { level, side } of sides) {
    const v = level(x, y);
    if (Number.isFinite(v) && v * side < 0) return false;
  }
  return true;
}
