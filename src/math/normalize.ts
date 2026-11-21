/**
 * Tidying a polygon up (docs/geometry-spec.md, sections 4.4 and 6): Reset
 * angles makes its angles equal (a rectangle, an equilateral triangle, an
 * equiangular polygon), Reset sides makes its sides equal (a rhombus, an
 * equilateral polygon), both together a regular polygon; Snap to whole sides
 * moves it to the nearest shape whose sides are all whole numbers; Scale grows
 * or shrinks it. Each keeps the shape where it was, about as big, and turned
 * about the same way, so it doesn't jump. Pure; never gives NaN.
 */
import type { FigureConstraint, Point } from "../doc/types";
import { constraintFound, constraintHolds } from "./geoConstraints";
import {
  ANGLE_TOLERANCE,
  LENGTH_TOLERANCE,
  centroid,
  distanceBetween,
  interiorAngles,
  perimeter,
  polygonArea,
  sideLengths,
  signedArea,
} from "./geoMeasure";
import { clean } from "./geoShapes";
import { parseLength } from "./geoSolve";

const EPS = 1e-12;
const TAU = 2 * Math.PI;
const v = (x: number, y: number): Point => ({ x, y });
const tidy = (corners: readonly Point[]) => corners.map((p) => v(clean(p.x), clean(p.y)));

/** 1 when the corners go counterclockwise (y up), −1 when clockwise. */
const turning = (corners: readonly Point[]) => (signedArea(corners) >= 0 ? 1 : -1);

/** The corners walked out from (0, 0) along each side in turn: `lengths[k]` in direction `angles[k]` (radians). */
function walk(lengths: readonly number[], angles: readonly number[]): Point[] {
  const out: Point[] = [v(0, 0)];
  for (let k = 0; k < lengths.length - 1; k++) {
    const p = out[k]!;
    out.push(v(p.x + lengths[k]! * Math.cos(angles[k]!), p.y + lengths[k]! * Math.sin(angles[k]!)));
  }
  return out;
}

/** Corners moved so their middle (center of area) is at `to`. */
function centeredOn(corners: readonly Point[], to: Point): Point[] {
  const c = centroid(corners);
  return corners.map((p) => v(p.x + to.x - c.x, p.y + to.y - c.y));
}

/** Corners scaled by `k` about their middle. */
function scaledAbout(corners: readonly Point[], k: number): Point[] {
  const c = centroid(corners);
  return corners.map((p) => v(c.x + (p.x - c.x) * k, c.y + (p.y - c.y) * k));
}

/**
 * The turn of the first side when side k is meant to point `step * k`
 * further round (a regular polygon's sides each turn by 360 / n degrees):
 * chosen so the longest side keeps its direction exactly, so a shape with a
 * flat bottom keeps it flat.
 */
function bestStart(corners: readonly Point[], step: number): number {
  let best = -1;
  let start = 0;
  corners.forEach((p, k) => {
    const q = corners[(k + 1) % corners.length]!;
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (l > best + 1e-9) {
      best = l;
      start = Math.atan2(q.y - p.y, q.x - p.x) - step * k;
    }
  });
  return best > EPS ? start : 0;
}

/** How big a shape of nothing (every corner in one place) is made: sides of 1. */
function sizeOf(corners: readonly Point[]): { perimeter: number; area: number } {
  const p = perimeter(corners);
  return { perimeter: p > EPS ? p : corners.length, area: polygonArea(corners) };
}

/** A whole number at least 1. */
const whole = (n: number) => Math.max(1, Math.round(n));

export interface ResetOptions {
  /** The geometry's Whole sides is on: the result's equal sides are whole numbers too. */
  readonly whole?: boolean;
}

/**
 * Reset angles: every angle made the same, (n − 2) × 180 / n degrees (60 for
 * a triangle, 90 for a quadrilateral, 108 for a pentagon), each side keeping
 * its direction and its length as nearly as a closed shape allows (a
 * rectangle takes the average of each pair of opposite sides). It keeps its
 * area (its perimeter, if it has none) and its middle.
 */
export function resetAngles(corners: readonly Point[], options: ResetOptions = {}): Point[] {
  const n = corners.length;
  if (n < 3) return tidy(corners);
  const o = turning(corners);
  const step = (o * TAU) / n;
  const start = bestStart(corners, step);
  const angles = corners.map((_, k) => start + step * k);
  const now = sideLengths(corners);
  // The nearest lengths that close the shape: take away what doesn't (least squares; with
  // sides turning evenly, D Dᵀ is n/2 times the identity).
  let cx = 0;
  let cy = 0;
  now.forEach((l, k) => {
    cx += l * Math.cos(angles[k]!);
    cy += l * Math.sin(angles[k]!);
  });
  let lengths = now.map((l, k) => l - (2 / n) * (cx * Math.cos(angles[k]!) + cy * Math.sin(angles[k]!)));
  const mean = now.reduce((s, l) => s + l, 0) / n;
  // A side that would vanish or turn back: all sides the same instead (a regular polygon).
  if (lengths.some((l) => !(l > 0.05 * mean))) lengths = now.map(() => (mean > EPS ? mean : 1));
  let shape = walk(lengths, angles);
  // As big as it was: the same area, or the same perimeter when it had none (its corners in a line).
  const before = sizeOf(corners);
  const k =
    before.area > 1e-9 && polygonArea(shape) > EPS
      ? Math.sqrt(before.area / polygonArea(shape))
      : before.perimeter / Math.max(EPS, perimeter(shape));
  lengths = lengths.map((l) => l * k);
  if (options.whole) lengths = wholeLengths(lengths, n);
  shape = walk(lengths, angles);
  return tidy(centeredOn(shape, centroid(corners)));
}

/**
 * Whole-number lengths for an equiangular shape that still closes: equal
 * sides (a regular polygon) all rounded the same; a rectangle's two pairs each
 * rounded. Others (whose rounding wouldn't close) are left as they are.
 */
function wholeLengths(lengths: readonly number[], n: number): number[] {
  const first = lengths[0]!;
  if (lengths.every((l) => Math.abs(l - first) < 1e-9 * Math.max(1, first))) return lengths.map(() => whole(first));
  if (n === 4) {
    const a = whole(lengths[0]!);
    const b = whole(lengths[1]!);
    return [a, b, a, b];
  }
  return [...lengths];
}

/**
 * Reset sides: every side made the same length, its perimeter divided evenly,
 * changing the angles as little as it can. A triangle becomes equilateral; a
 * quadrilateral a rhombus leaning as it leaned (a square if its angles were
 * 90); a polygon with equal angles a regular one; any other an equilateral
 * polygon close to it. It keeps its perimeter and its middle.
 */
export function resetSides(corners: readonly Point[], options: ResetOptions = {}): Point[] {
  const n = corners.length;
  if (n < 3) return tidy(corners);
  const o = turning(corners);
  const before = sizeOf(corners);
  const s = options.whole ? whole(before.perimeter / n) : before.perimeter / n;
  const middle = centroid(corners);
  const regular = () => {
    const step = (o * TAU) / n;
    const start = bestStart(corners, step);
    return walk(
      corners.map(() => s),
      corners.map((_, k) => start + step * k),
    );
  };
  if (n === 3) return tidy(centeredOn(regular(), middle));

  if (n === 4) {
    // A rhombus: each pair of opposite sides keeps its (average) direction.
    const dir = (k: number) => {
      const p = corners[k]!;
      const q = corners[(k + 1) % 4]!;
      const l = distanceBetween(p, q);
      return l < EPS ? v(0, 0) : v((q.x - p.x) / l, (q.y - p.y) / l);
    };
    const pair = (k: number) => {
      const a = dir(k);
      const b = dir(k + 2);
      return v(a.x - b.x, a.y - b.y);
    };
    const u0 = pair(0);
    const u1 = pair(1);
    const a0 = Math.hypot(u0.x, u0.y) < EPS ? bestStart(corners, (o * TAU) / 4) : Math.atan2(u0.y, u0.x);
    let a1 = Math.hypot(u1.x, u1.y) < EPS ? a0 + (o * Math.PI) / 2 : Math.atan2(u1.y, u1.x);
    // The turn from the first side to the second, kept between 15 and 165 degrees the shape's way round.
    let turn = ((((a1 - a0) * o) % TAU) + TAU) % TAU;
    if (turn > Math.PI) turn = TAU - turn;
    const least = (15 * Math.PI) / 180;
    turn = Math.min(Math.PI - least, Math.max(least, turn));
    // A turn within a hair of 90 degrees is 90: a square.
    if (Math.abs(turn - Math.PI / 2) < (ANGLE_TOLERANCE * Math.PI) / 180) turn = Math.PI / 2;
    a1 = a0 + o * turn;
    return tidy(centeredOn(walk([s, s, s, s], [a0, a1, a0 + Math.PI, a1 + Math.PI]), middle));
  }

  const target = ((n - 2) * 180) / n;
  if (interiorAngles(corners).every((a) => Math.abs(a - target) < ANGLE_TOLERANCE))
    return tidy(centeredOn(regular(), middle));
  // Any other: its sides as arrows, made s long each, nudged in turn until they join up.
  let arrows = corners.map((p, k) => {
    const q = corners[(k + 1) % n]!;
    return v(q.x - p.x, q.y - p.y);
  });
  const fallback = regular();
  arrows = arrows.map((a, k) => {
    const l = Math.hypot(a.x, a.y);
    if (l > EPS) return v((a.x / l) * s, (a.y / l) * s);
    const f = fallback[(k + 1) % n]!;
    const g = fallback[k]!;
    return v(f.x - g.x, f.y - g.y);
  });
  for (let round = 0; round < 2000; round++) {
    const gap = arrows.reduce((sum, a) => v(sum.x + a.x, sum.y + a.y), v(0, 0));
    if (Math.hypot(gap.x, gap.y) < 1e-13 * s * n) break;
    arrows = arrows.map((a) => {
      const b = v(a.x - gap.x / n, a.y - gap.y / n);
      const l = Math.hypot(b.x, b.y);
      return l < EPS ? a : v((b.x / l) * s, (b.y / l) * s);
    });
  }
  const gap = arrows.reduce((sum, a) => v(sum.x + a.x, sum.y + a.y), v(0, 0));
  if (Math.hypot(gap.x, gap.y) > 1e-6 * s) return tidy(centeredOn(regular(), middle));
  const shape: Point[] = [v(0, 0)];
  for (let k = 0; k < n - 1; k++) shape.push(v(shape[k]!.x + arrows[k]!.x, shape[k]!.y + arrows[k]!.y));
  return tidy(centeredOn(shape, middle));
}

/**
 * What a reset shape is kept as from then on: what its new corners are
 * (equilateral, rectangle, square, rhombus, regular), or nothing for an
 * equiangular or equilateral polygon of 5 or more corners that isn't regular.
 */
export function constraintAfterReset(corners: readonly Point[]): FigureConstraint | undefined {
  const n = corners.length;
  const tries: FigureConstraint[] =
    n === 3
      ? [{ kind: "equilateral" }]
      : n === 4
        ? [{ kind: "square" }, { kind: "rectangle" }, { kind: "rhombus" }]
        : [{ kind: "regular" }];
  return tries.find((c) => constraintHolds(c, corners));
}

// ---------------------------------------------------------------- whole-number sides

/** Every Pythagorean triple (a < b < c) with c at most `most`. */
export function pythagoreanTriples(most: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let m = 2; m * m < most; m++)
    for (let k = 1; k < m; k++) {
      if ((m - k) % 2 === 0 || gcd(m, k) !== 1) continue;
      const a = m * m - k * k;
      const b = 2 * m * k;
      const c = m * m + k * k;
      for (let t = 1; t * c <= most; t++) out.push([Math.min(a, b) * t, Math.max(a, b) * t, c * t]);
    }
  return out.sort((x, y) => x[2] - y[2] || x[0] - y[0]);
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

export type WholeResult =
  | {
      readonly corners: Point[];
      /** Its sides now, in order. */
      readonly sides: number[];
      /** Said with it: "the closest whole-number right triangle". Empty for nothing more. */
      readonly note: string;
      /** It already had whole sides: nothing changed. */
      readonly already: boolean;
    }
  | { readonly error: string };

/** A triangle with sides `ab`, `bc` and `ca`: A at (0, 0), B along the x-axis, C above (or below, turning clockwise). */
function triangleFrom(ab: number, bc: number, ca: number, o: number): Point[] {
  const x = (ab * ab + ca * ca - bc * bc) / (2 * ab);
  const y = Math.sqrt(Math.max(0, ca * ca - x * x));
  return [v(0, 0), v(ab, 0), v(x, o * y)];
}

/**
 * A shape (`shape`, built anywhere) put where `corners` are: turned so its
 * side 0 points the way theirs does, mirrored if they go round the other way,
 * and moved so its middle is where theirs is.
 */
export function fitLike(shape: readonly Point[], corners: readonly Point[]): Point[] {
  const mirrored = turning(shape) !== turning(corners) ? shape.map((p) => v(p.x, -p.y)) : shape;
  const a = corners[0]!;
  const b = corners[1]!;
  const want = Math.atan2(b.y - a.y, b.x - a.x);
  const have = Math.atan2(mirrored[1]!.y - mirrored[0]!.y, mirrored[1]!.x - mirrored[0]!.x);
  const t = want - have;
  const turned = mirrored.map((p) => v(p.x * Math.cos(t) - p.y * Math.sin(t), p.x * Math.sin(t) + p.y * Math.cos(t)));
  return centeredOn(turned, centroid(corners));
}

const allWhole = (sides: readonly number[]) =>
  sides.every((s) => Math.abs(s - Math.round(s)) < LENGTH_TOLERANCE / 10 && Math.round(s) >= 1);

/**
 * The nearest shape to this one whose sides are all whole numbers, the same
 * kind of shape it is (a rectangle stays a rectangle, a right triangle takes
 * the nearest Pythagorean triple), as near its middle and turned the same way.
 * `constraint` is the shape's own, if it has one; otherwise what it is is
 * worked out from its corners.
 */
export function snapToWholeSides(corners: readonly Point[], constraint?: FigureConstraint): WholeResult {
  const n = corners.length;
  const sides = sideLengths(corners);
  if (allWhole(sides))
    return { corners: tidy(corners), sides: sides.map((s) => Math.round(s)), note: "", already: true };
  const c = constraint ?? constraintFound(corners);
  const o = turning(corners);
  const done = (shape: readonly Point[], note = ""): WholeResult => {
    const out = tidy(shape);
    return { corners: out, sides: sideLengths(out).map((s) => Math.round(s * 1e6) / 1e6), note, already: false };
  };
  const scaleTo = (target: number, now: number) => done(scaledAbout(corners, target / Math.max(EPS, now)));

  if (c && (c.kind === "regular" || c.kind === "equilateral" || c.kind === "square" || c.kind === "rhombus"))
    return scaleTo(whole(sides[0]!), sides[0]!);
  if (c && (c.kind === "rectangle" || c.kind === "parallelogram")) {
    // Its two pairs of sides each made whole, its angle kept.
    const a = whole(sides[0]!);
    const b = whole(sides[1]!);
    const angle = (interiorAngles(corners)[1]! * Math.PI) / 180;
    const shape = [
      v(0, 0),
      v(a, 0),
      v(a - b * Math.cos(angle), o * b * Math.sin(angle)),
      v(-b * Math.cos(angle), o * b * Math.sin(angle)),
    ];
    return done(fitLike(shape, corners));
  }
  if (n === 3 && c?.kind === "right") {
    // The nearest Pythagorean triple, its legs along the legs it has now.
    const r = c.at!;
    const corner = corners[r]!;
    const legA = distanceBetween(corner, corners[(r + 1) % 3]!);
    const legB = distanceBetween(corner, corners[(r + 2) % 3]!);
    const hyp = Math.hypot(legA, legB);
    let best: { a: number; b: number; c: number; cost: number } | null = null;
    for (const [p, q, h] of pythagoreanTriples(Math.max(30, Math.ceil(hyp * 3))))
      for (const [a, b] of [
        [p, q],
        [q, p],
      ] as const) {
        const cost = (a - legA) ** 2 + (b - legB) ** 2;
        if (!best || cost < best.cost - 1e-12) best = { a, b, c: h, cost };
      }
    if (!best) return { error: "Couldn't find a whole-number right triangle near this one." };
    // Right angle at (0, 0), legs along the sides it had.
    const toA = unitFrom(corner, corners[(r + 1) % 3]!, v(1, 0));
    const toB = unitFrom(corner, corners[(r + 2) % 3]!, v(-toA.y, toA.x));
    const shape = [0, 1, 2].map(() => v(0, 0));
    shape[r] = v(0, 0);
    shape[(r + 1) % 3] = v(toA.x * best.a, toA.y * best.a);
    shape[(r + 2) % 3] = v(toB.x * best.b, toB.y * best.b);
    const legs = [best.a, best.b].sort((x, y) => x - y);
    return done(
      centeredOn(shape, centroid(corners)),
      `the closest whole-number right triangle: ${legs[0]}, ${legs[1]}, ${best.c}`,
    );
  }
  if (n === 3) {
    // Whole sides near each, that make a triangle (and keep equal sides equal), nearest first.
    const near = sides.map((s) => {
      const out: number[] = [];
      for (let k = Math.floor(s) - 1; k <= Math.ceil(s) + 1; k++) if (k >= 1) out.push(k);
      return out;
    });
    const isoAt = c?.kind === "isosceles" ? c.at! : null;
    let best: { abc: number[]; cost: number } | null = null;
    for (const a of near[0]!)
      for (const b of near[1]!)
        for (const cc of near[2]!) {
          const abc = [a, b, cc];
          const [x, y, z] = [...abc].sort((p, q) => p - q) as [number, number, number];
          if (x + y <= z) continue;
          if (isoAt !== null && abc[(isoAt + 2) % 3] !== abc[isoAt]) continue;
          const cost = abc.reduce((s, l, k) => s + (l - sides[k]!) ** 2, 0);
          if (!best || cost < best.cost - 1e-12) best = { abc, cost };
        }
    if (!best)
      return {
        error:
          "Couldn't find whole-number sides near these that make a triangle. Try dragging the corners apart first.",
      };
    const [ab, bc, ca] = best.abc as [number, number, number];
    return done(fitLike(triangleFrom(ab, bc, ca, o), corners));
  }
  // Any other (a kite's equal sides round alike, so it stays a kite): each side made whole.
  return wholeByRelaxing(
    corners,
    sides.map((s) => whole(s)),
  );
}

function unitFrom(a: Point, b: Point, fallback: Point): Point {
  const l = distanceBetween(a, b);
  return l < EPS ? fallback : v((b.x - a.x) / l, (b.y - a.y) / l);
}

/**
 * A polygon with these side lengths as near the corners as can be: its sides
 * as arrows, each made its length, nudged in turn until they join up.
 */
function wholeByRelaxing(corners: readonly Point[], targets: readonly number[]): WholeResult {
  const n = corners.length;
  const longest = Math.max(...targets);
  const rest = targets.reduce((s, t) => s + t, 0) - longest;
  if (longest >= rest)
    return {
      error:
        "Whole-number sides near these can't close the shape: its longest side is as long as all the others together. Try dragging the corners apart first.",
    };
  let arrows = corners.map((p, k) => {
    const q = corners[(k + 1) % n]!;
    const d = v(q.x - p.x, q.y - p.y);
    const l = Math.hypot(d.x, d.y);
    const a = (TAU * k) / n;
    return l < EPS
      ? v(Math.cos(a) * targets[k]!, Math.sin(a) * targets[k]!)
      : v((d.x / l) * targets[k]!, (d.y / l) * targets[k]!);
  });
  for (let round = 0; round < 5000; round++) {
    const gap = arrows.reduce((sum, a) => v(sum.x + a.x, sum.y + a.y), v(0, 0));
    if (Math.hypot(gap.x, gap.y) < 1e-12 * longest) break;
    arrows = arrows.map((a, k) => {
      const b = v(a.x - gap.x / n, a.y - gap.y / n);
      const l = Math.hypot(b.x, b.y);
      return l < EPS ? a : v((b.x / l) * targets[k]!, (b.y / l) * targets[k]!);
    });
  }
  const gap = arrows.reduce((sum, a) => v(sum.x + a.x, sum.y + a.y), v(0, 0));
  if (Math.hypot(gap.x, gap.y) > 1e-7 * longest)
    return {
      error: "Couldn't find whole-number sides near these that close the shape. Try dragging the corners first.",
    };
  const shape: Point[] = [v(0, 0)];
  for (let k = 0; k < n - 1; k++) shape.push(v(shape[k]!.x + arrows[k]!.x, shape[k]!.y + arrows[k]!.y));
  const out = tidy(centeredOn(shape, centroid(corners)));
  return { corners: out, sides: [...targets], note: "", already: false };
}

/** A typed scale factor ("2", "1/2", "1.5"), or why it isn't one. */
export function parseScale(text: string): { value: number } | { error: string } {
  const read = parseLength(text);
  if ("error" in read) return { error: "Type how many times as big, like 2, 1/2 or 1.5." };
  if (read.value < 0.01 || read.value > 100) return { error: "Scale by something between 1/100 and 100." };
  return read;
}

/** Corners scaled by `k` about their middle (Scale to…). */
export function scaleCorners(corners: readonly Point[], k: number): Point[] {
  return tidy(scaledAbout(corners, k));
}
