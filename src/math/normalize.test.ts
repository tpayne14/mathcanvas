import { describe, expect, it } from "vitest";
import type { Point } from "../doc/types";
import { constraintHolds } from "./geoConstraints";
import { centroid, interiorAngles, perimeter, polygonArea, sideLengths } from "./geoMeasure";
import { buildPreset } from "./geoPresets";
import {
  constraintAfterReset,
  pythagoreanTriples,
  resetAngles,
  resetSides,
  scaleCorners,
  snapToWholeSides,
} from "./normalize";

const p = (x: number, y: number): Point => ({ x, y });
const trapezoid = [p(0, 0), p(8, 0), p(6, 3), p(1, 3)];
const scalene = [p(0, 0), p(6, 0), p(1.5, 4)];
const pentagon = [p(0, 0), p(4, -1), p(6, 2), p(3, 5), p(-1, 3)];
const finite = (corners: readonly Point[]) => corners.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y));
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

describe("Reset angles", () => {
  it("makes a trapezoid a rectangle with the same area and middle", () => {
    const out = resetAngles(trapezoid);
    expect(interiorAngles(out).every((a) => Math.abs(a - 90) < 1e-6)).toBe(true);
    expect(polygonArea(out)).toBeCloseTo(polygonArea(trapezoid), 6);
    expect(near(centroid(out), centroid(trapezoid))).toBe(true);
    expect(constraintAfterReset(out)).toEqual({ kind: "rectangle" });
  });

  it("makes a triangle equilateral and a pentagon equiangular", () => {
    expect(interiorAngles(resetAngles(scalene)).every((a) => Math.abs(a - 60) < 1e-6)).toBe(true);
    expect(interiorAngles(resetAngles(pentagon)).every((a) => Math.abs(a - 108) < 1e-6)).toBe(true);
    expect(constraintAfterReset(resetAngles(scalene))).toEqual({ kind: "equilateral" });
  });

  it("keeps each side pointing about the way it did", () => {
    const out = resetAngles(trapezoid);
    // The bottom stays the bottom: flat, from left to right.
    expect(out[1]!.y - out[0]!.y).toBeCloseTo(0, 6);
    expect(out[1]!.x).toBeGreaterThan(out[0]!.x);
  });

  it("does nothing the second time", () => {
    const once = resetAngles(pentagon);
    const twice = resetAngles(once);
    once.forEach((c, i) => expect(near(c, twice[i]!)).toBe(true));
  });

  it("works on clockwise corners, a line and a single point without NaN", () => {
    const clockwise = [...trapezoid].reverse();
    expect(interiorAngles(resetAngles(clockwise)).every((a) => Math.abs(a - 90) < 1e-6)).toBe(true);
    const line = [p(0, 0), p(2, 0), p(4, 0)];
    expect(finite(resetAngles(line))).toBe(true);
    expect(perimeter(resetAngles(line))).toBeCloseTo(8, 6);
    const dot = [p(1, 1), p(1, 1), p(1, 1), p(1, 1)];
    const fromDot = resetAngles(dot);
    expect(finite(fromDot)).toBe(true);
    expect(fromDot).toHaveLength(4);
  });

  it("rounds a rectangle's sides with whole sides on", () => {
    expect(sideLengths(resetAngles(trapezoid, { whole: true })).every((s) => Math.abs(s - Math.round(s)) < 1e-9)).toBe(
      true,
    );
  });
});

describe("Reset sides", () => {
  it("makes a triangle equilateral with the same perimeter", () => {
    const out = resetSides(scalene);
    const sides = sideLengths(out);
    expect(sides.every((s) => Math.abs(s - perimeter(scalene) / 3) < 1e-6)).toBe(true);
    expect(near(centroid(out), centroid(scalene))).toBe(true);
  });

  it("makes a parallelogram a rhombus leaning the same way, and a rectangle a square", () => {
    const built = buildPreset("parallelogram", {}) as { corners: Point[] };
    const rhombus = resetSides(built.corners);
    expect(constraintHolds({ kind: "rhombus" }, rhombus)).toBe(true);
    expect(interiorAngles(rhombus)[0]).toBeCloseTo(60, 6);
    const rect = buildPreset("rectangle", {}) as { corners: Point[] };
    expect(constraintAfterReset(resetSides(rect.corners))).toEqual({ kind: "square" });
  });

  it("gives an equilateral polygon close to an uneven one", () => {
    const out = resetSides(pentagon);
    const sides = sideLengths(out);
    expect(sides.every((s) => Math.abs(s - sides[0]!) < 1e-6)).toBe(true);
    expect(perimeter(out)).toBeCloseTo(perimeter(pentagon), 6);
  });

  it("with Reset angles, gives a regular polygon either way round", () => {
    for (const out of [resetSides(resetAngles(pentagon)), resetAngles(resetSides(pentagon))])
      expect(constraintHolds({ kind: "regular" }, out)).toBe(true);
    expect(constraintAfterReset(resetSides(resetAngles(trapezoid)))).toEqual({ kind: "square" });
  });

  it("does nothing the second time, and handles a line and a point", () => {
    const once = resetSides(trapezoid);
    resetSides(once).forEach((c, i) => expect(near(c, once[i]!)).toBe(true));
    expect(finite(resetSides([p(0, 0), p(3, 0), p(6, 0), p(9, 0), p(12, 0)]))).toBe(true);
    expect(finite(resetSides([p(2, 2), p(2, 2), p(2, 2)]))).toBe(true);
  });
});

describe("Snap to whole sides", () => {
  it("rounds a scalene triangle's sides, keeping it a triangle near where it was", () => {
    const out = snapToWholeSides(scalene);
    expect("corners" in out).toBe(true);
    const result = out as { corners: Point[]; sides: number[] };
    expect(sideLengths(result.corners).every((s) => Math.abs(s - Math.round(s)) < 1e-6)).toBe(true);
    expect(
      Math.hypot(centroid(result.corners).x - centroid(scalene).x, centroid(result.corners).y - centroid(scalene).y),
    ).toBeLessThan(1e-6);
  });

  it("takes the nearest Pythagorean triple for a right triangle", () => {
    const right = [p(0, 0), p(7.8, 0), p(0, 6.3)];
    const out = snapToWholeSides(right, { kind: "right", at: 0 }) as {
      corners: Point[];
      sides: number[];
      note: string;
    };
    expect(out.sides).toEqual([8, 10, 6]);
    expect(out.note).toBe("the closest whole-number right triangle: 6, 8, 10");
    expect(interiorAngles(out.corners)[0]).toBeCloseTo(90, 9);
  });

  it("keeps a rectangle a rectangle and a free quadrilateral closed", () => {
    const rect = snapToWholeSides([p(0, 0), p(5.6, 0), p(5.6, 3.3), p(0, 3.3)]) as {
      corners: Point[];
      sides: number[];
    };
    expect(rect.sides).toEqual([6, 3, 6, 3]);
    expect(interiorAngles(rect.corners).every((a) => Math.abs(a - 90) < 1e-6)).toBe(true);
    const quad = snapToWholeSides(trapezoid) as { corners: Point[] };
    expect(sideLengths(quad.corners).every((s) => Math.abs(s - Math.round(s)) < 1e-6)).toBe(true);
  });

  it("says when a shape already has whole sides", () => {
    const out = snapToWholeSides([p(0, 0), p(4, 0), p(0, 3)]);
    expect("already" in out && out.already).toBe(true);
  });

  it("finds Pythagorean triples", () => {
    expect(pythagoreanTriples(17)).toEqual([
      [3, 4, 5],
      [6, 8, 10],
      [5, 12, 13],
      [9, 12, 15],
      [8, 15, 17],
    ]);
  });
});

it("scales about the middle", () => {
  const out = scaleCorners(scalene, 2);
  expect(sideLengths(out).map((s) => s / 2)).toEqual(sideLengths(scalene).map((s) => expect.closeTo(s, 9)));
  expect(near(centroid(out), centroid(scalene))).toBe(true);
});
