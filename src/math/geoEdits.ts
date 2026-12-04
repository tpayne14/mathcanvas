/**
 * Changes to what's in a geometry object: its points and figures. Pure: each
 * takes the content as it is and returns it changed, for one undo step.
 */
import { CIRCLE_MEASURES } from "../doc/types";
import type {
  Figure,
  FigureMarks,
  FigureStyle,
  GeoPoint,
  Geometry,
  LabelOverride,
  Point,
  PointRule,
  TriangleCenter,
} from "../doc/types";
import { marksOf } from "./geoMarks";
import { figurePointIds } from "./geoMeasure";
import { nextPointName } from "./graph";
import { clean } from "./geoShapes";

/** What a geometry object holds that its edits change. */
export type GeoContent = Pick<Geometry, "geoPoints" | "figures">;

/** The next free letters for `count` new points: A, B, C… then A1, B1… (as graph points are named). */
export function nextPointNames(points: readonly GeoPoint[], count: number): string[] {
  const taken = points.map((p) => p.name);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const name = nextPointName([...taken, ...names]);
    names.push(name);
  }
  return names;
}

/** A polygon made of new points at `corners`, added on top of the others. */
export function addPolygon(
  content: GeoContent,
  corners: readonly Point[],
  style: FigureStyle,
  newId: () => string,
  marks?: FigureMarks,
): { content: GeoContent; figure: Figure } {
  const names = nextPointNames(content.geoPoints, corners.length);
  const points: GeoPoint[] = corners.map((p, i) => ({ id: newId(), name: names[i]!, x: clean(p.x), y: clean(p.y) }));
  const figure: Figure = {
    id: newId(),
    type: "polygon",
    vertexIds: points.map((p) => p.id),
    style,
    ...(marks ? { marks } : {}),
  };
  return {
    content: { geoPoints: [...content.geoPoints, ...points], figures: [...content.figures, figure] },
    figure,
  };
}

/**
 * Points moved to new places (by id). Points not listed stay where they are,
 * and constructed points (midpoints, guides) follow what they're made from.
 */
export function movePoints(content: GeoContent, to: ReadonlyMap<string, Point>): GeoContent {
  if (!to.size) return content;
  return resolvePoints({
    ...content,
    geoPoints: content.geoPoints.map((p) => {
      const at = to.get(p.id);
      return at && !p.rule ? { ...p, x: clean(at.x), y: clean(at.y) } : p;
    }),
  });
}

/** The rules that only set a constructed line's direction. */
const GUIDES = new Set<PointRule["kind"]>(["perpendicular", "parallel", "bisector"]);

/**
 * A guide point sets a constructed line's direction: it isn't drawn, named or
 * dragged. Other constructed points (midpoints, centers, feet, square corners) are points.
 */
export function isGuide(p: Pick<GeoPoint, "rule"> | undefined): boolean {
  return p?.rule !== undefined && GUIDES.has(p.rule.kind);
}

/** Each rule's fields that name points, in order. */
const RULE_POINTS: { [K in PointRule["kind"]]: readonly (keyof Extract<PointRule, { kind: K }>)[] } = {
  midpoint: ["a", "b"],
  perpendicular: ["through", "a", "b"],
  parallel: ["through", "a", "b"],
  bisector: ["vertex", "a", "c"],
  center: ["a", "b", "c"],
  foot: ["from", "a", "b"],
  square: ["a", "b"],
};

/** The points a rule is worked out from. */
export function ruleInputs(rule: PointRule): string[] {
  const r = rule as unknown as Record<string, string>;
  return (RULE_POINTS[rule.kind] as readonly string[]).map((key) => r[key]!);
}

/** A rule with its points renamed (`swap` gives each one's new id, or undefined when there's none). */
export function mapRule(rule: PointRule, swap: (id: string) => string | undefined): PointRule | undefined {
  const out: Record<string, unknown> = { ...rule };
  for (const key of RULE_POINTS[rule.kind] as readonly string[]) {
    const id = swap((rule as unknown as Record<string, string>)[key]!);
    if (id === undefined) return undefined;
    out[key] = id;
  }
  return out as unknown as PointRule;
}

const unitOf = (d: Point, fallback: Point): Point => {
  const l = Math.hypot(d.x, d.y);
  return l > 1e-12 ? { x: d.x / l, y: d.y / l } : fallback;
};

/** Where a rule puts its point, from the points it's made of. */
export function rulePlace(rule: PointRule, get: (id: string) => Point): Point {
  switch (rule.kind) {
    case "midpoint": {
      const a = get(rule.a);
      const b = get(rule.b);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    case "perpendicular":
    case "parallel": {
      const p = get(rule.through);
      const a = get(rule.a);
      const b = get(rule.b);
      const d = { x: b.x - a.x, y: b.y - a.y };
      const l = Math.max(1, Math.hypot(d.x, d.y));
      const u = unitOf(
        rule.kind === "parallel" ? d : { x: -d.y, y: d.x },
        rule.kind === "parallel" ? { x: 1, y: 0 } : { x: 0, y: 1 },
      );
      return { x: p.x + u.x * l, y: p.y + u.y * l };
    }
    case "bisector": {
      const v = get(rule.vertex);
      const ua = unitOf({ x: get(rule.a).x - v.x, y: get(rule.a).y - v.y }, { x: 1, y: 0 });
      const uc = unitOf({ x: get(rule.c).x - v.x, y: get(rule.c).y - v.y }, { x: 0, y: 1 });
      let d = { x: ua.x + uc.x, y: ua.y + uc.y };
      // A straight angle's bisector is square to it.
      if (Math.hypot(d.x, d.y) < 1e-9) d = { x: -ua.y, y: ua.x };
      if (rule.reflex) d = { x: -d.x, y: -d.y };
      const u = unitOf(d, { x: 1, y: 0 });
      const l = Math.max(
        1,
        Math.min(
          Math.hypot(get(rule.a).x - v.x, get(rule.a).y - v.y),
          Math.hypot(get(rule.c).x - v.x, get(rule.c).y - v.y),
        ),
      );
      return { x: v.x + u.x * l, y: v.y + u.y * l };
    }
    case "center":
      return triangleCenter(rule.which, get(rule.a), get(rule.b), get(rule.c));
    case "foot": {
      const p = get(rule.from);
      const a = get(rule.a);
      const b = get(rule.b);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-24) return a;
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
      return { x: a.x + dx * t, y: a.y + dy * t };
    }
    case "square": {
      const a = get(rule.a);
      const b = get(rule.b);
      const base = rule.at === "a" ? a : b;
      // The side turned a quarter turn, to the left (turn 1) or right.
      return { x: base.x - rule.turn * (b.y - a.y), y: base.y + rule.turn * (b.x - a.x) };
    }
  }
}

/**
 * Where a triangle's centroid (its medians meet), circumcenter (its sides'
 * perpendicular bisectors), incenter (its angle bisectors) or orthocenter (its
 * altitudes) is. A triangle with its corners in a line has only a centroid,
 * which stands in for the others.
 */
export function triangleCenter(which: TriangleCenter, a: Point, b: Point, c: Point): Point {
  const centroid = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (which === "centroid" || Math.abs(d) < 1e-12) return centroid;
  const sq = (p: Point) => p.x * p.x + p.y * p.y;
  const circumcenter = {
    x: (sq(a) * (b.y - c.y) + sq(b) * (c.y - a.y) + sq(c) * (a.y - b.y)) / d,
    y: (sq(a) * (c.x - b.x) + sq(b) * (a.x - c.x) + sq(c) * (b.x - a.x)) / d,
  };
  if (which === "circumcenter") return circumcenter;
  if (which === "orthocenter")
    return { x: a.x + b.x + c.x - 2 * circumcenter.x, y: a.y + b.y + c.y - 2 * circumcenter.y };
  // The incenter: the corners weighted by the sides across from them.
  const la = Math.hypot(b.x - c.x, b.y - c.y);
  const lb = Math.hypot(a.x - c.x, a.y - c.y);
  const lc = Math.hypot(a.x - b.x, a.y - b.y);
  const sum = la + lb + lc;
  return { x: (la * a.x + lb * b.x + lc * c.x) / sum, y: (la * a.y + lb * b.y + lc * c.y) / sum };
}

/**
 * Every constructed point put where its rule says, from the points it's made
 * of (worked out in turn, so a guide through a midpoint follows the midpoint).
 * A rule whose points are gone is dropped, leaving its point where it is.
 */
export function resolvePoints(content: GeoContent): GeoContent {
  if (!content.geoPoints.some((p) => p.rule)) return content;
  const byId = new Map(content.geoPoints.map((p) => [p.id, p]));
  let changed = false;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const p of byId.values()) {
      if (!p.rule) continue;
      if (ruleInputs(p.rule).some((id) => !byId.has(id) || id === p.id)) {
        const { rule: _gone, ...frozen } = p;
        byId.set(p.id, frozen);
        changed = true;
        continue;
      }
      const at = rulePlace(p.rule, (id) => byId.get(id)!);
      const x = clean(at.x);
      const y = clean(at.y);
      if (x !== p.x || y !== p.y) {
        byId.set(p.id, { ...p, x, y });
        moved = true;
        changed = true;
      }
    }
    if (!moved) break;
  }
  return changed ? { ...content, geoPoints: content.geoPoints.map((p) => byId.get(p.id)!) } : content;
}

/** Points moved by (dx, dy). */
export function shiftPoints(content: GeoContent, ids: Iterable<string>, dx: number, dy: number): GeoContent {
  const wanted = new Set(ids);
  const to = new Map<string, Point>();
  for (const p of content.geoPoints) if (wanted.has(p.id)) to.set(p.id, { x: p.x + dx, y: p.y + dy });
  return movePoints(content, to);
}

/** The points of these figures, each once. */
export function pointsOfFigures(content: GeoContent, figureIds: Iterable<string>): string[] {
  const wanted = new Set(figureIds);
  const ids = new Set<string>();
  for (const f of content.figures) if (wanted.has(f.id)) figurePointIds(f).forEach((id) => ids.add(id));
  return [...ids];
}

/** The two corners at the ends of a polygon's side `index` (from corner `index` to the next). */
export function sideEnds(figure: Figure, index: number): [string, string] | null {
  if (figure.type !== "polygon") return null;
  const n = figure.vertexIds.length;
  return [figure.vertexIds[index % n]!, figure.vertexIds[(index + 1) % n]!];
}

/**
 * Figures taken away, and any point no figure uses any more. A corner shared
 * with a figure that stays, stays.
 */
export function removeFigures(content: GeoContent, figureIds: Iterable<string>): GeoContent {
  const doomed = new Set(figureIds);
  const figures = content.figures.filter((f) => !doomed.has(f.id));
  const used = new Set(figures.flatMap((f) => figurePointIds(f)));
  // A constructed point whose points went with them stays where it is, free.
  return resolvePoints({ figures, geoPoints: content.geoPoints.filter((p) => used.has(p.id)) });
}

/** Figures colored, filled or dashed: only the parts of the style that are given change. */
export function restyleFigures(
  content: GeoContent,
  figureIds: Iterable<string>,
  change: Partial<FigureStyle>,
): GeoContent {
  const wanted = new Set(figureIds);
  return {
    ...content,
    figures: content.figures.map((f) => (wanted.has(f.id) ? { ...f, style: { ...f.style, ...change } } : f)),
  };
}

/**
 * Copies of figures, moved by `offset`, each with new points and letters.
 * Corners the originals share are shared by the copies too. The copies go on top.
 */
export function duplicateFigures(
  content: GeoContent,
  figureIds: readonly string[],
  offset: Point,
  newId: () => string,
  /** Each copied point's name, given the names taken; missing: the next free letters. */
  nameFor?: (original: GeoPoint, taken: readonly string[]) => string,
): { content: GeoContent; ids: string[] } {
  const wanted = new Set(figureIds);
  const originals = content.figures.filter((f) => wanted.has(f.id));
  const pointIds = pointsOfFigures(content, figureIds);
  const names = nextPointNames(content.geoPoints, pointIds.length);
  const byId = new Map(content.geoPoints.map((p) => [p.id, p]));
  const copyOf = new Map<string, GeoPoint>();
  pointIds.forEach((id, i) => {
    const p = byId.get(id)!;
    copyOf.set(id, {
      id: newId(),
      name: nameFor
        ? nameFor(p, [...content.geoPoints.map((g) => g.name), ...[...copyOf.values()].map((g) => g.name)])
        : names[i]!,
      x: clean(p.x + offset.x),
      y: clean(p.y + offset.y),
    });
  });
  // A copied construction keeps following its copied points; one whose points weren't copied is left free.
  for (const [id, copy] of copyOf) {
    const rule = byId.get(id)!.rule;
    const mapped = rule && mapRule(rule, (old) => copyOf.get(old)?.id);
    if (mapped) copyOf.set(id, { ...copy, rule: mapped });
  }
  const swap = (id: string) => copyOf.get(id)!.id;
  const copies: Figure[] = originals.map((f) => {
    switch (f.type) {
      case "polygon":
        return { ...f, id: newId(), vertexIds: f.vertexIds.map(swap) };
      case "circle":
        return { ...f, id: newId(), centerId: swap(f.centerId) };
      case "point":
        return { ...f, id: newId(), pointId: swap(f.pointId) };
      case "segment":
        return { ...f, id: newId(), aId: swap(f.aId), bId: swap(f.bId) };
    }
  });
  return {
    content: resolvePoints({
      geoPoints: [...content.geoPoints, ...copyOf.values()],
      figures: [...content.figures, ...copies],
    }),
    ids: copies.map((f) => f.id),
  };
}

/** Whether two contents hold the same points in the same places and the same figures. */
export function sameContent(a: GeoContent, b: GeoContent): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * How far an arrow key moves a point at `value` along one axis: to the next
 * gridline (`step` apart) that way, then `count - 1` more. A point between
 * gridlines lands on one, so nudged corners end up on whole numbers.
 */
export function nudgedValue(value: number, direction: -1 | 0 | 1, step: number, count = 1): number {
  if (!direction) return value;
  const at = value / step;
  const onLine = Math.abs(at - Math.round(at)) < 1e-6;
  const first = onLine ? Math.round(at) + direction : direction > 0 ? Math.ceil(at) : Math.floor(at);
  return clean((first + direction * (count - 1)) * step);
}

/** How far a point moves for an arrow key: to the next gridline across, up or down, and `count - 1` more. */
export function nudgeOffset(p: Point, dx: -1 | 0 | 1, dy: -1 | 0 | 1, step: number, count = 1): Point {
  return { x: nudgedValue(p.x, dx, step, count) - p.x, y: nudgedValue(p.y, dy, step, count) - p.y };
}

/**
 * A place the pointer picked, tidied: onto the nearest gridline crossing when
 * it's within `capture` screen pixels of one (`pixelsPerUnit` on screen), and
 * otherwise rounded to a hundredth of a grid step, so it never reads 3.9973.
 */
export function tidyPoint(at: Point, step: number, pixelsPerUnit: number, capture: number): Point {
  const crossing = { x: Math.round(at.x / step) * step, y: Math.round(at.y / step) * step };
  if (Math.hypot(crossing.x - at.x, crossing.y - at.y) * pixelsPerUnit <= capture)
    return { x: clean(crossing.x), y: clean(crossing.y) };
  return { x: roundTo(at.x, step / 100), y: roundTo(at.y, step / 100) };
}

/** A value rounded to the nearest multiple of `precision`. */
export function roundTo(value: number, precision: number): number {
  return clean(Math.round(value / precision) * precision);
}

/** What's marked on these polygons changed: only the parts given (other figures have no marks). */
export function setMarks(content: GeoContent, figureIds: Iterable<string>, change: Partial<FigureMarks>): GeoContent {
  const wanted = new Set(figureIds);
  return {
    ...content,
    figures: content.figures.map((f) =>
      wanted.has(f.id) && f.type === "polygon" ? { ...f, marks: { ...marksOf(f), ...change } } : f,
    ),
  };
}

/**
 * One side's (or angle's) own setting: hidden, text in its place, or (null)
 * back to following its polygon's.
 */
export function setLabel(
  content: GeoContent,
  figureId: string,
  which: "side" | "angle",
  index: number,
  override: LabelOverride | null,
): GeoContent {
  return {
    ...content,
    figures: content.figures.map((f) => {
      if (f.id !== figureId || f.type !== "polygon") return f;
      const marks = marksOf(f);
      const key = which === "side" ? "sideLabels" : "angleLabels";
      const { [String(index)]: _old, ...rest } = marks[key] ?? {};
      const labels = override ? { ...rest, [String(index)]: override } : rest;
      const { [key]: _all, ...others } = marks;
      return { ...f, marks: Object.keys(labels).length ? { ...others, [key]: labels } : others };
    }),
  };
}

/**
 * One angle's arcs (or one side's tick marks) chosen by hand: how many (0 for
 * none), or (null) back to following its polygon's marks.
 */
export function setHandMark(
  content: GeoContent,
  figureId: string,
  which: "side" | "angle",
  index: number,
  count: number | null,
): GeoContent {
  return {
    ...content,
    figures: content.figures.map((f) => {
      if (f.id !== figureId || f.type !== "polygon") return f;
      const marks = marksOf(f);
      const key = which === "side" ? "sideTicks" : "angleArcs";
      const { [String(index)]: _old, ...rest } = marks[key] ?? {};
      const chosen = count === null ? rest : { ...rest, [String(index)]: Math.max(0, Math.round(count)) };
      const { [key]: _all, ...others } = marks;
      return { ...f, marks: Object.keys(chosen).length ? { ...others, [key]: chosen } : others };
    }),
  };
}

/** A circle about a new center point at `center`, `radius` units round, added on top of the others. */
export function addCircle(
  content: GeoContent,
  center: Point,
  radius: number,
  style: FigureStyle,
  newId: () => string,
): { content: GeoContent; figure: Figure } {
  const [name] = nextPointNames(content.geoPoints, 1);
  const point: GeoPoint = { id: newId(), name: name!, x: clean(center.x), y: clean(center.y) };
  const figure: Figure = { id: newId(), type: "circle", centerId: point.id, radius: clean(radius), style };
  return { content: { geoPoints: [...content.geoPoints, point], figures: [...content.figures, figure] }, figure };
}

/** A line through two new points at `a` and `b` (free, so they're dragged to turn or move it), going on both ways. */
export function addLine(
  content: GeoContent,
  a: Point,
  b: Point,
  style: FigureStyle,
  newId: () => string,
): { content: GeoContent; figure: Figure } {
  const names = nextPointNames(content.geoPoints, 2);
  const points: GeoPoint[] = [a, b].map((p, i) => ({ id: newId(), name: names[i]!, x: clean(p.x), y: clean(p.y) }));
  const figure: Figure = {
    id: newId(),
    type: "segment",
    kind: "line",
    aId: points[0]!.id,
    bId: points[1]!.id,
    style,
  };
  return { content: { geoPoints: [...content.geoPoints, ...points], figures: [...content.figures, figure] }, figure };
}

/** What's shown on a circle: its measures written on it, its center's dot and its letter. */
export type CircleDisplay = Pick<Extract<Figure, { type: "circle" }>, "shows" | "centerHidden" | "letterHidden">;

/** The circles among `figureIds` with `change` made to what they show (a missing field, or false, is dropped). */
export function setCircleDisplay(content: GeoContent, figureIds: Iterable<string>, change: CircleDisplay): GeoContent {
  const wanted = new Set(figureIds);
  return {
    ...content,
    figures: content.figures.map((f) => {
      if (!wanted.has(f.id) || f.type !== "circle") return f;
      const { shows, centerHidden, letterHidden, ...rest } = { ...f, ...change };
      // Kept in the usual order, whatever order they were turned on in.
      const ordered = CIRCLE_MEASURES.filter((m) => shows?.includes(m));
      return {
        ...rest,
        ...(ordered.length ? { shows: ordered } : {}),
        ...(centerHidden ? { centerHidden: true } : {}),
        ...(letterHidden ? { letterHidden: true } : {}),
      };
    }),
  };
}

/** What's shown on a line, ray or segment: its points' letters, and its points' dots on the board. */
export type SegmentDisplay = Pick<Extract<Figure, { type: "segment" }>, "lettersShown" | "pointsShown">;

/** The lines, rays and segments among `figureIds` with `change` made to what they show (false is dropped). */
export function setSegmentDisplay(
  content: GeoContent,
  figureIds: Iterable<string>,
  change: SegmentDisplay,
): GeoContent {
  const wanted = new Set(figureIds);
  return {
    ...content,
    figures: content.figures.map((f) => {
      if (!wanted.has(f.id) || f.type !== "segment") return f;
      const { lettersShown, pointsShown, ...rest } = { ...f, ...change };
      return {
        ...rest,
        ...(lettersShown ? { lettersShown: true } : {}),
        ...(pointsShown ? { pointsShown: true } : {}),
      };
    }),
  };
}

/** A circle's radius changed (at least a hundredth). */
export function setRadius(content: GeoContent, figureId: string, radius: number): GeoContent {
  const r = clean(Math.max(0.01, radius));
  return {
    ...content,
    figures: content.figures.map((f) => (f.id === figureId && f.type === "circle" ? { ...f, radius: r } : f)),
  };
}
