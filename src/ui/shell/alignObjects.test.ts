import { describe, expect, it } from "vitest";
import { alignMoves } from "./alignObjects";

const a = { id: "a", box: { minX: 0, minY: 0, maxX: 100, maxY: 50 } };
const b = { id: "b", box: { minX: 40, minY: 100, maxX: 60, maxY: 200 } };

describe("alignMoves", () => {
  it("lines edges up with the outermost object", () => {
    expect(alignMoves([a, b], "left")).toEqual([{ id: "b", dx: -40, dy: 0 }]);
    expect(alignMoves([a, b], "right")).toEqual([{ id: "b", dx: 40, dy: 0 }]);
    expect(alignMoves([a, b], "top")).toEqual([{ id: "b", dx: 0, dy: -100 }]);
    expect(alignMoves([a, b], "bottom")).toEqual([{ id: "a", dx: 0, dy: 150 }]);
  });
  it("lines centers up with the middle of them all", () => {
    expect(alignMoves([a, b], "center")).toEqual([]);
    expect(alignMoves([a, b], "middle")).toEqual([
      { id: "a", dx: 0, dy: 75 },
      { id: "b", dx: 0, dy: -50 },
    ]);
  });
  it("needs two objects", () => {
    expect(alignMoves([a], "left")).toEqual([]);
  });
});
