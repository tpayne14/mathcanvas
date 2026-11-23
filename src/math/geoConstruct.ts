/**
 * Constructions (docs/geometry-spec.md, section 7): a side's midpoint, its
 * perpendicular bisector, an angle's bisector, and lines through a point
 * parallel or square to a side. What's made follows what it's made from: its
 * points have rules (see PointRule), worked out again whenever anything moves.
 * Also the Measure tool's readings. Pure.
 */
import type { Figure, FigureStyle, GeoPoint, Point, PointRule, TriangleCenter } from "../doc/types";
import { nextPointNames, removeFigures, resolvePoints, type GeoContent } from "./geoEdits";
import {
  angleBetween,
  distanceBetween,
  formatCoords,
  formatMeasure,
  interiorAngles,
  pointsById,
  signedArea,
} from "./geoMeasure";
import { clean } from "./geoShapes";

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
    hint: "Tap a side (or two points), then the point it goes through, or anywhere for a new point there",
  },
  {
    id: "perpendicular",
    label: "Perpendicular line",
    hint: "Tap a side (or two points), then the point it goes through, or anywhere for a new point there",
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
  const ray = guidedLine(content, ids[1], rule, "ray", make);
  // Its two halves are marked to start with (each with its arc and degrees); its options can take them off.
  const marked = { ...ray.figure, ...(ray.figure.type === "segment" ? { halves: true } : {}) } as Figure;
  const made = {
    content: { ...ray.content, figures: ray.content.figures.map((f) => (f.id === marked.id ? marked : f)) },
    figure: marked,
  };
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

/**
 * A line through a new point at `at` (where nothing was), parallel or square
 * to the line through A and B: the point is a point of its own, named with
 * the next letter, and free to move (the line follows it).
 */
export function constructThroughSpot(
  content: GeoContent,
  kind: "parallel" | "perpendicular",
  at: Point,
  aId: string,
  bId: string,
  make: Make,
): Built {
  const [name] = nextPointNames(content.geoPoints, 1);
  const point: GeoPoint = { id: make.newId(), name: name!, x: clean(at.x), y: clean(at.y) };
  const dot: Figure = { id: make.newId(), type: "point", pointId: point.id, style: make.style };
  const withPoint = { geoPoints: [...content.geoPoints, point], figures: [...content.figures, dot] };
  const built = constructThrough(withPoint, kind, point.id, aId, bId, make);
  if ("error" in built) return built;
  return {
    ...built,
    label: `Added point ${point.name} at ${formatCoords(point)}, and ${built.label.charAt(6).toLowerCase()}${built.label.slice(7)}`,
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

// ---------------------------------------------------------------- triangle extras

/** What can be drawn on a triangle: each of its centers, its medians, its altitudes, and squares on its sides. */
export type TriangleExtra = TriangleCenter | "medians" | "altitudes" | "squares";

export const TRIANGLE_EXTRAS: readonly { id: TriangleExtra; label: string; hint: string }[] = [
  { id: "centroid", label: "Centroid", hint: "Where the medians meet" },
  { id: "circumcenter", label: "Circumcenter", hint: "Where the sides' perpendicular bisectors meet" },
  { id: "incenter", label: "Incenter", hint: "Where the angle bisectors meet" },
  { id: "orthocenter", label: "Orthocenter", hint: "Where the altitudes meet" },
  { id: "medians", label: "Medians", hint: "From each corner to the middle of the side across" },
  { id: "altitudes", label: "Altitudes", hint: "From each corner, square to the side across" },
  { id: "squares", label: "Squares on the sides", hint: "A square on each side, its area written in it" },
];

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The triangle's corners, by id (null when it isn't a triangle). */
function cornersOf(content: GeoContent, figureId: string): [string, string, string] | null {
  const f = content.figures.find((g) => g.id === figureId);
  return f?.type === "polygon" && f.vertexIds.length === 3
    ? (f.vertexIds as unknown as [string, string, string])
    : null;
}

/** The figures that make one of a triangle's extras (empty when it hasn't got it). */
export function extraFigures(content: GeoContent, figureId: string, extra: TriangleExtra): Figure[] {
  const v = cornersOf(content, figureId);
  if (!v) return [];
  const byId = pointsById(content);
  const ruleOf = (id: string) => byId.get(id)?.rule;
  return content.figures.filter((f) => {
    if (f.id === figureId) return false;
    if (extra === "squares") {
      if (f.type !== "polygon") return false;
      const rules = f.vertexIds.map(ruleOf).filter((r) => r?.kind === "square");
      return rules.length === 2 && rules.every((r) => r?.kind === "square" && v.includes(r.a) && v.includes(r.b));
    }
    if (extra === "medians" || extra === "altitudes") {
      if (f.type !== "segment" || !v.includes(f.aId)) return false;
      const r = ruleOf(f.bId);
      const others = v.filter((id) => id !== f.aId);
      return extra === "medians"
        ? r?.kind === "midpoint" && sameSet([r.a, r.b], others)
        : r?.kind === "foot" && r.from === f.aId && sameSet([r.a, r.b], others);
    }
    if (f.type !== "point") return false;
    const r = ruleOf(f.pointId);
    return r?.kind === "center" && r.which === extra && sameSet([r.a, r.b, r.c], v);
  });
}

/**
 * One of a triangle's extras drawn on it, following it as it moves: a center
 * (a point of its own), its three medians or altitudes (segments from each
 * corner), or a square on each side, set outward, its area written in it.
 */
export function addTriangleExtra(content: GeoContent, figureId: string, extra: TriangleExtra, make: Make): Built {
  const v = cornersOf(content, figureId);
  if (!v) return { error: "Pick a triangle." };
  const byId = pointsById(content);
  const corners = v.map((id) => byId.get(id)!);
  const tri = `Triangle ${corners.map((p) => p.name).join("")}`;
  if (extraFigures(content, figureId, extra).length)
    return { error: `${tri} already has its ${extra === "squares" ? "squares" : extra}.` };
  if (Math.abs(signedArea(corners)) < 1e-9)
    return {
      error: `${tri} has its corners in a line, so it has no ${extra === "squares" ? "inside to set squares out from" : extra}.`,
    };

  if (extra === "centroid" || extra === "circumcenter" || extra === "incenter" || extra === "orthocenter") {
    const made = withPoints(content, [{ kind: "center", which: extra, a: v[0], b: v[1], c: v[2] }], make.newId);
    const figure: Figure = { id: make.newId(), type: "point", pointId: made.ids[0]!, style: make.style };
    const next = { ...made.content, figures: [...made.content.figures, figure] };
    const p = pointsById(next).get(made.ids[0]!)!;
    const role = TRIANGLE_EXTRAS.find((e) => e.id === extra)!.hint.toLowerCase();
    return {
      content: next,
      figure,
      label: `Added the ${extra} of ${tri}: point ${p.name} at (${formatMeasure(p.x)}, ${formatMeasure(p.y)}), ${role}`,
    };
  }

  if (extra === "medians" || extra === "altitudes") {
    let next = content;
    const added: Figure[] = [];
    for (const [i, from] of v.entries()) {
      const others = [v[(i + 1) % 3]!, v[(i + 2) % 3]!];
      const rule: PointRule =
        extra === "medians"
          ? { kind: "midpoint", a: others[0]!, b: others[1]! }
          : { kind: "foot", from, a: others[0]!, b: others[1]! };
      const there = existing(next, rule);
      const made = there ? { content: next, ids: [there.id] } : withPoints(next, [rule], make.newId);
      const figure: Figure = {
        id: make.newId(),
        type: "segment",
        kind: "segment",
        aId: from,
        bId: made.ids[0]!,
        style: make.style,
      };
      next = { ...made.content, figures: [...made.content.figures, figure] };
      added.push(figure);
    }
    return {
      content: next,
      figure: added[0]!,
      label: `Added the ${extra} of ${tri}: ${extra === "medians" ? "they meet at its centroid" : "they meet at its orthocenter"}`,
    };
  }

  // Squares on the sides, set out from the triangle (to the right of each side, going round the way its corners do).
  const turn: 1 | -1 = signedArea(corners) > 0 ? -1 : 1;
  let next = content;
  const added: Figure[] = [];
  for (let i = 0; i < 3; i++) {
    const a = v[i]!;
    const b = v[(i + 1) % 3]!;
    const made = withPoints(
      next,
      [
        { kind: "square", a, b, at: "b", turn },
        { kind: "square", a, b, at: "a", turn },
      ],
      make.newId,
    );
    const figure: Figure = {
      id: make.newId(),
      type: "polygon",
      vertexIds: [a, b, made.ids[0]!, made.ids[1]!],
      style: { ...make.style, filled: true },
      marks: { lengths: "none", angles: "none", equalMarks: false, letters: false, areaShown: true },
    };
    next = { ...made.content, figures: [...made.content.figures, figure] };
    added.push(figure);
  }
  const areas = sideAreas(corners);
  return { content: next, figure: added[0]!, label: `Added squares on the sides of ${tri}: ${squaresSentence(areas)}` };
}

/** Each side's square, smallest first, with its side's name. */
function sideAreas(corners: readonly GeoPoint[]): { side: string; area: number }[] {
  return corners
    .map((p, i) => {
      const q = corners[(i + 1) % corners.length]!;
      return { side: `${p.name}${q.name}`, area: distanceBetween(p, q) ** 2 };
    })
    .sort((x, y) => x.area - y.area);
}

/** What the squares on a triangle's sides show: "9 + 16 = 25: …" for a right triangle. */
export function squaresSentence(areas: readonly { side: string; area: number }[]): string {
  const [a, b, c] = areas as [
    { side: string; area: number },
    { side: string; area: number },
    { side: string; area: number },
  ];
  const sum = a.area + b.area;
  const f = formatMeasure;
  if (Math.abs(sum - c.area) < 1e-6 * Math.max(1, c.area))
    return `${f(a.area)} + ${f(b.area)} = ${f(c.area)}. The squares on the two shorter sides make the square on the longest: it's a right triangle`;
  return `${f(a.area)} + ${f(b.area)} = ${f(sum)}, ${sum > c.area ? "more" : "less"} than ${f(c.area)}, the square on ${c.side}: it isn't a right triangle (${sum > c.area ? "every angle is less than 90 degrees" : "one angle is more than 90 degrees"})`;
}

/** One of a triangle's extras taken off (what else uses its points keeps them). */
export function removeTriangleExtra(
  content: GeoContent,
  figureId: string,
  extra: TriangleExtra,
): { content: GeoContent; label: string } | null {
  const figures = extraFigures(content, figureId, extra);
  if (!figures.length) return null;
  const v = cornersOf(content, figureId)!;
  const byId = pointsById(content);
  const tri = `Triangle ${v.map((id) => byId.get(id)?.name ?? "?").join("")}`;
  return {
    content: removeFigures(
      content,
      figures.map((f) => f.id),
    ),
    label: `Took the ${extra === "squares" ? "squares" : extra} off ${tri}`,
  };
}
