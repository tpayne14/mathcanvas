/**
 * Changes to what's in a geometry object: its points and figures. Pure: each
 * takes the content as it is and returns it changed, for one undo step.
 */
import type { Figure, FigureMarks, FigureStyle, GeoPoint, Geometry, LabelOverride, Point } from "../doc/types";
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

/** Points moved to new places (by id). Points not listed stay where they are. */
export function movePoints(content: GeoContent, to: ReadonlyMap<string, Point>): GeoContent {
  if (!to.size) return content;
  return {
    ...content,
    geoPoints: content.geoPoints.map((p) => {
      const at = to.get(p.id);
      return at ? { ...p, x: clean(at.x), y: clean(at.y) } : p;
    }),
  };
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
  return { figures, geoPoints: content.geoPoints.filter((p) => used.has(p.id)) };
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
): { content: GeoContent; ids: string[] } {
  const wanted = new Set(figureIds);
  const originals = content.figures.filter((f) => wanted.has(f.id));
  const pointIds = pointsOfFigures(content, figureIds);
  const names = nextPointNames(content.geoPoints, pointIds.length);
  const byId = new Map(content.geoPoints.map((p) => [p.id, p]));
  const copyOf = new Map<string, GeoPoint>();
  pointIds.forEach((id, i) => {
    const p = byId.get(id)!;
    copyOf.set(id, { id: newId(), name: names[i]!, x: clean(p.x + offset.x), y: clean(p.y + offset.y) });
  });
  const swap = (id: string) => copyOf.get(id)!.id;
  const copies: Figure[] = originals.map((f) => {
    switch (f.type) {
      case "polygon":
        return { ...f, id: newId(), vertexIds: f.vertexIds.map(swap) };
      case "circle":
        return { ...f, id: newId(), centerId: swap(f.centerId) };
      case "segment":
        return { ...f, id: newId(), aId: swap(f.aId), bId: swap(f.bId) };
    }
  });
  return {
    content: {
      geoPoints: [...content.geoPoints, ...copyOf.values()],
      figures: [...content.figures, ...copies],
    },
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
