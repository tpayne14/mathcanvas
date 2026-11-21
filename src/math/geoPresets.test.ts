import { describe, expect, it } from "vitest";
import type { Point } from "../doc/types";
import { classifyPolygon, interiorAngles, sideLengths } from "./geoMeasure";
import { PRESETS, buildPreset, exactRoot, presetDefaults, pythagorean, readField, triangleProblem } from "./geoPresets";

const names = "ABCDEFGHIJKL".split("");

describe("presets", () => {
  it("each start with whole-number sides", () => {
    for (const preset of PRESETS) {
      const built = buildPreset(preset.id, presetDefaults(preset));
      expect("corners" in built, preset.id).toBe(true);
      const corners = (built as { corners: Point[] }).corners;
      expect(
        sideLengths(corners).every((s) => Math.abs(s - Math.round(s)) < 1e-9),
        `${preset.id}: ${sideLengths(corners).join(", ")}`,
      ).toBe(true);
    }
  });

  it("are what they say", () => {
    const kind = (id: string) => {
      const corners = (buildPreset(id, {}) as { corners: Point[] }).corners;
      return classifyPolygon(corners, names.slice(0, corners.length)).join(", ");
    };
    expect(kind("right-3-4-5")).toBe("a right triangle, scalene");
    expect(kind("equilateral")).toBe("an acute triangle, equilateral");
    expect(kind("square")).toBe("a square");
    expect(kind("rectangle")).toBe("a rectangle");
    expect(kind("rhombus")).toBe("a rhombus");
    expect(kind("parallelogram")).toBe("a parallelogram");
    expect(kind("kite")).toBe("a kite");
    expect(kind("isosceles-trapezoid")).toBe("an isosceles trapezoid: AB and CD are parallel");
    expect(kind("trapezoid")).toBe("a trapezoid: AB and CD are parallel");
    // No right angle in it.
    const trapezoid = (buildPreset("trapezoid", {}) as { corners: Point[] }).corners;
    expect(interiorAngles(trapezoid).every((a) => Math.abs(a - 90) > 1)).toBe(true);
    expect(kind("regular-8")).toBe("regular");
  });

  it("3-4-5 has its right angle at A, and 53.13 and 36.87 at the others", () => {
    const corners = (buildPreset("right-3-4-5", {}) as { corners: Point[] }).corners;
    expect(sideLengths(corners)).toEqual([4, 5, 3]);
    const angles = interiorAngles(corners);
    expect(angles[0]).toBeCloseTo(90, 9);
    expect(angles[1]).toBeCloseTo(36.87, 2);
    expect(angles[2]).toBeCloseTo(53.13, 2);
  });

  it("are built from the numbers typed", () => {
    expect(sideLengths((buildPreset("rectangle", { width: 5, height: 2 }) as { corners: Point[] }).corners)).toEqual([
      5, 2, 5, 2,
    ]);
    const tri = buildPreset("scalene", { a: 7, b: 5, c: 6 }) as { corners: Point[] };
    sideLengths(tri.corners).forEach((s, i) => expect(s).toBeCloseTo([7, 5, 6][i]!, 9));
  });

  it("say why numbers can't make the shape", () => {
    expect(buildPreset("scalene", { a: 10, b: 2, c: 3 })).toEqual({
      error:
        "Those sides can't make a triangle: 2 + 3 is less than 10. The two shorter sides have to add up to more than the longest.",
    });
    expect(triangleProblem(2, 3, 5)).toContain("2 + 3 is only 5");
    expect(buildPreset("isosceles", { legs: 2, base: 6 })).toHaveProperty("error");
    expect(buildPreset("kite", { short: 3, long: 1, angle: 100 })).toHaveProperty("error");
    expect(buildPreset("trapezoid", { bottom: 10, top: 4, left: 1, right: 2 })).toHaveProperty("error");
    expect(buildPreset("trapezoid", { bottom: 4, top: 4, left: 3, right: 3 })).toHaveProperty("error");
    expect(readField({ key: "angle", label: "Angle", kind: "angle", value: 60 }, "200")).toHaveProperty("error");
    expect(readField({ key: "side", label: "Side", kind: "length", value: 4 }, "3/2")).toEqual({ value: 1.5 });
  });
});

describe("the Pythagorean helper", () => {
  it("writes square roots exactly", () => {
    expect(exactRoot(25).text).toBe("5");
    expect(exactRoot(41).text).toBe("√41");
    expect(exactRoot(40).text).toBe("2√10");
    expect(exactRoot(72).text).toBe("6√2");
  });

  it("works out the third side from two", () => {
    expect(pythagorean({ legA: 3, legB: 4 })).toMatchObject({ missing: "hyp", text: "Hypotenuse 5", value: 5 });
    expect(pythagorean({ legA: 4, legB: 5 }).text).toBe("Hypotenuse √41, about 6.4");
    expect(pythagorean({ legA: 5, hyp: 13 })).toMatchObject({ missing: "legB", text: "Other leg 12" });
    expect(pythagorean({ legB: 5, hyp: 4 }).ok).toBe(false);
    expect(pythagorean({ legA: 3, legB: 4, hyp: 6 }).text).toBe("3² + 4² = 25, so the hypotenuse is 5, not 6.");
  });

  it("builds a right triangle from a leg and the hypotenuse", () => {
    const built = buildPreset("right", { legA: 5, hyp: 13 }) as { corners: Point[] };
    expect(sideLengths(built.corners).map((s) => Math.round(s * 1e9) / 1e9)).toEqual([5, 13, 12]);
  });
});
