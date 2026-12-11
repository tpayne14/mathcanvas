import { describe, expect, it } from "vitest";
import {
  cannotSolve,
  checkStep,
  describeSolving,
  hintFor,
  movePhrase,
  phraseText,
  solvedMessage,
  solvedState,
  solvingVariables,
  workedLatex,
} from "./solving";
import { speakLatex } from "./speech";
import { SYSTEM_VARIABLE, replaceLetter, substituteStepFor } from "./systems";
import { isSystemLatex, joinRows, rowsOf, systemRows } from "./systemRows";

const V = SYSTEM_VARIABLE;
const sys = (a: string, b: string) => joinRows([a, b]);
const START = sys("y=2x+1", "x+y=7");

describe("writing a system", () => {
  it("reads rows from braces, aligned, and an 'and'", () => {
    expect(systemRows(START)).toEqual(["y=2x+1", "x+y=7"]);
    expect(systemRows("\\begin{aligned}y&=2x+1\\\\x+y&=7\\end{aligned}")).toEqual(["y=2x+1", "x+y=7"]);
    expect(systemRows("y=2x+1\\land x+y=7")).toEqual(["y=2x+1", "x+y=7"]);
    expect(systemRows("x+y=7")).toBeNull();
    expect(rowsOf("x+y=7")).toEqual(["x+y=7"]);
    expect(isSystemLatex(START)).toBe(true);
    expect(isSystemLatex("2x=4")).toBe(false);
  });
  it("is solved for the pair of letters", () => {
    expect(solvingVariables(START)).toEqual([V]);
    expect(cannotSolve(START)).toBeNull();
    expect(cannotSolve("\\begin{cases}x+y=7\\\\\\end{cases}")).not.toBeNull();
    expect(cannotSolve(sys("x^2+y=7", "x=1"))).not.toBeNull();
    expect(cannotSolve(sys("x+z=7", "x=1"))).toContain("x and y");
  });
  it("is read aloud as first and second equation", () => {
    const said = speakLatex(START);
    expect(said).toContain("system of 2 equations");
    expect(said).toContain("First equation: y equals 2 x plus 1");
    expect(said).toContain("Second equation: x plus y equals 7");
  });
});

describe("each move is checked by its solution set", () => {
  const same = (a: string, b: string) => checkStep(a, b, V);
  it("substitutes into the other equation", () => {
    const r = same(START, sys("y=2x+1", "x+(2x+1)=7"));
    expect(r.kind).toBe("same");
    if (r.kind === "same") {
      expect(r.move).toMatchObject({ kind: "system", how: "substitute", variable: "y", row: "second" });
      expect(phraseText(movePhrase(r.move!, "did"))).toContain("substituted");
    }
  });
  it("solves one equation for a letter", () => {
    const r = same(START, sys("y=2x+1", "y=-x+7"));
    expect(r.kind).toBe("same");
    if (r.kind === "same") expect(r.move).toMatchObject({ how: "solveFor", variable: "y", row: "second" });
  });
  it("solves the one-letter equation", () => {
    const a = sys("y=2x+1", "x+(2x+1)=7");
    expect(same(a, sys("y=2x+1", "3x+1=7")).kind).toBe("same");
    expect(same(sys("y=2x+1", "3x+1=7"), sys("y=2x+1", "x=2")).kind).toBe("same");
  });
  it("substitutes back and finishes", () => {
    const r = same(sys("y=2x+1", "x=2"), sys("y=2(2)+1", "x=2"));
    expect(r.kind).toBe("same");
    if (r.kind === "same") expect(r.move).toMatchObject({ how: "substitute", variable: "x", value: "2", row: "first" });
    expect(same(sys("y=2(2)+1", "x=2"), sys("y=5", "x=2")).kind).toBe("same");
    expect(same(sys("y=5", "x=2"), sys("x=2", "y=5")).kind).toBe("same");
  });
  it("accepts a line with one equation dropped only when the answer is the same", () => {
    expect(same(sys("x+y=3", "2x+2y=6"), "x+y=3").kind).toBe("same");
    expect(same(START, "x+y=7").kind).toBe("different");
  });
});

describe("wrong lines", () => {
  it("names a wrong substitution and keeps the line", () => {
    const r = checkStep(sys("y=x-1", "2y+x=7"), sys("y=x-1", "2x-1+x=7"), V);
    expect(r.kind).toBe("different");
    expect(phraseText(r.message)).toContain("brackets");
    expect(phraseText(r.message)).toContain("put");
  });
  it("catches a wrong number", () => {
    expect(checkStep(sys("y=2x+1", "3x+1=7"), sys("y=2x+1", "x=3"), V).kind).toBe("different");
  });
  it("catches a lost equation", () => {
    expect(phraseText(checkStep(START, "y=2x+1", V).message)).toContain("both");
  });
  it("calls the same line unchanged and unreadable ones unreadable", () => {
    expect(checkStep(START, START, V).kind).toBe("unchanged");
    expect(checkStep(START, "\\begin{cases}y=2x+1\\\\x+y\\end{cases}", V).kind).toBe("unreadable");
    expect(checkStep(START, sys("y=2x+1", "x^2+y=7"), V).kind).toBe("unchecked");
  });
});

describe("solved states", () => {
  it("knows x and y", () => {
    expect(solvedState(sys("x=2", "y=5"), V)).toMatchObject({
      kind: "answer",
      latex: "x=2,\\ y=5",
      point: { x: 2, y: 5 },
    });
    expect(solvedState(sys("y=5", "x=2"), V)?.kind).toBe("answer");
    expect(solvedState(sys("y=2(2)+1", "x=2"), V)?.kind).toBe("notWorkedOut");
    expect(solvedState(START, V)).toBeNull();
  });
  it("checks the answer in both starting equations", () => {
    const state = solvedState(sys("y=5", "x=2"), V)!;
    const said = phraseText(solvedMessage(state, V, START));
    expect(said).toContain("Solved");
    expect(said).toContain("first equation");
    expect(said).toContain("second equation");
    expect(said).not.toContain("don't match");
  });
  it("knows parallel lines have no solution", () => {
    expect(solvedState(sys("y=2x+1", "1=3"), V)?.kind).toBe("none");
    expect(solvedState(sys("y=2x+1", "2x+1=2x+3"), V)?.kind).toBe("none");
    const r = checkStep(sys("y=2x+1", "y=2x+3"), sys("y=2x+1", "2x+1=2x+3"), V);
    expect(r.kind).toBe("same");
    expect(checkStep(sys("y=2x+1", "2x+1=2x+3"), sys("y=2x+1", "1=3"), V).kind).toBe("same");
  });
  it("knows the same line has infinitely many", () => {
    expect(solvedState(sys("y=2x+1", "0=0"), V)?.kind).toBe("all");
    expect(checkStep(sys("y=2x+1", "2y=4x+2"), sys("y=2x+1", "2(2x+1)=4x+2"), V).kind).toBe("same");
    expect(checkStep(sys("y=2x+1", "2(2x+1)=4x+2"), sys("y=2x+1", "0=0"), V).kind).toBe("same");
  });
});

describe("hints and substitute", () => {
  const next = (latex: string) => {
    const h = hintFor(latex, V);
    return h.kind === "hint" ? h.next : null;
  };
  it("walks y=2x+1, x+y=7 to the answer", () => {
    let line = START;
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const state = solvedState(line, V);
      if (state?.kind === "answer") break;
      const n = hintFor(line, V);
      const to = n.kind === "hint" ? n.next : n.kind === "done" ? n.next : null;
      expect(to, line).not.toBeNull();
      expect(checkStep(line, to!, V).kind, `${line} -> ${to}`).toBe("same");
      line = to!;
      seen.push(line);
    }
    expect(solvedState(line, V)).toMatchObject({ kind: "answer", latex: "x=2,\\ y=5" });
    expect(seen[0]).toBe(sys("y=2x+1", "x+(2x+1)=7"));
  });
  it("solves for a letter first when none is alone", () => {
    const to = next(sys("x+y=7", "x-y=1"));
    expect(to).not.toBeNull();
    expect(checkStep(sys("x+y=7", "x-y=1"), to!, V).kind).toBe("same");
  });
  it("hints the same line and the parallel lines", () => {
    expect(hintFor(sys("y=2x+1", "0=0"), V).kind).toBe("done");
    expect(hintFor(sys("y=2x+1", "1=3"), V).kind).toBe("done");
  });
  it("substitute writes the next line, and says no for one equation", () => {
    const r = substituteStepFor(START);
    expect(r.kind).toBe("next");
    if (r.kind === "next") expect(r.latex).toBe(sys("y=2x+1", "x+(2x+1)=7"));
    expect(substituteStepFor("2x=4").kind).toBe("error");
  });
  it("brackets a value only where it needs them", () => {
    expect(replaceLetter("x+y", "y", "2x+1")).toBe("x+(2x+1)");
    expect(replaceLetter("2x", "x", "5")).toBe("2(5)");
    expect(replaceLetter("y", "y", "5")).toBe("5");
    expect(replaceLetter("x^2", "x", "3")).toBe("(3)^2");
    expect(replaceLetter("\\max x", "x", "3")).toBe("\\max 3");
  });
});

describe("on the board and read aloud", () => {
  const solving = { variable: V, steps: [{ latex: sys("y=2x+1", "x+(2x+1)=7") }, { latex: "x=2" }] };
  it("draws each line, a system in a brace and lined up on the equals sign", () => {
    const board = workedLatex(START, solving);
    expect(board).toContain("\\left\\{\\begin{aligned}y&=2x+1\\\\x+y&=7\\end{aligned}\\right.");
    expect(board).toContain("&x=2");
  });
  it("is described with first and second equation", () => {
    const text = describeSolving(START, solving);
    expect(text).toContain("Solving the system in 2 steps");
    expect(text).toContain("Second equation");
  });
  it("says the no-solution and same-line endings", () => {
    expect(describeSolving(START, { variable: V, steps: [{ latex: sys("y=2x+1", "1=3") }] })).toContain("parallel");
    expect(describeSolving(START, { variable: V, steps: [{ latex: sys("y=2x+1", "0=0") }] })).toContain("infinitely");
  });
});

describe("one equation still works as before", () => {
  it("is not read as a system", () => {
    expect(checkStep("2x+3=7", "2x=4", "x").kind).toBe("same");
    expect(solvedState("x=2", "x")?.kind).toBe("answer");
  });
});
