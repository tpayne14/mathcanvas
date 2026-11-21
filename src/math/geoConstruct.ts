/**
 * Constructions (docs/geometry-spec.md, section 7): a side's midpoint, its
 * perpendicular bisector, an angle's bisector, and lines through a point
 * parallel or square to a side. What's made follows what it's made from: its
 * points have rules (see PointRule), worked out again whenever anything moves.
 * Also the Measure tool's readings. Pure.
 */
import type { Figure, FigureStyle, GeoPoint, PointRule } from "../doc/types";
import { nextPointNames, resolvePoints, type GeoContent } from "./geoEdits";
import { angleBetween, distanceBetween, formatMeasure, interiorAngles, pointsById } from "./geoMeasure";

export type Construction = "midpoint" | "perpendicularBisector" | "angleBisector" | "parallel" | "perpendicular";

export const CONSTRUCTIONS: readonly { id: Construction; label: string; hint: string }[] = [
  { id: "midpoint", label: "Midpoint", hint: "Tap a side, or two points: a point halfway between" },
  {
    id: "perpendicularBisector",
    label: "Perpendicular bisector",
    hint: "Tap a side, or two points: the line square to it through its middle",
  },
  { id: "angleBisector", label: "Angle bisector", hint: "Tap a corner: the ray that halves its angle" },
  {
    id: "parallel",
    label: "Parallel line",
    hint: "Tap a side (or two points), then the point it goes through",
  },
  {
    id: "perpendicular",
    label: "Perpendicular line",
    hint: "Tap a side (or two points), then the point it goes through",
  },
];

export type Built =
  { readonly content: GeoContent; readonly figure: Figure; readonly label: string } | { readonly error: string };

interface Make {
  readonly style: FigureStyle;
  readonly newId: () => string;
}

/** New points, named with the next free letters (guides too, though their names aren't shown), placed by their rules. */
function withPoints(
  content: GeoContent,
  rules: readonly PointRule[],
  newId: () => string,
): { content: GeoContent; ids: string[] } {
  const names = nextPointNames(content.geoPoints, rules.length);
  const points: GeoPoint[] = rules.map((rule, i) => ({ id: newId(), name: names[i]!, x: 0, y: 0, rule }));
  return {
    content: resolvePoints({ ...content, geoPoints: [...content.geoPoints, ...points] }),
    ids: points.map((p) => p.id),
  };
}

const sameRule = (p: GeoPoint, rule: PointRule) => JSON.stringify(p.rule) === JSON.stringify(rule);

/** A point already there that follows this rule (a midpoint made before), so it isn't made twice. */
function existing(content: GeoContent, rule: PointRule): GeoPoint | undefined {
  return content.geoPoints.find(
    (p) =>
      sameRule(p, rule) ||
      (rule.kind === "midpoint" && p.rule?.kind === "midpoint" && p.rule.a === rule.b && p.rule.b === rule.a),
  );
}

function check(content: GeoContent, ...ids: string[]): GeoPoint[] | string {
  const byId = pointsById(content);
  const points = ids.map((id) => byId.get(id));
  if (points.some((p) => !p)) return "That point isn't there any more.";
  if (new Set(ids).size !== ids.length) return "Pick two different points.";
  return points as GeoPoint[];
}

/** The midpoint of A and B: a point of its own, halfway between, that follows them. */
export function constructMidpoint(content: GeoContent, aId: string, bId: string, make: Make): Built {
  const found = check(content, aId, bId);
  if (typeof found === "string") return { error: found };
  const [a, b] = found as [GeoPoint, GeoPoint];
  const rule: PointRule = { kind: "midpoint", a: aId, b: bId };
  const already = existing(content, rule);
  if (already && content.figures.some((f) => f.type === "point" && f.pointId === already.id))
    return { error: `${a.name}${b.name} already has its midpoint, ${already.name}.` };
  const made = already ? { content, ids: [already.id] } : withPoints(content, [rule], make.newId);
  const figure: Figure = { id: make.newId(), type: "point", pointId: made.ids[0]!, style: make.style };
  const next = { ...made.content, figures: [...made.content.figures, figure] };
  const m = pointsById(next).get(made.ids[0]!)!;
  return {
    content: next,
    figure,
    label: `Added the midpoint of ${a.name}${b.name}: point ${m.name} at (${formatMeasure(m.x)}, ${formatMeasure(m.y)})`,
  };
}

/** A line or ray through `fromId`, its direction set by a new guide point following `guide`. */
function guidedLine(
  content: GeoContent,
  fromId: string,
  guide: PointRule,
  kind: "line" | "ray",
  make: Make,
): { content: GeoContent; figure: Figure } {
  const made = withPoints(content, [guide], make.newId);
  const figure: Figure = { id: make.newId(), type: "segment", kind, aId: fromId, bId: made.ids[0]!, style: make.style };
  return { content: { ...made.content, figures: [...made.content.figures, figure] }, figure };
}

/** The perpendicular bisector of AB: a line through its midpoint (made, if it isn't there), square to it. */
export function constructPerpendicularBisector(content: GeoContent, aId: string, bId: string, make: Make): Built {
  const found = check(content, aId, bId);
  if (typeof found === "string") return { error: found };
  const [a, b] = found as [GeoPoint, GeoPoint];
  if (distanceBetween(a, b) < 1e-9)
    return { error: `${a.name} and ${b.name} are in the same place, so there's no line between them to bisect.` };
  const midRule: PointRule = { kind: "midpoint", a: aId, b: bId };
  const mid = existing(content, midRule);
  const withMid = mid ? { content, ids: [mid.id] } : withPoints(content, [midRule], make.newId);
  const m = withMid.ids[0]!;
  if (
    withMid.content.geoPoints.some(
      (p) => p.rule?.kind === "perpendicular" && p.rule.through === m && p.rule.a === aId && p.rule.b === bId,
    )
  )
    return { error: `${a.name}${b.name} already has its perpendicular bisector.` };
  const line = guidedLine(withMid.content, m, { kind: "perpendicular", through: m, a: aId, b: bId }, "line", make);
  // The midpoint is drawn as a point of its own (it may be already).
  const pointFigure: Figure | null = withMid.content.figures.some((f) => f.type === "point" && f.pointId === m)
    ? null
    : { id: make.newId(), type: "point", pointId: m, style: make.style };
  const figures = pointFigure ? [...line.content.figures.slice(0, -1), pointFigure, line.figure] : line.content.figures;
  const next = { ...line.content, figures };
  const name = pointsById(next).get(m)!.name;
  return {
    content: next,
    figure: line.figure,
    label: `Added the perpendicular bisector of ${a.name}${b.name}, through its midpoint ${name}`,
  };
}

/**
 * The bisector of a polygon's angle at corner `index`: a ray from the corner
 * halving the angle inside the shape (the big one, at a corner pointing in).
 */
export function constructAngleBisector(content: GeoContent, figureId: string, index: number, make: Make): Built {
  const figure = content.figures.find((f) => f.id === figureId);
  if (figure?.type !== "polygon") return { error: "Pick a corner of a shape." };
  const n = figure.vertexIds.length;
  const i = ((index % n) + n) % n;
  const ids = [figure.vertexIds[(i - 1 + n) % n]!, figure.vertexIds[i]!, figure.vertexIds[(i + 1) % n]!] as const;
  const found = check(content, ...ids);
  if (typeof found === "string") return { error: found };
  const [a, v, c] = found as [GeoPoint, GeoPoint, GeoPoint];
  const angle = interiorAngles(figure.vertexIds.map((id) => pointsById(content).get(id)!))[i] ?? 0;
  if (angle < 1e-9) return { error: `Corner ${v.name} has no angle to halve: drag its sides apart first.` };
  const rule: PointRule = {
    kind: "bisector",
    vertex: ids[1],
    a: ids[0],
    c: ids[2],
    ...(angle > 180 ? { reflex: true } : {}),
  };
  if (existing(content, rule)) return { error: `Angle ${a.name}${v.name}${c.name} already has its bisector.` };
  const made = guidedLine(content, ids[1], rule, "ray", make);
  return {
    ...made,
    label: `Added the bisector of angle ${a.name}${v.name}${c.name}: it halves ${formatMeasure(angle)} degrees into two of ${formatMeasure(angle / 2)}`,
  };
}

/** A line through point P, parallel or square to the line through A and B. */
export function constructThrough(
  content: GeoContent,
  kind: "parallel" | "perpendicular",
  throughId: string,
  aId: string,
  bId: string,
  make: Make,
): Built {
  const found = check(content, aId, bId);
  const p = pointsById(content).get(throughId);
  if (typeof found === "string") return { error: found };
  if (!p) return { error: "That point isn't there any more." };
  const [a, b] = found as [GeoPoint, GeoPoint];
  if (distanceBetween(a, b) < 1e-9)
    return { error: `${a.name} and ${b.name} are in the same place, so they don't make a line.` };
  if (kind === "parallel" && (throughId === aId || throughId === bId))
    return {
      error: `A line through ${p.name} parallel to ${a.name}${b.name} is ${a.name}${b.name} itself. Pick a point off it.`,
    };
  const rule: PointRule = { kind, through: throughId, a: aId, b: bId };
  if (existing(content, rule))
    return {
      error: `There's already a line through ${p.name} ${kind === "parallel" ? "parallel" : "square"} to ${a.name}${b.name}.`,
    };
  const made = guidedLine(content, throughId, rule, "line", make);
  return {
    ...made,
    label: `Added a line through ${p.name} ${kind === "parallel" ? "parallel" : "perpendicular"} to ${a.name}${b.name}`,
  };
}

// ---------------------------------------------------------------- measuring

/**
 * What the Measure tool reads for the points picked: two, the distance between
 * them ("AC is 5 long"); three, the angle at the middle one ("Angle ABC is 90
 * degrees"). `unit` is the geometry's, if it has one.
 */
export function measureReading(points: readonly GeoPoint[], unit?: string): string {
  const [a, b, c] = points;
  if (!a) return "";
  if (!b) return `${a.name}: tap another point to measure the distance to it.`;
  if (!c) return `${a.name}${b.name} is ${formatMeasure(distanceBetween(a, b))}${unit ? ` ${unit}` : ""} long.`;
  return `Angle ${a.name}${b.name}${c.name} is ${formatMeasure(angleBetween(a, b, c))} degrees.`;
}

/** The same reading, short, for the screen: "AC = 5", "∠ABC = 90°". */
export function measureShort(points: readonly GeoPoint[], unit?: string): string {
  const [a, b, c] = points;
  if (!a || !b) return "";
  if (!c) return `${a.name}${b.name} = ${formatMeasure(distanceBetween(a, b))}${unit ? ` ${unit}` : ""}`;
  return `∠${a.name}${b.name}${c.name} = ${formatMeasure(angleBetween(a, b, c))}°`;
}
