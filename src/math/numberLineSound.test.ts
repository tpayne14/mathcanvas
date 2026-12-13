import { describe, expect, it } from "vitest";
import { createGraph } from "../doc/factories";
import type { Interval } from "./numberLine";
import { numberLineRows, numberLineSweep, pitchAtFraction, PLACED_ROW } from "./numberLineSound";
import { LOW_HZ, OCTAVES } from "./sonify";

const VIEW = { min: -10, max: 10 };
const closed = (from: number, to: number): Interval => ({ from, to, fromIncluded: true, toIncluded: true });

describe("the sound of a number line", () => {
  it("sounds the steady tone from the closed end to the right for x ≥ 3, with one bright mark at 3", () => {
    const sweep = numberLineSweep([{ from: 3, to: Infinity, fromIncluded: true, toIncluded: false }], VIEW);
    expect(sweep.inside).toEqual([{ from: 0.65, to: 1 }]);
    expect(sweep.marks).toEqual([{ at: 0.65, value: 3, open: false }]);
  });

  it("marks an open end as open, and both ends of a stretch in order", () => {
    const sweep = numberLineSweep([{ from: -2, to: 5, fromIncluded: false, toIncluded: true }], VIEW);
    expect(sweep.inside).toHaveLength(1);
    expect(sweep.marks.map((m) => [m.value, m.open])).toEqual([
      [-2, true],
      [5, false],
    ]);
    expect(sweep.marks[0]!.at).toBeLessThan(sweep.marks[1]!.at);
  });

  it("gives a single number one mark and no stretch", () => {
    const sweep = numberLineSweep([closed(4, 4)], VIEW);
    expect(sweep.inside).toEqual([]);
    expect(sweep.marks).toEqual([{ at: 0.7, value: 4, open: false }]);
  });

  it("plays 'or' as two stretches, an 'and' that is empty as none, and 'every number' as the whole way with no marks", () => {
    const or = numberLineSweep(
      [
        { from: -Infinity, to: -3, fromIncluded: false, toIncluded: true },
        { from: 6, to: Infinity, fromIncluded: false, toIncluded: false },
      ],
      VIEW,
    );
    expect(or.inside).toHaveLength(2);
    expect(or.marks.map((m) => m.value)).toEqual([-3, 6]);
    expect(numberLineSweep([], VIEW)).toEqual({ inside: [], marks: [] });
    const all = numberLineSweep([{ from: -Infinity, to: Infinity, fromIncluded: false, toIncluded: false }], VIEW);
    expect(all).toEqual({ inside: [{ from: 0, to: 1 }], marks: [] });
  });

  it("leaves out the marks and the parts that are outside the view", () => {
    const sweep = numberLineSweep([closed(15, 20), closed(5, 30)], VIEW);
    expect(sweep.marks.map((m) => m.value)).toEqual([5]);
    expect(sweep.inside).toEqual([{ from: 0.75, to: 1 }]);
  });

  it("goes higher in pitch to the right, over the same range as a graph", () => {
    expect(pitchAtFraction(0)).toBe(LOW_HZ);
    expect(pitchAtFraction(1)).toBeCloseTo(LOW_HZ * 2 ** OCTAVES);
    expect(pitchAtFraction(0.5)).toBeGreaterThan(pitchAtFraction(0.25));
    expect(pitchAtFraction(-1)).toBe(LOW_HZ);
  });
});

describe("the rows of a number line", () => {
  it("has one for each inequality, and one for the pieces placed by hand", () => {
    const graph = createGraph({ id: "n", position: { x: 0, y: 0 }, functions: ["x>3", "x\\le -2"] });
    const rows = numberLineRows({
      ...graph,
      numberLinePieces: [{ id: "p1", kind: "point", at: 1, open: false, color: "#123456" }],
    });
    expect(rows.map((r) => r.title)).toEqual(["Function 1", "Function 2", "Placed pieces"]);
    expect(rows[0]!.intervals).toEqual([{ from: 3, to: Infinity, fromIncluded: false, toIncluded: false }]);
    expect(rows.at(-1)).toMatchObject({ id: PLACED_ROW, intervals: [{ from: 1, to: 1 }] });
  });

  it("leaves out what is not an inequality", () => {
    const graph = createGraph({ id: "n", position: { x: 0, y: 0 }, functions: ["x>3", "y=2x"] });
    expect(numberLineRows(graph)).toHaveLength(1);
  });
});
