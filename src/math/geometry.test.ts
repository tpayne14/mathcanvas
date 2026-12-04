import { describe, expect, it } from "vitest";
import { createGeometry, nextFigureStyle } from "../doc/factories";
import type { FigureStyle, Geometry, Point } from "../doc/types";
import { validateDocument } from "../doc/validate";
import {
  addedLabel,
  describeFigure,
  describeGeometry,
  describeSide,
  describeVertex,
  restyledLabel,
} from "./geoDescribe";
import {
  addCircle,
  addPolygon,
  duplicateFigures,
  movePoints,
  nextPointNames,
  nudgedValue,
  nudgeOffset,
  pointsOfFigures,
  removeFigures,
  restyleFigures,
  roundTo,
  setCircleDisplay,
  shiftPoints,
  tidyPoint,
} from "./geoEdits";
import {
  centroid,
  classifyPolygon,
  figureName,
  formatMeasure,
  interiorAngles,
  perimeter,
  pointsById,
  polygonArea,
  sideLengths,
  sidesCross,
} from "./geoMeasure";
import { geoGridStep, shapeCorners, shapeScale, SHAPE_TOOLS } from "./geoShapes";

const BLUE: FigureStyle = { color: "#1971c2", filled: false, dashed: false };

let counter = 0;
const ids = () => `id${++counter}`;

/** A geometry holding one polygon with these corners. */
function withPolygon(corners: Point[], geo: Geometry = createGeometry({ position: { x: 0, y: 0 } })) {
  const { content, figure } = addPolygon(geo, corners, BLUE, ids);
  return { geo: { ...geo, ...content }, figure };
}

const rightTriangle = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
];

describe("formatMeasure", () => {
  it.each([
    [5, "5"],
    [4.9999, "5"],
    [5.004, "5"],
    [5.006, "5.01"],
    [53.130102, "53.13"],
    [2.5, "2.5"],
    [2.10001, "2.1"],
    [-0.001, "0"],
    [-3, "-3"],
    [Math.SQRT2, "1.41"],
    [Number.NaN, "0"],
  ])("%s reads %s", (n, shown) => expect(formatMeasure(n)).toBe(shown));
});

describe("measuring a polygon", () => {
  it("finds a 3-4-5 triangle's sides, angles, perimeter and area", () => {
    expect(sideLengths(rightTriangle)).toEqual([4, 3, 5]);
    const angles = interiorAngles(rightTriangle);
    expect(angles[0]).toBeCloseTo(36.87, 2);
    expect(angles[1]).toBeCloseTo(90, 9);
    expect(angles[2]).toBeCloseTo(53.13, 2);
    expect(perimeter(rightTriangle)).toBe(12);
    expect(polygonArea(rightTriangle)).toBe(6);
  });

  it("gives the same angles whichever way round the corners go", () => {
    const reversed = [...rightTriangle].reverse();
    expect(interiorAngles(reversed).map((a) => Math.round(a * 100) / 100)).toEqual([53.13, 90, 36.87]);
  });

  it("finds a reflex angle at a corner that points inward", () => {
    const arrow = [
      { x: 0, y: 0 },
      { x: 4, y: 2 },
      { x: 0, y: 4 },
      { x: 1, y: 2 },
    ];
    const angles = interiorAngles(arrow);
    expect(angles[3]).toBeGreaterThan(180);
    expect(angles.reduce((s, a) => s + a, 0)).toBeCloseTo(360, 9);
  });

  it("never says NaN for a side of no length", () => {
    const squashed = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 3, y: 0 },
    ];
    expect(interiorAngles(squashed).every(Number.isFinite)).toBe(true);
    expect(Number.isFinite(centroid(squashed).x)).toBe(true);
  });

  it("finds a square's center", () => {
    const square = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ];
    expect(centroid(square)).toEqual({ x: 1, y: 1 });
  });

  it("notices sides that cross", () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ];
    expect(sidesCross(bowtie)).toBe(true);
    expect(sidesCross(rightTriangle)).toBe(false);
  });
});

describe("classifyPolygon", () => {
  const names = ["A", "B", "C", "D"];
  it.each<[string, Point[], string[]]>([
    ["a right triangle", rightTriangle, ["a right triangle", "scalene"]],
    [
      "an isosceles triangle",
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 2, y: 5 },
      ],
      ["an acute triangle", "isosceles: BC and CA are equal"],
    ],
    [
      "an equilateral triangle",
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 1, y: Math.sqrt(3) },
      ],
      ["an acute triangle", "equilateral"],
    ],
    [
      "a square",
      [
        { x: 0, y: 0 },
        { x: 3, y: 0 },
        { x: 3, y: 3 },
        { x: 0, y: 3 },
      ],
      ["a square"],
    ],
    [
      "a rectangle",
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 3 },
        { x: 0, y: 3 },
      ],
      ["a rectangle"],
    ],
    [
      "a rhombus",
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 8, y: 4 },
        { x: 3, y: 4 },
      ],
      ["a rhombus"],
    ],
    [
      "a parallelogram",
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 5, y: 2 },
        { x: 1, y: 2 },
      ],
      ["a parallelogram"],
    ],
    [
      "a trapezoid",
      [
        { x: 0, y: 0 },
        { x: 6, y: 0 },
        { x: 4, y: 3 },
        { x: 1, y: 3 },
      ],
      ["a trapezoid: AB and CD are parallel"],
    ],
    [
      "an isosceles trapezoid",
      [
        { x: 0, y: 0 },
        { x: 6, y: 0 },
        { x: 4, y: 3 },
        { x: 2, y: 3 },
      ],
      ["an isosceles trapezoid: AB and CD are parallel"],
    ],
    [
      "a kite",
      [
        { x: 0, y: 0 },
        { x: 2, y: -1 },
        { x: 5, y: 0 },
        { x: 2, y: 1 },
      ],
      ["a kite"],
    ],
  ])("names %s", (_, corners, expected) => {
    expect(classifyPolygon(corners, names.slice(0, corners.length))).toEqual(expected);
  });

  it("calls a regular hexagon regular", () => {
    const corners = shapeCorners("hexagon", { x: 0, y: 0 }, { width: 12, height: 9 });
    expect(classifyPolygon(corners, ["A", "B", "C", "D", "E", "F"])).toEqual(["regular"]);
  });
});

describe("the shapes the sidebar drops", () => {
  const view = { width: 12, height: 9 };

  it("gives the triangle and quadrilateral whole sides at the usual zoom", () => {
    expect(sideLengths(shapeCorners("triangle", { x: 6, y: 4 }, view)).map(formatMeasure)).toEqual(["6", "4", "5"]);
    expect(sideLengths(shapeCorners("quadrilateral", { x: 6, y: 4 }, view)).map(formatMeasure)).toEqual([
      "5",
      "4",
      "3",
      "4",
    ]);
  });

  it("gives the pentagon and hexagon whole equal sides", () => {
    for (const tool of ["pentagon", "hexagon"] as const) {
      const sides = sideLengths(shapeCorners(tool, { x: 6, y: 4 }, view)).map(formatMeasure);
      expect(new Set(sides)).toEqual(new Set(["3"]));
    }
  });

  it("fits each one in about a quarter of the view, centered where it's dropped", () => {
    for (const tool of SHAPE_TOOLS) {
      const corners = shapeCorners(tool, { x: 6, y: 4.5 }, view);
      const xs = corners.map((p) => p.x);
      const ys = corners.map((p) => p.y);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(6 + 1e-9);
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(5.4 + 1e-9);
      expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(6, 9);
      expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(4.5, 9);
    }
  });

  it("goes down to halves and quarters only when the view is zoomed in", () => {
    expect(shapeScale("triangle", { width: 3, height: 2.25 })).toBe(0.25);
    expect(shapeScale("triangle", { width: 48, height: 36 })).toBe(4);
  });

  it("puts the first corner on a gridline crossing when asked, keeping the sides", () => {
    const corners = shapeCorners("triangle", { x: 6.3, y: 4.2 }, view, 1);
    expect(corners[0]).toEqual({ x: 3, y: 3 });
    expect(corners[1]).toEqual({ x: 9, y: 3 });
  });

  it("goes counterclockwise from the bottom left, so its angles are inside", () => {
    for (const tool of SHAPE_TOOLS) {
      const corners = shapeCorners(tool, { x: 0, y: 0 }, view);
      const sum = interiorAngles(corners).reduce((s, a) => s + a, 0);
      expect(sum).toBeCloseTo((corners.length - 2) * 180, 6);
    }
  });
});

describe("geoGridStep", () => {
  it.each([
    [40, 1],
    [70, 0.5],
    [200, 0.2],
    [20, 2],
    [5, 10],
  ])("at %s board units per unit, steps %s", (unit, step) => expect(geoGridStep(unit)).toBe(step));
});

describe("editing what's in a geometry", () => {
  it("names new corners with the next free letters", () => {
    const { geo } = withPolygon(rightTriangle);
    expect(geo.geoPoints.map((p) => p.name)).toEqual(["A", "B", "C"]);
    expect(nextPointNames(geo.geoPoints, 2)).toEqual(["D", "E"]);
    expect(figureName(geo.figures[0]!, pointsById(geo))).toBe("Triangle ABC");
  });

  it("moves a shared corner for every figure that uses it", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    const shared = geo.geoPoints[1]!.id;
    const glued = {
      ...geo,
      figures: [...geo.figures, { ...figure, id: "other", vertexIds: [shared, geo.geoPoints[2]!.id, "x"] }],
    };
    const moved = movePoints(glued, new Map([[shared, { x: 5, y: 0 }]]));
    expect(moved.geoPoints[1]).toMatchObject({ x: 5, y: 0 });
    expect(moved.geoPoints[0]).toEqual(geo.geoPoints[0]);
  });

  it("moves a figure's points together", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    const moved = shiftPoints(geo, pointsOfFigures(geo, [figure.id]), 1, 2);
    expect(moved.geoPoints.map((p) => [p.x, p.y])).toEqual([
      [1, 2],
      [5, 2],
      [5, 5],
    ]);
  });

  it("takes away a figure and the points only it used", () => {
    const first = withPolygon(rightTriangle);
    const second = withPolygon(
      [
        { x: 10, y: 0 },
        { x: 12, y: 0 },
        { x: 11, y: 2 },
      ],
      first.geo,
    );
    const left = removeFigures(second.geo, [first.figure.id]);
    expect(left.figures).toHaveLength(1);
    expect(left.geoPoints.map((p) => p.name)).toEqual(["D", "E", "F"]);
  });

  it("keeps a corner a figure that stays still uses", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    const sharing = {
      ...geo,
      figures: [
        ...geo.figures,
        { ...figure, id: "f2", vertexIds: [geo.geoPoints[0]!.id, geo.geoPoints[1]!.id, geo.geoPoints[2]!.id] },
      ],
    };
    expect(removeFigures(sharing, [figure.id]).geoPoints).toHaveLength(3);
  });

  it("restyles only the figures asked for, only in the parts given", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    const red = restyleFigures(geo, [figure.id], { color: "#e03131" });
    expect(red.figures[0]!.style).toEqual({ color: "#e03131", filled: false, dashed: false });
    expect(restyledLabel(red.figures, pointsById(red), { color: "#e03131" })).toBe("Made Triangle ABC red");
  });

  it("duplicates figures with new points and letters, moved over", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    const { content, ids: copies } = duplicateFigures(geo, [figure.id], { x: 1, y: -1 }, ids);
    expect(content.figures).toHaveLength(2);
    expect(copies).toHaveLength(1);
    const copy = content.figures.find((f) => f.id === copies[0])!;
    expect(figureName(copy, pointsById(content))).toBe("Triangle DEF");
    expect(content.geoPoints.slice(3).map((p) => [p.x, p.y])).toEqual([
      [1, -1],
      [5, -1],
      [5, 2],
    ]);
  });
});

describe("describing geometry", () => {
  it("says a figure's sides, angles, kind, perimeter and area", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    expect(describeFigure(figure, pointsById(geo))).toBe(
      "Triangle ABC, blue: sides AB 4, BC 3 and CA 5; angles A 36.87 degrees, B 90 degrees and C 53.13 degrees; a right triangle, scalene; perimeter 12, area 6; its angles add up to 180 degrees",
    );
  });

  it("says when a polygon's sides cross, without angles or area", () => {
    const { geo, figure } = withPolygon([
      { x: 0, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ]);
    const said = describeFigure(figure, pointsById(geo));
    expect(said).toContain("its sides cross");
    expect(said).not.toContain("area");
    expect(said).not.toContain("angles");
  });

  it("describes an empty geometry, and one with shapes", () => {
    const empty = createGeometry({ position: { x: 0, y: 0 } });
    expect(describeGeometry(empty)).toBe("Geometry with no shapes yet, on a unit grid");
    const { geo } = withPolygon(rightTriangle);
    expect(describeGeometry(geo)).toMatch(/^Geometry with 1 shape, on a unit grid\. Triangle ABC, blue: /);
  });

  it("reads a corner with its place and angle, and a side with its length", () => {
    const { geo, figure } = withPolygon(rightTriangle);
    expect(describeVertex(geo, geo.geoPoints[1]!.id)).toBe("Vertex B of Triangle ABC at (4, 0), angle 90 degrees");
    expect(describeSide(geo, figure, 2)).toBe("Side CA of Triangle ABC, 5 long");
    expect(addedLabel(figure, geo, "Geometry 1")).toBe("Added Triangle ABC to Geometry 1");
  });
});

describe("a geometry in a saved board", () => {
  const saved = (geo: unknown) => ({ schemaVersion: 1, objects: { g: geo }, order: ["g"] });

  it("opens again as it was", () => {
    const { geo } = withPolygon(rightTriangle, createGeometry({ position: { x: 10, y: 20 }, id: "g" }));
    const read = validateDocument(JSON.parse(JSON.stringify(saved(geo))));
    expect(read.objects.g).toEqual(geo);
  });

  it("keeps its marks and whole-number sides, dropping a measurement past the polygon's last", () => {
    const { geo, figure } = withPolygon(rightTriangle, createGeometry({ position: { x: 0, y: 0 }, id: "g" }));
    const marked = {
      ...geo,
      wholeSides: true,
      figures: [
        {
          ...figure,
          marks: {
            lengths: "unknown",
            angles: "all",
            sideLabels: { 0: { text: "x" }, 7: { hidden: true } },
            angleLabels: { 1: { hidden: true } },
            equalMarks: false,
            letters: true,
          },
        },
      ],
    };
    const read = validateDocument(JSON.parse(JSON.stringify(saved(marked)))).objects.g as Geometry;
    expect(read.wholeSides).toBe(true);
    expect(read.figures[0]).toMatchObject({
      marks: {
        lengths: "unknown",
        angles: "all",
        sideLabels: { 0: { text: "x" } },
        angleLabels: { 1: { hidden: true } },
        equalMarks: false,
      },
    });
    expect(() =>
      validateDocument(saved({ ...marked, figures: [{ ...figure, marks: { lengths: "some", angles: "all" } }] })),
    ).toThrow(/"none", "all" or "unknown"/);
  });

  it("keeps its text size and the arcs and ticks chosen by hand, dropping ones that can't be", () => {
    const { geo, figure } = withPolygon(rightTriangle, createGeometry({ position: { x: 0, y: 0 }, id: "g" }));
    const marked = {
      ...geo,
      textSize: 24,
      figures: [
        {
          ...figure,
          marks: {
            lengths: "none",
            angles: "none",
            angleArcs: { 0: 2, 1: 0, 2: 7, 5: 1 },
            sideTicks: { 1: 1, 2: 1.5 },
            equalMarks: true,
            letters: true,
          },
        },
      ],
    };
    const read = validateDocument(JSON.parse(JSON.stringify(saved(marked)))).objects.g as Geometry;
    expect(read.textSize).toBe(24);
    expect(read.figures[0]).toMatchObject({ marks: { angleArcs: { 0: 2, 1: 0 }, sideTicks: { 1: 1 } } });
    expect(() => validateDocument(saved({ ...geo, textSize: -3 }))).toThrow(/textSize/);
  });

  it("keeps what a circle shows, in order, and turns away a measure it can't show", () => {
    const base = createGeometry({ position: { x: 0, y: 0 }, id: "g" });
    const added = addCircle(base, { x: 1, y: 2 }, 3, BLUE, ids);
    const geo = {
      ...base,
      ...setCircleDisplay(added.content, [added.figure.id], {
        shows: ["area", "radius"],
        centerHidden: true,
        letterHidden: true,
      }),
    };
    expect(geo.figures[0]).toMatchObject({ shows: ["radius", "area"], centerHidden: true, letterHidden: true });
    expect(validateDocument(JSON.parse(JSON.stringify(saved(geo)))).objects.g).toEqual(geo);
    // Taken off again, nothing is kept for them.
    const plain = setCircleDisplay(geo, [added.figure.id], { shows: [], centerHidden: false, letterHidden: false });
    expect(Object.keys(plain.figures[0]!).sort()).toEqual(["centerId", "id", "radius", "style", "type"]);
    const wrong = { ...geo, figures: [{ ...geo.figures[0], shows: ["volume"] }] };
    expect(() => validateDocument(saved(wrong))).toThrow(/shows\[0\]/);
    expect(describeFigure(geo.figures[0]!, new Map(geo.geoPoints.map((p) => [p.id, p])))).toMatch(
      /its radius and its area written on it$/,
    );
  });

  it("is turned away when a figure uses a point it doesn't have", () => {
    const { geo } = withPolygon(rightTriangle, createGeometry({ position: { x: 0, y: 0 }, id: "g" }));
    const broken = { ...geo, geoPoints: geo.geoPoints.slice(1) };
    expect(() => validateDocument(saved(broken))).toThrow(/refers to a point/);
  });

  it("is turned away with too few corners, or a corner twice", () => {
    const { geo, figure } = withPolygon(rightTriangle, createGeometry({ position: { x: 0, y: 0 }, id: "g" }));
    const two = {
      ...geo,
      figures: [{ ...figure, vertexIds: figure.type === "polygon" ? figure.vertexIds.slice(0, 2) : [] }],
    };
    expect(() => validateDocument(saved(two))).toThrow(/3 to 12 corners/);
    const a = geo.geoPoints[0]!.id;
    const twice = { ...geo, figures: [{ ...figure, vertexIds: [a, a, geo.geoPoints[1]!.id] }] };
    expect(() => validateDocument(saved(twice))).toThrow(/a corner twice/);
  });

  it("fills in a missing background and missing style flags", () => {
    const { geo, figure } = withPolygon(rightTriangle, createGeometry({ position: { x: 0, y: 0 }, id: "g" }));
    const { background: _bg, ...rest } = geo;
    const plain = { ...rest, figures: [{ ...figure, style: { color: "#1971c2" } }] };
    const read = validateDocument(saved(plain)).objects.g as Geometry;
    expect(read.background).toBe("grid");
    expect(read.figures[0]!.style).toEqual(nextFigureStyle(0));
  });
});

describe("nudging with the arrow keys", () => {
  it.each<[number, -1 | 1, number, number, number]>([
    [3, 1, 1, 1, 4],
    [3, -1, 1, 1, 2],
    [3.3, 1, 1, 1, 4],
    [3.3, -1, 1, 1, 3],
    [3, 1, 1, 5, 8],
    [3.3, 1, 1, 5, 8],
    [0.5, 1, 0.5, 1, 1],
    [-0.2, 1, 1, 1, 0],
  ])("%s moved %s at step %s, %s times, is %s", (value, dir, step, count, expected) => {
    expect(nudgedValue(value, dir, step, count)).toBe(expected);
  });

  it("moves a point only the way it's pushed", () => {
    expect(nudgeOffset({ x: 2.5, y: 1 }, 1, 0, 1)).toEqual({ x: 0.5, y: 0 });
  });
});

describe("tidying a place the pointer picked", () => {
  it("lands on a gridline crossing within the capture distance", () => {
    expect(tidyPoint({ x: 3.1, y: 4.08 }, 1, 80, 14)).toEqual({ x: 3, y: 4 });
  });

  it("otherwise stays where it is, to a hundredth of a step", () => {
    expect(tidyPoint({ x: 3.4567, y: 4.5 }, 1, 80, 14)).toEqual({ x: 3.46, y: 4.5 });
    expect(tidyPoint({ x: 3.3333, y: 4.2 }, 0.5, 80, 14)).toEqual({ x: 3.335, y: 4.2 });
  });

  it("rounds without floating-point dust", () => {
    expect(roundTo(0.1 + 0.2, 0.01)).toBe(0.3);
  });
});
