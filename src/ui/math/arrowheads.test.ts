import { describe, expect, it } from "vitest";
import { ARROW_LENGTH, arrowheads } from "./arrowheads";

const line = (from: [number, number], to: [number, number], steps = 20) =>
  Array.from({ length: steps + 1 }, (_, i) => ({
    x: from[0] + ((to[0] - from[0]) * i) / steps,
    y: from[1] + ((to[1] - from[1]) * i) / steps,
  }));

describe("arrowheads", () => {
  it("puts one on each end of a curve that runs off the graph, pointing out", () => {
    // From off the left edge to off the top-right corner of a 400 × 300 view.
    const arrows = arrowheads(line([-50, 250], [450, -50]), 400, 300);
    expect(arrows).toHaveLength(2);
    const [start, end] = arrows;
    // Tips on the edges they leave by.
    expect(start![0]!.x).toBeCloseTo(0);
    expect(end![0]!.y).toBeCloseTo(0);
    // Each points out: its tip is further out than the middle of its base.
    const baseOf = (t: { x: number; y: number }[]) => ({ x: (t[1]!.x + t[2]!.x) / 2, y: (t[1]!.y + t[2]!.y) / 2 });
    expect(start![0]!.x).toBeLessThan(baseOf(start!).x);
    expect(end![0]!.y).toBeLessThan(baseOf(end!).y);
    expect(Math.hypot(end![0]!.x - baseOf(end!).x, end![0]!.y - baseOf(end!).y)).toBeCloseTo(ARROW_LENGTH);
  });

  it("puts one where a curve starts or ends right at the edge", () => {
    expect(arrowheads(line([0, 100], [200, 100]), 400, 300)).toHaveLength(1);
  });

  it("puts none where a curve stops inside the graph, or on a closed curve", () => {
    expect(arrowheads(line([100, 100], [300, 200]), 400, 300)).toHaveLength(0);
    const circle = Array.from({ length: 41 }, (_, i) => ({
      x: 200 + 50 * Math.cos((2 * Math.PI * i) / 40),
      y: 150 + 50 * Math.sin((2 * Math.PI * i) / 40),
    }));
    expect(arrowheads(circle, 400, 300)).toHaveLength(0);
  });

  it("treats each piece of a broken curve on its own, like 1/x", () => {
    const left = line([-10, 160], [190, 400]);
    const right = line([210, -100], [410, 140]);
    expect(arrowheads([...left, { x: Number.NaN, y: Number.NaN }, ...right], 400, 300)).toHaveLength(4);
  });

  it("puts none on a piece that never comes into view", () => {
    expect(arrowheads(line([-100, -100], [-10, -50]), 400, 300)).toHaveLength(0);
  });
});
