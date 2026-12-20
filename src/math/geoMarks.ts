/**
 * What's marked on a polygon, and where: its side lengths (centered on each
 * side, set outward), its angles (an arc inside each corner, a square at 90
 * degrees, the degrees along the middle of the angle), and tick marks on equal
 * sides. Pure: positions are worked out in whatever coordinates the corners
 * are given in (the drawing's, y down), so they're tested without a page.
 */
import type { Figure, FigureMarks, LabelOverride, Point } from "../doc/types";
import {
  ANGLE_TOLERANCE,
  equalGroups,
  formatMeasure,
  interiorAngles,
  LENGTH_TOLERANCE,
  sideLengths,
  signedArea,
  sidesCross,
} from "./geoMeasure";

/** A polygon from before marks: nothing measured, equal marks and letters on. */
export const NO_MEASUREMENTS: FigureMarks = { lengths: "none", angles: "none", equalMarks: true, letters: true };
/** A ready-made shape's marks: every length and angle written. */
export const ALL_MEASUREMENTS: FigureMarks = { lengths: "all", angles: "all", equalMarks: true, letters: true };

export function marksOf(figure: Figure): FigureMarks {
  if (figure.type === "circle" && figure.letterHidden) return { ...NO_MEASUREMENTS, letters: false };
  // A line, ray or segment's letters are off unless asked for.
  if (figure.type === "segment") return { ...NO_MEASUREMENTS, letters: Boolean(figure.lettersShown) };
  return figure.type === "polygon" ? (figure.marks ?? NO_MEASUREMENTS) : NO_MEASUREMENTS;
}

/** What one measurement shows: its value, text put in its place, a "?" for an unknown, a hidden one, or nothing. */
export type MeasureLabel =
  | { readonly kind: "value"; readonly text: string }
  | { readonly kind: "unknown"; readonly text: string }
  | { readonly kind: "custom"; readonly text: string }
  | { readonly kind: "hidden" };

/**
 * What side `index` (or the angle at corner `index`) shows, by its own setting
 * and its polygon's. Null: nothing is written there. Text put in a measurement's
 * place shows unless the polygon shows none; its value only when it shows all; a "?" stands in for it when the
 * polygon shows the unknowns (a puzzle: the student works the value out).
 */
export function measureLabel(
  shown: FigureMarks["lengths"],
  override: LabelOverride | undefined,
  value: string,
): MeasureLabel | null {
  if (shown === "none") return null;
  if (override && "hidden" in override) return { kind: "hidden" };
  if (override) return { kind: "custom", text: override.text };
  if (shown === "unknown") return { kind: "unknown", text: "?" };
  return shown === "all" ? { kind: "value", text: value } : null;
}

export const sideOverride = (marks: FigureMarks, index: number) => marks.sideLabels?.[String(index)];
export const angleOverride = (marks: FigureMarks, index: number) => marks.angleLabels?.[String(index)];
/** How many tick marks side `index` has been given by hand (0: none), or undefined: as its polygon's equal marks say. */
export const handTicks = (marks: FigureMarks, index: number): number | undefined => marks.sideTicks?.[String(index)];
/** How many arcs the angle at corner `index` has been given by hand (0: none), or undefined: as its polygon's angles say. */
export const handArcs = (marks: FigureMarks, index: number): number | undefined => marks.angleArcs?.[String(index)];

/** How far a side's length is set out from it, and an angle's arc's smallest and largest radius, in drawing units. */
export const SIDE_LABEL_OFFSET = 20;
export const ARC_MIN = 16;
export const ARC_MAX = 34;
/** How far apart a second and third arc (or tick) are drawn. */
export const MARK_SPACING = 5;
/** How long a tick across a side is. */
export const TICK_LENGTH = 14;

export interface SideMark {
  readonly index: number;
  /** Where its length is written: the middle of the side, set outward. */
  readonly labelAt: Point;
  readonly label: MeasureLabel | null;
  /** Tick marks across its middle (none, or one, two, three… for each group of equal sides), as line ends. */
  readonly ticks: readonly (readonly [Point, Point])[];
}

export interface AngleMark {
  readonly index: number;
  /** Its arcs (one, or two or three matching its equal angles'), each as points along it; empty for a right angle. */
  readonly arcs: readonly (readonly Point[])[];
  /** A right angle's square: three corners from one side to the other. Null for any other angle. */
  readonly square: readonly Point[] | null;
  /** Where its degrees are written, along the middle of the angle. */
  readonly labelAt: Point;
  readonly label: MeasureLabel | null;
}

export interface PolygonMarks {
  readonly sides: readonly SideMark[];
  /** Empty when the polygon's sides cross (it has no clear inside). */
  readonly angles: readonly AngleMark[];
}

const unitVector = (a: Point, b: Point) => {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
};

/**
 * How many arcs each angle gets automatically (by index; right angles, given
 * as NaN, are left out): equal angles the same number, different ones
 * different numbers, with as few arcs in all as that allows (the owner's
 * request, 2 December 2026). So an equilateral triangle has one arc at each
 * corner, and an isosceles one an arc at each base angle and two at the third.
 * Angles equal to no other may all have one arc, a plain mark of the angle,
 * when that takes fewer arcs than giving the largest group of equal ones one.
 */
export function fewestArcs(angles: readonly number[]): Map<number, number> {
  const groups = equalGroups(angles, ANGLE_TOLERANCE).sort((a, b) => b.length - a.length || a[0]! - b[0]!);
  const grouped = new Set(groups.flat());
  const singles = angles.flatMap((a, i) => (Number.isNaN(a) || grouped.has(i) ? [] : [i]));
  // Either the groups take 1, 2, 3… and the single angles the next number, or the single angles take 1 and the groups 2, 3…
  const assign = (singlesFirst: boolean) => {
    const counts = new Map<number, number>();
    const start = singlesFirst ? 2 : 1;
    groups.forEach((group, g) => group.forEach((i) => counts.set(i, start + g)));
    singles.forEach((i) => counts.set(i, singlesFirst || groups.length === 0 ? 1 : groups.length + 1));
    return counts;
  };
  const total = (counts: Map<number, number>) => [...counts.values()].reduce((sum, c) => sum + c, 0);
  const groupsFirst = assign(false);
  const singlesFirst = assign(true);
  return singles.length > 0 && total(singlesFirst) <= total(groupsFirst) ? singlesFirst : groupsFirst;
}

/** The degrees an angle reads as: "53.13°". */
export const degreesText = (n: number) => `${formatMeasure(n)}°`;

/**
 * Where everything marked on a polygon goes, with its corners in drawing
 * coordinates (`corners`, y down on screen) and in its own units (`measured`,
 * which the lengths and angles are read from). Which way round the corners go
 * in the drawing decides which side of each line is outside, so it works
 * whichever way y goes.
 */
export interface MarksSpacing {
  /** How far a side's length is set out from it (at least). */
  readonly sideOffset?: number;
  /** How far an angle's degrees are from its corner (at least). */
  readonly angleOffset?: number;
  /** How much bigger than usual the measurements are written (1: the usual size), so they're set out further. */
  readonly textScale?: number;
}

export function polygonMarks(
  corners: readonly Point[],
  measured: readonly Point[],
  marks: FigureMarks,
  spacing: MarksSpacing = {},
): PolygonMarks {
  const textScale = spacing.textScale ?? 1;
  const sideOffset = Math.max(SIDE_LABEL_OFFSET * textScale, spacing.sideOffset ?? 0);
  const n = corners.length;
  const lengths = sideLengths(measured);
  const angles = interiorAngles(measured);
  // In the drawing's coordinates: which way round it goes decides which side is outside.
  const turn = signedArea(corners) >= 0 ? 1 : -1;
  const equalSides = marks.equalMarks ? equalGroups(lengths, LENGTH_TOLERANCE) : [];
  const tickCount = new Map<number, number>();
  equalSides.forEach((group, g) => group.forEach((i) => tickCount.set(i, g + 1)));

  const sides: SideMark[] = corners.map((a, i) => {
    const b = corners[(i + 1) % n]!;
    const d = unitVector(a, b);
    const out = turn > 0 ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // Ticks chosen by hand win; otherwise equal sides get matching ones.
    const count = handTicks(marks, i) ?? tickCount.get(i) ?? 0;
    const ticks = Array.from({ length: count }, (_, k): [Point, Point] => {
      const along = (k - (count - 1) / 2) * MARK_SPACING;
      const c = { x: middle.x + d.x * along, y: middle.y + d.y * along };
      const h = TICK_LENGTH / 2;
      return [
        { x: c.x - out.x * h, y: c.y - out.y * h },
        { x: c.x + out.x * h, y: c.y + out.y * h },
      ];
    });
    return {
      index: i,
      labelAt: { x: middle.x + out.x * sideOffset, y: middle.y + out.y * sideOffset },
      label: measureLabel(marks.lengths, sideOverride(marks, i), formatMeasure(lengths[i]!)),
      ticks,
    };
  });

  // Arcs chosen by hand show even while the angles aren't written.
  const handMarked = Object.values(marks.angleArcs ?? {}).some((k) => k > 0);
  if (sidesCross(measured) || (marks.angles === "none" && !handMarked)) return { sides, angles: [] };

  // Equal angles (not right angles, which have their square) get matching arcs, as few as tell them apart.
  const arcCount = new Map<number, number>();
  if (marks.equalMarks && marks.angles !== "none") {
    const curved = angles.map((a) => (Math.abs(a - 90) < ANGLE_TOLERANCE ? Number.NaN : a));
    fewestArcs(curved).forEach((count, i) => arcCount.set(i, count));
  }
  const drawnLengths = sideLengths(corners);
  const angleMarks: AngleMark[] = corners.map((v, i) => {
    const prev = corners[(i - 1 + n) % n]!;
    const next = corners[(i + 1) % n]!;
    const theta = angles[i]!;
    const radius = Math.min(
      ARC_MAX,
      Math.max(ARC_MIN, 0.28 * Math.min(drawnLengths[i]!, drawnLengths[(i - 1 + n) % n]!)),
    );
    // The inside of the angle runs from one side round to the other by the angle (see interiorAngles).
    const from = turn > 0 ? next : prev;
    const start = Math.atan2(from.y - v.y, from.x - v.x);
    const sweep = (theta * Math.PI) / 180;
    const middle = start + sweep / 2;
    // By hand: exactly that many arcs (none at all for 0). Otherwise, only while the angles are shown:
    // a square at 90 degrees, else one arc (more for equal angles).
    const byHand = handArcs(marks, i);
    const auto = byHand === undefined && marks.angles !== "none";
    const right = auto && Math.abs(theta - 90) < ANGLE_TOLERANCE;
    const count = byHand ?? (!auto || right ? 0 : (arcCount.get(i) ?? 1));
    const arcs = Array.from({ length: count }, (_, k) => {
      const r = radius + k * MARK_SPACING;
      const steps = Math.max(4, Math.ceil(theta / 6));
      return Array.from({ length: steps + 1 }, (_, s) => {
        const a = start + (sweep * s) / steps;
        return { x: v.x + r * Math.cos(a), y: v.y + r * Math.sin(a) };
      });
    });
    let square: Point[] | null = null;
    if (right) {
      const u1 = unitVector(v, prev);
      const u2 = unitVector(v, next);
      const s = radius * 0.7;
      square = [
        { x: v.x + u1.x * s, y: v.y + u1.y * s },
        { x: v.x + (u1.x + u2.x) * s, y: v.y + (u1.y + u2.y) * s },
        { x: v.x + u2.x * s, y: v.y + u2.y * s },
      ];
    }
    const out = Math.max(
      radius + (count > 1 ? (count - 1) * MARK_SPACING : 0) + 17 * textScale,
      spacing.angleOffset ?? 0,
    );
    return {
      index: i,
      arcs,
      square,
      labelAt: { x: v.x + out * Math.cos(middle), y: v.y + out * Math.sin(middle) },
      label: measureLabel(marks.angles, angleOverride(marks, i), degreesText(theta)),
    };
  });
  return { sides, angles: angleMarks };
}
