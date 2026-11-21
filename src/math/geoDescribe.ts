/**
 * Geometry in words: each figure's sides, angles, kind, perimeter and area, a
 * corner's place and angle, and what each change did (for announcements and
 * undo). Lengths and angles read as they're shown: to 2 decimal places, whole
 * numbers without decimals. Pure.
 */
import { colorName } from "../doc/palette";
import type { Figure, FigureStyle, GeoPoint, Geometry } from "../doc/types";
import { listPhrase } from "./format";
import {
  classifyPolygon,
  distanceBetween,
  figureName,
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
export function describeFigure(figure: Figure, byId: ReadonlyMap<string, GeoPoint>): string {
  const name = figureName(figure, byId);
  const look = stylePhrase(figure.style);
  const points = figurePoints(figure, byId);
  switch (figure.type) {
    case "polygon": {
      const names = points.map((p) => p.name);
      const sides = sideLengths(points);
      const angles = interiorAngles(points);
      const crossing = sidesCross(points);
      const sideList = listPhrase(sideNames(names).map((s, i) => `${s} ${formatMeasure(sides[i]!)}`));
      const angleList = listPhrase(names.map((n, i) => `${n} ${degrees(angles[i]!)}`));
      // A polygon whose sides cross has no clear inside, so no kind, angles inside, or area.
      const kind = crossing ? ["its sides cross"] : classifyPolygon(points, names);
      const parts = [
        `sides ${sideList}`,
        ...(crossing ? [] : [`angles ${angleList}`]),
        ...(kind.length ? [kind.join(", ")] : []),
        crossing
          ? `perimeter ${formatMeasure(perimeter(points))}`
          : `perimeter ${formatMeasure(perimeter(points))}, area ${formatMeasure(polygonArea(points))}`,
      ];
      return `${name}, ${look}: ${parts.join("; ")}`;
    }
    case "circle": {
      const center = points[0];
      const r = figure.radius;
      const at = center ? `center ${center.name} at ${formatCoords(center)}, ` : "";
      return `${name}, ${look}: ${at}radius ${formatMeasure(r)}; circumference ${formatMeasure(2 * Math.PI * r)}, area ${formatMeasure(Math.PI * r * r)}`;
    }
    case "segment": {
      const [a, b] = points;
      if (!a || !b) return `${name}, ${look}`;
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
export function describeGeometry(geo: Pick<Geometry, "geoPoints" | "figures" | "background">): string {
  const byId = pointsById(geo);
  const count = geo.figures.length;
  if (!count) return `Geometry with no shapes yet, on ${BACKGROUNDS[geo.background]}`;
  const shapes = `${count} shape${count === 1 ? "" : "s"}`;
  return `Geometry with ${shapes}, on ${BACKGROUNDS[geo.background]}. ${geo.figures.map((f) => describeFigure(f, byId)).join(". ")}`;
}

/** The figures a point is part of. */
export function figuresWith(geo: Pick<Geometry, "figures">, pointId: string): Figure[] {
  return geo.figures.filter((f) =>
    f.type === "polygon"
      ? f.vertexIds.includes(pointId)
      : f.type === "circle"
        ? f.centerId === pointId
        : f.aId === pointId || f.bId === pointId,
  );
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
  const of = figures.length ? ` of ${listPhrase(figures.map((f) => figureName(f, byId)))}` : "";
  const angles = figures.flatMap((f) => {
    const a = angleAt(f, byId, pointId);
    return a === null ? [] : [figures.length > 1 ? `${degrees(a)} in ${figureName(f, byId)}` : degrees(a)];
  });
  return `Vertex ${point.name}${of} at ${formatCoords(point)}${angles.length ? `, angle ${listPhrase(angles)}` : ""}`;
}

/** A side in words: "Side AB of Triangle ABC, 5 long". */
export function describeSide(geo: Pick<Geometry, "geoPoints">, figure: Figure, index: number): string {
  if (figure.type !== "polygon") return "";
  const byId = pointsById(geo);
  const corners = figurePoints(figure, byId);
  const names = sideNames(corners.map((p) => p.name));
  return `Side ${names[index]} of ${figureName(figure, byId)}, ${formatMeasure(sideLengths(corners)[index] ?? 0)} long`;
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
  return point ? `Moved ${describeVertex(geo, pointId)}` : "Moved a vertex";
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
