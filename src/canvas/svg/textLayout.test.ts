import { describe, expect, it } from "vitest";
import { measureText, wrapText, type Measure } from "./textLayout";

/** Laying out text on the new board (docs/canvas-plan.md, step 13). */

// Every character 10 wide at size 20, so widths are easy to count.
const fixed: Measure = (text, fontSize) => text.length * fontSize * 0.5;

describe("wrapping text in a shape", () => {
  it("keeps lines that fit, and wraps the rest at spaces", () => {
    expect(wrapText("Area", 20, 100, fixed)).toEqual(["Area"]);
    expect(wrapText("the area of a circle", 20, 100, fixed)).toEqual(["the area", "of a", "circle"]);
    expect(wrapText("one\ntwo three four", 20, 100, fixed)).toEqual(["one", "two three", "four"]);
  });

  it("keeps empty lines, and breaks a word too long for the width", () => {
    expect(wrapText("a\n\nb", 20, 100, fixed)).toEqual(["a", "", "b"]);
    expect(wrapText("antidisestablishment", 20, 100, fixed)).toEqual(["antidisest", "ablishment"]);
  });

  it("measures in the board's font, or estimates without a canvas, and remembers", () => {
    const w = measureText("hello", 20);
    expect(w).toBeGreaterThan(0);
    expect(measureText("hello", 20)).toBe(w);
    expect(measureText("hello", 40)).toBeCloseTo(w * 2, 0);
  });
});
