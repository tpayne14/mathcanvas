import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Point } from "../doc/types";
import { addCircle, addLine, addPolygon, type GeoContent } from "./geoEdits";
import { distanceBetween, interiorAngles } from "./geoMeasure";
import {
  circleCrossings,
  nearestOnEdges,
  snapNewCorner,
  snapTranslation,
  snapTranslationToEdges,
  snapVertex,
  type SnapOptions,
} from "./geoSnap";

let n = 0;
const ids = () => `s${n++}`;
const style = { color: "#1971c2", filled: false, dashed: false };

function triangle(corners: Point[]) {
  const { content } = addPolygon(createGeometry({ position: { x: 0, y: 0 } }), corners, style, ids);
  const [a, b, c] = content.geoPoints;
  return { content, a: a!, b: b!, c: c! };
}

const whole: SnapOptions = { whole: true, capture: 0.2, step: 1, rightWithin: 2, precision: 0.01 };
const free: SnapOptions = { ...whole, whole: false };

describe("circleCrossings", () => {
  it("finds where two circles cross", () => {
    const points = circleCrossings({ x: 0, y: 0 }, 5, { x: 4, y: 0 }, 3);
    expect(points).toHaveLength(2);
    for (const p of points) {
      expect(distanceBetween(p, { x: 0, y: 0 })).toBeCloseTo(5, 9);
      expect(distanceBetween(p, { x: 4, y: 0 })).toBeCloseTo(3, 9);
    }
  });

  it("finds nothing for circles too far apart, or one inside the other", () => {
    expect(circleCrossings({ x: 0, y: 0 }, 1, { x: 5, y: 0 }, 1)).toEqual([]);
    expect(circleCrossings({ x: 0, y: 0 }, 5, { x: 1, y: 0 }, 1)).toEqual([]);
  });
});

describe("snapVertex with whole-number sides", () => {
  // A at (0, 0), B at (4.6, 0.3) (not on the grid), C at (4, 3).
  const { content, b, c } = triangle([
    { x: 0, y: 0 },
    { x: 4.6, y: 0.3 },
    { x: 4, y: 3 },
  ]);

  it("lands where both its sides are whole numbers, near the pointer", () => {
    const target = circleCrossings({ x: 0, y: 0 }, 5, b, 3).sort((p, q) => q.y - p.y)[0]!;
    const pointer = { x: target.x + 0.06, y: target.y - 0.05 };
    const at = snapVertex(content, c.id, pointer, whole);
    expect(at.snapped).toBe("both");
    expect(at.x).toBeCloseTo(target.x, 9);
    expect(at.y).toBeCloseTo(target.y, 9);
  });

  it("falls back to one whole side when no place has both close by", () => {
    // Far from any crossing of whole circles, but close to a whole length from A.
    const pointer = { x: 3.53, y: 3.53 };
    const at = snapVertex(content, c.id, pointer, { ...whole, capture: 0.05 });
    expect(["one", "none"]).toContain(at.snapped);
    if (at.snapped === "one") {
      const fromA = distanceBetween(at, { x: 0, y: 0 });
      const fromB = distanceBetween(at, b);
      expect(Math.min(Math.abs(fromA - Math.round(fromA)), Math.abs(fromB - Math.round(fromB)))).toBeLessThan(1e-9);
    }
  });

  it("goes to a gridline crossing when its neighbors are on crossings", () => {
    const { content: grid, c: corner } = triangle([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 1, y: 2 },
    ]);
    const at = snapVertex(grid, corner.id, { x: 2.03, y: 2.96 }, whole);
    expect(["grid", "both"]).toContain(at.snapped);
    expect(at).toMatchObject({ x: 2, y: 3 });
  });

  it("is free (to a hundredth) when nothing is close enough", () => {
    const at = snapVertex(content, c.id, { x: 3.333, y: 2.777 }, { ...whole, capture: 0.001, rightWithin: 0 });
    expect(at).toEqual({ x: 3.33, y: 2.78, snapped: "none" });
  });
});

describe("snapVertex keeping a 3-4-5 triangle's sides whole", () => {
  const { content, c } = triangle([
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 3 },
  ]);

  it("lets it be dragged to other whole-number triangles", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 4, y: 0 };
    for (const [ra, rb] of [
      [6, 4],
      [5, 5],
      [3, 5],
    ] as const) {
      const target = circleCrossings(a, ra, b, rb).sort((p, q) => q.y - p.y)[0]!;
      const at = snapVertex(content, c.id, { x: target.x + 0.06, y: target.y - 0.04 }, whole);
      expect(at.snapped).toBe("both");
      expect(distanceBetween(at, a)).toBeCloseTo(ra, 9);
      expect(distanceBetween(at, b)).toBeCloseTo(rb, 9);
    }
  });

  it("prefers a whole side to a gridline crossing that makes none whole", () => {
    // (5, 5) is a crossing, but neither side from there is whole; 6.4 from A is near.
    const at = snapVertex(content, c.id, { x: 4.6, y: 4.55 }, { ...whole, capture: 0.5 });
    expect(at.snapped).not.toBe("grid");
  });
});

describe("right angles", () => {
  const { content, b, c } = triangle([
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 3 },
  ]);

  it("snap to 90 degrees within 2 degrees, free otherwise", () => {
    // C dragged a little off: the angle at B is about 88.6 degrees.
    const at = snapVertex(content, c.id, { x: 4.08, y: 3.2 }, free);
    expect(at.snapped).toBe("right");
    expect(at.rightAt).toBe(b.id);
    const angles = interiorAngles([{ x: 0, y: 0 }, b, at]);
    expect(angles[1]).toBeCloseTo(90, 9);
  });

  it("make the angle at the corner itself 90, on the circle through its neighbors", () => {
    const { content: other, c: top } = triangle([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 2, y: 2.05 },
    ]);
    const at = snapVertex(other, top.id, { x: 2, y: 2.05 }, free);
    expect(at.snapped).toBe("right");
    expect(at.rightAt).toBe(top.id);
    expect(interiorAngles([{ x: 0, y: 0 }, { x: 4, y: 0 }, at])[2]).toBeCloseTo(90, 9);
  });

  it("don't snap when turned off", () => {
    const at = snapVertex(content, c.id, { x: 4.08, y: 3.2 }, { ...free, rightWithin: 0 });
    expect(at.snapped).toBe("none");
  });
});

describe("snapTranslation", () => {
  it("moves a shape so its first corner lands on a gridline crossing", () => {
    expect(snapTranslation({ x: 1.2, y: 2 }, 0.9, 0.3, 1)).toEqual({ x: 0.8, y: 0 });
    expect(snapTranslation({ x: 1, y: 1 }, 0.2, 0.26, 0.5)).toEqual({ x: 0, y: 0.5 });
  });
});

describe("snapNewCorner", () => {
  it("lands on a gridline crossing near the pointer, else makes the side from the last corner whole", () => {
    expect(snapNewCorner(null, { x: 2.1, y: 3.05 }, { ...whole, grid: true })).toEqual({ x: 2, y: 3, snapped: "grid" });
    // With Snap to grid off, the crossing doesn't pull it.
    expect(snapNewCorner(null, { x: 2.1, y: 3.05 }, free)).toEqual({ x: 2.1, y: 3.05, snapped: "none" });
    const at = snapNewCorner({ x: 0, y: 0 }, { x: 3.55, y: 3.55 }, { ...whole, capture: 0.1 });
    expect(at.snapped).toBe("one");
    expect(distanceBetween(at, { x: 0, y: 0 })).toBeCloseTo(5, 9);
    expect(snapNewCorner({ x: 0, y: 0 }, { x: 3.55, y: 3.55 }, { ...free, capture: 0.1 })).toEqual({
      x: 3.55,
      y: 3.55,
      snapped: "none",
    });
  });
});

describe("snapping switches", () => {
  const { content, c } = triangle([
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 1.2, y: 2.3 },
  ]);
  const angleAtC = (p: Point) => interiorAngles([{ x: 0, y: 0 }, { x: 4, y: 0 }, p])[2]!;

  it("Snap to grid takes a gridline crossing only when it's close", () => {
    const grid: SnapOptions = { ...free, grid: true, gridCapture: 0.15, rightWithin: 0 };
    expect(snapVertex(content, c.id, { x: 2.1, y: 2.95 }, grid)).toMatchObject({ x: 2, y: 3, snapped: "grid" });
    expect(snapVertex(content, c.id, { x: 2.4, y: 2.6 }, grid).snapped).toBe("none");
  });

  it("Integer angles puts the corner where its angle is a whole number of degrees", () => {
    const angles: SnapOptions = { ...free, wholeAngles: true, capture: 0.75, rightWithin: 0 };
    for (const pointer of [
      { x: 1.37, y: 2.11 },
      { x: 2.9, y: 1.4 },
      { x: -0.6, y: 3.3 },
    ]) {
      const at = snapVertex(content, c.id, pointer, angles);
      expect(at.snapped).toBe("angle");
      const degrees = angleAtC(at);
      expect(Math.abs(degrees - Math.round(degrees))).toBeLessThan(1e-6);
      expect(distanceBetween(at, pointer)).toBeLessThan(0.2);
    }
    // Close to 90, it's 90, and said to be a right angle.
    const right = snapVertex(content, c.id, { x: 2, y: 2.05 }, { ...angles, rightWithin: 2 });
    expect(angleAtC(right)).toBeCloseTo(90, 6);
    expect(right.rightAt).toBe(c.id);
  });

  it("with Integer sides and Integer angles, a place with both wins when there's one near", () => {
    const both: SnapOptions = { ...free, whole: true, wholeAngles: true, capture: 0.75, rightWithin: 0 };
    const at = snapVertex(content, c.id, { x: 1.3, y: 2.2 }, both);
    const side = distanceBetween(at, { x: 0, y: 0 });
    const other = distanceBetween(at, { x: 4, y: 0 });
    const degrees = angleAtC(at);
    expect(Math.abs(degrees - Math.round(degrees))).toBeLessThan(1e-6);
    expect(Math.min(Math.abs(side - Math.round(side)), Math.abs(other - Math.round(other)))).toBeLessThan(1e-6);
  });

  it("a corner being drawn turns to a whole angle at the corner before, and is a whole length from it", () => {
    const options: SnapOptions = { ...free, whole: true, wholeAngles: true, capture: 0.1 };
    const at = snapNewCorner({ x: 4, y: 0 }, { x: 5.3, y: 2.9 }, options, { x: 0, y: 0 });
    expect(at.snapped).toBe("both");
    const length = distanceBetween(at, { x: 4, y: 0 });
    expect(Math.abs(length - Math.round(length))).toBeLessThan(1e-6);
    const degrees = interiorAngles([{ x: 0, y: 0 }, { x: 4, y: 0 }, at])[1]!;
    expect(Math.abs(degrees - Math.round(degrees))).toBeLessThan(1e-6);
  });
});

describe("snapVertex for a point with no neighbors", () => {
  it("puts a circle's center on a gridline crossing near it, with Snap to grid", () => {
    const { content } = addCircle(createGeometry({ position: { x: 0, y: 0 } }), { x: 0, y: 0 }, 2, style, ids);
    const center = content.geoPoints[0]!;
    expect(
      snapVertex(content, center.id, { x: 3.08, y: 1.93 }, { ...free, grid: true, gridCapture: 0.2 }),
    ).toMatchObject({ x: 3, y: 2, snapped: "grid" });
    // Without it, or too far from a crossing, it goes where it's put.
    expect(snapVertex(content, center.id, { x: 3.08, y: 1.93 }, free)).toMatchObject({ x: 3.08, y: 1.93 });
    expect(snapVertex(content, center.id, { x: 3.4, y: 1.5 }, { ...free, grid: true, gridCapture: 0.2 })).toMatchObject(
      { x: 3.4, y: 1.5, snapped: "none" },
    );
  });
});

describe("snapping to edges", () => {
  const edges: SnapOptions = { whole: false, edges: true, capture: 0.3, step: 1, rightWithin: 0, precision: 0.01 };
  /** A big square, 0..10, and a small triangle off to one side whose corner C is dragged. */
  function scene(): { content: GeoContent; c: string } {
    const square = addPolygon(
      createGeometry({ position: { x: 0, y: 0 } }),
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      style,
      ids,
    ).content;
    const tri = addPolygon(
      square,
      [
        { x: 12, y: 2 },
        { x: 14, y: 2 },
        { x: 13, y: 4 },
      ],
      style,
      ids,
    ).content;
    return { content: tri, c: tri.geoPoints[6]!.id };
  }

  it("lands a corner on another shape's side, the nearest place along it", () => {
    const { content, c } = scene();
    const at = snapVertex(content, c, { x: 10.2, y: 4.37 }, edges);
    expect(at).toMatchObject({ x: 10, y: 4.37, snapped: "edge" });
  });

  it("prefers a corner of another shape when one is close", () => {
    const { content, c } = scene();
    expect(snapVertex(content, c, { x: 10.15, y: 0.2 }, edges)).toMatchObject({ x: 10, y: 0, snapped: "edge" });
  });

  it("lands on a circle's edge", () => {
    const base = createGeometry({ position: { x: 0, y: 0 } });
    const circle = addCircle(base, { x: 0, y: 0 }, 5, style, ids).content;
    const tri = addPolygon(
      circle,
      [
        { x: 8, y: 0 },
        { x: 9, y: 0 },
        { x: 8, y: 1 },
      ],
      style,
      ids,
    ).content;
    const first = tri.geoPoints.at(-3)!.id;
    const at = snapVertex(tri, first, { x: 5.2, y: 0.1 }, edges);
    expect(at.snapped).toBe("edge");
    expect(Math.hypot(at.x, at.y)).toBeCloseTo(5, 6);
  });

  it("stops a line at its own end but a line goes on for ever", () => {
    const base = createGeometry({ position: { x: 0, y: 0 } });
    const line = addLine(base, { x: 0, y: 0 }, { x: 2, y: 0 }, style, ids).content;
    const segment = {
      ...line,
      figures: line.figures.map((f) => (f.type === "segment" ? { ...f, kind: "segment" as const } : f)),
    };
    expect(nearestOnEdges(segment, { x: 5, y: 0.1 }, [], 0.5)).toBeNull();
    expect(nearestOnEdges(segment, { x: 1, y: 0.1 }, [], 0.5)).toEqual({ x: 1, y: 0 });
    // The line goes on past its points, both ways.
    expect(nearestOnEdges(line, { x: 5, y: 0.1 }, [], 0.5)).toEqual({ x: 5, y: 0 });
    expect(nearestOnEdges(line, { x: -5, y: 0.1 }, [], 0.5)).toEqual({ x: -5, y: 0 });
  });

  it("leaves a corner alone that's out of reach, and with the switch off", () => {
    const { content, c } = scene();
    expect(snapVertex(content, c, { x: 10.6, y: 4.37 }, edges).snapped).toBe("none");
    expect(snapVertex(content, c, { x: 10.2, y: 4.37 }, { ...edges, edges: false }).snapped).toBe("none");
  });

  it("never snaps a shape to itself", () => {
    const { content } = scene();
    const own = content.geoPoints[4]!.id;
    // Right beside the triangle's own corner: not offered.
    expect(snapVertex(content, own, { x: 12.1, y: 2.1 }, edges).snapped).toBe("none");
  });

  it("shifts a whole move so the nearest corner lands on an edge", () => {
    const { content } = scene();
    const ids3 = content.geoPoints.slice(4).map((p) => p.id);
    // The triangle slid left until its corner (12, 2) is 0.15 off the square's right side.
    const d = snapTranslationToEdges(content, ids3, -1.85, 0, 0.3)!;
    expect(d.x).toBeCloseTo(-2, 9);
    expect(d.y).toBeCloseTo(0, 9);
    expect(snapTranslationToEdges(content, ids3, -1, 0, 0.3)).toBeNull();
  });

  it("snaps a new corner or a Line tap to an edge, nearer than a gridline crossing", () => {
    const { content } = scene();
    const taken = snapNewCorner(null, { x: 10.1, y: 4.4 }, { ...edges, grid: true, gridCapture: 0.3 }, null, content);
    expect(taken).toMatchObject({ x: 10, y: 4.4, snapped: "edge" });
    const nearCrossing = snapNewCorner(
      null,
      { x: 10.1, y: 4.05 },
      { ...edges, grid: true, gridCapture: 0.3 },
      null,
      content,
    );
    expect(nearCrossing.snapped).toBe("edge");
    expect(snapNewCorner(null, { x: 10.1, y: 4.4 }, { ...edges, edges: false }, null, content).snapped).toBe("none");
  });
});
