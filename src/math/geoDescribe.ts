/**
 * Geometry in words: each figure's sides, angles, kind, perimeter and area, a
 * corner's place and angle, and what each change did (for announcements and
 * undo). Lengths and angles read as they're shown: to 2 decimal places, whole
 * numbers without decimals. Pure.
 */
import { colorName } from "../doc/palette";
import type {
  CircleMeasure,
  Figure,
  FigureMarks,
  FigureStyle,
  GeoPoint,
  Geometry,
  LabelOverride,
  LabelsShown,
  LengthUnit,
  PointRule,
  TriangleCenter,
} from "../doc/types";
import { constraintNoun, constraintOf, withArticle } from "./geoConstraints";
import { isGuide, ruleInputs } from "./geoEdits";
import { angleOverride, marksOf, sideOverride } from "./geoMarks";
import { listPhrase } from "./format";
import {
  angleBetween,
  classifyPolygon,
  distanceBetween,
  figureName,
  figurePointIds,
  figurePoints,
  formatCoords,
  formatMeasure,
  interiorAngles,
  perimeter,
  pointsById,
  polygonArea,
  sideLengths,
  sideNames,
  sidesCross,
} from "./geoMeasure";

/** How a figure looks, in words: "blue", "dashed red, filled". */
export function stylePhrase(style: FigureStyle): string {
  return `${style.dashed ? "dashed " : ""}${colorName(style.color)}${style.filled ? ", filled" : ""}`;
}

const degrees = (n: number) => `${formatMeasure(n)} degrees`;

/**
 * A figure in words. A polygon: "Triangle ABC, blue: sides AB 3, BC 4 and CA 5;
 * angles A 53.13 degrees, B 90 degrees and C 36.87 degrees; a right triangle,
 * scalene; perimeter 12, area 6".
 */
export function describeFigure(figure: Figure, byId: ReadonlyMap<string, GeoPoint>, unit?: LengthUnit): string {
  const name = figureName(figure, byId);
  const look = stylePhrase(figure.style);
  const points = figurePoints(figure, byId);
  switch (figure.type) {
    case "polygon": {
      const names = points.map((p) => p.name);
      const sides = sideLengths(points);
      const angles = interiorAngles(points);
      const crossing = sidesCross(points);
      const marks = marksOf(figure);
      // A measurement hidden for a puzzle, or labeled with text like "x", isn't read out.
      const read = (override: LabelOverride | undefined, value: string) =>
        !override ? value : "hidden" in override ? "hidden" : `labeled ${override.text}`;
      const sideList = listPhrase(
        sideNames(names).map((s, i) => `${s} ${read(sideOverride(marks, i), formatMeasure(sides[i]!))}`),
      );
      const angleList = listPhrase(names.map((n, i) => `${n} ${read(angleOverride(marks, i), degrees(angles[i]!))}`));
      const puzzle = Boolean(Object.keys(marks.sideLabels ?? {}).length || Object.keys(marks.angleLabels ?? {}).length);
      const hidden = [...Object.values(marks.sideLabels ?? {}), ...Object.values(marks.angleLabels ?? {})].some(
        (o) => "hidden" in o,
      );
      // A polygon whose sides cross has no clear inside, so no kind, angles inside, or area.
      // One with measurements hidden or labeled keeps its kind and totals to itself: they'd give them away.
      const keptAs = constraintOf(figure);
      const kind = crossing ? ["its sides cross"] : puzzle ? [] : classifyPolygon(points, names);
      const parts = [
        `sides ${sideList}`,
        ...(crossing ? [] : [`angles ${angleList}`]),
        ...(kind.length ? [kind.join(", ")] : []),
        // Marks put on by hand (to show which sides or angles are equal) are part of what it shows.
        ...handMarksPhrase(marks, names, !crossing),
        ...(puzzle
          ? hidden
            ? ["some measurements are hidden"]
            : []
          : crossing
            ? [`perimeter ${lengthText(perimeter(points), unit)}`]
            : [`perimeter ${lengthText(perimeter(points), unit)}, area ${areaText(polygonArea(points), unit)}`]),
        // Not in a puzzle: with one angle hidden, the sum would give it away.
        ...(crossing || puzzle ? [] : [`its angles add up to ${formatMeasure(angleSum(points.length))} degrees`]),
        // What it's kept as (it'd give a puzzle away too).
        ...(keptAs && !puzzle ? [`kept ${withArticle(constraintNoun(keptAs, points.length))} as it's reshaped`] : []),
      ];
      return `${name}, ${look}: ${parts.join("; ")}`;
    }
    case "circle": {
      const center = points[0];
      const r = figure.radius;
      const at = center ? `center ${center.name} at ${formatCoords(center)}, ` : "";
      const written = figure.shows?.length ? `; ${listPhrase(figure.shows.map((m) => `its ${m}`))} written on it` : "";
      return `${name}, ${look}: ${at}radius ${lengthText(r, unit)}; circumference ${lengthText(2 * Math.PI * r, unit)}, area ${areaText(Math.PI * r * r, unit)}${written}`;
    }
    case "point": {
      const p = points[0];
      if (!p) return `${name}, ${look}`;
      return `${name}, ${look}: ${pointRole(p, byId)}at ${formatCoords(p)}`;
    }
    case "segment": {
      const [a, b] = points;
      if (!a || !b) return `${name}, ${look}`;
      const built = describeConstructed(a, b, byId);
      if (built) return `${name}, ${look}: ${built}`;
      if (figure.kind === "segment")
        return `${name}, ${look}: from ${a.name} ${formatCoords(a)} to ${b.name} ${formatCoords(b)}, length ${formatMeasure(distanceBetween(a, b))}`;
      if (figure.kind === "ray")
        return `${name}, ${look}: from ${a.name} ${formatCoords(a)} through ${b.name} ${formatCoords(b)} and on`;
      return `${name}, ${look}: through ${a.name} ${formatCoords(a)} and ${b.name} ${formatCoords(b)}`;
    }
  }
}

const BACKGROUNDS: Record<Geometry["background"], string> = {
  blank: "a blank background",
  dots: "dots at each whole unit",
  grid: "a unit grid",
};

/** A geometry object in words: how many shapes, then each one. */
export function describeGeometry(
  geo: Pick<Geometry, "geoPoints" | "figures" | "background"> & Partial<Pick<Geometry, "lengthUnit">>,
): string {
  const byId = pointsById(geo);
  const count = geo.figures.length;
  if (!count) return `Geometry with no shapes yet, on ${BACKGROUNDS[geo.background]}`;
  const shapes = `${count} shape${count === 1 ? "" : "s"}`;
  const units = geo.lengthUnit ? `, lengths in ${UNIT_WORDS[geo.lengthUnit]}` : "";
  return `Geometry with ${shapes}, on ${BACKGROUNDS[geo.background]}${units}. ${geo.figures.map((f) => describeFigure(f, byId, geo.lengthUnit)).join(". ")}`;
}

/** What a polygon's inside angles add up to: (n − 2) × 180 degrees. */
export function angleSum(corners: number): number {
  return (corners - 2) * 180;
}

/** Each unit's name, as it's read. */
export const UNIT_WORDS: Record<LengthUnit, string> = {
  mm: "millimeters",
  cm: "centimeters",
  m: "meters",
  km: "kilometers",
  in: "inches",
  ft: "feet",
  yd: "yards",
  mi: "miles",
};

/** A length with its unit, if the geometry has one: "12 cm". */
export function lengthText(n: number, unit?: LengthUnit): string {
  return unit ? `${formatMeasure(n)} ${unit}` : formatMeasure(n);
}

/** An area with its unit, as it's said: "6 square cm" (`shown`: "6 cm²", for the screen). */
export function areaText(n: number, unit?: LengthUnit, shown = false): string {
  if (!unit) return formatMeasure(n);
  return shown ? `${formatMeasure(n)} ${unit}²` : `${formatMeasure(n)} square ${unit}`;
}

const CENTER_ROLES: Record<TriangleCenter, string> = {
  centroid: "the centroid of triangle {abc}, where its medians meet",
  circumcenter:
    "the circumcenter of triangle {abc}, where its sides' perpendicular bisectors meet, as far from each corner",
  incenter: "the incenter of triangle {abc}, where its angle bisectors meet, as far from each side",
  orthocenter: "the orthocenter of triangle {abc}, where its altitudes meet",
};

/** What a constructed point is, in words: "the midpoint of AB", "the centroid of triangle ABC, where its medians meet". */
export function ruleRole(rule: PointRule, byId: ReadonlyMap<string, GeoPoint>): string {
  const n = (id: string) => byId.get(id)?.name ?? "?";
  switch (rule.kind) {
    case "midpoint":
      return `the midpoint of ${n(rule.a)}${n(rule.b)}`;
    case "center":
      return CENTER_ROLES[rule.which].replace("{abc}", `${n(rule.a)}${n(rule.b)}${n(rule.c)}`);
    case "foot":
      return `the foot of the altitude from ${n(rule.from)} to ${n(rule.a)}${n(rule.b)}`;
    case "square":
      return `a corner of the square on ${n(rule.a)}${n(rule.b)}`;
    case "perpendicular":
    case "parallel":
    case "bisector":
      return "a guide for a constructed line";
  }
}

/** The points a constructed point follows, by name: "A and B". */
function followsPhrase(rule: PointRule, byId: ReadonlyMap<string, GeoPoint>): string {
  return listPhrase([...new Set(ruleInputs(rule))].map((id) => byId.get(id)?.name ?? "?"));
}

/** What a constructed point is, before where it is: "the midpoint of AB, " (empty for a free point). */
function pointRole(p: GeoPoint, byId: ReadonlyMap<string, GeoPoint>): string {
  return p.rule && !isGuide(p) ? `${ruleRole(p.rule, byId)}, ` : "";
}

/** The angle a bisector halves, in degrees (more than 180 for a reflex one). */
function bisectedAngle(rule: Extract<PointRule, { kind: "bisector" }>, byId: ReadonlyMap<string, GeoPoint>): number {
  const v = byId.get(rule.vertex);
  const a = byId.get(rule.a);
  const c = byId.get(rule.c);
  if (!v || !a || !c) return 0;
  const one = angleBetween(a, v, c);
  return rule.reflex ? 360 - one : one;
}

/** A constructed line or ray in words, after its name and look (null for any other segment). */
function describeConstructed(a: GeoPoint, b: GeoPoint, byId: ReadonlyMap<string, GeoPoint>): string | null {
  const rule = b.rule;
  if (!rule) return null;
  const n = (id: string) => byId.get(id)?.name ?? "?";
  switch (rule.kind) {
    case "perpendicular":
      return `a line through ${a.name} at ${formatCoords(a)}, square to ${n(rule.a)}${n(rule.b)}`;
    case "parallel":
      return `a line through ${a.name} at ${formatCoords(a)}, parallel to ${n(rule.a)}${n(rule.b)}`;
    case "bisector": {
      const whole = bisectedAngle(rule, byId);
      return `a ray from ${a.name} splitting the ${formatMeasure(whole)} degree angle into two of ${formatMeasure(whole / 2)} degrees`;
    }
    case "midpoint":
      return a.id !== rule.a && a.id !== rule.b
        ? `a segment from ${a.name} to ${b.name}, the midpoint of ${n(rule.a)}${n(rule.b)}, ${formatMeasure(distanceBetween(a, b))} long`
        : null;
    case "foot":
      return rule.from === a.id
        ? `a segment from ${a.name} to ${b.name}, square to ${n(rule.a)}${n(rule.b)}, ${formatMeasure(distanceBetween(a, b))} long`
        : null;
    case "center":
    case "square":
      return null;
  }
}

/** The figures a point is part of. */
export function figuresWith(geo: Pick<Geometry, "figures">, pointId: string): Figure[] {
  return geo.figures.filter((f) => figurePointIds(f).includes(pointId));
}

/** A polygon's angle at one of its corners, in degrees, or null if the point isn't one of its corners. */
export function angleAt(figure: Figure, byId: ReadonlyMap<string, GeoPoint>, pointId: string): number | null {
  if (figure.type !== "polygon") return null;
  const i = figure.vertexIds.indexOf(pointId);
  if (i < 0) return null;
  return interiorAngles(figurePoints(figure, byId))[i] ?? null;
}

/**
 * A corner in words, as it's read when its grab spot is focused: "Vertex B of
 * Triangle ABC at (4, 0), angle 90 degrees". A corner two figures share names both.
 */
export function describeVertex(geo: Pick<Geometry, "geoPoints" | "figures">, pointId: string): string {
  const byId = pointsById(geo);
  const point = byId.get(pointId);
  if (!point) return "";
  const figures = figuresWith(geo, pointId);
  const corner = figures.some((f) => f.type === "polygon");
  if (point.rule && !isGuide(point) && !corner)
    return `Point ${point.name}, ${ruleRole(point.rule, byId)}, at ${formatCoords(point)}; it moves with ${followsPhrase(point.rule, byId)}`;
  const of = figures.length ? ` of ${listPhrase(figures.map((f) => figureName(f, byId)))}` : "";
  // A constructed corner (of a square on a side) says what it follows.
  const follows =
    point.rule && !isGuide(point)
      ? `; ${ruleRole(point.rule, byId)}, it moves with ${followsPhrase(point.rule, byId)}`
      : "";
  const angles = figures.flatMap((f) => {
    const a = angleAt(f, byId, pointId);
    if (a === null) return [];
    const override = f.type === "polygon" ? angleOverride(marksOf(f), f.vertexIds.indexOf(pointId)) : undefined;
    const said = !override ? degrees(a) : "hidden" in override ? "hidden" : `labeled ${override.text}`;
    return [figures.length > 1 ? `${said} in ${figureName(f, byId)}` : said];
  });
  return `Vertex ${point.name}${of} at ${formatCoords(point)}${angles.length ? `, angle ${listPhrase(angles)}` : ""}${follows}`;
}

/** A side in words: "Side AB of Triangle ABC, 5 long". */
export function describeSide(geo: Pick<Geometry, "geoPoints">, figure: Figure, index: number): string {
  if (figure.type !== "polygon") return "";
  const byId = pointsById(geo);
  const corners = figurePoints(figure, byId);
  const names = sideNames(corners.map((p) => p.name));
  const override = sideOverride(marksOf(figure), index);
  const length = !override
    ? `${formatMeasure(sideLengths(corners)[index] ?? 0)} long`
    : "hidden" in override
      ? "its length hidden"
      : `labeled ${override.text}`;
  return `Side ${names[index]} of ${figureName(figure, byId)}, ${length}`;
}

// ---------------------------------------------------------------- what a change did

/** "Triangle ABC", or "2 triangles", or "3 shapes", for a group of figures. */
export function groupName(figures: readonly Figure[], byId: ReadonlyMap<string, GeoPoint>): string {
  if (figures.length === 1) return figureName(figures[0]!, byId);
  const kinds = new Set(figures.map((f) => figureName(f, byId).split(" ")[0]!.toLowerCase()));
  if (kinds.size === 1) {
    const kind = [...kinds][0]!;
    return `${figures.length} ${kind}s`;
  }
  return `${figures.length} shapes`;
}

export function addedLabel(figure: Figure, geo: Pick<Geometry, "geoPoints">, objectName: string): string {
  return `Added ${figureName(figure, pointsById(geo))} to ${objectName}`;
}

export function movedVertexLabel(geo: Pick<Geometry, "geoPoints" | "figures">, pointId: string): string {
  const point = pointsById(geo).get(pointId);
  if (!point) return "Moved a vertex";
  const sides = vertexSidesPhrase(geo, pointId);
  return `Moved ${describeVertex(geo, pointId)}${sides ? `; ${sides}` : ""}`;
}

/** Said once a whole figure has moved (`geo` as it is afterwards): where its first corner went. */
export function movedFigureLabel(geo: Pick<Geometry, "geoPoints">, figure: Figure): string {
  const byId = pointsById(geo);
  const first = figurePoints(figure, byId)[0];
  return `Moved ${figureName(figure, byId)}${first ? `, ${first.name} now at ${formatCoords(first)}` : ""}`;
}

export function movedSideLabel(geo: Pick<Geometry, "geoPoints">, figure: Figure, index: number): string {
  const byId = pointsById(geo);
  const corners = figurePoints(figure, byId);
  const a = corners[index];
  const b = corners[(index + 1) % corners.length];
  if (!a || !b) return `Moved a side of ${figureName(figure, byId)}`;
  return `Moved side ${a.name}${b.name} of ${figureName(figure, byId)}: ${a.name} at ${formatCoords(a)}, ${b.name} at ${formatCoords(b)}`;
}

export function removedLabel(figures: readonly Figure[], byId: ReadonlyMap<string, GeoPoint>): string {
  return `Deleted ${groupName(figures, byId)}`;
}

/** "Made 2 triangles blue", "Filled Triangle ABC", "Made Quadrilateral ABCD dashed". */
export function restyledLabel(
  figures: readonly Figure[],
  byId: ReadonlyMap<string, GeoPoint>,
  change: Partial<FigureStyle>,
): string {
  const who = groupName(figures, byId);
  if (change.color !== undefined) return `Made ${who} ${colorName(change.color)}`;
  if (change.filled !== undefined) return change.filled ? `Filled ${who}` : `Took the fill off ${who}`;
  if (change.dashed !== undefined) return `Made ${who} ${change.dashed ? "dashed" : "solid"}`;
  return `Restyled ${who}`;
}

export function selectedLabel(figures: readonly Figure[], byId: ReadonlyMap<string, GeoPoint>): string {
  return `Selected ${listPhrase(figures.map((f) => figureName(f, byId)))}`;
}

// ---------------------------------------------------------------- while dragging

/** A measurement as a readout shows it: its value, the text in its place, or "?" when it's hidden. */
function readoutValue(override: LabelOverride | undefined, value: string): string {
  return !override ? value : "hidden" in override ? "?" : override.text;
}

/**
 * What's written beside a corner while it's dragged: its two sides and its
 * angle, "AB 5 · BC 4 · ∠B 90°", and "right angle" when an angle was snapped
 * to 90 (at another corner: "right angle at A").
 */
export function vertexReadout(
  content: Pick<Geometry, "geoPoints" | "figures">,
  pointId: string,
  rightAt?: string,
): string {
  const byId = pointsById(content);
  const figure = content.figures.find((f) => f.type === "polygon" && f.vertexIds.includes(pointId));
  const point = byId.get(pointId);
  if (!figure || figure.type !== "polygon" || !point) return point ? `${point.name} ${formatCoords(point)}` : "";
  const corners = figurePoints(figure, byId);
  const n = corners.length;
  const i = figure.vertexIds.indexOf(pointId);
  const prev = corners[(i - 1 + n) % n]!;
  const next = corners[(i + 1) % n]!;
  const marks = marksOf(figure);
  const lengths = sideLengths(corners);
  const angle = interiorAngles(corners)[i]!;
  const parts = [
    `${prev.name}${point.name} ${readoutValue(sideOverride(marks, (i - 1 + n) % n), formatMeasure(lengths[(i - 1 + n) % n]!))}`,
    `${point.name}${next.name} ${readoutValue(sideOverride(marks, i), formatMeasure(lengths[i]!))}`,
    `∠${point.name} ${readoutValue(angleOverride(marks, i), `${formatMeasure(angle)}°`)}`,
  ];
  if (rightAt) {
    const at = byId.get(rightAt);
    parts.push(rightAt === pointId || !at ? "right angle" : `right angle at ${at.name}`);
  }
  return parts.join(" · ");
}

/** What's written while a side slides: the lengths of the two sides either side of it, which change. */
export function sideReadout(content: Pick<Geometry, "geoPoints">, figure: Figure, index: number): string {
  if (figure.type !== "polygon") return "";
  const byId = pointsById(content);
  const corners = figurePoints(figure, byId);
  const n = corners.length;
  const names = sideNames(corners.map((p) => p.name));
  const lengths = sideLengths(corners);
  const marks = marksOf(figure);
  return [(index - 1 + n) % n, (index + 1) % n]
    .map((k) => `${names[k]} ${readoutValue(sideOverride(marks, k), formatMeasure(lengths[k]!))}`)
    .join(" · ");
}

/** A corner's two sides, as said after it moves: "sides AB 7 and BC 5" (hidden ones as hidden). */
export function vertexSidesPhrase(content: Pick<Geometry, "geoPoints" | "figures">, pointId: string): string {
  const byId = pointsById(content);
  const figure = content.figures.find((f) => f.type === "polygon" && f.vertexIds.includes(pointId));
  if (!figure || figure.type !== "polygon") return "";
  const corners = figurePoints(figure, byId);
  const n = corners.length;
  const i = figure.vertexIds.indexOf(pointId);
  const names = sideNames(corners.map((p) => p.name));
  const lengths = sideLengths(corners);
  const marks = marksOf(figure);
  const read = (k: number) => {
    const o = sideOverride(marks, k);
    return !o ? formatMeasure(lengths[k]!) : "hidden" in o ? "hidden" : `labeled ${o.text}`;
  };
  const before = (i - 1 + n) % n;
  return `sides ${names[before]} ${read(before)} and ${names[i]} ${read(i)}`;
}

/** What changing marks did, in words: "Showed the side lengths of Triangle ABC", "Hid the angles of 2 shapes". */
export function marksLabel(
  figures: readonly Figure[],
  byId: ReadonlyMap<string, GeoPoint>,
  change: Partial<FigureMarks>,
): string {
  const who = groupName(figures, byId);
  const shown = (what: string, value: LabelsShown) =>
    value === "none"
      ? `Hid the ${what} of ${who}`
      : value === "all"
        ? `Showed the ${what} of ${who}`
        : `Showed only the unknown ${what} of ${who}`;
  if (change.lengths) return shown("side lengths", change.lengths);
  if (change.angles) return shown("angles", change.angles);
  if (change.equalMarks !== undefined)
    return change.equalMarks ? `Showed equal marks on ${who}` : `Took the equal marks off ${who}`;
  if (change.letters !== undefined)
    return change.letters ? `Showed the letters of ${who}` : `Hid the letters of ${who}`;
  return `Changed the marks on ${who}`;
}

/** What changing a circle's display did: "Showed the radius of Circle A", "Hid the center of Circle A". */
export function circleDisplayLabel(
  figures: readonly Figure[],
  byId: ReadonlyMap<string, GeoPoint>,
  change: Pick<Extract<Figure, { type: "circle" }>, "shows" | "centerHidden" | "letterHidden">,
  before: readonly CircleMeasure[] = [],
): string {
  const who = groupName(figures, byId);
  if (change.shows) {
    if (!change.shows.length) return `Took the measures off ${who}`;
    const added = change.shows.find((m) => !before.includes(m));
    if (added) return `Showed the ${added} of ${who}`;
    const gone = before.find((m) => !change.shows!.includes(m));
    if (gone) return `Hid the ${gone} of ${who}`;
  }
  if (change.centerHidden !== undefined)
    return change.centerHidden ? `Hid the center of ${who}` : `Showed the center of ${who}`;
  if (change.letterHidden !== undefined)
    return change.letterHidden ? `Hid the letter of ${who}` : `Showed the letter of ${who}`;
  return `Changed what ${who} shows`;
}

/** What changing a line's display did: "Showed the letters of Line AB", "Hid the points of Line AB on the board". */
export function segmentDisplayLabel(
  figures: readonly Figure[],
  byId: ReadonlyMap<string, GeoPoint>,
  change: Pick<Extract<Figure, { type: "segment" }>, "lettersShown" | "pointsShown">,
): string {
  const who = groupName(figures, byId);
  if (change.lettersShown !== undefined)
    return change.lettersShown ? `Showed the letters of ${who}` : `Hid the letters of ${who}`;
  if (change.pointsShown !== undefined)
    return change.pointsShown ? `Showed the points of ${who} on the board` : `Hid the points of ${who} on the board`;
  return `Changed what ${who} shows`;
}

/** A measurement's name: "side AB of Triangle ABC", "angle B of Triangle ABC". */
export function measureName(
  content: Pick<Geometry, "geoPoints">,
  figure: Figure,
  which: "side" | "angle",
  index: number,
): string {
  const byId = pointsById(content);
  const names = figurePoints(figure, byId).map((p) => p.name);
  const part = which === "side" ? `side ${sideNames(names)[index]}` : `angle ${names[index]}`;
  return `${part} of ${figureName(figure, byId)}`;
}

/** "1 tick mark", "2 arcs". */
export function handMarkCount(which: "side" | "angle", count: number): string {
  const noun = which === "side" ? "tick mark" : "arc";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * What choosing one angle's arcs (or one side's ticks) did: "Marked angle B
 * of Triangle ABC with 2 arcs", "Took the tick marks off side AB of …", or
 * (null) "Angle B of … is marked as its shape's angles say again".
 */
export function handMarkLabel(
  content: Pick<Geometry, "geoPoints">,
  figure: Figure,
  which: "side" | "angle",
  index: number,
  count: number | null,
): string {
  const what = measureName(content, figure, which, index);
  if (count === null)
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} is marked as ${which === "side" ? "its equal sides" : "its shape's angles"} say again`;
  if (count === 0) return `Took the ${which === "side" ? "tick marks" : "arcs"} off ${what}`;
  return `Marked ${what} with ${handMarkCount(which, count)}`;
}

/**
 * The arcs and ticks chosen by hand on a polygon, in words: "sides AB and CD
 * marked with 1 tick mark; angles A and C marked with 2 arcs". Empty when none.
 * A polygon whose sides cross has no angles drawn (`anglesDrawn` false), so no arcs.
 */
export function handMarksPhrase(marks: FigureMarks, names: readonly string[], anglesDrawn = true): string[] {
  const out: string[] = [];
  const sides = sideNames(names);
  for (const [which, chosen, labels] of [
    ["side", marks.sideTicks, sides],
    ["angle", anglesDrawn ? marks.angleArcs : undefined, names],
  ] as const) {
    const byCount = new Map<number, string[]>();
    for (const [key, count] of Object.entries(chosen ?? {})) {
      const label = labels[Number(key)];
      if (count > 0 && label) byCount.set(count, [...(byCount.get(count) ?? []), label]);
    }
    for (const [count, list] of [...byCount].sort((a, b) => a[0] - b[0]))
      out.push(`${which}${list.length > 1 ? "s" : ""} ${listPhrase(list)} marked with ${handMarkCount(which, count)}`);
  }
  return out;
}

// ---------------------------------------------------------------- tidying shapes up

const COUNT_WORDS = ["", "", "both", "all three", "all four"];
const allOf = (n: number) => COUNT_WORDS[n] ?? `all ${n}`;

/**
 * What Reset angles or Reset sides did, for one shape (as it is afterwards):
 * "Reset angles: Quadrilateral ABCD, all four angles 90 degrees, sides 4, 3, 4 and 3".
 */
export function resetLabel(
  what: "angles" | "sides" | "both",
  geo: Pick<Geometry, "geoPoints">,
  figures: readonly Figure[],
): string {
  const byId = pointsById(geo);
  const parts = figures.map((f) => {
    const corners = figurePoints(f, byId);
    const n = corners.length;
    const sides = listPhrase(sideLengths(corners).map(formatMeasure));
    const angles = listPhrase(interiorAngles(corners).map(formatMeasure));
    const kept = constraintOf(f);
    const keptAs = kept ? `, kept ${withArticle(constraintNoun(kept, n))}` : "";
    return what !== "sides"
      ? `${figureName(f, byId)}, ${allOf(n)} angles ${formatMeasure(interiorAngles(corners)[0] ?? 0)} degrees, sides ${sides}${keptAs}`
      : `${figureName(f, byId)}, ${allOf(n)} sides ${formatMeasure(sideLengths(corners)[0] ?? 0)}, angles ${angles} degrees${keptAs}`;
  });
  return `Reset ${what === "both" ? "angles and sides" : what}: ${parts.join(". ")}`;
}

/** "Snapped Triangle ABC to whole sides: 6, 8 and 10. That's the closest whole-number right triangle: 6, 8, 10". */
export function wholeLabel(name: string, sides: readonly number[], note: string): string {
  return `Snapped ${name} to whole sides: ${listPhrase(sides.map(formatMeasure))}${note ? `. That's ${note}` : ""}`;
}

/** "Scaled Triangle ABC by 2: sides 6, 8 and 10, all whole numbers". */
export function scaledLabel(geo: Pick<Geometry, "geoPoints">, figures: readonly Figure[], factor: number): string {
  const byId = pointsById(geo);
  const parts = figures.map((f) => {
    const sides = sideLengths(figurePoints(f, byId));
    const whole = f.type === "polygon" && sides.every((s) => Math.abs(s - Math.round(s)) < 0.005);
    return `${figureName(f, byId)}${f.type === "polygon" ? `: sides ${listPhrase(sides.map(formatMeasure))}${whole ? ", all whole numbers" : ""}` : ""}`;
  });
  return `Scaled by ${formatMeasure(factor)}: ${parts.join(". ")}`;
}

/** "Freed Quadrilateral ABCD: its corners move on their own now". */
export function freedLabel(figures: readonly Figure[], byId: ReadonlyMap<string, GeoPoint>): string {
  return `Freed ${groupName(figures, byId)}: ${figures.length === 1 ? "its" : "their"} corners move on their own now`;
}
