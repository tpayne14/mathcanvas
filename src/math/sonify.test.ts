import { describe, expect, it } from "vitest";
import type { GraphLine, GraphParameter, Viewport } from "../doc/types";
import {
  describePoint,
  exploreStops,
  LOW_HZ,
  OCTAVES,
  panOf,
  pitchesAt,
  pitchOf,
  planSweep,
  pointsAt,
  tidyStep,
  traceFunction,
  traceLine,
  type Trace,
} from "./sonify";

const VIEW: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

function trace(latex: string, viewport = VIEW, parameters: GraphParameter[] = []): Trace {
  const t = traceFunction(latex, { viewport, parameters });
  if ("error" in t) throw new Error(t.error);
  return t;
}

describe("tracing a curve for its sound", () => {
  it("follows y = f(x) left to right", () => {
    const t = trace("y=x^2");
    expect(t).toMatchObject({ kind: "y", along: "x", from: -10, to: 10, low: -10, high: 10 });
    expect(t.valuesAt(2)).toEqual([4]);
    expect(t.valuesAt(-3)).toEqual([9]);
  });

  it("uses the sliders' values", () => {
    const t = trace("y=mx+b", VIEW, [
      { name: "b", value: 1, min: -10, max: 10, step: 0.1 },
      { name: "m", value: 2, min: -10, max: 10, step: 0.1 },
    ]);
    expect(t.valuesAt(3)).toEqual([7]);
  });

  it("follows x = g(y) bottom to top, its pitch set by x", () => {
    const t = trace("x=y^2");
    expect(t).toMatchObject({ kind: "x", along: "y", from: -10, to: 10 });
    expect(t.valuesAt(2)).toEqual([4]);
  });

  it("finds every point above each other on a curve that isn't solved for y", () => {
    const t = trace("x^2+y^2=25");
    expect(t.kind).toBe("implicit");
    const [bottom, top] = t.valuesAt(3);
    expect(bottom).toBeCloseTo(-4, 6);
    expect(top).toBeCloseTo(4, 6);
    expect(t.valuesAt(6)).toEqual([]);
    expect(t.crossings.map((c) => Math.round(c * 1e6) / 1e6)).toEqual([-5, 5]);
  });

  it("has nothing where a function isn't defined, and leaves out poles", () => {
    expect(trace("y=\\sqrt{x}").valuesAt(-1)).toEqual([]);
    expect(trace("y=\\frac{1}{x}").crossings).toEqual([]);
    expect(trace("xy=1").valuesAt(0)).toEqual([]);
  });

  it("finds where it crosses the axis it moves along", () => {
    expect(trace("y=x^2-4").crossings.map((c) => Math.round(c * 1e6) / 1e6)).toEqual([-2, 2]);
    expect(trace("x=y-3").crossings.map((c) => Math.round(c * 1e6) / 1e6)).toEqual([3]);
  });

  it("says why an equation can't be played", () => {
    expect(traceFunction("y=", { viewport: VIEW, parameters: [] })).toHaveProperty("error");
  });
});

describe("pitch and place", () => {
  it("rises with the curve, over the view's height, and is silent outside it", () => {
    expect(pitchOf(-10, -10, 10)).toBe(LOW_HZ);
    expect(pitchOf(10, -10, 10)).toBeCloseTo(LOW_HZ * 2 ** OCTAVES, 6);
    expect(pitchOf(0, -10, 10)).toBeCloseTo(LOW_HZ * 2 ** (OCTAVES / 2), 6);
    expect(pitchOf(11, -10, 10)).toBeNull();
    expect(pitchOf(Number.NaN, -10, 10)).toBeNull();
  });

  it("pans from left to right across the view", () => {
    expect(panOf(-10, VIEW)).toBeCloseTo(-0.8);
    expect(panOf(0, VIEW)).toBeCloseTo(0);
    expect(panOf(10, VIEW)).toBeCloseTo(0.8);
  });

  it("sounds each value in view, and marks those points", () => {
    expect(pitchesAt(trace("y=x^2"), 4)).toEqual([]);
    expect(pitchesAt(trace("y=x^2"), 2)).toHaveLength(1);
    expect(pointsAt(trace("y=x^2"), 2)).toEqual([{ x: 2, y: 4 }]);
    expect(pointsAt(trace("x=y^2"), 2)).toEqual([{ x: 4, y: 2 }]);
    expect(pointsAt(trace("x^2+y^2=25"), 3)).toHaveLength(2);
  });
});

describe("planning a sweep", () => {
  it("plays one rising tone for a rising line, with a tick where it crosses the x-axis", () => {
    const plan = planSweep(trace("y=x"), 21);
    expect(plan.ats[0]).toBe(-10);
    expect(plan.ats[20]).toBe(10);
    expect(plan.tracks).toHaveLength(1);
    const pitches = plan.tracks[0]!.pitches as number[];
    expect(pitches.every((p, i) => i === 0 || p > pitches[i - 1]!)).toBe(true);
    expect(plan.ticks).toHaveLength(1);
    expect(plan.ticks[0]).toBeCloseTo(0.5, 6);
  });

  it("goes quiet where the curve leaves the view", () => {
    const plan = planSweep(trace("y=x^2"), 21);
    const pitches = plan.tracks[0]!.pitches;
    expect(pitches[0]).toBeNull(); // x = -10: y = 100
    expect(pitches[10]).not.toBeNull(); // x = 0
  });

  it("plays a circle's top and bottom as two tones", () => {
    const plan = planSweep(trace("x^2+y^2=25"), 41);
    expect(plan.tracks).toHaveLength(2);
    const middle = 20; // x = 0
    expect(plan.tracks[0]!.pitches[middle]!).toBeLessThan(plan.tracks[1]!.pitches[middle]!);
  });

  it("pans x = g(y) by where x is", () => {
    const plan = planSweep(trace("x=5"), 5);
    expect(plan.tracks[0]!.pans.every((p) => p > 0)).toBe(true);
  });
});

describe("exploring point by point", () => {
  it.each([
    ["y=x^2", 2, "x is 2, y is 4"],
    ["y=x^2", 4, "x is 4, y is 16, above the view"],
    ["y=x^2-20", 0, "x is 0, y is -20, below the view"],
    ["y=x-1", 1, "x is 1, y is 0, on the x-axis"],
    ["y=\\sqrt{x}", -1, "x is -1, y is not defined"],
    ["x=y^2", 2, "y is 2, x is 4"],
    ["x=y^2", 4, "y is 4, x is 16, right of the view"],
    ["x^2+y^2=25", 3, "x is 3, y is -4 or 4"],
    ["x^2+y^2=25", 6, "x is 6, the curve isn't here"],
  ])("%s at %s: %s", (latex, at, words) => {
    expect(describePoint(trace(latex), at)).toBe(words);
  });

  it.each([
    ["y\\ne x", 2, "x is 2, y is 2, on the boundary, which is not included"],
    ["x^2+y^2\\ne 25", 3, "x is 3, y is -4 or 4, on the boundary, which is not included"],
    ["x\\ne 3", 3, "y is 3, x is 3, on the boundary, which is not included"],
    ["y=|x-2|", 4, "x is 4, y is 2"],
    ["y=|x-2|", 2, "x is 2, y is 0, on the x-axis"],
  ])("%s at %s: %s", (latex, at, words) => {
    expect(describePoint(trace(latex), at)).toBe(words);
  });

  it.each([
    ["1<y<3", 0, "x is 0, y is 1 or 3"],
    ["y<-3\\lor y>1", 2, "x is 2, y is -3 or 1"],
    ["y>x\\land y<-x", 0, "x is 0, y is 0 or 0"],
    ["x^2+y^2>4\\land y<x", 1, "x is 1, y is -1.73, 1 or 1.73"],
  ])("a compound %s at %s plays every boundary: %s", (latex, at, words) => {
    expect(describePoint(trace(latex), at)).toBe(words);
  });

  it("can't play a compound whose boundaries run in different directions", () => {
    const t = traceFunction("x>1\\land y<2", { viewport: VIEW, parameters: [] });
    expect("error" in t && t.error).toMatch(/different directions/);
    const sideways = trace("x<-1\\lor x>3");
    expect(sideways.along).toBe("y");
    expect(describePoint(sideways, 0)).toBe("y is 0, x is -1 or 3");
  });

  it("says when it's on a segment's open end, which is left out", () => {
    const segment: GraphLine = {
      id: "s",
      kind: "segment",
      a: { x: 0, y: 0 },
      b: { x: 2, y: 4 },
      dashed: false,
      color: "#1971c2",
      aOpen: true,
    };
    const t = traceLine(segment, { viewport: VIEW, parameters: [] });
    if ("error" in t) throw new Error(t.error);
    expect(describePoint(t, 0)).toBe("x is 0, y is 0, on the x-axis, open circle (not included)");
    expect(describePoint(t, 2)).toBe("x is 2, y is 4");
    expect(describePoint(t, 3)).toBe("x is 3, y is not defined");
    // It doesn't touch the x-axis, so there's no tick there.
    expect(t.crossings).toEqual([]);
    const upright = traceLine(
      { ...segment, b: { x: 0, y: 4 }, aOpen: false, bOpen: true },
      { viewport: VIEW, parameters: [] },
    );
    if ("error" in upright) throw new Error(upright.error);
    expect(describePoint(upright, 4)).toBe("y is 4, x is 0, on the y-axis, open circle (not included)");
  });

  it("steps by a tidy amount, about a twentieth of the view", () => {
    expect(tidyStep(20)).toBe(1);
    expect(tidyStep(10)).toBe(0.5);
    expect(tidyStep(50)).toBe(2);
    expect(tidyStep(200)).toBe(10);
    expect(tidyStep(1)).toBe(0.05);
  });

  it("stops on multiples of the step inside the view, starting at 0 when it's there", () => {
    expect(exploreStops({ from: -10, to: 10 })).toEqual({ min: -10, max: 10, step: 1, start: 0 });
    expect(exploreStops({ from: -3.3, to: 7.7 })).toEqual({ min: -3, max: 7.5, step: 0.5, start: 0 });
    expect(exploreStops({ from: 2.2, to: 3.1 })).toEqual({ min: 2.2, max: 3.1, step: 0.05, start: 2.2 });
  });
});

import { SPECIAL_POINTS_MAX, specialPoints } from "./sonify";

describe("special points of a curve", () => {
  const words = (latex: string, viewport: Viewport = VIEW) => specialPoints(trace(latex, viewport)).map((p) => p.words);

  it("finds the roots, the y-intercept and the vertex of a parabola, in order along it", () => {
    expect(words("y=x^2-4x+3")).toEqual([
      "y-intercept at (0, 3)",
      "x-intercept at (1, 0)",
      "minimum at (2, -1)",
      "x-intercept at (3, 0)",
    ]);
  });

  it("says a point that is more than one thing once", () => {
    expect(words("y=x^2")).toEqual(["x-intercept, y-intercept and minimum at (0, 0)"]);
    expect(words("y=x^2+1")).toEqual(["y-intercept and minimum at (0, 1)"]);
    expect(words("y=-x^2+4")).toEqual([
      "x-intercept at (-2, 0)",
      "y-intercept and maximum at (0, 4)",
      "x-intercept at (2, 0)",
    ]);
  });

  it("finds both turning points of a cubic", () => {
    expect(words("y=x^3-3x")).toEqual([
      "x-intercept at (-1.73, 0)",
      "maximum at (-1, 2)",
      "x-intercept and y-intercept at (0, 0)",
      "minimum at (1, -2)",
      "x-intercept at (1.73, 0)",
    ]);
  });

  it("gives a line its two intercepts and no turning point, and a flat line only its y-intercept", () => {
    expect(words("y=2x+1")).toEqual(["x-intercept at (-0.5, 0)", "y-intercept at (0, 1)"]);
    expect(words("y=5")).toEqual(["y-intercept at (0, 5)"]);
  });

  it("gives the corner of an absolute value as a minimum", () => {
    expect(words("y=|x|")).toEqual(["x-intercept, y-intercept and minimum at (0, 0)"]);
  });

  it("has none where there is nothing to find, and leaves out the places the curve is not defined", () => {
    expect(words("y=1/x")).toEqual([]);
    // The view holds only the right of the vertex, so only the rising part: no turning point, one root.
    expect(words("y=x^2-4x+3", { xMin: 2.5, xMax: 6, yMin: -10, yMax: 10 })).toEqual(["x-intercept at (3, 0)"]);
  });

  it("follows x = g(y) up the y-axis, with its own words", () => {
    expect(words("x=y^2-1")).toEqual([
      "y-intercept at (0, -1)",
      "x-intercept and leftmost point at (-1, 0)",
      "y-intercept at (0, 1)",
    ]);
  });

  it("gives a circle its crossings only: it has two values at a place", () => {
    expect(words("x^2+y^2=25")).toEqual(["x-intercept at (-5, 0)", "x-intercept at (5, 0)"]);
  });

  it("keeps no more than the limit, in order from the left", () => {
    const all = specialPoints(trace("y=\\sin(x)"));
    expect(all).toHaveLength(SPECIAL_POINTS_MAX);
    expect(all.map((p) => p.at)).toEqual([...all.map((p) => p.at)].sort((a, b) => a - b));
  });

  it("rounds off what narrowing down leaves behind", () => {
    const vertex = specialPoints(trace("y=x^2-4x+3")).find((p) => p.kinds.includes("minimum"))!;
    expect(vertex).toMatchObject({ at: 2, x: 2, y: -1 });
  });
});
