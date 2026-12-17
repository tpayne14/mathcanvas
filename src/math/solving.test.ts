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
  workedSpeech,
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
    // An expression with no equals sign is simplified, step by step (T9).
    expect(cannotSolve("2x+3")).toBeNull();
    expect(cannotSolve("3=5")).toMatch(/no letter to solve for/);
    expect(cannotSolve("")).toMatch(/Type an expression or an equation first/);
    expect(cannotSolve("x+")).toMatch(/needs an expression/);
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
    ).toBe("\\begin{aligned}2x+3&=7\\\\2x&=4\\\\x&\\le 2\\end{aligned}");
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

const ROOT_BOTH = "You took the square root of both sides and kept both answers, the positive and the negative.";
const EXPANDED = "You expanded the left side: multiplied out the brackets.";
const ZERO_PRODUCT = "because a product is 0 only when one of its factors is.";

describe("quadratics: right steps and their moves", () => {
  it.each([
    ["(x+2)(x+3)=0", "x^2+5x+6=0", EXPANDED],
    ["x(x+5)=0", "x^2+5x=0", EXPANDED],
    ["(x+1)^2=0", "x^2+2x+1=0", EXPANDED],
    ["x^2+5x+6=0", "(x+2)(x+3)=0", "You factored the left side."],
    ["x^2-9=0", "(x-3)(x+3)=0", "You factored the left side."],
    ["x^2+5x=0", "x(x+5)=0", "You factored the left side."],
    ["x^2+5x+6=0", "x^2+5x=-6", "You subtracted [6] from both sides."],
    ["x^2=9", "x^2-9=0", "You subtracted [9] from both sides."],
    ["x^2=5x-6", "x^2-5x+6=0", "You subtracted [5x-6] from both sides."],
    ["x^2+3x=10", "x^2+3x-10=0", "You subtracted [10] from both sides."],
    ["2x^2+10x+12=0", "x^2+5x+6=0", "You divided both sides by [2]."],
    ["x^2=9", "x=3\\text{ or }x=-3", ROOT_BOTH],
    ["x^2=9", "x=\\pm3", ROOT_BOTH],
    ["(x+1)^2=16", "x+1=\\pm4", ROOT_BOTH],
    ["x^2=5", "x=\\pm\\sqrt{5}", ROOT_BOTH],
    ["(x+2)(x+3)=0", "x+2=0\\text{ or }x+3=0", `You set each factor equal to 0, ${ZERO_PRODUCT}`],
    ["x(x-4)=0", "x=0\\text{ or }x-4=0", `You set each factor equal to 0, ${ZERO_PRODUCT}`],
    ["(x+2)(x+3)=0", "x=-2\\text{ or }x=-3", `You set each factor equal to 0 and solved each one, ${ZERO_PRODUCT}`],
    ["x+2=0\\text{ or }x+3=0", "x=-2\\text{ or }x=-3", "You worked on each branch."],
    ["x+2=0\\text{ or }x+2=0", "x=-2\\text{ or }x=-2", "In each branch: you subtracted [2] from both sides."],
    ["x+2=0\\text{ or }x+3=0", "x=-2\\text{ or }x+3=0", "You subtracted [2] from both sides."],
  ])("%s → %s", (previous, next, said) => {
    const result = check(previous, next);
    expect(result.text).toBe(`Yes, that keeps the same answer. ${said}`);
    expect(result.kind).toBe("same");
  });

  it("checks by the exact answers, however far along the line they are", () => {
    expect(check("x^2=400", "x=\\pm20").kind).toBe("same");
    expect(check("x^2=400", "x=\\pm2").kind).toBe("different");
    expect(check("x^2-1000x+999=0", "(x-1)(x-999)=0").kind).toBe("same");
    expect(check("x^2-1000x+999=0", "(x-1)(x-998)=0").kind).toBe("different");
  });

  it("takes any arrangement, and a list of equations as branches", () => {
    expect(check("6+x^2+5x=0", "(x+3)(x+2)=0").kind).toBe("same");
    expect(check("0=x^2+5x+6", "(x+2)(x+3)=0").kind).toBe("same");
    expect(check("x^2+6=-5x", "x^2+5x+6=0").kind).toBe("same");
    expect(check("x^2+5x+6=0", "x=-2,\\ x=-3").kind).toBe("same");
    expect(check("x^2+5x+6=0", "x=-2\\lor x=-3").kind).toBe("same");
  });

  it("works with surds and fractions", () => {
    expect(check("x^2+x-1=0", "x=\\frac{-1\\pm\\sqrt{5}}{2}").kind).toBe("same");
    expect(check("x^2-2x-1=0", "x=1\\pm\\sqrt{2}").kind).toBe("same");
    expect(check("x^2-2x-1=0", "x=1\\pm\\sqrt{3}").kind).toBe("different");
    expect(check("2x^2-x-1=0", "(2x+1)(x-1)=0").kind).toBe("same");
    expect(check("(2x+1)(x-1)=0", "x=-\\frac{1}{2}\\text{ or }x=1").kind).toBe("same");
    expect(check("(x-3)^2=0", "x=3").kind).toBe("same");
  });

  it("keeps linear and number-line checking for what isn't a quadratic", () => {
    expect(check("2x+3=7", "x=2").kind).toBe("same");
    expect(check("x^2<9", "-3<x<3").kind).toBe("same");
    expect(check("x^3=8", "x=2").kind).toBe("same");
  });
});

describe("quadratics: wrong lines", () => {
  const said = (previous: string, next: string) => {
    const result = check(previous, next);
    expect(result.kind).toBe("different");
    return result.text;
  };

  it("notices a lost ±", () => {
    expect(said("x^2=9", "x=3")).toBe(
      "Not quite: that loses an answer. There's a number that makes [x^2=9] true but not this step. When you take a square root there are two answers, a positive one and a negative one: keep both, with “or” or ±. Try again, or ask for a hint.",
    );
    expect(said("(x+1)^2=16", "x+1=4")).toMatch(/keep both/);
    expect(said("x^2=9", "x=-3")).toMatch(/^Not quite: that loses an answer/);
  });

  it("notices a wrong factor, and says what the factors come to", () => {
    expect(said("x^2+5x+6=0", "(x+2)(x+4)=0")).toBe(
      "Not quite: that changes the answer. Multiply your factors back out on the left side: they come to [x^2+6x+8], not [x^2+5x+6]. Check the numbers in your brackets. Try again, or ask for a hint.",
    );
    expect(said("x^2-9=0", "(x-3)(x-3)=0")).toMatch(/Multiply your factors back out/);
  });

  it("notices a wrong expansion", () => {
    expect(said("(x+2)(x+3)=0", "x^2+6x+5=0")).toBe(
      "Not quite: that changes the answer. On the left side, multiplying out the brackets gives [x^2+5x+6], not [x^2+6x+5]. Multiply every term in one bracket by every term in the other. Try again, or ask for a hint.",
    );
  });

  it("notices a term moved without its sign changing, or only on one side", () => {
    expect(said("x^2+5x+6=0", "x^2+5x=6")).toMatch(
      /On the left you subtracted \[6\], but on the right you added \[6\]/,
    );
    expect(said("x^2+5x+6=0", "x^2+5x=-6+1")).toMatch(/^Not quite/);
    expect(said("2x^2+10x+12=0", "x^2+5x+12=0")).toMatch(/^Not quite/);
  });

  it("notices a wrong split into branches, and a wrong sign", () => {
    expect(said("(x+2)(x+3)=0", "x=2\\text{ or }x=3")).toMatch(/^Not quite/);
    expect(said("(x+2)(x+3)=0", "x=-2")).toMatch(/loses an answer/);
    expect(said("x^2+5x+6=0", "x^2+5x+6>0")).toMatch(/The sign changed/);
  });
});

describe("quadratics: when it's solved", () => {
  it.each([
    ["x=-2\\text{ or }x=-3", "answer"],
    ["x=\\pm3", "answer"],
    ["x=\\pm\\sqrt{5}", "answer"],
    ["x=1\\pm\\sqrt{2}", "answer"],
    ["x=\\frac{-1\\pm\\sqrt{5}}{2}", "answer"],
    ["x=0\\text{ or }x=4", "answer"],
    ["x=-2,\\ x=-3", "answer"],
    ["x=3\\text{ or }x=4-1", "notWorkedOut"],
    ["x^2=-4", "none"],
    ["(x+1)^2=-1", "none"],
  ])("%s is %s", (latex, kind) => {
    expect(solvedState(latex, "x")?.kind).toBe(kind);
  });

  it("isn't solved while there's more to do", () => {
    expect(solvedState("x^2=9", "x")).toBeNull();
    expect(solvedState("x^2+5x+6=0", "x")).toBeNull();
    expect(solvedState("(x+2)(x+3)=0", "x")).toBeNull();
    expect(solvedState("x+2=0\\text{ or }x+3=0", "x")).toBeNull();
    expect(solvedState("x=\\frac{2+\\sqrt{8}}{2}", "x")?.kind).not.toBe("answer");
  });

  it("says there is no real solution", () => {
    const state = solvedState("x^2=-4", "x")!;
    expect(plain(solvedMessage(state, "x", "x^2+4=0"))).toBe(
      "That's never true, so no number works: the equation has no solution.",
    );
    expect(check("x^2+4=0", "x^2=-4").kind).toBe("same");
    expect(check("x^2=-4", "x=2").kind).toBe("different");
  });
});

describe("quadratics: on the board and read aloud", () => {
  it("lines up a solution that ends in branches", () => {
    expect(
      workedLatex("x^2+5x+6=0", {
        variable: "x",
        steps: [{ latex: "(x+2)(x+3)=0" }, { latex: "x+2=0\\text{ or }x+3=0" }, { latex: "x=-2\\text{ or }x=-3" }],
      }),
    ).toBe(
      "\\begin{aligned}x^2+5x+6&=0\\\\(x+2)(x+3)&=0\\\\x+2&=0\\text{ or }x+3=0\\\\x&=-2\\text{ or }x=-3\\end{aligned}",
    );
  });

  it("names each move in the notes and the read-aloud", () => {
    expect(stepNote("x^2+5x+6=0", "(x+2)(x+3)=0", "x")).toMatchObject({ text: "factor" });
    expect(stepNote("(x+2)(x+3)=0", "x^2+5x+6=0", "x")).toMatchObject({ text: "expand the brackets" });
    expect(stepNote("x^2=9", "x=\\pm3", "x").text).toBe("take the square root of both sides, keeping ±");
    expect(stepNote("(x+2)(x+3)=0", "x+2=0\\text{ or }x+3=0", "x").text).toBe("set each factor equal to 0");
    expect(stepNote("x^2+5x+6=0", "x^2+5x=-6", "x").text).toBe("subtract 6 from both sides");
    expect(stepNote("x^2=9", "x=3", "x").text).toBe("not the same answer");
  });

  it("reads a whole quadratic solution aloud", () => {
    const said = workedSpeech("x^2+5x+6=0", {
      variable: "x",
      steps: [{ latex: "(x+2)(x+3)=0" }, { latex: "x=-2\\text{ or }x=-3" }],
    });
    expect(said).toMatch(/Solving for x in 2 steps\./);
    expect(said).toMatch(/Step 1: .*factored|Step 1: .*factor/);
    expect(said).toMatch(/Step 2: .* or .*set each factor equal to 0 and solve each one/);
    expect(said).toMatch(/Solved: .* or /);
  });
});
