import { describe, expect, it } from "vitest";
import type { GraphLine, NumberLinePiece } from "../doc/types";
import { describeGraph } from "./graph";
import {
  clipLine,
  describeLine,
  describeNumberLinePiece,
  describeRegion,
  endOpen,
  freePoint,
  freeShift,
  freeStep,
  freeValue,
  lineLatex,
  newLinePoints,
  numberLineLatex,
  pieceNames,
  regionBoundaries,
  regionPolygon,
  shiftWithin,
  sideLatex,
  snapPoint,
  snapToStep,
  snapWhole,
  startingGap,
  tidy,
} from "./pieces";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const line = (a: [number, number], b: [number, number], more: Partial<GraphLine> = {}): GraphLine => ({
  id: more.id ?? `l${a.join()}${b.join()}`,
  kind: "line",
  a: { x: a[0], y: a[1] },
  b: { x: b[0], y: b[1] },
  dashed: false,
  color: "#1971c2",
  ...more,
});

describe("snapping", () => {
  it("snaps to the nearest whole number, kept on the view", () => {
    expect(snapWhole(2.4, -10, 10)).toBe(2);
    expect(snapWhole(-2.6, -10, 10)).toBe(-3);
    expect(snapWhole(-0.2, -10, 10)).toBe(0);
    expect(Object.is(snapWhole(-0.2, -10, 10), -0)).toBe(false);
    expect(snapWhole(10.6, -10.5, 10.5)).toBe(10);
    expect(snapWhole(-11, -10.5, 10.5)).toBe(-10);
    expect(snapWhole(0.3, 0.1, 0.9)).toBe(0);
    expect(snapPoint({ x: 3.4, y: -7.7 }, VIEW)).toEqual({ x: 3, y: -8 });
  });

  it("snaps to the gridlines the graph shows, however far apart, kept on the view", () => {
    // Zoomed in: gridlines every 0.5 or 0.2.
    expect(snapToStep(2.3, -5, 5, 0.5)).toBe(2.5);
    expect(snapToStep(-0.13, -2, 2, 0.2)).toBe(-0.2);
    expect(snapToStep(0.29, -2, 2, 0.2)).toBe(0.2);
    // Zoomed out: every 5 or 2, and never past the last gridline on the view.
    expect(snapToStep(7, -50, 50, 5)).toBe(5);
    expect(snapToStep(-7.6, -50, 50, 5)).toBe(-10);
    expect(snapToStep(9.9, -9, 9, 2)).toBe(8);
    expect(Object.is(snapToStep(-0.1, -5, 5, 0.5), -0)).toBe(false);
    expect(snapPoint({ x: 3.4, y: -7.7 }, VIEW, { x: 0.5, y: 2 })).toEqual({ x: 3.5, y: -8 });
  });

  it("starts a new piece's two ends a few gridlines apart: 2 on a new graph, about a tenth of the view", () => {
    expect(startingGap(1, 20)).toBe(2);
    expect(startingGap(0.5, 10)).toBe(1);
    expect(startingGap(0.2, 4)).toBe(0.4);
    expect(startingGap(5, 100)).toBe(10);
    // Never fewer than 2 gridlines.
    expect(startingGap(5, 20)).toBe(10);
    const grid = { x: 0.5, y: 0.5 };
    const zoomed = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };
    expect(newLinePoints({ x: 1, y: 1 }, zoomed, grid)).toEqual({ a: { x: 1, y: 1 }, b: { x: 2, y: 2 } });
    expect(newLinePoints({ x: 4.5, y: 0 }, zoomed, grid)).toEqual({ a: { x: 3.5, y: -1 }, b: { x: 4.5, y: 0 } });
  });

  it("with snapping off, keeps a value to about a pixel, never finer than 0.01, on the view", () => {
    expect(freeStep(-10, 10)).toBe(0.01);
    expect(freeStep(-100, 100)).toBe(0.1);
    expect(freeStep(0, 2000)).toBe(1);
    expect(freeStep(0, 0.2)).toBe(0.01);
    expect(freeValue(3.14159, -10, 10)).toBe(3.14);
    expect(freeValue(-0.004, -10, 10)).toBe(0);
    expect(Object.is(freeValue(-0.004, -10, 10), -0)).toBe(false);
    expect(freeValue(10.7, -10.5, 10.5)).toBe(10.5);
    expect(freeValue(-57.26, -100, 100)).toBe(-57.3);
    expect(freePoint({ x: 1.006, y: -9.999 }, VIEW)).toEqual({ x: 1.01, y: -10 });
    expect(freeShift(0.07, -10, 10) + 3).toBe(3.07);
    expect(tidy(-10 - 9.99)).toBe(-19.99);
  });

  it("starts a new line at slope 1, 2 apart, flipped back near the top or right edge", () => {
    expect(newLinePoints({ x: 0, y: 0 }, VIEW)).toEqual({ a: { x: 0, y: 0 }, b: { x: 2, y: 2 } });
    expect(newLinePoints({ x: 9, y: 0 }, VIEW)).toEqual({ a: { x: 7, y: -2 }, b: { x: 9, y: 0 } });
  });

  it("moves a whole line only as far as keeps both points on the view", () => {
    const points = [
      { x: 6, y: 0 },
      { x: 8, y: 2 },
    ];
    expect(shiftWithin(points, 5, 0, VIEW)).toEqual({ dx: 2, dy: 0 });
    expect(shiftWithin(points, -3, -20, VIEW)).toEqual({ dx: -3, dy: -10 });
    // Kept to the last gridlines on the view: every 0.5 on a view to 8.75.
    const zoomed = { xMin: -8.75, xMax: 8.75, yMin: -8.75, yMax: 8.75 };
    expect(shiftWithin(points, 5, 0, zoomed, { x: 0.5, y: 0.5 })).toEqual({ dx: 0.5, dy: 0 });
    // With no grid (snapping off), right up to the edge.
    expect(shiftWithin(points, 5, 0, zoomed, null)).toEqual({ dx: 0.75, dy: 0 });
  });
});

describe("lines", () => {
  it("runs a whole line from edge to edge of the view", () => {
    expect(clipLine({ x: 0, y: 0 }, { x: 2, y: 2 }, VIEW)).toEqual([
      { x: -10, y: -10 },
      { x: 10, y: 10 },
    ]);
    expect(clipLine({ x: 3, y: 0 }, { x: 3, y: 1 }, VIEW)).toEqual([
      { x: 3, y: -10 },
      { x: 3, y: 10 },
    ]);
    expect(clipLine({ x: 0, y: 20 }, { x: 1, y: 20 }, VIEW)).toBeNull();
  });

  it("writes a line's equation from its two points", () => {
    expect(lineLatex({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe("y=x");
    expect(lineLatex({ x: 0, y: 1 }, { x: 1, y: 3 })).toBe("y=2x+1");
    expect(lineLatex({ x: 0, y: 3 }, { x: 2, y: 2 })).toBe("y=-\\frac{1}{2}x+3");
    expect(lineLatex({ x: 1, y: 0 }, { x: 3, y: -2 })).toBe("y=-x+1");
    expect(lineLatex({ x: -1, y: 4 }, { x: 5, y: 4 })).toBe("y=4");
    expect(lineLatex({ x: -3, y: 4 }, { x: -3, y: 1 })).toBe("x=-3");
    expect(lineLatex({ x: 1, y: 1 }, { x: 3, y: 2 })).toBe("y=\\frac{1}{2}x+\\frac{1}{2}");
    expect(lineLatex({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe("y=0");
  });

  it("writes the inequality for each side, strict when dashed", () => {
    const solid = line([0, 1], [1, 3]);
    expect(sideLatex(solid, "above")).toBe("y\\ge 2x+1");
    expect(sideLatex({ ...solid, dashed: true }, "below")).toBe("y<2x+1");
    expect(sideLatex(line([2, 0], [2, 5]), "left of")).toBe("x\\le 2");
  });

  it("describes a line, a segment and their look", () => {
    expect(describeLine(line([0, 0], [2, 2]), "Line 1")).toBe(
      "Line 1, solid blue, through (0, 0) and (2, 2): slope 1, y-intercept 0, y equals x",
    );
    expect(
      describeLine(line([0, 0], [3, 4], { kind: "segment", dashed: true, color: "#e03131" }), "Segment 1"),
    ).toMatch(/^Segment 1, dashed red, from \(0, 0\) to \(3, 4\), length 5: slope /);
    expect(describeLine(line([3, 0], [3, 4]), "Line 2")).toBe(
      "Line 2, solid blue, through (3, 0) and (3, 4): vertical, x equals 3",
    );
  });

  it("says which of a segment's ends are open, once one is (a whole line's points never are)", () => {
    expect(describeLine(line([0, 2], [2, 4], { kind: "segment", aOpen: true }), "Segment 1")).toMatch(
      /^Segment 1, solid blue, from \(0, 2\), open, to \(2, 4\), closed, length 2\.83: slope 1/,
    );
    expect(describeLine(line([0, 2], [2, 4], { kind: "segment", aOpen: false, bOpen: true }), "Segment 1")).toMatch(
      /from \(0, 2\), closed, to \(2, 4\), open, length/,
    );
    // Saved before ends could be open: both closed, said as before.
    expect(describeLine(line([0, 2], [2, 4], { kind: "segment" }), "Segment 1")).toMatch(/from \(0, 2\) to \(2, 4\),/);
    expect(describeLine(line([0, 2], [2, 4], { aOpen: true }), "Line 1")).toMatch(/through \(0, 2\) and \(2, 4\):/);
    expect(endOpen(line([0, 2], [2, 4], { aOpen: true }), "a")).toBe(false);
    expect(endOpen(line([0, 2], [2, 4], { kind: "segment", aOpen: true }), "a")).toBe(true);
    expect(endOpen(line([0, 2], [2, 4], { kind: "segment", aOpen: true }), "b")).toBe(false);
  });
});

describe("shaded regions", () => {
  const rising = line([0, 0], [1, 1], { id: "rising" });
  const flat = line([0, 3], [1, 3], { id: "flat", dashed: true });

  it("fills the side of the one line that holds its point", () => {
    const polygon = regionPolygon({ x: -5, y: 5 }, [rising], VIEW);
    // The triangle above y = x: (-10, -10), (10, 10), (-10, 10).
    expect(polygon).toHaveLength(3);
    expect(polygon).toEqual(
      expect.arrayContaining([
        { x: -10, y: -10 },
        { x: 10, y: 10 },
        { x: -10, y: 10 },
      ]),
    );
  });

  it("fills only the part between lines that holds its point, and re-fits as they move", () => {
    const between = regionPolygon({ x: 0, y: 2 }, [rising, flat], VIEW);
    // Above y = x and below y = 3: (-10,-10), (3,3), (-10,3).
    expect(between).toHaveLength(3);
    const moved = regionPolygon({ x: 0, y: 2 }, [rising, { ...flat, a: { x: 0, y: 1 }, b: { x: 1, y: 1 } }], VIEW);
    // y = 1 now: the point (0, 2) is above both lines.
    expect(moved.every((p) => p.y >= 1 - 1e-9)).toBe(true);
  });

  it("ignores segments, and is the whole graph with no lines", () => {
    const segment = line([0, 0], [1, 1], { kind: "segment" });
    expect(regionPolygon({ x: 0, y: 5 }, [segment], VIEW)).toHaveLength(4);
  });

  it("names only the lines that make up its edge", () => {
    // Above y = 3 already, so y = 5 never touches the region.
    const far = line([0, 5], [1, 5], { id: "far" });
    const bounds = regionBoundaries({ x: 0, y: 2 }, [rising, flat, far]);
    expect(bounds.map((b) => [b.line.id, b.side])).toEqual([
      ["rising", "above"],
      ["flat", "below"],
    ]);
  });

  it("describes a region by its edges and the inequalities that hold there", () => {
    const g = {
      plotLines: [rising, flat],
      shadedRegions: [{ id: "r", at: { x: 0, y: 2 }, color: "#2f9e44" }],
    };
    expect(describeRegion(g.shadedRegions[0]!, "Shaded region 1", g)).toMatch(
      /^Shaded region 1, green: above Line 1 and below Line 2, where y .* x and y .* 3$/,
    );
    expect(describeRegion({ id: "r", at: { x: 0, y: 0 }, color: "#2f9e44" }, "Shaded region 1", {})).toBe(
      "Shaded region 1, green: the whole graph is shaded",
    );
  });
});

describe("number line pieces", () => {
  const segment: NumberLinePiece = {
    id: "s",
    kind: "segment",
    from: -2,
    to: 5,
    fromOpen: false,
    toOpen: true,
    color: "#1971c2",
  };
  const ray: NumberLinePiece = { id: "r", kind: "ray", at: 3, open: true, toward: "right", color: "#e03131" };

  it("writes the inequality each piece shows", () => {
    expect(numberLineLatex(segment)).toBe("-2\\le x<5");
    expect(numberLineLatex(ray)).toBe("x>3");
    expect(numberLineLatex({ ...ray, open: false, toward: "left" })).toBe("x\\le 3");
    expect(numberLineLatex({ id: "p", kind: "point", at: 4, open: false, color: "#1971c2" })).toBe("x=4");
  });

  it("describes each piece with its dots", () => {
    expect(describeNumberLinePiece(segment, "Segment 1")).toMatch(
      /^Segment 1, blue: from -2 to 5, closed dot at -2 and open circle at 5, meaning /,
    );
    expect(describeNumberLinePiece(ray, "Ray 1")).toMatch(/^Ray 1, red: open circle at 3 and a ray to the right/);
  });

  it("numbers pieces within each kind", () => {
    const names = pieceNames({
      plotLines: [line([0, 0], [1, 1], { id: "a" }), line([0, 0], [1, 2], { id: "b", kind: "segment" })],
      numberLinePieces: [segment, ray, { ...ray, id: "r2" }],
    });
    expect([...names.values()]).toEqual(["Line 1", "Segment 1", "Segment 1", "Ray 1", "Ray 2"]);
  });
});

describe("graph descriptions", () => {
  it("lists placed points, lines and shading after the functions", () => {
    const text = describeGraph({
      functions: [],
      parameters: [],
      viewport: VIEW,
      plotPoints: [
        { id: "p", name: "A", x: 1, y: 1, open: true, color: "#e03131", hideName: true },
        { id: "q", name: "B", x: 2, y: 3 },
      ],
      plotLines: [line([0, 0], [2, 2])],
      shadedRegions: [{ id: "r", at: { x: -3, y: 3 }, color: "#2f9e44" }],
    });
    expect(text).toContain("Point A at (1, 1), open circle");
    expect(text).toContain("Point B at (2, 3)");
    expect(text).not.toContain("Point B at (2, 3), closed");
    expect(text).toContain("Line 1, solid blue, through (0, 0) and (2, 2)");
    expect(text).toContain("Shaded region 1, green: above Line 1");
  });

  it("lists a number line's pieces, and doesn't say it's empty when it has some", () => {
    const text = describeGraph({
      functions: [],
      parameters: [],
      viewport: VIEW,
      display: "numberLine",
      plotPoints: [],
      numberLinePieces: [{ id: "p", kind: "point", at: 4, open: true, color: "#1971c2" }],
    });
    expect(text).not.toContain("No inequalities yet");
    expect(text).toContain("Point 1, blue: open circle at 4");
  });
});
