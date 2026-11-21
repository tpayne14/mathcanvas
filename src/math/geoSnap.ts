/**
 * Where a dragged corner lands (docs/geometry-spec.md, section 4.2). Free, a
 * corner goes where it's let go (to a hundredth of a gridline), except that an
 * angle within a couple of degrees of 90 becomes 90. With whole-number sides,
 * it goes to the place close to the pointer that makes the most of its two
 * sides whole numbers, the nearest if there are several: where whole-number
 * circles around its neighbors cross (both sides whole), a gridline crossing
 * when its neighbors are on crossings too (whole along gridlines), or along
 * the line from a neighbor (one side whole). Nothing close: free. Pure.
 */
import type { Figure, GeoPoint, Point } from "../doc/types";
import type { GeoContent } from "./geoEdits";
import { roundTo } from "./geoEdits";
import { distanceBetween, interiorAngles, pointsById } from "./geoMeasure";
import { clean } from "./geoShapes";

/**
 * How a corner was placed: both its sides whole numbers, on a gridline
 * crossing, one side a whole number, an angle made exactly 90 degrees, or
 * just where it was let go.
 */
export type Snapped = "both" | "grid" | "one" | "right" | "none";

export interface SnapResult {
  readonly x: number;
  readonly y: number;
  readonly snapped: Snapped;
  /** For "right": the corner whose angle was made 90 degrees. */
  readonly rightAt?: string;
}

export interface SnapOptions {
  /** Whole-number sides (the Whole sides setting, flipped while Ctrl is held). */
  readonly whole: boolean;
  /** How close (in the geometry's units) a snap must be to the pointer to be taken. */
  readonly capture: number;
  /** The grid's step, in the geometry's units. */
  readonly step: number;
  /** An angle this close to 90 degrees (or closer) becomes 90. 0: angles never snap. */
  readonly rightWithin: number;
  /** What a corner that doesn't snap is rounded to. */
  readonly precision: number;
}

/** The polygon a corner belongs to first, with the corners either side of it (one, for a segment's end). */
function neighborsOf(figures: readonly Figure[], pointId: string): { figure: Figure; ids: string[] } | null {
  for (const f of figures) {
    if (f.type === "polygon") {
      const i = f.vertexIds.indexOf(pointId);
      if (i < 0) continue;
      const n = f.vertexIds.length;
      return { figure: f, ids: [f.vertexIds[(i - 1 + n) % n]!, f.vertexIds[(i + 1) % n]!] };
    }
    if (f.type === "segment" && (f.aId === pointId || f.bId === pointId))
      return { figure: f, ids: [f.aId === pointId ? f.bId : f.aId] };
  }
  return null;
}

/** Where a circle around `a` of radius `ra` meets one around `b` of radius `rb`. */
export function circleCrossings(a: Point, ra: number, b: Point, rb: number): Point[] {
  const d = distanceBetween(a, b);
  if (d < 1e-12 || d > ra + rb + 1e-9 || d < Math.abs(ra - rb) - 1e-9) return [];
  const along = (ra * ra - rb * rb + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, ra * ra - along * along));
  const ux = (b.x - a.x) / d;
  const uy = (b.y - a.y) / d;
  const mx = a.x + along * ux;
  const my = a.y + along * uy;
  if (h < 1e-12) return [{ x: mx, y: my }];
  return [
    { x: mx - h * uy, y: my + h * ux },
    { x: mx + h * uy, y: my - h * ux },
  ];
}

/** Whole-number lengths around `length`: the two either side, and one more each way. */
function wholeNear(length: number): number[] {
  const out: number[] = [];
  for (let r = Math.floor(length) - 1; r <= Math.ceil(length) + 1; r++) if (r >= 1) out.push(r);
  return out;
}

const onCrossing = (p: Point, step: number) =>
  Math.abs(p.x / step - Math.round(p.x / step)) < 1e-6 && Math.abs(p.y / step - Math.round(p.y / step)) < 1e-6;

/** The angle at each corner of a polygon with one corner (`pointId`) moved to `at`. */
function anglesWith(figure: Figure, byId: ReadonlyMap<string, GeoPoint>, pointId: string, at: Point) {
  if (figure.type !== "polygon") return null;
  const corners = figure.vertexIds.map((id) => (id === pointId ? at : byId.get(id)!));
  return interiorAngles(corners);
}

/**
 * Places that make an angle of the corner's polygon exactly 90 degrees, when
 * it's within `within` degrees of 90 with the corner at `pointer`: the angle at
 * the corner itself, or at either neighbor.
 */
function rightAngleSnap(
  figure: Figure,
  byId: ReadonlyMap<string, GeoPoint>,
  pointId: string,
  pointer: Point,
  within: number,
): { at: Point; rightAt: string } | null {
  if (figure.type !== "polygon" || within <= 0) return null;
  const ids = figure.vertexIds;
  const n = ids.length;
  const i = ids.indexOf(pointId);
  const now = anglesWith(figure, byId, pointId, pointer)!;
  const get = (k: number) => byId.get(ids[(k + n) % n]!)!;
  const options: { at: Point; rightAt: string }[] = [];
  // At the corner itself: on the circle with the other two as its diameter.
  if (Math.abs(now[i]! - 90) <= within) {
    const a = get(i - 1);
    const b = get(i + 1);
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const r = distanceBetween(a, b) / 2;
    const d = distanceBetween(pointer, m);
    if (r > 0 && d > 1e-12)
      options.push({
        at: { x: m.x + ((pointer.x - m.x) / d) * r, y: m.y + ((pointer.y - m.y) / d) * r },
        rightAt: pointId,
      });
  }
  // At a neighbor: on the line through it square to its other side.
  for (const k of [i - 1, i + 1]) {
    const corner = get(k);
    const index = (k + n) % n;
    if (Math.abs(now[index]! - 90) > within) continue;
    const other = get(k === i - 1 ? k - 1 : k + 1);
    const len = distanceBetween(corner, other);
    if (len < 1e-12) continue;
    const u = { x: -(other.y - corner.y) / len, y: (other.x - corner.x) / len };
    const t = (pointer.x - corner.x) * u.x + (pointer.y - corner.y) * u.y;
    options.push({ at: { x: corner.x + u.x * t, y: corner.y + u.y * t }, rightAt: corner.id });
  }
  let best: { at: Point; rightAt: string } | null = null;
  for (const o of options) {
    // Only an angle that comes out at 90 inside the shape (not 270 at a corner pointing in).
    const after = anglesWith(figure, byId, pointId, o.at)!;
    const index = ids.indexOf(o.rightAt);
    if (Math.abs(after[index]! - 90) > 1e-6) continue;
    if (!best || distanceBetween(o.at, pointer) < distanceBetween(best.at, pointer)) best = o;
  }
  return best;
}

/**
 * Where corner `pointId` goes when it's dragged to `pointer` (in the
 * geometry's units), and how it got there.
 */
export function snapVertex(content: GeoContent, pointId: string, pointer: Point, options: SnapOptions): SnapResult {
  const byId = pointsById(content);
  const around = neighborsOf(content.figures, pointId);
  const free: SnapResult = {
    x: roundTo(pointer.x, options.precision),
    y: roundTo(pointer.y, options.precision),
    snapped: "none",
  };
  if (!around) return free;
  const neighbors = around.ids.map((id) => byId.get(id)).filter((p): p is GeoPoint => Boolean(p));
  const done = (p: Point, snapped: Snapped, rightAt?: string): SnapResult => ({
    x: clean(p.x),
    y: clean(p.y),
    snapped,
    ...(rightAt ? { rightAt } : {}),
  });

  if (options.whole && neighbors.length) {
    const candidates: { at: Point; kind: Snapped }[] = [];
    // Both sides whole: where whole-number circles around the two neighbors cross.
    if (neighbors.length === 2) {
      const [a, b] = neighbors as [GeoPoint, GeoPoint];
      for (const ra of wholeNear(distanceBetween(pointer, a)))
        for (const rb of wholeNear(distanceBetween(pointer, b)))
          for (const at of circleCrossings(a, ra, b, rb)) candidates.push({ at, kind: "both" });
    }
    // A gridline crossing, when the neighbors are on crossings too (whole sides along gridlines).
    if (options.step > 0 && neighbors.every((p) => onCrossing(p, options.step))) {
      const at = {
        x: Math.round(pointer.x / options.step) * options.step,
        y: Math.round(pointer.y / options.step) * options.step,
      };
      candidates.push({ at, kind: "grid" });
    }
    // One side whole: along the line from a neighbor through the pointer.
    for (const nb of neighbors) {
      const d = distanceBetween(pointer, nb);
      const r = Math.round(d);
      if (r >= 1 && d > 1e-12)
        candidates.push({
          at: { x: nb.x + ((pointer.x - nb.x) / d) * r, y: nb.y + ((pointer.y - nb.y) / d) * r },
          kind: "one",
        });
    }
    // The most whole sides wins, then the nearest; only within reach of the pointer.
    const wholeSides = (at: Point) =>
      neighbors.filter((nb) => {
        const d = distanceBetween(at, nb);
        return Math.abs(d - Math.round(d)) < 1e-9 && Math.round(d) >= 1;
      }).length;
    let best: { at: Point; kind: Snapped; whole: number; d: number } | null = null;
    for (const c of candidates) {
      const d = distanceBetween(c.at, pointer);
      if (d > options.capture + 1e-12) continue;
      const w = wholeSides(c.at);
      if (!best || w > best.whole || (w === best.whole && d < best.d - 1e-12)) best = { ...c, whole: w, d };
    }
    if (best)
      return done(
        best.at,
        best.kind === "grid" ? "grid" : best.whole === 2 ? "both" : best.whole === 1 ? "one" : best.kind,
      );
  }

  const right = rightAngleSnap(around.figure, byId, pointId, pointer, options.rightWithin);
  if (right) return done(right.at, "right", right.rightAt);
  return free;
}

/**
 * How far to move points so the first of them lands on a gridline crossing:
 * a whole shape (or a side) moved with whole-number sides on keeps its lengths
 * and lines up with the grid.
 */
export function snapTranslation(first: Point, dx: number, dy: number, step: number): Point {
  const to = { x: Math.round((first.x + dx) / step) * step, y: Math.round((first.y + dy) / step) * step };
  return { x: clean(to.x - first.x), y: clean(to.y - first.y) };
}

/**
 * Where a polygon's next corner goes as it's drawn. On a gridline crossing
 * within `capture` of the pointer; or else, with whole-number sides, where the
 * side from the corner before is a whole number long (at least 1), along the
 * pointer's way; or else just where it's put, to a hundredth of a gridline.
 */
export function snapNewCorner(previous: Point | null, pointer: Point, options: SnapOptions): SnapResult {
  const crossing = {
    x: Math.round(pointer.x / options.step) * options.step,
    y: Math.round(pointer.y / options.step) * options.step,
  };
  if (distanceBetween(crossing, pointer) <= options.capture)
    return { x: clean(crossing.x), y: clean(crossing.y), snapped: "grid" };
  // With whole-number sides, the side from the corner before is always made whole (at most half a unit away).
  if (options.whole && previous) {
    const d = distanceBetween(previous, pointer);
    const r = Math.max(1, Math.round(d));
    if (d > 1e-12) {
      const at = {
        x: previous.x + ((pointer.x - previous.x) / d) * r,
        y: previous.y + ((pointer.y - previous.y) / d) * r,
      };
      return { x: clean(at.x), y: clean(at.y), snapped: "one" };
    }
  }
  return { x: roundTo(pointer.x, options.precision), y: roundTo(pointer.y, options.precision), snapped: "none" };
}
