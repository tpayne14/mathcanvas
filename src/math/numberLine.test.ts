import { describe, expect, it } from "vitest";
import {
  describeSolution,
  numberLineRange,
  opensAsNumberLine,
  parseNumberLine,
  solveNumberLine,
  type Interval,
} from "./numberLine";

const VIEW = { min: -10, max: 10 };
const INF = Number.POSITIVE_INFINITY;

function solve(latex: string, values: Record<string, number> = {}): Interval[] {
  const parsed = parseNumberLine(latex);
  if (!parsed.ok) throw new Error(parsed.error);
  return solveNumberLine(parsed, values, VIEW);
}

/** Intervals written short: "(3, inf)", "[-2, 5)", "{2}". */
function short(intervals: readonly Interval[]): string {
  return intervals
    .map((i) =>
      i.from === i.to
        ? `{${i.from}}`
        : `${i.fromIncluded ? "[" : "("}${i.from === -INF ? "-inf" : i.from}, ${i.to === INF ? "inf" : i.to}${i.toIncluded ? "]" : ")"}`,
    )
    .join(" u ");
}

describe("number lines: solving", () => {
  it.each([
    ["x>3", "(3, inf)"],
    ["x\\le-2", "(-inf, -2]"],
    ["2x+1>6", "(2.5, inf)"],
    ["3-x\\ge1", "(-inf, 2]"],
    ["-2\\le x<5", "[-2, 5)"],
    ["5>x\\ge1", "[1, 5)"],
    ["x<-1\\lor x>3", "(-inf, -1) u (3, inf)"],
    ["x<-1\\text{ or }x>3", "(-inf, -1) u (3, inf)"],
    ["x>-1\\land x\\le3", "(-1, 3]"],
    ["x>-1\\text{ and }x<3", "(-1, 3)"],
    ["\\left|x-2\\right|<3", "(-1, 5)"],
    ["|x-2|\\ge3", "(-inf, -1] u [5, inf)"],
    ["2|x+1|-4\\le0", "[-3, 1]"],
    ["|x|<0", ""],
    ["|x|\\ge0", "(-inf, inf)"],
    ["|x-2|\\le0", "{2}"],
    ["(x-2)^2>0", "(-inf, 2) u (2, inf)"],
    ["x\\ne3", "(-inf, 3) u (3, inf)"],
    ["x^2\\le4", "[-2, 2]"],
    ["x^2>4", "(-inf, -2) u (2, inf)"],
    ["\\frac{1}{x}>0", "(0, inf)"],
    ["\\sqrt{x}<2", "[0, 4)"],
    ["x=3", "{3}"],
    ["x^2=4", "{-2} u {2}"],
    ["x\\le1\\lor x=3", "(-inf, 1] u {3}"],
    ["x<0\\lor x\\ge0", "(-inf, inf)"],
    ["x>200", "(200, inf)"],
  ])("%s is %s", (latex, expected) => {
    expect(short(solve(latex))).toBe(expected);
  });

  it("finds fractions exactly", () => {
    expect(solve("3x>2")[0]!.from).toBe(2 / 3);
  });

  it("uses slider values", () => {
    expect(short(solve("x>a", { a: 2 }))).toBe("(2, inf)");
    expect(short(solve("a<x<b", { a: -1, b: 4 }))).toBe("(-1, 4)");
  });
});

describe("number lines: reading", () => {
  it("counts x, then y, then the only letter used", () => {
    expect(parseNumberLine("x>a")).toMatchObject({ ok: true, variable: "x", parameters: ["a"] });
    expect(parseNumberLine("y<3")).toMatchObject({ ok: true, variable: "y", parameters: [] });
    expect(parseNumberLine("2n+1\\ge5")).toMatchObject({ ok: true, variable: "n" });
  });

  it.each([
    ["x+y>2", "both x and y"],
    ["x+1", "Use an inequality"],
    ["a<b", "Use x"],
    ["3<5", "Use a variable"],
    ["", "Type an inequality"],
  ])("explains what's wrong with %s", (latex, message) => {
    const parsed = parseNumberLine(latex);
    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? "" : parsed.error).toContain(message);
  });

  it.each([
    ["x>3", true],
    ["1<x<3", true],
    ["x<-1\\lor x>3", true],
    ["|x|\\ge2", true],
    ["x\\ne0", true],
    ["n\\le4", true],
    ["y<2x+1", false],
    ["x^2+y^2<25", false],
    ["x=3", false],
    ["y=2x+1", false],
    ["2x+1", false],
  ])("a new graph of %s opens as a number line: %s", (latex, expected) => {
    expect(opensAsNumberLine(latex)).toBe(expected);
  });
});

describe("number lines: describing", () => {
  it.each([
    ["x<2.5", "x is less than 2.5. Open circle at 2.5, shaded to the left of 2.5"],
    ["x\\ge-1", "x is greater than or equal to -1. Closed dot at -1, shaded to the right of -1"],
    [
      "-2\\le x<5",
      "x is between -2 and 5, including -2 but not 5. Closed dot at -2 and open circle at 5, shaded between -2 and 5",
    ],
    [
      "x<-1\\lor x>3",
      "x is less than -1, or greater than 3. Open circles at -1 and 3, shaded to the left of -1 and to the right of 3",
    ],
    ["x\\ne3", "x is any number except 3. Open circle at 3, and the rest of the line is shaded"],
    ["x^2=4", "x is exactly -2, or exactly 2. Closed dots at -2 and 2"],
    ["|x|<0", "No number makes it true, so nothing is shaded"],
    ["|x|\\ge0", "Every number makes it true: the whole line is shaded"],
    ["x>50", "x is greater than 50. Open circle at 50, shaded to the right of 50. None of it is in view"],
  ])("%s", (latex, words) => {
    expect(describeSolution(solve(latex), "x", VIEW)).toBe(words);
  });
});

describe("number lines: the part shown", () => {
  it.each([
    [["1<x<3"], -6, 6],
    [["x>100"], 94, 106],
    [["x<7"], -3, 10],
    [["|x|>20"], -30, 30],
    [["x\\ge0\\land x<x+1"], -6, 6],
  ])("%j shows %d to %d", (latexes, min, max) => {
    expect(numberLineRange(latexes, {})).toEqual({ min, max });
  });
});
