/**
 * Measuring geometry figures: side lengths, angles, perimeter and area, and
 * what kind of shape they make. Pure, so it's tested without a page.
 *
 * Points are in a geometry object's own units, with y going up.
 */
import type { Figure, GeoPoint, Geometry, Point } from "../doc/types";
import { listPhrase } from "./format";

/** Two lengths this close are equal, and a length this close to a whole number is that number. */
export const LENGTH_TOLERANCE = 0.005;
/** Two angles this close (degrees) are equal: they show the same to 2 decimal places. */
export const ANGLE_TOLERANCE = 0.005;

/**
 * A length, angle, area or coordinate as it's shown and said: to 2 decimal
 * places without trailing zeros, and within 0.005 of a whole number, that whole
 * number (a side snapped to 5 says "5", not "5.00" or "4.9999").
 */
export function formatMeasure(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const whole = Math.round(n);
  if (Math.abs(n - whole) < LENGTH_TOLERANCE) return String(whole === 0 ? 0 : whole);
  const rounded = Math.round(n * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

/** A point's coordinates as they're shown and said: "(4, 0)". */
export function formatCoords(p: Point): string {
  return `(${formatMeasure(p.x)}, ${formatMeasure(p.y)})`;
}

export function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function pointsById(geo: Pick<Geometry, "geoPoints">): Map<string, GeoPoint> {
  return new Map(geo.geoPoints.map((p) => [p.id, p]));
}

/** The points a figure is made of, in order: a polygon's corners, a circle's center, a segment's two ends. */
export function figurePointIds(figure: Figure): readonly string[] {
  switch (figure.type) {
    case "polygon":
      return figure.vertexIds;
    case "circle":
      return [figure.centerId];
    case "point":
      return [figure.pointId];
    case "segment":
      return [figure.aId, figure.bId];
  }
}

/** The figure's points, looked up. Missing ones (which validation never lets through) are left out. */
export function figurePoints(figure: Figure, byId: ReadonlyMap<string, GeoPoint>): GeoPoint[] {
  return figurePointIds(figure)
    .map((id) => byId.get(id))
    .filter((p): p is GeoPoint => p !== undefined);
}

/** Each side's length, side i running from corner i to the next (the last back to the first). */
export function sideLengths(corners: readonly Point[]): number[] {
  return corners.map((p, i) => distanceBetween(p, corners[(i + 1) % corners.length]!));
}

/** The area with a sign: positive when the corners go counterclockwise (y up). */
export function signedArea(corners: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonArea(corners: readonly Point[]): number {
  return Math.abs(signedArea(corners));
}

export function perimeter(corners: readonly Point[]): number {
  return sideLengths(corners).reduce((sum, n) => sum + n, 0);
}

/**
 * The angle inside the polygon at each corner, in degrees: more than 180 at a
 * corner that points inward (a concave polygon). A corner with a side of no
 * length has no angle, and reads 0 rather than nothing.
 */
export function interiorAngles(corners: readonly Point[]): number[] {
  const n = corners.length;
  // Which way round the corners go decides which side of each corner is inside.
  const turn = signedArea(corners) >= 0 ? 1 : -1;
  return corners.map((v, i) => {
    const prev = corners[(i - 1 + n) % n]!;
    const next = corners[(i + 1) % n]!;
    const e1 = { x: prev.x - v.x, y: prev.y - v.y };
    const e2 = { x: next.x - v.x, y: next.y - v.y };
    if (Math.hypot(e1.x, e1.y) < 1e-12 || Math.hypot(e2.x, e2.y) < 1e-12) return 0;
    const cross = (e2.x * e1.y - e2.y * e1.x) * turn;
    const dot = e2.x * e1.x + e2.y * e1.y;
    const degrees = (Math.atan2(cross, dot) * 180) / Math.PI;
    return degrees < 0 ? degrees + 360 : degrees;
  });
}

/** The angle at `v` between the lines to `a` and to `c`, in degrees, from 0 to 180 (0 when either has no length). */
export function angleBetween(a: Point, v: Point, c: Point): number {
  const e1 = { x: a.x - v.x, y: a.y - v.y };
  const e2 = { x: c.x - v.x, y: c.y - v.y };
  if (Math.hypot(e1.x, e1.y) < 1e-12 || Math.hypot(e2.x, e2.y) < 1e-12) return 0;
  return (Math.abs(Math.atan2(e1.x * e2.y - e1.y * e2.x, e1.x * e2.x + e1.y * e2.y)) * 180) / Math.PI;
}

/** The middle of a polygon: its center of area, or the average of its corners when it has no area. */
export function centroid(corners: readonly Point[]): Point {
  if (!corners.length) return { x: 0, y: 0 };
  const area = signedArea(corners);
  if (Math.abs(area) > 1e-9) {
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]!;
      const b = corners[(i + 1) % corners.length]!;
      const f = a.x * b.y - b.x * a.y;
      cx += (a.x + b.x) * f;
      cy += (a.y + b.y) * f;
    }
    return { x: cx / (6 * area), y: cy / (6 * area) };
  }
  return {
    x: corners.reduce((s, p) => s + p.x, 0) / corners.length,
    y: corners.reduce((s, p) => s + p.y, 0) / corners.length,
  };
}

/** The middle of the box around some points. */
export function boxCenter(points: readonly Point[]): Point {
  if (!points.length) return { x: 0, y: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

const orient = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function segmentsMeet(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  const d1 = orient(q1, q2, p1);
  const d2 = orient(q1, q2, p2);
  const d3 = orient(p1, p2, q1);
  const d4 = orient(p1, p2, q2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (a: Point, b: Point, c: Point, d: number) =>
    Math.abs(d) < 1e-12 &&
    Math.min(a.x, b.x) - 1e-12 <= c.x &&
    c.x <= Math.max(a.x, b.x) + 1e-12 &&
    Math.min(a.y, b.y) - 1e-12 <= c.y &&
    c.y <= Math.max(a.y, b.y) + 1e-12;
  return on(q1, q2, p1, d1) || on(q1, q2, p2, d2) || on(p1, p2, q1, d3) || on(p1, p2, q2, d4);
}

/**
 * Whether two sides that don't share a corner cross or touch: the polygon is
 * self-intersecting. Allowed, but said in its description.
 */
export function sidesCross(corners: readonly Point[]): boolean {
  const n = corners.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Neighbors share a corner; the first and last sides are neighbors too.
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsMeet(corners[i]!, corners[(i + 1) % n]!, corners[j]!, corners[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

const POLYGON_NAMES = [
  "",
  "",
  "",
  "Triangle",
  "Quadrilateral",
  "Pentagon",
  "Hexagon",
  "Heptagon",
  "Octagon",
  "Nonagon",
  "Decagon",
  "Hendecagon",
  "Dodecagon",
];

/** "Triangle", "Quadrilateral"… "Dodecagon" for a polygon with this many corners. */
export function polygonKind(corners: number): string {
  return POLYGON_NAMES[corners] ?? "Polygon";
}

/** A figure's name from its corners' letters: "Triangle ABC", "Circle O", "Segment AB". */
export function figureName(figure: Figure, byId: ReadonlyMap<string, GeoPoint>): string {
  const letters = figurePoints(figure, byId)
    .map((p) => p.name)
    .join("");
  switch (figure.type) {
    case "polygon":
      return `${polygonKind(figure.vertexIds.length)} ${letters}`;
    case "circle":
      return `Circle ${letters}`;
    case "point":
      return `Point ${letters}`;
    case "segment":
      return (
        constructedName(byId.get(figure.aId), byId.get(figure.bId), byId) ??
        `${figure.kind === "segment" ? "Segment" : figure.kind === "ray" ? "Ray" : "Line"} ${letters}`
      );
  }
}

/**
 * A constructed line's or ray's name, from the guide point that sets its
 * direction: "Perpendicular bisector of AB", "Perpendicular to AB through C",
 * "Parallel to AB through C", "Bisector of angle ABC", "Median from A",
 * "Altitude from A". Null for any other.
 */
export function constructedName(
  a: GeoPoint | undefined,
  b: GeoPoint | undefined,
  byId: ReadonlyMap<string, GeoPoint>,
): string | null {
  const rule = b?.rule;
  if (!rule || !a) return null;
  const n = (id: string) => byId.get(id)?.name ?? "?";
  switch (rule.kind) {
    case "perpendicular": {
      const bisects =
        a.rule?.kind === "midpoint" &&
        ((a.rule.a === rule.a && a.rule.b === rule.b) || (a.rule.a === rule.b && a.rule.b === rule.a));
      return bisects
        ? `Perpendicular bisector of ${n(rule.a)}${n(rule.b)}`
        : `Perpendicular to ${n(rule.a)}${n(rule.b)} through ${n(rule.through)}`;
    }
    case "parallel":
      return `Parallel to ${n(rule.a)}${n(rule.b)} through ${n(rule.through)}`;
    case "bisector":
      return `Bisector of angle ${n(rule.a)}${n(rule.vertex)}${n(rule.c)}`;
    case "midpoint":
      // From a corner to the middle of the side across: a median.
      return rule.a !== a.id && rule.b !== a.id ? `Median from ${a.name}` : null;
    case "foot":
      return rule.from === a.id ? `Altitude from ${a.name}` : null;
    case "center":
    case "square":
      return null;
  }
}

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) < tolerance;

/** The sides of a polygon, each named by its two corners: "AB", "BC", "CA". */
export function sideNames(names: readonly string[]): string[] {
  return names.map((name, i) => `${name}${names[(i + 1) % names.length]}`);
}

/** Groups of equal sides (indexes), each with two or more sides in it. */
export function equalGroups(values: readonly number[], tolerance: number): number[][] {
  const groups: number[][] = [];
  const used = new Set<number>();
  values.forEach((v, i) => {
    if (used.has(i)) return;
    const group = values.flatMap((w, j) => (j >= i && !used.has(j) && near(v, w, tolerance) ? [j] : []));
    group.forEach((j) => used.add(j));
    if (group.length > 1) groups.push(group);
  });
  return groups;
}

const direction = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);

/** Whether side i and side j point the same way or opposite ways. */
function parallel(corners: readonly Point[], i: number, j: number): boolean {
  const n = corners.length;
  const a = direction(corners[i]!, corners[(i + 1) % n]!);
  const b = direction(corners[j]!, corners[(j + 1) % n]!);
  const diff = Math.abs((((a - b) * 180) / Math.PI) % 180);
  return Math.min(diff, 180 - diff) < ANGLE_TOLERANCE;
}

/**
 * What kind of shape a polygon is, in words: "a right triangle, isosceles: AB
 * and BC are equal", "a rectangle", "a trapezoid: AB and CD are parallel",
 * "regular". Empty for a polygon with nothing special about it.
 */
export function classifyPolygon(corners: readonly Point[], names: readonly string[]): string[] {
  const n = corners.length;
  const sides = sideLengths(corners);
  const angles = interiorAngles(corners);
  const sideName = sideNames(names);
  const equalSides = equalGroups(sides, LENGTH_TOLERANCE);
  const allSidesEqual = equalSides.length === 1 && equalSides[0]!.length === n;
  const allAnglesEqual = angles.every((a) => near(a, angles[0]!, ANGLE_TOLERANCE));
  const right = angles.filter((a) => near(a, 90, ANGLE_TOLERANCE)).length;
  const concave = angles.some((a) => a > 180 + ANGLE_TOLERANCE);
  const notes: string[] = [];

  if (n === 3) {
    const obtuse = angles.some((a) => a > 90 + ANGLE_TOLERANCE);
    notes.push(right ? "a right triangle" : obtuse ? "an obtuse triangle" : "an acute triangle");
    if (allSidesEqual) notes.push("equilateral");
    else if (equalSides.length)
      notes.push(`isosceles: ${listPhrase(equalSides[0]!.map((i) => sideName[i]!))} are equal`);
    else notes.push("scalene");
    return notes;
  }

  if (n === 4 && !concave) {
    const opposite02 = parallel(corners, 0, 2);
    const opposite13 = parallel(corners, 1, 3);
    if (allSidesEqual && right === 4) return ["a square"];
    if (right === 4) return ["a rectangle"];
    if (allSidesEqual) return ["a rhombus"];
    if (opposite02 && opposite13) return ["a parallelogram"];
    const kite =
      (near(sides[0]!, sides[1]!, LENGTH_TOLERANCE) && near(sides[2]!, sides[3]!, LENGTH_TOLERANCE)) ||
      (near(sides[1]!, sides[2]!, LENGTH_TOLERANCE) && near(sides[3]!, sides[0]!, LENGTH_TOLERANCE));
    if (kite) return ["a kite"];
    if (opposite02 || opposite13) {
      const [i, j] = opposite02 ? [0, 2] : [1, 3];
      const legsEqual = near(sides[(i + 1) % 4]!, sides[(j + 1) % 4]!, LENGTH_TOLERANCE);
      return [
        `${legsEqual ? "an isosceles trapezoid" : "a trapezoid"}: ${sideName[i]} and ${sideName[j]} are parallel`,
      ];
    }
  }

  if (allSidesEqual && allAnglesEqual) notes.push("regular");
  else if (allSidesEqual) notes.push("equilateral: all its sides are equal");
  else if (allAnglesEqual) notes.push("equiangular: all its angles are equal");
  if (right && n > 3) notes.push(right === 1 ? "1 right angle" : `${right} right angles`);
  if (concave) notes.push("concave");
  return notes;
}
