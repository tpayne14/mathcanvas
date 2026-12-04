/**
 * Where a dragged corner lands (docs/geometry-spec.md, section 4.2), by the
 * geometry's four snapping switches. With none on, a corner goes where it's
 * let go (to a hundredth of a gridline), except that an angle within a couple
 * of degrees of 90 becomes 90. Each switch on offers places near the pointer:
 * - Snap to grid: the nearest gridline crossing, when it's close (a few pixels);
 * - Integer sides: where whole-number circles around its neighbors cross (both
 *   sides whole), a gridline crossing when its neighbors are on crossings too
 *   (whole along gridlines), or along the line from a neighbor (one side whole);
 * - Integer angles: on the arc where the angle at the corner is a whole number
 *   of degrees (with Integer sides too, where that arc meets whole-number circles).
 * - Snap to edges: the nearest place on another figure's side, line or circle
 *   (a side's end, a corner, first when one is close).
 * The place that keeps the most of what's switched on wins, the nearest if
 * there are several. Nothing close: free. Pure.
 */
import type { Figure, GeoPoint, Point } from "../doc/types";
import type { GeoContent } from "./geoEdits";
import { roundTo } from "./geoEdits";
import { angleBetween, distanceBetween, figurePoints, interiorAngles, pointsById } from "./geoMeasure";
import { clean } from "./geoShapes";

/**
 * How a corner was placed: both its sides whole numbers, on a gridline
 * crossing, one side a whole number, an angle made exactly 90 degrees, or
 * just where it was let go.
 */
export type Snapped = "both" | "grid" | "one" | "angle" | "right" | "edge" | "none";

export interface SnapResult {
  readonly x: number;
  readonly y: number;
  readonly snapped: Snapped;
  /** For "right": the corner whose angle was made 90 degrees. */
  readonly rightAt?: string;
}

export interface SnapOptions {
  /** Whole-number sides (the Integer sides switch; off while Ctrl is held). */
  readonly whole: boolean;
  /** Whole-number angles at the corner (the Integer angles switch). Missing: off. */
  readonly wholeAngles?: boolean;
  /** Gridline crossings close to the pointer (the Snap to grid switch). Missing: off. */
  readonly grid?: boolean;
  /** Places on other figures' edges close to the pointer (the Snap to edges switch). Missing: off. */
  readonly edges?: boolean;
  /** How close an edge must be to the pointer to be taken. Missing: `gridCapture`, else `capture`. */
  readonly edgeCapture?: number;
  /** How close (in the geometry's units) a whole-number place must be to the pointer to be taken. */
  readonly capture: number;
  /** How close a gridline crossing must be to the pointer to be taken. Missing: `capture`. */
  readonly gridCapture?: number;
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

/** The nearest point to `p` on the segment a-b, widened to a ray (`from` 0, `to` Infinity) or a line (both infinite). */
function nearestOnLine(p: Point, a: Point, b: Point, from: number, to: number): Point | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-24) return null;
  const t = Math.min(to, Math.max(from, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/**
 * The place on another figure's edge nearest `pointer`, within `reach` (the geometry's units): a corner (or a
 * line's point) when one is that close, else the nearest place along a side, a line (to its own ends: a ray
 * from its start on, a line for ever) or a circle. Figures that use any of `excludeIds` (the points being
 * moved) are left out, so a shape never snaps to itself. Null when nothing is that close.
 */
export function nearestOnEdges(
  content: Pick<GeoContent, "geoPoints" | "figures">,
  pointer: Point,
  excludeIds: readonly string[],
  reach: number,
): Point | null {
  const byId = pointsById(content);
  // The points being moved, and every constructed point that follows them (a line made through one moves too).
  const skip = new Set(excludeIds);
  for (let grew = true; grew;) {
    grew = false;
    for (const g of content.geoPoints)
      if (!skip.has(g.id) && g.rule && Object.values(g.rule).some((v) => typeof v === "string" && skip.has(v))) {
        skip.add(g.id);
        grew = true;
      }
  }
  let corner: { at: Point; d: number } | null = null;
  let edge: { at: Point; d: number } | null = null;
  const offerCorner = (at: Point) => {
    const d = distanceBetween(at, pointer);
    if (d <= reach && (!corner || d < corner.d)) corner = { at, d };
  };
  const offerEdge = (at: Point | null) => {
    if (!at) return;
    const d = distanceBetween(at, pointer);
    if (d <= reach && (!edge || d < edge.d)) edge = { at, d };
  };
  for (const f of content.figures) {
    const ids =
      f.type === "circle"
        ? [f.centerId]
        : f.type === "segment"
          ? [f.aId, f.bId]
          : f.type === "point"
            ? [f.pointId]
            : f.vertexIds;
    if (ids.some((id) => skip.has(id))) continue;
    if (f.type === "polygon") {
      const corners = figurePoints(f, byId);
      if (corners.length !== f.vertexIds.length) continue;
      corners.forEach((a, i) => {
        offerCorner(a);
        offerEdge(nearestOnLine(pointer, a, corners[(i + 1) % corners.length]!, 0, 1));
      });
    } else if (f.type === "segment") {
      const a = byId.get(f.aId);
      const b = byId.get(f.bId);
      if (!a || !b) continue;
      offerCorner(a);
      if (f.kind === "segment") offerCorner(b);
      offerEdge(nearestOnLine(pointer, a, b, f.kind === "line" ? -Infinity : 0, f.kind === "segment" ? 1 : Infinity));
    } else if (f.type === "circle") {
      const c = byId.get(f.centerId);
      const d = c ? distanceBetween(pointer, c) : 0;
      if (c && d > 1e-12)
        offerEdge({ x: c.x + ((pointer.x - c.x) / d) * f.radius, y: c.y + ((pointer.y - c.y) / d) * f.radius });
    } else {
      const p = byId.get(f.pointId);
      if (p) offerCorner(p);
    }
  }
  const best = (corner ?? edge) as { at: Point; d: number } | null;
  return best ? { x: clean(best.at.x), y: clean(best.at.y) } : null;
}

/**
 * How far to move the points `ids` (with the move already `dx`, `dy`) so that the one of them closest to
 * another figure's edge lands on it, when that's within `reach`: the whole move shifts by that much. Null:
 * nothing is that close.
 */
export function snapTranslationToEdges(
  content: Pick<GeoContent, "geoPoints" | "figures">,
  ids: readonly string[],
  dx: number,
  dy: number,
  reach: number,
): Point | null {
  const byId = pointsById(content);
  let best: { shift: Point; d: number } | null = null;
  for (const id of ids) {
    const p = byId.get(id);
    if (!p) continue;
    const moved = { x: p.x + dx, y: p.y + dy };
    const at = nearestOnEdges(content, moved, ids, reach);
    if (!at) continue;
    const d = distanceBetween(at, moved);
    if (!best || d < best.d) best = { shift: { x: at.x - moved.x, y: at.y - moved.y }, d };
  }
  return best ? { x: clean(dx + best.shift.x), y: clean(dy + best.shift.y) } : null;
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

/**
 * The circle that the arc of places `p` with angle a-p-b `degrees` lies on, on
 * the same side of the line ab as `side` (the inscribed angle theorem).
 */
function angleArc(a: Point, b: Point, side: Point, degrees: number): { center: Point; radius: number } | null {
  if (degrees <= 0 || degrees >= 180) return null;
  const chord = distanceBetween(a, b);
  if (chord < 1e-12) return null;
  const theta = (degrees * Math.PI) / 180;
  const radius = chord / (2 * Math.sin(theta));
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // The center is out from the chord's middle, toward `side` for an acute angle and away for an obtuse one.
  const u = { x: -(b.y - a.y) / chord, y: (b.x - a.x) / chord };
  const toward = (side.x - m.x) * u.x + (side.y - m.y) * u.y >= 0 ? 1 : -1;
  const out = chord / 2 / Math.tan(theta);
  return { center: { x: m.x + u.x * out * toward, y: m.y + u.y * out * toward }, radius };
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
  // A point with no neighbors (a circle's center, a point on its own) still snaps to the grid.
  const neighbors = (around?.ids ?? []).map((id) => byId.get(id)).filter((p): p is GeoPoint => Boolean(p));
  const done = (p: Point, snapped: Snapped, rightAt?: string): SnapResult => ({
    x: clean(p.x),
    y: clean(p.y),
    snapped,
    ...(rightAt ? { rightAt } : {}),
  });

  const candidates: { at: Point; kind: Snapped; reach: number }[] = [];
  const reach = options.capture;
  const gridReach = options.gridCapture ?? options.capture;
  if (options.whole && neighbors.length) {
    // Both sides whole: where whole-number circles around the two neighbors cross.
    if (neighbors.length === 2) {
      const [a, b] = neighbors as [GeoPoint, GeoPoint];
      for (const ra of wholeNear(distanceBetween(pointer, a)))
        for (const rb of wholeNear(distanceBetween(pointer, b)))
          for (const at of circleCrossings(a, ra, b, rb)) candidates.push({ at, kind: "both", reach });
    }
    // A gridline crossing, when the neighbors are on crossings too (whole sides along gridlines).
    if (options.step > 0 && neighbors.every((p) => onCrossing(p, options.step))) {
      const at = {
        x: Math.round(pointer.x / options.step) * options.step,
        y: Math.round(pointer.y / options.step) * options.step,
      };
      candidates.push({ at, kind: "grid", reach });
    }
    // One side whole: along the line from a neighbor through the pointer.
    for (const nb of neighbors) {
      const d = distanceBetween(pointer, nb);
      const r = Math.round(d);
      if (r >= 1 && d > 1e-12)
        candidates.push({
          at: { x: nb.x + ((pointer.x - nb.x) / d) * r, y: nb.y + ((pointer.y - nb.y) / d) * r },
          kind: "one",
          reach,
        });
    }
  }
  if (options.wholeAngles && neighbors.length === 2) {
    const [a, b] = neighbors as [GeoPoint, GeoPoint];
    const now = angleBetween(a, pointer, b);
    // The nearest whole degree (90 when it's within the right-angle snap of it).
    const wanted = options.rightWithin > 0 && Math.abs(now - 90) <= options.rightWithin ? [90] : [Math.round(now)];
    for (const degrees of wanted) {
      const arc = angleArc(a, b, pointer, degrees);
      if (!arc) continue;
      const d = distanceBetween(pointer, arc.center);
      if (d > 1e-12)
        candidates.push({
          at: {
            x: arc.center.x + ((pointer.x - arc.center.x) / d) * arc.radius,
            y: arc.center.y + ((pointer.y - arc.center.y) / d) * arc.radius,
          },
          kind: "angle",
          reach,
        });
      // With whole sides too: where the arc meets whole-number circles around a neighbor.
      if (options.whole)
        for (const nb of [a, b])
          for (const r of wholeNear(distanceBetween(pointer, nb)))
            for (const at of circleCrossings(arc.center, arc.radius, nb, r))
              candidates.push({ at, kind: "angle", reach });
    }
  }
  if (options.grid && options.step > 0) {
    const at = {
      x: Math.round(pointer.x / options.step) * options.step,
      y: Math.round(pointer.y / options.step) * options.step,
    };
    candidates.push({ at, kind: "grid", reach: gridReach });
  }
  if (options.edges) {
    const at = nearestOnEdges(content, pointer, [pointId], options.edgeCapture ?? gridReach);
    if (at) candidates.push({ at, kind: "edge", reach: options.edgeCapture ?? gridReach });
  }
  if (candidates.length) {
    // How much of what's switched on a place keeps: each whole side, a whole angle, a gridline crossing.
    const wholeSides = (at: Point) =>
      neighbors.filter((nb) => {
        const d = distanceBetween(at, nb);
        return Math.abs(d - Math.round(d)) < 1e-9 && Math.round(d) >= 1;
      }).length;
    const wholeAngle = (at: Point) => {
      if (neighbors.length !== 2) return false;
      const deg = angleBetween(neighbors[0]!, at, neighbors[1]!);
      return Math.abs(deg - Math.round(deg)) < 1e-6 && deg > 0.5 && deg < 179.5;
    };
    const kept = (at: Point) =>
      (options.whole ? wholeSides(at) : 0) +
      (options.wholeAngles && wholeAngle(at) ? 1 : 0) +
      (options.grid && onCrossing(at, options.step) ? 1 : 0);
    let best: { at: Point; kind: Snapped; score: number; d: number } | null = null;
    for (const c of candidates) {
      const d = distanceBetween(c.at, pointer);
      if (d > c.reach + 1e-12) continue;
      const score = kept(c.at);
      if (!best || score > best.score || (score === best.score && d < best.d - 1e-12)) best = { ...c, score, d };
    }
    if (best) {
      const sides = options.whole ? wholeSides(best.at) : 0;
      const kind: Snapped =
        best.kind === "grid" || best.kind === "edge"
          ? best.kind
          : sides === 2
            ? "both"
            : best.kind === "angle"
              ? "angle"
              : sides === 1
                ? "one"
                : best.kind;
      const rightAt = kind === "angle" && Math.abs(angleBetween(neighbors[0]!, best.at, neighbors[1]!) - 90) < 1e-6;
      return done(best.at, kind, rightAt ? pointId : undefined);
    }
  }

  if (!around) return free;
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
 * Where a polygon's next corner goes as it's drawn. With Snap to grid, on a
 * gridline crossing close to the pointer. Otherwise: with Integer angles, turned
 * about the corner before so the angle there (from the corner before that) is a
 * whole number of degrees; with Integer sides, where the side from the corner
 * before is a whole number long (at least 1), along the pointer's way; or else
 * just where it's put, to a hundredth of a gridline.
 */
export function snapNewCorner(
  previous: Point | null,
  pointer: Point,
  options: SnapOptions,
  beforePrevious: Point | null = null,
  content?: Pick<GeoContent, "geoPoints" | "figures">,
): SnapResult {
  // A gridline crossing or a place on another figure's edge, close to the pointer: the nearer wins.
  const gridReach = options.gridCapture ?? options.capture;
  let near: SnapResult | null = null;
  let nearD = Infinity;
  if (options.grid && options.step > 0) {
    const crossing = {
      x: Math.round(pointer.x / options.step) * options.step,
      y: Math.round(pointer.y / options.step) * options.step,
    };
    const d = distanceBetween(crossing, pointer);
    if (d <= gridReach) {
      near = { x: clean(crossing.x), y: clean(crossing.y), snapped: "grid" };
      nearD = d;
    }
  }
  if (options.edges && content) {
    const at = nearestOnEdges(content, pointer, [], options.edgeCapture ?? gridReach);
    if (at && distanceBetween(at, pointer) < nearD) near = { x: at.x, y: at.y, snapped: "edge" };
  }
  if (near) return near;
  let at = pointer;
  let snapped: Snapped = "none";
  const d = previous ? distanceBetween(previous, pointer) : 0;
  if (options.wholeAngles && previous && beforePrevious && d > 1e-12) {
    // The angle at the corner before, between the side drawn last and this one, a whole number of degrees.
    const back = Math.atan2(beforePrevious.y - previous.y, beforePrevious.x - previous.x);
    const toward = Math.atan2(pointer.y - previous.y, pointer.x - previous.x);
    let turn = toward - back;
    while (turn <= -Math.PI) turn += 2 * Math.PI;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    const degrees = Math.round((Math.abs(turn) * 180) / Math.PI);
    const heading = back + Math.sign(turn || 1) * ((degrees * Math.PI) / 180);
    at = { x: previous.x + Math.cos(heading) * d, y: previous.y + Math.sin(heading) * d };
    snapped = "angle";
  }
  // With whole-number sides, the side from the corner before is always made whole (at most half a unit away).
  if (options.whole && previous && d > 1e-12) {
    const r = Math.max(1, Math.round(d));
    at = { x: previous.x + ((at.x - previous.x) / d) * r, y: previous.y + ((at.y - previous.y) / d) * r };
    snapped = snapped === "angle" ? "both" : "one";
  }
  if (snapped !== "none") return { x: clean(at.x), y: clean(at.y), snapped };
  return { x: roundTo(pointer.x, options.precision), y: roundTo(pointer.y, options.precision), snapped: "none" };
}
