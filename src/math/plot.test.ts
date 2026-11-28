import { describe, expect, it } from "vitest";
import { plotX, plotY, runsFromLists, sample } from "./plot";

/** Sampling curves to draw (docs/canvas-plan.md, step 15). */

const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const allX = (runs: { x: number; y: number }[][]) => runs.flat().map((p) => p.x);

describe("sampling curves", () => {
  it("draws a line in one run, one point per pixel", () => {
    const runs = plotY((x) => 2 * x + 1, view, 400);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toHaveLength(401);
    expect(runs[0]![0]).toEqual({ x: -10, y: -10 * 2 + 1 });
  });

  it("splits 1/x at x = 0, whether or not a sample lands on it", () => {
    for (const pixels of [400, 401, 333]) {
      const runs = plotY((x) => 1 / x, view, pixels);
      expect(runs, `${pixels}`).toHaveLength(2);
      expect(Math.max(...runs[0]!.map((p) => p.x))).toBeLessThan(0);
      expect(Math.min(...runs[1]!.map((p) => p.x))).toBeGreaterThan(0);
    }
  });

  it("splits tan x at each asymptote in view", () => {
    // Asymptotes at ±π/2, ±3π/2, ±5π/2 between -10 and 10: six of them, seven runs.
    const runs = plotY(Math.tan, view, 500);
    expect(runs).toHaveLength(7);
    for (const run of runs) {
      for (let i = 1; i < run.length; i++) expect(run[i]!.y).toBeGreaterThan(run[i - 1]!.y);
    }
  });

  it("leaves out where √x isn't defined, and keeps values off the edge to a few views beyond", () => {
    const runs = plotY(Math.sqrt, view, 400);
    expect(runs).toHaveLength(1);
    expect(Math.min(...allX(runs))).toBeGreaterThanOrEqual(0);
    const steep = plotY((x) => x ** 5, view, 400);
    expect(Math.max(...steep.flat().map((p) => p.y))).toBe(10 + 20 * 4);
  });

  it("keeps a steep, unbroken line in one run", () => {
    expect(plotY((x) => 1000 * x, view, 400)).toHaveLength(1);
    expect(plotY((x) => Math.exp(x), view, 400)).toHaveLength(1);
  });

  it("draws x = y² up the view", () => {
    const runs = plotX((y) => y * y, view, 300);
    expect(runs).toHaveLength(1);
    const ys = runs[0]!.map((p) => p.y);
    expect(ys[0]).toBe(-10);
    expect(ys.at(-1)).toBe(10);
    expect(runs[0]!.find((p) => p.y === 0)?.x).toBe(0);
  });

  it("shows an inequality's boundary like any curve, and turns traced lists into runs", () => {
    // y < x + 2: its boundary is the line.
    expect(plotY((x) => x + 2, view, 100)).toHaveLength(1);
    expect(runsFromLists([0, 1, Number.NaN, 2, 3], [0, 1, Number.NaN, 2, 3])).toEqual([
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      [
        { x: 2, y: 2 },
        { x: 3, y: 3 },
      ],
    ]);
  });

  it("gives nothing for a function defined nowhere in view", () => {
    expect(sample(() => Number.NaN, 0, 1, 10, 0, 1)).toEqual([]);
  });
});
