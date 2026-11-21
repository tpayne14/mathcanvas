/**
 * Shapes that stay what they are (docs/geometry-spec.md, section 4.5): a
 * rectangle whose corner is dragged stays a rectangle, a rhombus a rhombus. A
 * polygon may carry a constraint; dragging one of its corners moves the others
 * as little as keeps it, and typing a side or an angle changes the rest to
 * match. Pure.
 *
 * How each one moves when a corner is dragged (the corner always goes where
 * it's dragged, or slides along the line that keeps the shape):
 * - regular (and equilateral): turns and grows about its middle;
 * - square: turns and grows about the opposite corner;
 * - rectangle: grows from the opposite corner, its sides keeping their directions;
 * - rhombus: the opposite corner stays, and so does the other diagonal's length;
 * - parallelogram: the neighbors stay, and the opposite corner moves the other way;
 * - kite, isosceles: a corner on the line of symmetry slides along it; one off
 *   it goes where it's dragged, and its partner mirrors it;
 * - right triangle: the right angle's corner slides round the circle through
 *   the other two (so it stays 90 degrees); the others slide along their sides.
 */
import type { ConstraintKind, Figure, FigureConstraint, GeoPoint, Point } from "../doc/types";
import { CONSTRAINT_KINDS } from "../doc/types";
import { movePoints, roundTo, type GeoContent } from "./geoEdits";
import { distanceBetween, figurePoints, formatMeasure, pointsById, polygonKind, signedArea } from "./geoMeasure";
import { clean } from "./geoShapes";
import { circleCrossings, type Snapped } from "./geoSnap";

// ---------------------------------------------------------------- vectors

const EPS = 1e-12;
const v = (x: number, y: number): Point => ({ x, y });
const add = (a: Point, b: Point) => v(a.x + b.x, a.y + b.y);
const sub = (a: Point, b: Point) => v(a.x - b.x, a.y - b.y);
const mul = (a: Point, k: number) => v(a.x * k, a.y * k);
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const len = (a: Point) => Math.hypot(a.x, a.y);
const rot90 = (a: Point) => v(-a.y, a.x);
const mid = (a: Point, b: Point) => v((a.x + b.x) / 2, (a.y + b.y) / 2);
const unitOr = (a: Point, fallback: Point): Point => {
  const l = len(a);
  return l > EPS ? mul(a, 1 / l) : fallback;
};
/** The point on the line through `a` (direction `dir`, a unit vector) nearest `p`. */
const foot = (p: Point, a: Point, dir: Point) => add(a, mul(dir, dot(sub(p, a), dir)));
/** `p` mirrored in the line through `a` with direction `dir`. */
const reflect = (p: Point, a: Point, dir: Point) => sub(mul(foot(p, a, dir), 2), p);
/** 1 when the corners go counterclockwise (y up), −1 when clockwise. */
const turning = (corners: readonly Point[]) => (signedArea(corners) >= 0 ? 1 : -1);
const average = (corners: readonly Point[]) =>
  v(corners.reduce((s, p) => s + p.x, 0) / corners.length, corners.reduce((s, p) => s + p.y, 0) / corners.length);
/** A length made a whole number (at least 1), keeping its sign. */
const wholeOf = (n: number) => (n < 0 ? -1 : 1) * Math.max(1, Math.round(Math.abs(n)));
/** Whole numbers near `n` (at least 1): the two either side, and one more each way. */
const wholeNear = (n: number) => {
  const out: number[] = [];
  for (let r = Math.floor(n) - 1; r <= Math.ceil(n) + 1; r++) if (r >= 1) out.push(r);
  return out;
};
const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9 && Math.round(n) >= 1;
const at = <T>(list: readonly T[], i: number) => list[((i % list.length) + list.length) % list.length]!;

// ---------------------------------------------------------------- what a constraint is

/** How many corners each constraint needs (0: any number from 3). */
const CORNERS: Record<ConstraintKind, number> = {
  parallelogram: 4,
  rhombus: 4,
  rectangle: 4,
  square: 4,
  kite: 4,
  isosceles: 3,
  equilateral: 3,
  regular: 0,
  right: 3,
};
const NEEDS_CORNER = new Set<ConstraintKind>(["kite", "isosceles", "right"]);

export function isConstraintKind(value: unknown): value is ConstraintKind {
  return typeof value === "string" && (CONSTRAINT_KINDS as readonly string[]).includes(value);
}

/** Whether a constraint makes sense for a polygon with this many corners. */
export function constraintFits(c: FigureConstraint, corners: number): boolean {
  const need = CORNERS[c.kind];
  if (need && need !== corners) return false;
  if (!NEEDS_CORNER.has(c.kind)) return c.at === undefined;
  return c.at !== undefined && Number.isInteger(c.at) && c.at >= 0 && c.at < corners;
}

/** What a constraint keeps a shape as, in words: "rectangle", "regular pentagon", "isosceles triangle". */
export function constraintNoun(c: FigureConstraint, corners: number): string {
  switch (c.kind) {
    case "isosceles":
      return "isosceles triangle";
    case "equilateral":
      return "equilateral triangle";
    case "right":
      return "right triangle";
    case "regular":
      return `regular ${polygonKind(corners).toLowerCase()}`;
    default:
      return c.kind;
  }
}

/** "a rectangle", "an isosceles triangle". */
export function withArticle(noun: string): string {
  return `${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`;
}

/** A polygon's constraint, if it has one that fits it. */
export function constraintOf(figure: Figure): FigureConstraint | undefined {
  if (figure.type !== "polygon" || !figure.constraint) return undefined;
  return constraintFits(figure.constraint, figure.vertexIds.length) ? figure.constraint : undefined;
}

/** Whether these corners are what the constraint says they are (to a millionth of their size). */
export function constraintHolds(c: FigureConstraint, corners: readonly Point[]): boolean {
  const n = corners.length;
  if (!constraintFits(c, n)) return false;
  const sides = corners.map((p, i) => distanceBetween(p, at(corners, i + 1)));
  const size = Math.max(1, ...sides);
  const tol = 1e-6 * size;
  const same = (a: number, b: number) => Math.abs(a - b) <= tol;
  const allSidesEqual = sides.every((s) => same(s, sides[0]!));
  const parallelogram = () => n === 4 && len(sub(add(corners[0]!, corners[2]!), add(corners[1]!, corners[3]!))) <= tol;
  const rectangle = () =>
    parallelogram() && same(distanceBetween(corners[0]!, corners[2]!), distanceBetween(corners[1]!, corners[3]!));
  switch (c.kind) {
    case "parallelogram":
      return parallelogram();
    case "rhombus":
      return parallelogram() && allSidesEqual;
    case "rectangle":
      return rectangle();
    case "square":
      return rectangle() && allSidesEqual;
    case "kite": {
      const a = c.at!;
      return same(at(sides, a - 1), at(sides, a)) && same(at(sides, a + 1), at(sides, a + 2));
    }
    case "isosceles":
      return same(at(sides, c.at! - 1), at(sides, c.at!));
    case "equilateral":
      return allSidesEqual;
    case "regular": {
      const middle = average(corners);
      const r = distanceBetween(corners[0]!, middle);
      return allSidesEqual && corners.every((p) => same(distanceBetween(p, middle), r));
    }
    case "right": {
      const r = c.at!;
      const e1 = sub(at(corners, r - 1), at(corners, r));
      const e2 = sub(at(corners, r + 1), at(corners, r));
      return Math.abs(dot(e1, e2)) <= 1e-6 * Math.max(1e-12, len(e1) * len(e2));
    }
  }
}

/**
 * The constraint a polygon's corners already satisfy, most particular first
 * (a square before a rectangle), for shapes that have none of their own.
 */
export function constraintFound(corners: readonly Point[]): FigureConstraint | undefined {
  const n = corners.length;
  const tries: FigureConstraint[] =
    n === 3
      ? [
          { kind: "equilateral" },
          ...[0, 1, 2].map((i) => ({ kind: "right" as const, at: i })),
          ...[0, 1, 2].map((i) => ({ kind: "isosceles" as const, at: i })),
        ]
      : n === 4
        ? [
            { kind: "square" },
            { kind: "rectangle" },
            { kind: "rhombus" },
            { kind: "parallelogram" },
            // A kite's two corners on its line of symmetry are checked the same way, so one of each pair.
            ...[0, 1].map((i) => ({ kind: "kite" as const, at: i })),
          ]
        : [{ kind: "regular" }];
  return tries.find((c) => constraintHolds(c, corners));
}

// ---------------------------------------------------------------- dragging a corner

export interface KeptMove {
  readonly corners: Point[];
  /** "both" when whole-number sides moved it, "none" when it went where it was dragged. */
  readonly snapped: Snapped;
}

export interface KeptOptions {
  /** Whole-number sides (the setting, flipped while Ctrl is held). */
  readonly whole: boolean;
  /** How far (in the geometry's units) a corner may hop to make two sides whole at once. */
  readonly capture: number;
}

/** Where `p` goes to make both its sides to `a` and `b` whole numbers: the nearest such place within `capture`. */
function bothWhole(a: Point, b: Point, p: Point, capture: number): Point | null {
  let best: Point | null = null;
  for (const ra of wholeNear(distanceBetween(p, a)))
    for (const rb of wholeNear(distanceBetween(p, b)))
      for (const c of circleCrossings(a, ra, b, rb)) {
        const d = distanceBetween(c, p);
        if (d <= capture + EPS && (!best || d < distanceBetween(best, p))) best = c;
      }
  return best;
}

/** `p` moved along the line from `a` so the side from `a` is a whole number long. */
function oneWhole(a: Point, p: Point): Point {
  const d = distanceBetween(a, p);
  if (d < EPS) return p;
  return add(a, mul(sub(p, a), Math.max(1, Math.round(d)) / d));
}

/**
 * Where a point slides along a line (through `origin`, direction `dir`) so it's
 * a whole number from `other`: `t` is how far along it is now. Keeps it on the
 * same side of `other`'s foot on the line.
 */
function wholeAlong(origin: Point, dir: Point, other: Point, t: number): number {
  const f = dot(sub(other, origin), dir);
  const w = len(sub(other, foot(other, origin, dir)));
  const along = t - f;
  const l = Math.hypot(along, w);
  let target = Math.max(1, Math.round(l));
  if (target <= w) target = Math.floor(w) + 1;
  return f + (along < 0 ? -1 : 1) * Math.sqrt(Math.max(0, target * target - w * w));
}

/**
 * The polygon with corner `index` dragged to `to`, kept as `c` says. Corners
 * a constraint doesn't fit are just moved.
 */
export function moveKept(
  c: FigureConstraint,
  corners: readonly Point[],
  index: number,
  to: Point,
  options: KeptOptions,
): KeptMove {
  const n = corners.length;
  const out = [...corners];
  const i = ((index % n) + n) % n;
  if (!constraintFits(c, n)) {
    out[i] = to;
    return { corners: out, snapped: "none" };
  }
  const set = (k: number, p: Point) => {
    out[((k % n) + n) % n] = p;
  };
  const o = turning(corners);
  let snapped: Snapped = "none";

  switch (c.kind) {
    case "regular":
    case "equilateral": {
      const middle = average(corners);
      const from = sub(corners[i]!, middle);
      let target = sub(to, middle);
      if (options.whole && len(target) > EPS) {
        const side = 2 * len(target) * Math.sin(Math.PI / n);
        target = mul(target, Math.max(1, Math.round(side)) / side);
        snapped = "both";
      }
      if (len(from) < EPS) {
        // Shrunk to a point: built afresh around its middle.
        const r = len(target);
        const start = Math.atan2(target.y, target.x);
        for (let k = 0; k < n; k++) {
          const a = start + (o * 2 * Math.PI * (k - i)) / n;
          set(k, add(middle, v(r * Math.cos(a), r * Math.sin(a))));
        }
        break;
      }
      // Turned and scaled about the middle (complex multiplication by target / from).
      const d = dot(from, from);
      const zr = (target.x * from.x + target.y * from.y) / d;
      const zi = (target.y * from.x - target.x * from.y) / d;
      for (let k = 0; k < n; k++) {
        const r = sub(corners[k]!, middle);
        set(k, add(middle, v(r.x * zr - r.y * zi, r.x * zi + r.y * zr)));
      }
      break;
    }
    case "square": {
      const q = at(corners, i + 2);
      let p = to;
      const d = distanceBetween(p, q);
      if (options.whole && d > EPS) {
        const side = d / Math.SQRT2;
        p = add(q, mul(sub(p, q), (Math.max(1, Math.round(side)) * Math.SQRT2) / d));
        snapped = "both";
      }
      const m = mid(p, q);
      const h = rot90(sub(p, m));
      set(i, p);
      set(i + 1, add(m, mul(h, o)));
      set(i + 3, sub(m, mul(h, o)));
      break;
    }
    case "rectangle": {
      const q = at(corners, i + 2);
      const e3guess = sub(at(corners, i + 3), q);
      const e1 = unitOr(sub(at(corners, i + 1), q), unitOr(rot90(e3guess), v(1, 0)));
      const perp = rot90(e1);
      const e3 = dot(perp, e3guess) < 0 ? mul(perp, -1) : perp;
      let a = dot(sub(to, q), e1);
      let b = dot(sub(to, q), e3);
      if (options.whole) {
        a = wholeOf(a);
        b = wholeOf(b);
        snapped = "both";
      }
      set(i + 1, add(q, mul(e1, a)));
      set(i + 3, add(q, mul(e3, b)));
      set(i, add(q, add(mul(e1, a), mul(e3, b))));
      break;
    }
    case "rhombus": {
      const q = at(corners, i + 2);
      const a1 = at(corners, i + 1);
      const a3 = at(corners, i + 3);
      const half = sub(a1, mid(a1, a3));
      const h = len(half);
      let p = to;
      if (options.whole) {
        const dl = distanceBetween(p, q);
        const side = Math.hypot(dl / 2, h);
        let target = Math.max(1, Math.round(side));
        if (target <= h) target = Math.floor(h) + 1;
        const newD = 2 * Math.sqrt(target * target - h * h);
        const dir = unitOr(sub(p, q), unitOr(sub(corners[i]!, q), v(1, 0)));
        p = add(q, mul(dir, newD));
        snapped = "both";
      }
      const m = mid(p, q);
      const across = unitOr(rot90(sub(p, q)), unitOr(half, v(0, 1)));
      const side = dot(half, rot90(sub(corners[i]!, q))) < 0 ? -1 : 1;
      set(i, p);
      set(i + 1, add(m, mul(across, h * side)));
      set(i + 3, sub(m, mul(across, h * side)));
      break;
    }
    case "parallelogram": {
      const prev = at(corners, i - 1);
      const next = at(corners, i + 1);
      let p = to;
      if (options.whole) {
        p = bothWhole(prev, next, to, options.capture) ?? oneWhole(prev, to);
        snapped = isWhole(distanceBetween(p, prev)) && isWhole(distanceBetween(p, next)) ? "both" : "one";
      }
      set(i, p);
      set(i + 2, sub(add(prev, next), p));
      break;
    }
    case "kite": {
      const a = c.at!;
      const x = at(corners, a);
      const z = at(corners, a + 2);
      const ax = unitOr(sub(x, z), unitOr(rot90(sub(at(corners, a + 1), at(corners, a + 3))), v(0, 1)));
      if (i === a || i === (a + 2) % n) {
        // On the line of symmetry: it slides along it.
        let t = dot(sub(to, z), ax);
        if (options.whole) {
          t = wholeAlong(z, ax, at(corners, a + 1), t);
          snapped = "both";
        }
        set(i, add(z, mul(ax, t)));
        break;
      }
      let p = to;
      if (options.whole) {
        p = bothWhole(x, z, to, options.capture) ?? oneWhole(x, to);
        snapped = isWhole(distanceBetween(p, x)) && isWhole(distanceBetween(p, z)) ? "both" : "one";
      }
      set(i, p);
      set(i + 2, reflect(p, z, ax));
      break;
    }
    case "isosceles": {
      const a = c.at!;
      const apex = at(corners, a);
      const b = at(corners, a + 1);
      const cc = at(corners, a + 2);
      const m = mid(b, cc);
      const ax = unitOr(sub(apex, m), rot90(unitOr(sub(cc, b), v(1, 0))));
      if (i === a) {
        let t = dot(sub(to, m), ax);
        if (options.whole) {
          t = wholeAlong(m, ax, b, t);
          snapped = "both";
        }
        set(i, add(m, mul(ax, t)));
        break;
      }
      // A corner of the base: its partner mirrors it in the line of symmetry.
      let p = to;
      if (options.whole) {
        const across = rot90(ax);
        const along0 = dot(sub(to, apex), ax);
        const side0 = dot(sub(to, apex), across);
        let best: Point | null = null;
        for (const leg of wholeNear(distanceBetween(to, apex)))
          for (const base of wholeNear(2 * Math.abs(side0))) {
            if (leg <= base / 2) continue;
            const along = (along0 < 0 ? -1 : 1) * Math.sqrt(leg * leg - (base / 2) ** 2);
            const cand = add(apex, add(mul(ax, along), mul(across, ((side0 < 0 ? -1 : 1) * base) / 2)));
            const d = distanceBetween(cand, to);
            if (d <= options.capture + EPS && (!best || d < distanceBetween(best, to))) best = cand;
          }
        p = best ?? oneWhole(apex, to);
        snapped = best ? "both" : "one";
      }
      set(i, p);
      set(i === (a + 1) % n ? a + 2 : a + 1, reflect(p, apex, ax));
      break;
    }
    case "right": {
      const r = c.at!;
      const corner = at(corners, r);
      const a = at(corners, r - 1);
      const b = at(corners, r + 1);
      if (i === r) {
        // Round the circle with the other two at the ends of a diameter: the angle stays 90.
        const m = mid(a, b);
        const radius = distanceBetween(a, b) / 2;
        const dir = unitOr(sub(to, m), unitOr(sub(corner, m), rot90(unitOr(sub(b, a), v(1, 0)))));
        let p = add(m, mul(dir, radius));
        if (options.whole && radius > EPS) {
          let best: { at: Point; whole: number; d: number } | null = null;
          for (const end of [a, b])
            for (const l of wholeNear(distanceBetween(p, end)))
              for (const cand of circleCrossings(end, l, m, radius)) {
                const d = distanceBetween(cand, p);
                if (d > options.capture + EPS || distanceBetween(cand, a) < 1e-9 || distanceBetween(cand, b) < 1e-9)
                  continue;
                const w = [a, b].filter((e) => isWhole(distanceBetween(cand, e))).length;
                if (!best || w > best.whole || (w === best.whole && d < best.d)) best = { at: cand, whole: w, d };
              }
          if (best) {
            p = best.at;
            snapped = best.whole === 2 ? "both" : "one";
          }
        }
        set(i, p);
        break;
      }
      // A leg's far end slides along the leg.
      const other = i === (r + n - 1) % n ? b : a;
      const dir = unitOr(sub(corners[i]!, corner), unitOr(rot90(sub(other, corner)), v(1, 0)));
      let t = dot(sub(to, corner), dir);
      if (options.whole) {
        const q = distanceBetween(other, corner);
        const near = wholeOf(t);
        const nearby = [near - 1, near, near + 1].filter((k) => Math.abs(k) >= 1 && Math.sign(k) === Math.sign(near));
        const pythagorean = nearby.find((k) => isWhole(Math.hypot(k, q)) && Math.abs(k - t) <= options.capture);
        t = pythagorean ?? near;
        snapped = "both";
      }
      set(i, add(corner, mul(dir, t)));
      break;
    }
  }
  return { corners: out.map((p) => v(clean(p.x), clean(p.y))), snapped };
}

/** The first polygon with a constraint that has this corner, and where the corner is in it. */
export function keptFigureOf(content: GeoContent, pointId: string): { figure: Figure; index: number } | null {
  for (const f of content.figures) {
    if (f.type !== "polygon" || !constraintOf(f)) continue;
    const index = f.vertexIds.indexOf(pointId);
    if (index >= 0) return { figure: f, index };
  }
  return null;
}

/** Puts a polygon's corners where `corners` says. */
export function placeCorners(content: GeoContent, figure: Figure, corners: readonly Point[]): GeoContent {
  if (figure.type !== "polygon") return content;
  const to = new Map<string, Point>();
  figure.vertexIds.forEach((id, k) => {
    const p = corners[k];
    if (p) to.set(id, p);
  });
  return movePoints(content, to);
}

/**
 * Corner `pointId` dragged to `pointer` when it's a corner of a polygon with a
 * constraint (null when it isn't). Free, the pointer is rounded to `precision`
 * first, as a free corner is.
 */
export function dragKeptCorner(
  content: GeoContent,
  pointId: string,
  pointer: Point,
  options: KeptOptions & { precision: number },
): { content: GeoContent; x: number; y: number; snapped: Snapped } | null {
  const kept = keptFigureOf(content, pointId);
  if (!kept || kept.figure.type !== "polygon") return null;
  const corners = figurePoints(kept.figure, pointsById(content));
  const to = options.whole ? pointer : v(roundTo(pointer.x, options.precision), roundTo(pointer.y, options.precision));
  const moved = moveKept(constraintOf(kept.figure)!, corners, kept.index, to, options);
  const p = moved.corners[kept.index]!;
  return { content: placeCorners(content, kept.figure, moved.corners), x: p.x, y: p.y, snapped: moved.snapped };
}

/**
 * How far a side of a polygon with a constraint moves when it's dragged by
 * `d`, and which points move: a parallelogram's side slides any way (its
 * neighbors stretch); a rectangle's only straight out or in, so its corners
 * stay square; any other kept shape moves whole, since sliding one side would
 * break it. Null for a shape with no constraint.
 */
export function keptSideSlide(
  content: GeoContent,
  figure: Figure,
  index: number,
  d: Point,
): { ids: readonly string[]; d: Point } | null {
  const c = constraintOf(figure);
  if (!c || figure.type !== "polygon") return null;
  const n = figure.vertexIds.length;
  const ends = [figure.vertexIds[index % n]!, figure.vertexIds[(index + 1) % n]!];
  if (c.kind === "parallelogram") return { ids: ends, d };
  if (c.kind === "rectangle") {
    const byId = pointsById(content);
    const a = byId.get(ends[0]!);
    const b = byId.get(ends[1]!);
    if (!a || !b) return { ids: ends, d };
    const normal = unitOr(rot90(sub(b, a)), v(0, 1));
    return { ids: ends, d: mul(normal, dot(d, normal)) };
  }
  return { ids: figure.vertexIds, d };
}

// ---------------------------------------------------------------- keeping constraints true

/**
 * Takes the constraint off any polygon that's no longer what it says (a corner
 * it shares with another shape was moved by that shape, or a corner was typed),
 * so a constraint is always true. Gives the polygons freed.
 */
export function dropBrokenConstraints(content: GeoContent): { content: GeoContent; freed: Figure[] } {
  const byId = pointsById(content);
  const freed: Figure[] = [];
  const figures = content.figures.map((f) => {
    if (f.type !== "polygon" || !f.constraint) return f;
    const c = constraintOf(f);
    if (c && constraintHolds(c, figurePoints(f, byId))) return f;
    freed.push(f);
    const { constraint: _gone, ...rest } = f;
    return rest;
  });
  return freed.length ? { content: { ...content, figures }, freed } : { content, freed };
}

/** Polygons given a constraint (or, undefined, freed of theirs). */
export function setConstraints(
  content: GeoContent,
  figureIds: Iterable<string>,
  c: FigureConstraint | undefined,
): GeoContent {
  const wanted = new Set(figureIds);
  return {
    ...content,
    figures: content.figures.map((f) => {
      if (!wanted.has(f.id) || f.type !== "polygon") return f;
      const { constraint: _old, ...rest } = f;
      return c && constraintFits(c, f.vertexIds.length) ? { ...rest, constraint: c } : rest;
    }),
  };
}

// ---------------------------------------------------------------- typing a side or an angle

export type KeptSolve = { readonly corners: Point[] } | { readonly error: string };

/** Corners scaled by `k` about `about`. */
function scaleAbout(corners: readonly Point[], about: Point, k: number): Point[] {
  return corners.map((p) => add(about, mul(sub(p, about), k)));
}

/**
 * Side `index` of a polygon kept as `c` made `length` long, the rest changing
 * to keep it: every side of a rhombus, square or regular polygon (it's scaled);
 * a rectangle's or parallelogram's opposite side follows; both equal sides of
 * an isosceles triangle or kite (the corner between them slides along the line
 * of symmetry); a right triangle's leg slides its far end along it, and its
 * hypotenuse scales it about the right angle.
 */
export function keptSideLength(
  c: FigureConstraint,
  corners: readonly Point[],
  names: readonly string[],
  index: number,
  length: number,
  keepCenter: boolean,
): KeptSolve {
  const n = corners.length;
  const i = ((index % n) + n) % n;
  const a = corners[i]!;
  const b = at(corners, i + 1);
  const now = distanceBetween(a, b);
  const out = [...corners];
  const set = (k: number, p: Point) => {
    out[((k % n) + n) % n] = p;
  };
  switch (c.kind) {
    case "regular":
    case "equilateral":
    case "square":
    case "rhombus": {
      if (now < EPS) return { error: "That side has no length, so the shape can't be scaled from it." };
      return { corners: scaleAbout(corners, keepCenter ? average(corners) : a, length / now) };
    }
    case "rectangle":
    case "parallelogram": {
      const u = unitOr(sub(b, a), v(1, 0));
      const d = mul(u, length - now);
      if (keepCenter) {
        for (const k of [i, i - 1]) set(k, sub(at(corners, k), mul(d, 0.5)));
        for (const k of [i + 1, i + 2]) set(k, add(at(corners, k), mul(d, 0.5)));
      } else for (const k of [i + 1, i + 2]) set(k, add(at(corners, k), d));
      return { corners: out };
    }
    case "isosceles":
    case "kite": {
      const apex = c.at!;
      // The corner between the equal sides this side is one of (an isosceles triangle's base has none).
      const owner =
        i === apex || i === (apex - 1 + n) % n
          ? apex
          : c.kind === "kite" && (i === (apex + 1) % n || i === (apex + 2) % n)
            ? (apex + 2) % n
            : null;
      if (owner === null) {
        // An isosceles triangle's base: its ends move apart or together, as far from the line of symmetry each.
        const top = corners[apex]!;
        const m = mid(at(corners, apex + 1), at(corners, apex + 2));
        const ax = unitOr(sub(top, m), rot90(unitOr(sub(at(corners, apex + 2), at(corners, apex + 1)), v(1, 0))));
        for (const k of [apex + 1, apex + 2]) {
          const p = at(corners, k);
          const across = sub(p, foot(p, top, ax));
          set(
            k,
            add(foot(p, top, ax), mul(unitOr(across, k === apex + 1 ? rot90(ax) : mul(rot90(ax), -1)), length / 2)),
          );
        }
        return { corners: out };
      }
      // Both equal sides: the corner between them slides along the line of symmetry.
      const left = at(corners, owner - 1);
      const right = at(corners, owner + 1);
      const m = mid(left, right);
      const w = distanceBetween(left, right) / 2;
      if (length <= w + 1e-9)
        return {
          error: `Sides ${names[(owner - 1 + n) % n]}${names[owner]} and ${names[owner]}${names[(owner + 1) % n]} are kept equal, so they have to be longer than ${formatMeasure(w)}, half the distance between ${names[(owner - 1 + n) % n]} and ${names[(owner + 1) % n]}.`,
        };
      const ax = unitOr(sub(corners[owner]!, m), unitOr(rot90(sub(right, left)), v(0, 1)));
      set(owner, add(m, mul(ax, Math.sqrt(length * length - w * w))));
      return { corners: out };
    }
    case "right": {
      const r = c.at!;
      const corner = corners[r]!;
      if (i === r || i === (r - 1 + n) % n) {
        // A leg: its far end slides along it.
        const far = i === r ? (r + 1) % n : (r - 1 + n) % n;
        const dir = unitOr(sub(corners[far]!, corner), v(1, 0));
        set(far, add(corner, mul(dir, length)));
        return { corners: out };
      }
      if (now < EPS) return { error: "That side has no length, so the triangle can't be scaled from it." };
      return { corners: scaleAbout(corners, corner, length / now) };
    }
  }
}

/** Rotates `p` about `center` by `degrees` counterclockwise. */
function turn(p: Point, center: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  const d = sub(p, center);
  return add(center, v(d.x * Math.cos(a) - d.y * Math.sin(a), d.x * Math.sin(a) + d.y * Math.cos(a)));
}

/**
 * The angle at corner `index` of a polygon kept as `c` made `degrees`. A
 * parallelogram or rhombus leans (its opposite corner follows); an isosceles
 * triangle or a kite keeps its symmetry; a right triangle's other acute angle
 * follows. A rectangle's, square's or regular polygon's angles can't change.
 */
export function keptAngle(
  c: FigureConstraint,
  corners: readonly Point[],
  names: readonly string[],
  index: number,
  degrees: number,
): KeptSolve {
  const n = corners.length;
  const i = ((index % n) + n) % n;
  const o = turning(corners);
  const out = [...corners];
  const set = (k: number, p: Point) => {
    out[((k % n) + n) % n] = p;
  };
  const noun = constraintNoun(c, n);
  const fixed = (value: number) => ({
    error: `Every angle of ${withArticle(noun)} is ${formatMeasure(value)} degrees. Free the shape first to change one.`,
  });
  switch (c.kind) {
    case "rectangle":
    case "square":
      return fixed(90);
    case "regular":
    case "equilateral":
      return fixed(((n - 2) * 180) / n);
    case "parallelogram":
    case "rhombus": {
      if (degrees >= 180) return { error: `The angles of ${withArticle(noun)} are less than 180 degrees.` };
      // The next side turns about the corner (keeping its length); the opposite corner follows.
      const corner = corners[i]!;
      const prev = at(corners, i - 1);
      const next = at(corners, i + 1);
      const dir = unitOr(sub(prev, corner), v(1, 0));
      const nextAt = add(
        corner,
        mul(unitOr(sub(turn(add(corner, dir), corner, -o * degrees), corner), v(1, 0)), distanceBetween(corner, next)),
      );
      set(i + 1, nextAt);
      set(i + 2, sub(add(prev, nextAt), corner));
      return { corners: out };
    }
    case "isosceles":
    case "kite": {
      const apex = c.at!;
      const onAxis = i === apex || (c.kind === "kite" && i === (apex + 2) % n);
      if (onAxis) {
        if (degrees >= 180)
          return { error: `The angle at ${names[i]} has to be less than 180 degrees to keep the shape.` };
        // Its two sides open or close evenly about the line of symmetry, keeping their length.
        const corner = corners[i]!;
        const left = at(corners, i - 1);
        const right = at(corners, i + 1);
        const ax = unitOr(sub(mid(left, right), corner), unitOr(rot90(sub(right, left)), v(0, -1)));
        const l = distanceBetween(corner, right);
        const toward = add(corner, mul(ax, l));
        // Going round the shape's way, the next side is the previous one turned back by the angle.
        set(i + 1, turn(toward, corner, (-o * degrees) / 2));
        set(i - 1, turn(toward, corner, (o * degrees) / 2));
        return { corners: out };
      }
      if (c.kind === "isosceles") {
        // A base angle: the top slides along the line of symmetry; the base stays.
        if (degrees >= 90)
          return {
            error: `The two angles at the base of an isosceles triangle are equal, so each is less than 90 degrees.`,
          };
        const b = at(corners, apex + 1);
        const cc = at(corners, apex + 2);
        const m = mid(b, cc);
        const ax = unitOr(sub(corners[apex]!, m), rot90(unitOr(sub(cc, b), v(1, 0))));
        const h = (distanceBetween(b, cc) / 2) * Math.tan((degrees * Math.PI) / 180);
        set(apex, add(m, mul(ax, h)));
        return { corners: out };
      }
      // A kite's corner off its line of symmetry: the far corner on the line slides along it.
      const x = corners[apex]!;
      const z = at(corners, apex + 2);
      const y = corners[i]!;
      const ax = unitOr(sub(z, x), v(0, -1));
      const fromX = unitOr(sub(x, y), v(1, 0));
      const s = Math.sign(dot(rot90(fromX), sub(z, y))) || 1;
      const d = sub(turn(add(y, fromX), y, s * degrees), y);
      // Where the ray from y along d meets the line of symmetry.
      const denom = d.x * ax.y - d.y * ax.x;
      const t = Math.abs(denom) < EPS ? -1 : ((x.x - y.x) * ax.y - (x.y - y.y) * ax.x) / denom;
      if (!(t > EPS) || dot(sub(add(y, mul(d, t)), x), ax) <= EPS)
        return {
          error: `With ${names[apex]}, ${names[i]} and ${names[(i + 2) % n]} where they are, the angle at ${names[i]} can't be ${formatMeasure(degrees)} degrees. Try a smaller angle.`,
        };
      set(apex + 2, add(y, mul(d, t)));
      return { corners: out };
    }
    case "right": {
      const r = c.at!;
      if (i === r)
        return { error: `The angle at ${names[r]} is kept at 90 degrees. Free the shape first to change it.` };
      if (degrees >= 90)
        return { error: "In a right triangle the other two angles add up to 90 degrees, so each is less than 90." };
      // This angle's corner and the right angle stay; the other leg's end slides along it.
      const corner = corners[r]!;
      const far = i === (r + 1) % n ? (r - 1 + n) % n : (r + 1) % n;
      const dir = unitOr(sub(corners[far]!, corner), v(0, 1));
      const leg = distanceBetween(corners[i]!, corner) * Math.tan((degrees * Math.PI) / 180);
      set(far, add(corner, mul(dir, leg)));
      return { corners: out };
    }
  }
}

/** A polygon's constraint and its corners' names, for typing a side or an angle (null when it has none). */
export function keptParts(
  figure: Figure,
  byId: ReadonlyMap<string, GeoPoint>,
): { c: FigureConstraint; corners: GeoPoint[]; names: string[] } | null {
  const c = constraintOf(figure);
  if (!c) return null;
  const corners = figurePoints(figure, byId);
  return { c, corners, names: corners.map((p) => p.name) };
}
