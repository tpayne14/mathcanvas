import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Figure, Point } from "../doc/types";
import { compareFigures, ratioText } from "./geoCompare";
import { addTriangleExtra, extraFigures, removeTriangleExtra, squaresSentence, type Built } from "./geoConstruct";
import { describeFigure, describeVertex } from "./geoDescribe";
import { addPolygon, movePoints, triangleCenter, type GeoContent } from "./geoEdits";
import { classifyPolygon, figureName, figurePoints, pointsById, polygonArea } from "./geoMeasure";
import { applyTransform, transformFigures } from "./geoTransform";

let n = 0;
const newId = () => `t${n++}`;
const style = { color: "#2f9e44", filled: false, dashed: false };
const make = { style, newId };
const p = (x: number, y: number): Point => ({ x, y });

/** Triangle ABC: A (0, 0), B (4, 0), C (0, 3), a 3-4-5 right triangle. */
function triangle(corners: Point[] = [p(0, 0), p(4, 0), p(0, 3)]) {
  return addPolygon(createGeometry({ position: { x: 0, y: 0 } }), corners, style, newId);
}

function ok(built: Built): Extract<Built, { content: GeoContent }> {
  if ("error" in built) throw new Error(built.error);
  return built;
}

describe("triangle centers", () => {
  it("are where they should be", () => {
    const [a, b, c] = [p(0, 0), p(4, 0), p(0, 3)];
    expect(triangleCenter("centroid", a, b, c)).toEqual({ x: 4 / 3, y: 1 });
    expect(triangleCenter("circumcenter", a, b, c)).toEqual({ x: 2, y: 1.5 });
    expect(triangleCenter("orthocenter", a, b, c)).toEqual({ x: 0, y: 0 });
    expect(triangleCenter("incenter", a, b, c)).toEqual({ x: 1, y: 1 });
    // Corners in a line: the centroid stands in.
    expect(triangleCenter("circumcenter", p(0, 0), p(1, 0), p(2, 0))).toEqual({ x: 1, y: 0 });
  });

  it("are added as points that follow the triangle, and taken off again", () => {
    const t = triangle();
    const built = ok(addTriangleExtra(t.content, t.figure.id, "incenter", make));
    expect(built.label).toBe("Added the incenter of Triangle ABC: point D at (1, 1), where the angle bisectors meet");
    expect(describeFigure(built.figure, pointsById(built.content))).toBe(
      "Point D, green: the incenter of triangle ABC, where its angle bisectors meet, as far from each side, at (1, 1)",
    );
    const moved = movePoints(built.content, new Map([[t.content.geoPoints[1]!.id, p(8, 0)]]));
    const d = moved.geoPoints.find((g) => g.name === "D")!;
    expect(d.x).toBeGreaterThan(1);
    expect(addTriangleExtra(built.content, t.figure.id, "incenter", make)).toEqual({
      error: "Triangle ABC already has its incenter.",
    });
    const off = removeTriangleExtra(built.content, t.figure.id, "incenter")!;
    expect(off.label).toBe("Took the incenter off Triangle ABC");
    expect(off.content.geoPoints).toHaveLength(3);
  });

  it("draws medians and altitudes, named and described", () => {
    const t = triangle();
    const medians = ok(addTriangleExtra(t.content, t.figure.id, "medians", make));
    expect(extraFigures(medians.content, t.figure.id, "medians")).toHaveLength(3);
    const byId = pointsById(medians.content);
    expect(figureName(medians.figure, byId)).toBe("Median from A");
    expect(describeFigure(medians.figure, byId)).toBe(
      "Median from A, green: a segment from A to D, the midpoint of BC, 2.5 long",
    );
    const altitudes = ok(addTriangleExtra(t.content, t.figure.id, "altitudes", make));
    const alt = altitudes.content.figures.at(-1)!;
    expect(figureName(alt, pointsById(altitudes.content))).toBe("Altitude from C");
  });

  it("sets squares out on the sides and adds up their areas", () => {
    const t = triangle();
    const built = ok(addTriangleExtra(t.content, t.figure.id, "squares", make));
    expect(built.label).toBe(
      "Added squares on the sides of Triangle ABC: 9 + 16 = 25. The squares on the two shorter sides make the square on the longest: it's a right triangle",
    );
    const squares = extraFigures(built.content, t.figure.id, "squares");
    expect(squares).toHaveLength(3);
    const byId = pointsById(built.content);
    for (const sq of squares) {
      const corners = figurePoints(sq, byId);
      expect(
        classifyPolygon(
          corners,
          corners.map((c) => c.name),
        ),
      ).toEqual(["a square"]);
      // Set outward: the square doesn't overlap the triangle.
      expect(polygonArea([...corners, ...figurePoints(t.figure, byId)])).toBeGreaterThan(0);
    }
    const corner = squares[0]!.type === "polygon" ? squares[0]!.vertexIds[2]! : "";
    expect(describeVertex(built.content, corner)).toMatch(/a corner of the square on AB, it moves with A and B$/);
    expect(
      squaresSentence([
        { side: "AB", area: 4 },
        { side: "BC", area: 9 },
        { side: "CA", area: 16 },
      ]),
    ).toBe("4 + 9 = 13, less than 16, the square on CA: it isn't a right triangle (one angle is more than 90 degrees)");
  });
});

describe("comparing shapes", () => {
  const figures = (content: GeoContent) => content.figures as Figure[];

  it("finds a turned or flipped copy congruent, and a dilated one similar", () => {
    const t = triangle();
    const turned = transformFigures(
      t.content,
      [t.figure.id],
      { kind: "rotate", degrees: 90, about: p(0, 0), aboutName: "A" },
      true,
      newId,
    );
    const [f, g] = figures(turned.content);
    expect(compareFigures(f!, g!, pointsById(turned.content)).sentence).toBe(
      "Triangle ABC and Triangle A′B′C′ are congruent: the same shape and size, matching A with A′, B with B′, C with C′",
    );
    const dilated = transformFigures(
      t.content,
      [t.figure.id],
      { kind: "dilate", factor: 2, center: p(0, 0), centerName: "point A" },
      true,
      newId,
    );
    expect(dilated.label).toBe("Made Triangle A′B′C′: Triangle ABC dilated by a scale factor of 2 from point A");
    const [f2, g2] = figures(dilated.content);
    const c = compareFigures(f2!, g2!, pointsById(dilated.content));
    expect(c).toMatchObject({ similar: true, congruent: false, ratio: 2 });
    expect(c.sentence).toMatch(
      /^Triangle ABC and Triangle A′B′C′ are similar, ratio 2:1: each side of Triangle A′B′C′ is 2 times as long/,
    );
    const flipped = transformFigures(
      t.content,
      [t.figure.id],
      { kind: "reflect", a: p(0, 0), b: p(0, 1), acrossName: "the y-axis" },
      true,
      newId,
    );
    const [f3, g3] = figures(flipped.content);
    expect(compareFigures(f3!, g3!, pointsById(flipped.content)).congruent).toBe(true);
  });

  it("says why shapes aren't similar", () => {
    const a = triangle();
    const both = addPolygon(a.content, [p(10, 0), p(14, 0), p(10, 4)], style, newId);
    const [f, g] = figures(both.content);
    expect(compareFigures(f!, g!, pointsById(both.content)).sentence).toBe(
      "Triangle ABC and Triangle DEF aren't similar: their angles are different",
    );
  });

  it("writes ratios as small whole numbers when it can", () => {
    expect(ratioText(2)).toBe("2:1");
    expect(ratioText(1.5)).toBe("3:2");
    expect(ratioText(Math.SQRT2)).toBe("1.41:1");
    expect(applyTransform({ kind: "dilate", factor: 0.5, center: p(2, 2), centerName: "P" }, p(4, 6))).toEqual(p(3, 4));
  });
});
