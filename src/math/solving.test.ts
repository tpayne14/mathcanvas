import { describe, expect, it } from "vitest";
import {
  cannotSolve,
  checkStep,
  hintFor,
  linearLatex,
  numberLatex,
  phraseText,
  solvedMessage,
  solvedState,
  solvingVariables,
  splitRelation,
  stepNote,
  workedLatex,
  type Phrase,
} from "./solving";

/** A phrase written out with its math as LaTeX, to compare in tests. */
function plain(phrase: Phrase): string {
  return phrase.map((p) => (typeof p === "string" ? p : `[${p.math}]`)).join("");
}

function check(previous: string, next: string, variable = "x") {
  const result = checkStep(previous, next, variable);
  return { kind: result.kind, text: plain(result.message) };
}

describe("checkStep: right steps and what they did", () => {
  it.each([
    ["2x+3=7", "2x=4", "You subtracted [3] from both sides."],
    ["2x=4", "x=2", "You divided both sides by [2]."],
    ["x-5=2", "x=7", "You added [5] to both sides."],
    ["\\frac{x}{3}=4", "x=12", "You multiplied both sides by [3]."],
    ["5x+3=2x+9", "3x+3=9", "You subtracted [2x] from both sides."],
    ["2(x+3)=10", "2x+6=10", "You multiplied out the parentheses on the left side."],
    ["3x+2x-4=11", "5x-4=11", "You combined like terms on the left side."],
    ["-2x<6", "x>-3", "You divided both sides by [-2], and flipped the inequality sign."],
    ["7=2x+3", "2x+3=7", "You swapped the two sides."],
    ["\\frac{2}{3}x=4", "x=6", "You multiplied both sides by [\\frac{3}{2}]."],
    ["2x+3\\ge7", "2x\\ge4", "You subtracted [3] from both sides."],
  ])("%s → %s", (previous, next, said) => {
    const result = check(previous, next);
    expect(result.kind).toBe("same");
    expect(result.text).toBe(`Yes, that keeps the same answer. ${said}`);
  });

  it("accepts several moves at once without naming one", () => {
    expect(check("2x+3=7", "x=2")).toEqual({ kind: "same", text: "Yes, that keeps the same answer." });
  });

  it("checks steps that aren't linear by their answers", () => {
    expect(check("x^2=9", "x=3\\text{ or }x=-3").kind).toBe("same");
    expect(check("x^2-5x+6=0", "(x-2)(x-3)=0").kind).toBe("same");
    expect(check("|x-2|=3", "x-2=3\\text{ or }x-2=-3").kind).toBe("same");
    expect(check("-2<x+1\\le5", "-3<x\\le4").kind).toBe("same");
  });

  it("knows an equation that's always true or never true", () => {
    expect(check("2(x+1)=2x+2", "2x+2=2x+2").kind).toBe("same");
    expect(check("2x+3=2x+5", "3=5").kind).toBe("same");
    expect(check("2x+3=2x+5", "0=0").kind).toBe("different");
  });

  it("solves for one letter of several", () => {
    expect(check("ax+b=c", "ax=c-b").kind).toBe("same");
    expect(check("ax+b=c", "ax=c+b").kind).toBe("different");
    expect(check("2x+y=5", "y=5-2x", "y").kind).toBe("same");
  });
});

describe("checkStep: mistakes", () => {
  it.each([
    ["2x+3=7", "2x=10", "On the left you subtracted [3], but on the right you added [3]. Do the same to both sides."],
    [
      "2x+3=7",
      "2x=5",
      "On the left you subtracted [3], but on the right you subtracted [2]. Do the same to both sides.",
    ],
    [
      "2x+3=7",
      "2x=7",
      "You subtracted [3] on the left side, but not on the right. Whatever you do to one side, do to the other side too.",
    ],
    [
      "2x=10",
      "x=20",
      "On the left you divided by [2], but on the right you multiplied by [2]. Do the same to both sides.",
    ],
    [
      "2x+4=10",
      "x+4=5",
      "On the left side you divided [2x] by [2] but not [4]. Divide every term on both sides by [2].",
    ],
    [
      "2(x+3)=10",
      "2x+3=10",
      "On the left side, [2x+6] isn't the same as [2x+3]. To multiply out parentheses, multiply the number in front by every term inside them.",
    ],
    [
      "-2x<6",
      "x<-3",
      "When you multiply or divide both sides by a negative number, flip the inequality sign: [<] becomes [>].",
    ],
    [
      "2x<6",
      "x>3",
      "The inequality sign only flips when you multiply or divide both sides by a negative number. Here it stays [<].",
    ],
    ["3<x", "x<3", "When you swap the two sides, turn the inequality sign around too: [3<x] means [x>3]."],
  ])("%s → %s", (previous, next, said) => {
    const result = check(previous, next);
    expect(result.kind).toBe("different");
    expect(result.text).toBe(`Not quite: that changes the answer. ${said} Try again, or ask for a hint.`);
  });

  it("says when an answer is lost or added, without giving it away", () => {
    expect(check("x^2=9", "x=3").text).toMatch(/^Not quite: that loses an answer\./);
    expect(check("x=3", "x^2=9").text).toMatch(/^Not quite: that adds an answer\./);
  });

  it("turns away what isn't a step", () => {
    expect(check("2x+3=7", "2x").kind).toBe("unreadable");
    expect(check("2x+3=7", "").kind).toBe("unreadable");
    expect(check("2x+3=7", "2y=4")).toEqual({
      kind: "unreadable",
      text: "This step uses [y], which isn't in the step before. Did you mean [x]?",
    });
    expect(check("2x+3=7", "2x+3=7").kind).toBe("unchanged");
    expect(check("2x+3=7", "2x + 3 = 7").kind).toBe("unchanged");
  });
});

describe("hintFor", () => {
  function hint(latex: string, variable = "x") {
    const h = hintFor(latex, variable);
    if (h.kind !== "hint") return { kind: h.kind, text: plain(h.message), next: "next" in h ? h.next : null };
    return { kind: h.kind, nudge: plain(h.nudge), move: plain(h.move), next: h.next };
  }

  it.each([
    ["2x+3=7", "Subtract [3] from both sides.", "2x=4"],
    ["2x=4", "Divide both sides by [2].", "x=2"],
    ["x-5=2", "Add [5] to both sides.", "x=7"],
    ["-x=4", "Multiply both sides by [-1].", "x=-4"],
    ["\\frac{x}{3}=4", "Multiply both sides by [3].", "x=12"],
    ["\\frac{2}{3}x=4", "Multiply both sides by [\\frac{3}{2}].", "x=6"],
    ["5x+3=2x+9", "Subtract [2x] from both sides, so [x] is only on the left.", "3x+3=9"],
    ["2x+3=5x", "Subtract [2x] from both sides, so [x] is only on the right.", "3=3x"],
    ["7=2x+3", "Subtract [3] from both sides.", "4=2x"],
    ["-2x<6", "Divide both sides by [-2]. It's a negative number, so flip the inequality sign.", "x>-3"],
    ["2x\\ge 6", "Divide both sides by [2]. It's a positive number, so the inequality sign stays the same.", "x\\ge 3"],
  ])("%s", (latex, move, next) => {
    const h = hint(latex);
    expect(h.kind).toBe("hint");
    expect(h.move).toBe(move);
    expect(h.next).toBe(next);
    // The step it gives is a right one.
    expect(checkStep(latex, h.next!, "x").kind).toBe("same");
  });

  it("works on parentheses, fractions and like terms first", () => {
    expect(hint("2(x+3)=10")).toMatchObject({
      nudge: "There are parentheses on the left side. Get rid of them first.",
      next: "2x+6=10",
    });
    expect(hint("\\frac{x+1}{2}=3")).toMatchObject({ next: "x+1=6" });
    expect(hint("\\frac{x}{2}+\\frac{x}{3}=5")).toMatchObject({ next: "5x=30" });
    expect(hint("3x+2x-4=11")).toMatchObject({ next: "5x-4=11" });
    expect(hint("2x+3-3=7-3")).toMatchObject({ next: "2x=4" });
  });

  it("follows hints all the way to the answer", () => {
    for (const start of ["2(x+3)=10", "5x+3=2x+9", "\\frac{x+1}{2}=3", "4-3x>10", "3(x-1)+2=2x+7"]) {
      let latex = start;
      for (let i = 0; i < 10; i++) {
        const h = hintFor(latex, "x");
        if (h.kind !== "hint") break;
        expect(checkStep(latex, h.next!, "x").kind, `${latex} → ${h.next}`).toBe("same");
        latex = h.next!;
      }
      expect(solvedState(latex, "x")?.kind, `${start} ended at ${latex}`).toBe("answer");
    }
  });

  it("takes the square root of a square", () => {
    expect(hint("x^2=9")).toMatchObject({ next: "x=3\\text{ or }x=-3" });
    expect(checkStep("x^2=9", "x=3\\text{ or }x=-3", "x").kind).toBe("same");
  });

  it("says when there's nothing to do, or no hint for it", () => {
    expect(hint("x=2").kind).toBe("done");
    expect(hint("x=4-2")).toMatchObject({ kind: "done", next: "x=2" });
    expect(hint("x^3+x=2").kind).toBe("none");
  });
});

describe("solvedState", () => {
  it.each([
    ["x=2", "answer"],
    ["2=x", "answer"],
    ["x=-\\frac{7}{3}", "answer"],
    ["x>-3", "answer"],
    ["-2<x\\le5", "answer"],
    ["x=3\\text{ or }x=-3", "answer"],
    ["x=\\sqrt{5}", "answer"],
    ["x=4-2", "notWorkedOut"],
    ["x=\\frac{8}{2}", "notWorkedOut"],
    ["3=5", "none"],
    ["0=0", "all"],
  ])("%s is %s", (latex, kind) => {
    expect(solvedState(latex, "x")?.kind).toBe(kind);
  });

  it("isn't solved while the variable has company", () => {
    expect(solvedState("2x=4", "x")).toBeNull();
    expect(solvedState("x+1=4", "x")).toBeNull();
  });

  it("checks the answer in the first equation", () => {
    const state = solvedState("x=2", "x")!;
    expect(plain(solvedMessage(state, "x", "2x+3=7"))).toBe(
      "Solved: [x=2]. Check it in the first equation: with [x=2], the left side is [7] and the right side is [7], so they match.",
    );
    expect(phraseText(solvedMessage(state, "x", "2x+3=7"))).toMatch(/^Solved: x equals 2\. Check it/);
  });

  it("solves for another letter", () => {
    expect(solvedState("y=5-2x", "y")?.kind).toBe("answer");
    expect(solvedState("x=\\frac{c-b}{a}", "x")?.kind).toBe("answer");
  });
});

describe("solvingVariables and cannotSolve", () => {
  it("puts x first, then y, then the rest", () => {
    expect(solvingVariables("ax+b=y")).toEqual(["x", "y", "a", "b"]);
    expect(solvingVariables("3t-1=8")).toEqual(["t"]);
    expect(solvingVariables("2x+3")).toEqual([]);
  });

  it("says why an equation can't be solved", () => {
    expect(cannotSolve("2x+3=7")).toBeNull();
    expect(cannotSolve("2x+3")).toMatch(/needs an equation or inequality/);
    expect(cannotSolve("3=5")).toMatch(/no letter to solve for/);
    expect(cannotSolve("")).toMatch(/Type an equation first/);
  });
});

describe("on the board", () => {
  it("notes each step's move", () => {
    expect(stepNote("2x+3=7", "2x=4", "x").text).toBe("subtract 3 from both sides");
    expect(stepNote("2x=4", "x=2", "x").text).toBe("divide both sides by 2");
    expect(stepNote("-2x<6", "x>-3", "x").text).toBe("divide both sides by −2, flip the sign");
    expect(stepNote("2x+3=7", "2x=10", "x").text).toBe("not the same answer");
    expect(phraseText(stepNote("2x+3=7", "2x=4", "x").spoken)).toBe("Subtract 3 from both sides.");
  });

  it("lines the steps up at their signs", () => {
    expect(workedLatex("2x+3=7", undefined)).toBe("2x+3=7");
    expect(
      workedLatex("2x+3=7", {
        variable: "x",
        steps: [{ latex: "2x=4" }, { latex: "x\\le 2" }],
      }),
    ).toBe(
      "\\begin{aligned}2x+3&=7\\\\2x&=4\\\\x&\\le 2\\end{aligned}",
    );
  });

  it("cuts a line at its relation sign", () => {
    expect(splitRelation("2x+3=7")).toEqual({ left: "2x+3", relation: "=", right: "7" });
    expect(splitRelation("x\\le 2")).toEqual({ left: "x", relation: "\\le", right: "2" });
    expect(splitRelation("\\frac{a=b}{2}")).toBeNull();
  });
});

describe("numbers", () => {
  it("writes numbers and linear sides as a student would", () => {
    expect(numberLatex(7 / 3)).toBe("\\frac{7}{3}");
    expect(numberLatex(-0.5)).toBe("-\\frac{1}{2}");
    expect(numberLatex(4)).toBe("4");
    expect(linearLatex({ a: -1, b: -3 }, "x")).toBe("-x-3");
    expect(linearLatex({ a: 2 / 3, b: 1 }, "x")).toBe("\\frac{2}{3}x+1");
    expect(linearLatex({ a: 0, b: 0 }, "x")).toBe("0");
  });
});
