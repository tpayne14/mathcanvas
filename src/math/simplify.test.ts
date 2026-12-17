import { describe, expect, it } from "vitest";
import { cannotSolve, checkStep, describeSolving, hintFor, solvedState } from "./solving";
import { checkExpressionStep, isExpression, isSimplified, nextMove } from "./simplify";

/** Follows the hints from a line until none applies: every line it passes through. */
function walk(start: string): string[] {
  const lines = [start];
  for (let i = 0; i < 8; i++) {
    const move = nextMove(lines[lines.length - 1]!);
    if (!move) break;
    lines.push(move.next);
  }
  return lines;
}

describe("step by step on an expression (T9)", () => {
  it("an expression is one with no equals sign or comparison; an equation isn't", () => {
    expect(isExpression("2(x+3)-x")).toBe(true);
    expect(isExpression("3x+4-x+1")).toBe(true);
    expect(isExpression("2x+3=7")).toBe(false);
    expect(isExpression("x<4")).toBe(false);
    expect(isExpression("")).toBe(false);
  });

  it("it can be started: no equals sign needed and no letter either", () => {
    expect(cannotSolve("2(x+3)-x")).toBeNull();
    expect(cannotSolve("2+3\\times 4")).toBeNull();
    expect(cannotSolve("")).toMatch(/expression or an equation/);
    // Equations still need a letter.
    expect(cannotSolve("2+3=5")).toMatch(/no letter/);
  });

  it("2(x + 3) − x: multiply out, then combine like terms, then it is as simple as it gets", () => {
    expect(walk("2(x+3)-x")).toEqual(["2(x+3)-x", "2x+6-x", "x+6"]);
    expect(isSimplified("x+6")).toBe(true);
  });

  it("3x + 4 − x + 1 combines in one step", () => {
    expect(walk("3x+4-x+1")).toEqual(["3x+4-x+1", "2x+5"]);
  });

  it("x²·x³ adds the powers", () => {
    expect(walk("(x^2\\cdot x^3)")[1]).toBe("x^{5}");
    expect(walk("x^2\\cdot x^3")).toEqual(["x^2\\cdot x^3", "x^{5}"]);
    const hint = hintFor("x^2\\cdot x^3", "x");
    expect(hint.kind).toBe("hint");
    if (hint.kind === "hint") expect(JSON.stringify(hint.move)).toMatch(/add its powers/);
  });

  it("numbers: 2 + 3 × 4 works the product first", () => {
    expect(walk("2+3\\times 4")).toEqual(["2+3\\times 4", "2+12", "14"]);
  });

  it("a minus in front of parentheses changes every sign", () => {
    expect(walk("5-(x-1)")).toEqual(["5-(x-1)", "5-x+1", "-x+6"]);
  });

  it("each of those steps is worth the same as the line before", () => {
    for (const start of ["2(x+3)-x", "3x+4-x+1", "x^2\\cdot x^3", "2+3\\times 4", "5-(x-1)", "3(x+1)+2(x-4)"]) {
      const lines = walk(start);
      for (let i = 1; i < lines.length; i++) expect(checkExpressionStep(lines[i - 1]!, lines[i]!).kind).toBe("same");
    }
  });

  it("a line that is not worth the same is marked different, with no equals sign in the message", () => {
    const wrong = checkStep("2(x+3)-x", "2x+3-x", "x");
    expect(wrong.kind).toBe("different");
    expect(checkStep("2(x+3)-x", "2(x+3)-x", "x").kind).toBe("unchanged");
    expect(checkStep("2(x+3)-x", "x+6", "x").kind).toBe("same");
    // An equation typed into an expression's steps is not one.
    expect(checkStep("2(x+3)-x", "x+6=0", "x").kind).toBe("unreadable");
  });

  it("the hints, the solved state and the description work for an expression", () => {
    const hint = hintFor("3x+4-x+1", "x");
    expect(hint).toMatchObject({ kind: "hint", next: "2x+5" });
    expect(solvedState("3x+4-x+1", "x")).toBeNull();
    expect(solvedState("2x+5", "x")).toEqual({ kind: "simplified", latex: "2x+5" });
    expect(hintFor("2x+5", "x").kind).toBe("done");
    const said = describeSolving("3x+4-x+1", { variable: "x", steps: [{ latex: "2x+5" }] });
    expect(said).toMatch(/^Simplifying in 1 step\./);
    expect(said).toMatch(/Simplified: /);
    expect(said).not.toMatch(/[Ss]olv/);
  });

  it("an equation's hints are not changed", () => {
    expect(hintFor("2x+3=7", "x")).toMatchObject({ kind: "hint", next: "2x=4" });
  });
});
