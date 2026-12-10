import { describe, expect, it } from "vitest";
import { checkStep, hintFor, quadraticStepFor, solvedState, type Phrase } from "./solving";

const plain = (phrase: Phrase) => phrase.map((p) => (typeof p === "string" ? p : `[${p.math}]`)).join("");

/** Follows hints from a line to the end, checking each one is a right step. Returns every line. */
function follow(start: string): string[] {
  const lines = [start];
  let latex = start;
  for (let i = 0; i < 14; i++) {
    const h = hintFor(latex, "x");
    if (h.kind !== "hint" && !(h.kind === "done" && h.next)) break;
    const next = h.next!;
    expect(checkStep(latex, next, "x").kind, `${latex} → ${next}`).toBe("same");
    lines.push(next);
    latex = next;
  }
  return lines;
}

describe("hints for quadratics, by the equation's form", () => {
  it.each([
    ["x^2+5x+6=0", "(x+2)(x+3)=0"],
    ["x^2-5x+6=0", "(x-2)(x-3)=0"],
    ["x^2+6x+9=0", "(x+3)^2=0"],
    ["2x^2+7x+3=0", "(2x+1)(x+3)=0"],
    ["x^2-9=0", "x^2=9"],
    ["x^2+5x=0", "x(x+5)=0"],
    ["x^2=5x-6", "x^2-5x+6=0"],
    ["x^2+5x+6=12", "x^2+5x-6=0"],
    ["0=x^2+5x+6", "x^2+5x+6=0"],
    ["x^2+3x+2x+6=0", "x^2+5x+6=0"],
    ["(x+2)(x+3)=12", "x^2+5x+6=12"],
    ["3x^2=12", "x^2=4"],
    ["x^2=9", "x=3\\text{ or }x=-3"],
    ["(x+1)^2=16", "x+1=4\\text{ or }x+1=-4"],
    ["(x+3)^2=0", "x+3=0"],
    ["(x+2)(x+3)=0", "x+2=0\\text{ or }x+3=0"],
    ["x+2=0\\text{ or }x+3=0", "x=-2\\text{ or }x=-3"],
  ])("%s gives %s", (start, next) => {
    const h = hintFor(start, "x");
    expect(h.kind).toBe("hint");
    expect("next" in h && h.next).toBe(next);
  });

  it("solves each by following its hints to the answer", () => {
    for (const start of [
      "x^2+5x+6=0",
      "x^2-5x+6=0",
      "x^2+6x+9=0",
      "2x^2+7x+3=0",
      "x^2-9=0",
      "x^2+5x=0",
      "x^2=5x-6",
      "x^2+2x-1=0",
      "x^2+6x+5=0",
      "x^2+x-1=0",
      "2x^2+3x-1=0",
      "x^2-5=0",
      "3x^2=12",
      "(x+1)^2=16",
      "x(x+5)=0",
      "(x-2)(x+7)=0",
      "x^2+4x+1=0",
      "x^2+0.5x-0.5=0",
    ]) {
      const lines = follow(start);
      const last = lines.at(-1)!;
      expect(solvedState(last, "x")?.kind, `${start}: ${lines.join("  ->  ")}`).toBe("answer");
    }
  });

  it("completes the square when it doesn't factor and the middle number is even", () => {
    expect(follow("x^2+2x-1=0")).toEqual([
      "x^2+2x-1=0",
      "x^2+2x=1",
      "x^2+2x+1=1+1",
      "(x+1)^2=2",
      "x+1=\\sqrt{2}\\text{ or }x+1=-\\sqrt{2}",
      "x=\\sqrt{2}-1\\text{ or }x=-\\sqrt{2}-1",
    ]);
  });

  it("uses the formula when it doesn't factor and the middle number is odd", () => {
    expect(follow("x^2+x-1=0")).toEqual([
      "x^2+x-1=0",
      "x=\\frac{-1\\pm\\sqrt{1^2-4\\cdot 1\\cdot (-1)}}{2\\cdot 1}",
      "x=\\frac{-1\\pm\\sqrt{5}}{2}",
    ]);
    expect(follow("2x^2+3x-1=0").slice(0, 3)).toEqual([
      "2x^2+3x-1=0",
      "x=\\frac{-3\\pm\\sqrt{3^2-4\\cdot 2\\cdot (-1)}}{2\\cdot 2}",
      "x=\\frac{-3\\pm\\sqrt{17}}{4}",
    ]);
  });

  it("works a formula answer out to whole numbers, and simplifies a root", () => {
    expect(hintFor("x=\\frac{-5\\pm\\sqrt{1}}{2}", "x")).toMatchObject({ next: "x=-2\\text{ or }x=-3" });
    expect(hintFor("x=\\frac{-4\\pm\\sqrt{12}}{2}", "x")).toMatchObject({ next: "x=-2\\pm \\sqrt{3}" });
    expect(hintFor("x=\\frac{-6\\pm\\sqrt{8}}{4}", "x")).toMatchObject({ next: "x=\\frac{-3\\pm \\sqrt{2}}{2}" });
  });

  it("says when a quadratic has no real solution", () => {
    expect(plain((hintFor("x^2=-4", "x") as { message: Phrase }).message)).toMatch(/no solution/);
    const h = hintFor("x=\\frac{-2\\pm\\sqrt{-4}}{2}", "x");
    expect(h.kind).toBe("done");
    expect(plain((h as { message: Phrase }).message)).toMatch(/negative, so there is no real solution/);
    const lines = follow("x^2+2x+5=0");
    expect(lines.at(-1)).toBe("(x+1)^2=-4");
    expect(solvedState("(x+1)^2=-4", "x")?.kind).toBe("none");
    const formula = follow("x^2+x+1=0");
    expect(formula.at(-1)).toBe("x=\\frac{-1\\pm\\sqrt{1^2-4\\cdot 1\\cdot 1}}{2\\cdot 1}");
    expect(hintFor(formula.at(-1)!, "x").kind).toBe("done");
  });
});

describe("the typed and spoken ways of solving", () => {
  const step = (latex: string, move: Parameters<typeof quadraticStepFor>[2]) => {
    const r = quadraticStepFor(latex, "x", move);
    return r.kind === "next" ? r.latex : `error: ${plain(r.message)}`;
  };

  it("factor writes the factored line, or says it can't", () => {
    expect(step("x^2+5x+6=0", "factor")).toBe("(x+2)(x+3)=0");
    expect(step("x^2+5x=-6", "factor")).toBe("x^2+5x+6=0");
    expect(step("x^2+x-1=0", "factor")).toMatch(/^error: This doesn't factor over whole numbers/);
  });

  it("square root both sides needs a square", () => {
    expect(step("x^2=9", "squareRoot")).toBe("x=3\\text{ or }x=-3");
    expect(step("(x+3)^2=4", "squareRoot")).toBe("x+3=2\\text{ or }x+3=-2");
    expect(step("x^2-9=0", "squareRoot")).toBe("x^2=9");
    expect(step("x^2+5x+6=0", "squareRoot")).toMatch(/^error: A square root only works when/);
  });

  it("complete the square goes a move at a time", () => {
    expect(step("x^2+6x+5=0", "completeSquare")).toBe("x^2+6x=-5");
    expect(step("x^2+6x=-5", "completeSquare")).toBe("x^2+6x+9=-5+9");
    expect(step("x^2+6x+9=-5+9", "completeSquare")).toBe("(x+3)^2=4");
    expect(step("(x+3)^2=4", "completeSquare")).toBe("x+3=2\\text{ or }x+3=-2");
    expect(step("2x^2+12x+10=0", "completeSquare")).toBe("x^2+6x+5=0");
  });

  it("the quadratic formula goes a move at a time", () => {
    expect(step("x^2+5x+6=0", "formula")).toBe("x=\\frac{-5\\pm\\sqrt{5^2-4\\cdot 1\\cdot 6}}{2\\cdot 1}");
    expect(step("x^2=5x-6", "formula")).toBe("x^2-5x+6=0");
    expect(step("x=\\frac{-5\\pm\\sqrt{5^2-4\\cdot 1\\cdot 6}}{2\\cdot 1}", "formula")).toBe(
      "x=\\frac{-5\\pm\\sqrt{1}}{2}",
    );
  });

  it("each line it writes is a right step", () => {
    for (const [from, move] of [
      ["x^2+5x+6=0", "factor"],
      ["x^2+6x=-5", "completeSquare"],
      ["x^2=9", "squareRoot"],
      ["x^2+5x+6=0", "formula"],
    ] as const) {
      const r = quadraticStepFor(from, "x", move);
      expect(r.kind).toBe("next");
      if (r.kind === "next") expect(checkStep(from, r.latex, "x").kind).toBe("same");
    }
  });

  it("says why a line that isn't a quadratic can't take one", () => {
    expect(quadraticStepFor("2x+3=7", "x", "factor").kind).toBe("error");
    expect(quadraticStepFor("x=3\\text{ or }x=-3", "x", "factor").kind).toBe("error");
  });
});
