import { describe, expect, it } from "vitest";
import { axisNumbers } from "./axisNumbers";

const TEXT = 22;
const SIZE = { width: 360, height: 360 };
const NEW_GRAPH = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

const along = (numbers: ReturnType<typeof axisNumbers>["numbers"], axis: "x" | "y") =>
  numbers.filter((n) => n.axis === axis);

describe("axisNumbers", () => {
  it("numbers a new graph every 5, under the x-axis and left of the y-axis, without 0", () => {
    const { numbers, text } = axisNumbers(NEW_GRAPH, SIZE, TEXT);
    expect(text).toBe(TEXT);
    const xs = along(numbers, "x");
    const ys = along(numbers, "y");
    // ±10 are right at the edges, with no room to write them.
    expect(xs.map((n) => n.text)).toEqual(["−5", "5"]);
    expect(ys.map((n) => n.text)).toEqual(["−5", "5"]);
    expect(numbers.every((n) => !n.pinned)).toBe(true);
    // The x-axis is across the middle (180 down): its numbers just under it.
    for (const n of xs) {
      expect(n.anchor).toBe("middle");
      expect(n.y).toBeGreaterThan(180 + TEXT * 0.75);
      expect(n.y).toBeLessThan(180 + TEXT * 1.5);
    }
    expect(xs.map((n) => n.x)).toEqual([90, 270]);
    // The y-axis down the middle: its numbers end just left of it, level with their gridlines.
    for (const n of ys) {
      expect(n.anchor).toBe("end");
      expect(n.x).toBeLessThan(180);
      expect(n.x).toBeGreaterThan(170);
    }
    expect(ys.map((n) => Math.round(n.y - TEXT * 0.375))).toEqual([270, 90]);
  });

  it("keeps the numbers of an axis panned out of view at the nearest edge, marked to be drawn lighter", () => {
    // The x-axis is below the view: its numbers along the bottom edge.
    const above = axisNumbers({ ...NEW_GRAPH, yMin: 3, yMax: 23 }, SIZE, TEXT).numbers;
    const xs = along(above, "x");
    expect(xs.map((n) => n.text)).toEqual(["−5", "5"]);
    expect(xs.every((n) => n.pinned && n.y <= 360 && n.y > 360 - TEXT * 0.5)).toBe(true);
    // The y-axis is still in view, its numbers as usual.
    expect(along(above, "y").every((n) => !n.pinned && n.anchor === "end")).toBe(true);

    // Both axes off the top right: x's numbers along the top, y's down the right edge.
    const below = axisNumbers({ xMin: -24, xMax: -4, yMin: -23, yMax: -3 }, SIZE, TEXT).numbers;
    const top = along(below, "x");
    expect(top.length).toBeGreaterThan(1);
    expect(top.every((n) => n.pinned && n.y < TEXT * 1.2)).toBe(true);
    const right = along(below, "y");
    expect(right.length).toBeGreaterThan(1);
    expect(right.every((n) => n.pinned && n.anchor === "end" && n.x > 350)).toBe(true);

    // Off the bottom left: along the bottom, and down the left edge.
    const corner = axisNumbers({ xMin: 4, xMax: 24, yMin: 3, yMax: 23 }, SIZE, TEXT).numbers;
    const left = along(corner, "y");
    expect(left.every((n) => n.pinned && n.anchor === "start" && n.x < 10)).toBe(true);
    expect(along(corner, "x").every((n) => n.pinned)).toBe(true);
  });

  it("never lets two numbers overlap where the edges meet", () => {
    const { numbers, text } = axisNumbers({ xMin: 4, xMax: 24, yMin: 3, yMax: 23 }, SIZE, TEXT);
    const box = (n: (typeof numbers)[number]) => {
      const width = [...n.text].length * 0.6 * text;
      const left = n.anchor === "start" ? n.x : n.anchor === "end" ? n.x - width : n.x - width / 2;
      return { left, right: left + width, top: n.y - 0.75 * text, bottom: n.y };
    };
    for (const a of along(numbers, "x")) {
      for (const b of along(numbers, "y")) {
        const [p, q] = [box(a), box(b)];
        const apart = p.right <= q.left || q.right <= p.left || p.bottom <= q.top || q.bottom <= p.top;
        expect(apart, `${a.text} and ${b.text}`).toBe(true);
      }
    }
  });

  it("puts an axis's numbers on its other side when it's by the edge, so they aren't cut off", () => {
    const { numbers } = axisNumbers({ xMin: -0.3, xMax: 19.7, yMin: -0.3, yMax: 19.7 }, SIZE, TEXT);
    const xAxis = 360 - (0.3 / 20) * 360;
    // Over the x-axis, not under it.
    expect(along(numbers, "x").every((n) => n.y < xAxis && !n.pinned)).toBe(true);
    // Right of the y-axis, not left of it.
    expect(along(numbers, "y").every((n) => n.anchor === "start" && n.x > 5 && !n.pinned)).toBe(true);
  });

  it("still numbers a graph made small on the board, in smaller numbers if need be", () => {
    for (const side of [180, 120, 80]) {
      const { numbers, text } = axisNumbers(NEW_GRAPH, { width: side, height: side }, TEXT);
      expect(along(numbers, "x").length, `${side}`).toBeGreaterThanOrEqual(2);
      expect(along(numbers, "y").length, `${side}`).toBeGreaterThanOrEqual(2);
      expect(text).toBeLessThanOrEqual(TEXT);
    }
    // One short and wide: both axes' numbers the same size.
    const wide = axisNumbers(NEW_GRAPH, { width: 360, height: 120 }, TEXT);
    expect(wide.text).toBeLessThan(TEXT);
    expect(along(wide.numbers, "y").length).toBeGreaterThanOrEqual(2);
  });

  it("writes decimals and big numbers as they are, with a real minus sign", () => {
    const zoomed = axisNumbers({ xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, SIZE, TEXT).numbers;
    expect(along(zoomed, "x").map((n) => n.text)).toContain("−0.5");
    const far = axisNumbers({ xMin: -2000, xMax: 2000, yMin: -10, yMax: 10 }, SIZE, TEXT).numbers;
    expect(along(far, "x").map((n) => n.text)).toContain("1000");
  });

  it("has nothing to write on a graph with no size", () => {
    expect(axisNumbers(NEW_GRAPH, { width: 0, height: 0 }, TEXT).numbers).toEqual([]);
  });
});
