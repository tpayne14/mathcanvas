import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Point } from "../doc/types";
import {
  constructAngleBisector,
  constructMidpoint,
  constructPerpendicularBisector,
  constructThrough,
  measureReading,
  type Built,
} from "./geoConstruct";
import { describeFigure, describeGeometry, describeVertex } from "./geoDescribe";
import {
  addPolygon,
  duplicateFigures,
  isGuide,
  movePoints,
  removeFigures,
  resolvePoints,
  type GeoContent,
} from "./geoEdits";
import { figureName, figurePoints, pointsById } from "./geoMeasure";
import { applyTransform, primeName, transformFigures } from "./geoTransform";

let n = 0;
const newId = () => `k${n++}`;
const style = { color: "#e03131", filled: false, dashed: false };
const make = { style, newId };

/** Triangle ABC: A (0, 0), B (4, 0), C (0, 3). */
function triangle() {
  const { content, figure } = addPolygon(
    createGeometry({ position: { x: 0, y: 0 } }),
    [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 0, y: 3 },
    ],
    { color: "#1971c2", filled: false, dashed: false },
    newId,
  );
  const [a, b, c] = content.geoPoints.map((p) => p.id) as [string, string, string];
  return { content, figure, a, b, c };
}

function ok(built: Built): Extract<Built, { content: GeoContent }> {
  if ("error" in built) throw new Error(built.error);
  return built;
}

const at = (content: GeoContent, name: string): Point => {
  const p = content.geoPoints.find((g) => g.name === name)!;
  return { x: p.x, y: p.y };
};

describe("constructions", () => {
  it("make a side's midpoint, which follows its ends", () => {
    const t = triangle();
    const built = ok(constructMidpoint(t.content, t.a, t.b, make));
    expect(built.label).toBe("Added the midpoint of AB: point D at (2, 0)");
    expect(figureName(built.figure, pointsById(built.content))).toBe("Point D");
    expect(describeFigure(built.figure, pointsById(built.content))).toBe("Point D, red: the midpoint of AB, at (2, 0)");
    const moved = movePoints(built.content, new Map([[t.b, { x: 8, y: 2 }]]));
    expect(at(moved, "D")).toEqual({ x: 4, y: 1 });
    expect(describeVertex(moved, built.content.geoPoints.at(-1)!.id)).toBe(
      "Point D, the midpoint of AB, at (4, 1); it moves with A and B",
    );
    expect(constructMidpoint(built.content, t.b, t.a, make)).toEqual({ error: "BA already has its midpoint, D." });
  });

  it("make a perpendicular bisector through the midpoint, and name and describe it", () => {
    const t = triangle();
    const built = ok(constructPerpendicularBisector(t.content, t.a, t.b, make));
    const byId = pointsById(built.content);
    expect(figureName(built.figure, byId)).toBe("Perpendicular bisector of AB");
    expect(describeFigure(built.figure, byId)).toBe(
      "Perpendicular bisector of AB, red: a line through D at (2, 0), square to AB",
    );
    // Its guide isn't a point of its own.
    expect(built.content.geoPoints.filter(isGuide)).toHaveLength(1);
    expect(built.content.figures.filter((f) => f.type === "point")).toHaveLength(1);
    // B moved: the line moves with it, still square to AB.
    const moved = movePoints(built.content, new Map([[t.b, { x: 4, y: 4 }]]));
    const [m, g] = figurePoints(moved.figures.at(-1)!, pointsById(moved));
    expect(m).toMatchObject({ x: 2, y: 2 });
    expect((g!.x - m!.x) * 4 + (g!.y - m!.y) * 4).toBeCloseTo(0, 9);
  });

  it("bisect a corner's angle with a ray", () => {
    const t = triangle();
    const built = ok(constructAngleBisector(t.content, t.figure.id, 0, make));
    const byId = pointsById(built.content);
    expect(figureName(built.figure, byId)).toBe("Bisector of angle CAB");
    expect(describeFigure(built.figure, byId)).toBe(
      "Bisector of angle CAB, red: a ray from A splitting the 90 degree angle into two of 45 degrees",
    );
    const [, guide] = figurePoints(built.figure, byId);
    expect(guide!.x).toBeCloseTo(guide!.y, 9);
  });

  it("draw lines through a point parallel and square to a side", () => {
    const t = triangle();
    const parallel = ok(constructThrough(t.content, "parallel", t.c, t.a, t.b, make));
    expect(figureName(parallel.figure, pointsById(parallel.content))).toBe("Parallel to AB through C");
    const [, g] = figurePoints(parallel.figure, pointsById(parallel.content));
    expect(g!.y).toBeCloseTo(3, 9);
    const square = ok(constructThrough(t.content, "perpendicular", t.b, t.a, t.b, make));
    expect(figureName(square.figure, pointsById(square.content))).toBe("Perpendicular to AB through B");
    expect(constructThrough(t.content, "parallel", t.a, t.a, t.b, make)).toHaveProperty("error");
  });

  it("leave a construction where it is, free, once what it followed is deleted", () => {
    const t = triangle();
    const built = ok(constructMidpoint(t.content, t.a, t.b, make));
    const left = removeFigures(built.content, [t.figure.id]);
    expect(left.geoPoints).toEqual([{ id: built.content.geoPoints.at(-1)!.id, name: "D", x: 2, y: 0 }]);
  });

  it("copy a construction with what it follows, still following", () => {
    const t = triangle();
    const built = ok(constructMidpoint(t.content, t.a, t.b, make));
    const copied = duplicateFigures(built.content, [t.figure.id, built.figure.id], { x: 10, y: 0 }, newId);
    const moved = movePoints(copied.content, new Map([[copied.content.geoPoints[5]!.id, { x: 20, y: 0 }]]));
    expect(moved.geoPoints.at(-1)).toMatchObject({ x: 15, y: 0, rule: { kind: "midpoint" } });
  });

  it("drops a rule naming a point that isn't there", () => {
    const content = resolvePoints({
      geoPoints: [{ id: "p", name: "P", x: 1, y: 1, rule: { kind: "midpoint", a: "nope", b: "p" } }],
      figures: [],
    });
    expect(content.geoPoints[0]).toEqual({ id: "p", name: "P", x: 1, y: 1 });
  });
});

describe("measuring", () => {
  const p = (name: string, x: number, y: number) => ({ id: name, name, x, y });
  it("reads a distance or an angle", () => {
    expect(measureReading([p("A", 0, 0), p("C", 3, 4)])).toBe("AC is 5 long.");
    expect(measureReading([p("A", 0, 0), p("C", 3, 4)], "cm")).toBe("AC is 5 cm long.");
    expect(measureReading([p("A", 4, 0), p("B", 0, 0), p("C", 0, 3)])).toBe("Angle ABC is 90 degrees.");
    expect(measureReading([p("A", 4, 0), p("B", 0, 0), p("C", 3, 3)])).toBe("Angle ABC is 45 degrees.");
  });
});

describe("transformations", () => {
  it("turn, flip and slide points", () => {
    expect(
      applyTransform({ kind: "rotate", degrees: 90, about: { x: 0, y: 0 }, aboutName: "O" }, { x: 2, y: 1 }),
    ).toEqual({
      x: -1,
      y: 2,
    });
    expect(
      applyTransform(
        { kind: "reflect", a: { x: 0, y: 0 }, b: { x: 0, y: 1 }, acrossName: "the y-axis" },
        { x: 2, y: 1 },
      ),
    ).toEqual({ x: -2, y: 1 });
    expect(applyTransform({ kind: "translate", dx: 3, dy: -1 }, { x: 2, y: 1 })).toEqual({ x: 5, y: 0 });
  });

  it("name an image's points with primes", () => {
    const a = { id: "a", name: "A", x: 0, y: 0 };
    expect(primeName(a, ["A", "B"])).toBe("A′");
    expect(primeName(a, ["A", "A′"])).toBe("A″");
    expect(primeName({ ...a, name: "A′" }, ["A", "A′"])).toBe("A″");
  });

  it("make a copy, or move the shape itself", () => {
    const t = triangle();
    const copied = transformFigures(t.content, [t.figure.id], { kind: "translate", dx: 5, dy: 1 }, true, newId);
    expect(copied.label).toBe("Made Triangle A′B′C′: Triangle ABC slid by (5, 1)");
    expect(at(copied.content, "B′")).toEqual({ x: 9, y: 1 });
    expect(at(copied.content, "B")).toEqual({ x: 4, y: 0 });
    const flipped = transformFigures(
      t.content,
      [t.figure.id],
      { kind: "reflect", a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, acrossName: "the x-axis" },
      false,
      newId,
    );
    expect(flipped.label).toBe("Triangle ABC flipped across the x-axis");
    expect(at(flipped.content, "C")).toEqual({ x: 0, y: -3 });
    const turned = transformFigures(
      t.content,
      [t.figure.id],
      { kind: "rotate", degrees: -90, about: { x: 0, y: 0 }, aboutName: "point A" },
      true,
      newId,
    );
    expect(turned.label).toBe("Made Triangle A′B′C′: Triangle ABC turned 90 degrees clockwise about point A");
    expect(at(turned.content, "B′")).toEqual({ x: 0, y: -4 });
  });
});

describe("descriptions with units and angle sums", () => {
  it("say the unit for the perimeter and area, and what the angles add up to", () => {
    const t = triangle();
    const text = describeGeometry({ ...t.content, background: "grid", lengthUnit: "cm" });
    expect(text).toContain("lengths in centimeters");
    expect(text).toContain("perimeter 12 cm, area 6 square cm; its angles add up to 180 degrees");
  });
});
