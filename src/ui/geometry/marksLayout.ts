import { DEFAULT_GEOMETRY_TEXT_SIZE, geometryTextSize } from "../../doc/factories";
import { polygonMarks, marksOf, type PolygonMarks } from "../../math/geoMarks";

/**
 * In Geometry mode, how far (screen pixels) a measurement is kept from its side
 * or corner at least, so its button never covers the side's or corner's grab
 * spot, however small the enlarged view is drawn.
 */
const SIDE_GAP = 36;
const ANGLE_GAP = 40;
import { figurePoints, pointsById } from "../../math/geoMeasure";
import { geoFrame } from "./geoFrame";
import type { GeometryPicture } from "./GeometryView";

/**
 * Where each polygon's marks go in a geometry's box (its drawing units, y
 * down): its side lengths, angle arcs and labels, and tick marks. Shared by the
 * drawing and Geometry mode's buttons on the labels, so they line up. `scale`
 * (screen pixels per drawing unit) is given in Geometry mode only.
 */
export function marksLayout(geometry: GeometryPicture, scale?: number): Map<string, PolygonMarks> {
  const textScale = geometryTextSize(geometry) / DEFAULT_GEOMETRY_TEXT_SIZE;
  const spacing = scale ? { sideOffset: SIDE_GAP / scale, angleOffset: ANGLE_GAP / scale, textScale } : { textScale };
  const { toBox } = geoFrame(geometry);
  const byId = pointsById(geometry);
  const out = new Map<string, PolygonMarks>();
  for (const figure of geometry.figures) {
    if (figure.type !== "polygon") continue;
    const measured = figurePoints(figure, byId);
    if (measured.length !== figure.vertexIds.length) continue;
    out.set(figure.id, polygonMarks(measured.map(toBox), measured, marksOf(figure), spacing));
  }
  return out;
}
