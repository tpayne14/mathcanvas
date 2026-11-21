import type { Geometry, Point } from "../../doc/types";

/**
 * Converts between a geometry's own units (y up) and its box (board units,
 * from the top-left corner, y down).
 */
export function geoFrame(geo: Pick<Geometry, "size" | "unit" | "center">) {
  const { width, height } = geo.size;
  const { unit, center } = geo;
  return {
    toBox: (p: Point) => ({ x: width / 2 + (p.x - center.x) * unit, y: height / 2 - (p.y - center.y) * unit }),
    fromBox: (b: { x: number; y: number }): Point => ({
      x: center.x + (b.x - width / 2) / unit,
      y: center.y - (b.y - height / 2) / unit,
    }),
  };
}
