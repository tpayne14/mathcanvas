import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { FigureConstraint, Point } from "../doc/types";
import {
  constraintFits,
  constraintFound,
  constraintHolds,
  dragKeptCorner,
  dropBrokenConstraints,
  keptAngle,
  keptSideLength,
  keptSideSlide,
  moveKept,
  setConstraints,
} from "./geoConstraints";
import { addPolygon, movePoints } from "./geoEdits";
import { figurePoints, interiorAngles, pointsById, sideLengths } from "./geoMeasure";
import { buildPreset } from "./geoPresets";
import { setAngle, setSideLength } from "./geoSolve";

let n = 0;
const ids = () => `c${n++}`;
const style = { color: "#1971c2", filled: false, dashed: false };
const free = { whole: false, capture: 0.75 };
const whole = { whole: true, capture: 0.75 };

function shape(id: string) {
  const built = buildPreset(id, {});
  if ("error" in built) throw new Error(built.error);
  return built as { corners: Point[]; constraint: FigureConstraint };
}

function kept(id: string) {
  const { corners, constraint } = shape(id);
  const added = addPolygon(createGeometry({ position: { x: 0, y: 0 } }), corners, style, ids);
  const content = setConstraints(added.content, [added.figure.id], constraint);
  const figure = content.figures.find((f) => f.id === added.figure.id)!;
  return { content, figure, constraint };
}

const cornersOf = (k: ReturnType<typeof kept>, content = k.content) =>
  figurePoints(
    content.figures.find((f) => f.id === k.figure.id)!,
    pointsById(content),
  );
const isWhole = (x: number) => Math.abs(x - Math.round(x)) < 1e-6;

describe("constraints", () => {
  it("fit only shapes with the right number of corners", () => {
    expect(constraintFits({ kind: "square" }, 4)).toBe(true);
    expect(constraintFits({ kind: "square" }, 3)).toBe(false);
    expect(constraintFits({ kind: "regular" }, 7)).toBe(true);
    expect(constraintFits({ kind: "right", at: 1 }, 3)).toBe(true);
    expect(constraintFits({ kind: "right" }, 3)).toBe(false);
    expect(constraintFits({ kind: "kite", at: 4 }, 4)).toBe(false);
  });

  it("hold for the presets they come with", () => {
    for (const id of [
      "square",
      "rectangle",
      "rhombus",
      "parallelogram",
      "kite",
      "isosceles",
      "equilateral",
      "right",
      "regular-7",
    ]) {
      const { corners, constraint } = shape(id);
      expect(constraintHolds(constraint, corners), id).toBe(true);
    }
  });

  it("are found from a shape's corners, most particular first", () => {
    expect(constraintFound(shape("square").corners)?.kind).toBe("square");
    expect(constraintFound(shape("rectangle").corners)?.kind).toBe("rectangle");
    expect(constraintFound(shape("right-3-4-5").corners)).toEqual({ kind: "right", at: 0 });
    expect(constraintFound(shape("isosceles").corners)).toEqual({ kind: "isosceles", at: 2 });
    expect(constraintFound(shape("trapezoid").corners)).toBeUndefined();
  });

  it.each([
    "square",
    "rectangle",
    "rhombus",
    "parallelogram",
    "kite",
    "isosceles",
    "equilateral",
    "right",
    "regular-6",
  ])("keep a %s whichever corner is dragged, free or with whole sides", (id) => {
    const { corners, constraint } = shape(id);
    for (let i = 0; i < corners.length; i++) {
      for (const options of [free, whole]) {
        const to = { x: corners[i]!.x + 0.83, y: corners[i]!.y - 0.41 };
        const moved = moveKept(constraint, corners, i, to, options);
        expect(constraintHolds(constraint, moved.corners), `${id} corner ${i} ${options.whole}`).toBe(true);
        expect(moved.corners.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
      }
    }
  });

  it("put a dragged corner where it's dragged when the shape allows it", () => {
    const { corners, constraint } = shape("rectangle");
    const moved = moveKept(constraint, corners, 2, { x: 9, y: 5 }, free);
    expect(moved.corners).toEqual([
      { x: 0, y: 0 },
      { x: 9, y: 0 },
      { x: 9, y: 5 },
      { x: 0, y: 5 },
    ]);
    const square = shape("square");
    const turned = moveKept(square.constraint, square.corners, 2, { x: 5, y: 5 }, free);
    expect(turned.corners[2]).toEqual({ x: 5, y: 5 });
    expect(sideLengths(turned.corners).every((s) => Math.abs(s - 5) < 1e-9)).toBe(true);
  });

  it("move a parallelogram's opposite corner the other way", () => {
    const { corners, constraint } = shape("parallelogram");
    const moved = moveKept(constraint, corners, 1, { x: 7, y: -1 }, free);
    expect(moved.corners[1]).toEqual({ x: 7, y: -1 });
    for (const k of [0, 2]) {
      expect(moved.corners[k]!.x).toBeCloseTo(corners[k]!.x, 8);
      expect(moved.corners[k]!.y).toBeCloseTo(corners[k]!.y, 8);
    }
  });

  it("make sides whole numbers when dragged with whole sides on", () => {
    for (const id of ["square", "rectangle", "rhombus", "equilateral", "regular-5"]) {
      const { corners, constraint } = shape(id);
      const moved = moveKept(constraint, corners, 1, { x: corners[1]!.x + 1.37, y: corners[1]!.y + 0.29 }, whole);
      expect(sideLengths(moved.corners).every(isWhole), id).toBe(true);
    }
  });

  it("keep a right triangle's right angle as its corner slides round the circle", () => {
    const { corners, constraint } = shape("right-3-4-5");
    const moved = moveKept(constraint, corners, 0, { x: 2, y: -2 }, free);
    expect(interiorAngles(moved.corners)[0]).toBeCloseTo(90, 9);
  });

  it("prefer a whole hypotenuse as a leg slides with whole sides on", () => {
    const { corners, constraint } = shape("right-3-4-5");
    // B slides along its leg from A; 4.2 is nearest 4, which makes the hypotenuse 5.
    const moved = moveKept(constraint, corners, 1, { x: 4.2, y: 0.3 }, whole);
    expect(moved.corners[1]).toEqual({ x: 4, y: 0 });
  });

  it("drag a kept corner in a geometry, and leave other corners to the free drag", () => {
    const k = kept("rectangle");
    const corner = k.figure.type === "polygon" ? k.figure.vertexIds[2]! : "";
    const dragged = dragKeptCorner(k.content, corner, { x: 8.123, y: 6.456 }, { ...free, precision: 0.01 });
    expect(dragged).not.toBeNull();
    expect(cornersOf(k, dragged!.content)[2]).toEqual({ x: 8.12, y: 6.46, id: corner, name: "C" });
    expect(constraintHolds(k.constraint, cornersOf(k, dragged!.content))).toBe(true);
    const plain = addPolygon(createGeometry({ position: { x: 0, y: 0 } }), shape("trapezoid").corners, style, ids);
    expect(
      dragKeptCorner(plain.content, plain.content.geoPoints[0]!.id, { x: 1, y: 1 }, { ...free, precision: 0.01 }),
    ).toBeNull();
  });

  it("slide a rectangle's side straight out, and move other kept shapes whole", () => {
    const rect = kept("rectangle");
    expect(keptSideSlide(rect.content, rect.figure, 0, { x: 3, y: -2 })?.d).toEqual({ x: 0, y: -2 });
    const sq = kept("square");
    expect(keptSideSlide(sq.content, sq.figure, 0, { x: 1, y: 1 })?.ids).toHaveLength(4);
  });

  it("are taken off a shape that stops being what it says", () => {
    const k = kept("square");
    const corner = k.content.geoPoints[2]!;
    const bent = movePoints(k.content, new Map([[corner.id, { x: 5, y: 7 }]]));
    const checked = dropBrokenConstraints(bent);
    expect(checked.freed.map((f) => f.id)).toEqual([k.figure.id]);
    expect(checked.content.figures[0]).not.toHaveProperty("constraint");
    expect(dropBrokenConstraints(k.content).freed).toEqual([]);
  });
});

describe("typing a kept shape's side or angle", () => {
  const names = ["A", "B", "C", "D"];

  it("scales a square or rhombus, every side changing", () => {
    for (const id of ["square", "rhombus"]) {
      const { corners, constraint } = shape(id);
      const solved = keptSideLength(constraint, corners, names, 1, 7, false);
      expect("corners" in solved && sideLengths(solved.corners).every((s) => Math.abs(s - 7) < 1e-9), id).toBe(true);
    }
  });

  it("makes a rectangle's opposite side follow", () => {
    const { corners, constraint } = shape("rectangle");
    const solved = keptSideLength(constraint, corners, names, 0, 9, false);
    expect("corners" in solved && sideLengths(solved.corners)).toEqual([9, 4, 9, 4]);
  });

  it("keeps an isosceles triangle's equal sides equal", () => {
    const { corners, constraint } = shape("isosceles");
    const solved = keptSideLength(constraint, corners, names, 1, 8, false);
    expect("corners" in solved).toBe(true);
    const sides = sideLengths((solved as { corners: Point[] }).corners);
    expect(sides[1]).toBeCloseTo(8, 9);
    expect(sides[2]).toBeCloseTo(8, 9);
    expect(sides[0]).toBeCloseTo(6, 9);
    expect(keptSideLength(constraint, corners, names, 1, 2, false)).toHaveProperty("error");
  });

  it("slides a right triangle's leg, so the angle stays 90", () => {
    const { corners, constraint } = shape("right-3-4-5");
    const solved = keptSideLength(constraint, corners, names, 0, 8, false) as { corners: Point[] };
    expect(sideLengths(solved.corners)[0]).toBeCloseTo(8, 9);
    expect(interiorAngles(solved.corners)[0]).toBeCloseTo(90, 9);
  });

  it("turns a rectangle's or regular polygon's angle away", () => {
    expect(keptAngle(shape("rectangle").constraint, shape("rectangle").corners, names, 1, 80)).toEqual({
      error: "Every angle of a rectangle is 90 degrees. Free the shape first to change one.",
    });
    expect(keptAngle(shape("regular-6").constraint, shape("regular-6").corners, names, 1, 100)).toHaveProperty("error");
  });

  it("leans a parallelogram, keeping it one", () => {
    const { corners, constraint } = shape("parallelogram");
    const solved = keptAngle(constraint, corners, names, 0, 75) as { corners: Point[] };
    expect(interiorAngles(solved.corners)[0]).toBeCloseTo(75, 9);
    expect(constraintHolds(constraint, solved.corners)).toBe(true);
  });

  it("opens an isosceles triangle's top evenly, and moves its top for a base angle", () => {
    const { corners, constraint } = shape("isosceles");
    const top = keptAngle(constraint, corners, names, 2, 90) as { corners: Point[] };
    expect(interiorAngles(top.corners)[2]).toBeCloseTo(90, 9);
    expect(constraintHolds(constraint, top.corners)).toBe(true);
    const base = keptAngle(constraint, corners, names, 0, 45) as { corners: Point[] };
    expect(interiorAngles(base.corners)[0]).toBeCloseTo(45, 9);
    expect(interiorAngles(base.corners)[1]).toBeCloseTo(45, 9);
  });

  it("sets a kite's angles, keeping it a kite", () => {
    const { corners, constraint } = shape("kite");
    const top = keptAngle(constraint, corners, names, 2, 80) as { corners: Point[] };
    expect(interiorAngles(top.corners)[2]).toBeCloseTo(80, 9);
    expect(constraintHolds(constraint, top.corners)).toBe(true);
    const side = keptAngle(constraint, corners, names, 1, 100) as { corners: Point[] };
    expect(interiorAngles(side.corners)[1]).toBeCloseTo(100, 9);
    expect(constraintHolds(constraint, side.corners)).toBe(true);
  });

  it("makes the other acute angle of a right triangle follow", () => {
    const { corners, constraint } = shape("right-3-4-5");
    const solved = keptAngle(constraint, corners, names, 1, 45) as { corners: Point[] };
    expect(interiorAngles(solved.corners)[2]).toBeCloseTo(45, 9);
    expect(keptAngle(constraint, corners, names, 0, 80)).toHaveProperty("error");
  });

  it("goes through setSideLength and setAngle for a kept polygon", () => {
    const k = kept("rhombus");
    const solved = setSideLength(k.content, k.figure.id, 0, 6);
    expect("content" in solved && sideLengths(cornersOf(k, solved.content)).every((s) => Math.abs(s - 6) < 1e-9)).toBe(
      true,
    );
    const angled = setAngle(k.content, k.figure.id, 0, 90);
    expect("content" in angled && constraintHolds({ kind: "rhombus" }, cornersOf(k, angled.content))).toBe(true);
  });
});
