import { describe, expect, it } from "vitest";
import { hasInlineMath, joinInlineMath, splitInlineMath, withMathAs } from "./inlineMath";

/** Formulas written in text, as in Word (the owner's request, 30 November 2026). */

describe("formulas in text", () => {
  it("splits text into words and formulas, and joins them back the same", () => {
    const text = "Area is \\(x^2\\) and \\(\\frac{1}{2}bh\\).";
    const pieces = splitInlineMath(text);
    expect(pieces).toEqual([
      { kind: "text", value: "Area is " },
      { kind: "math", latex: "x^2" },
      { kind: "text", value: " and " },
      { kind: "math", latex: "\\frac{1}{2}bh" },
      { kind: "text", value: "." },
    ]);
    expect(joinInlineMath(pieces)).toBe(text);
    expect(hasInlineMath(text)).toBe(true);
  });

  it("keeps an unfinished mark as text, and leaves out an empty formula", () => {
    expect(splitInlineMath("costs \\(5")).toEqual([{ kind: "text", value: "costs \\(5" }]);
    expect(splitInlineMath("a\\( \\)b")).toEqual([{ kind: "text", value: "ab" }]);
    expect(hasInlineMath("plain words")).toBe(false);
  });

  it("puts each formula another way for read-aloud and descriptions", () => {
    expect(withMathAs("Area is \\(x^2\\) cm", (l) => `[${l}]`)).toBe("Area is [x^2] cm");
  });
});
