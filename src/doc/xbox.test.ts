import { describe, expect, it } from "vitest";
import { applyCommand, CommandError } from "./commands";
import { describe as describeObject } from "./describe";
import { createXBox } from "./factories";
import type { DocObject, WorkspaceDocument } from "./types";
import { DocumentFormatError, validateObject } from "./validate";
import {
  describeXbox,
  quadraticLatex,
  quadraticSpoken,
  xboxBoxes,
  xboxChecks,
  xboxDone,
  xboxFactored,
  xboxFactors,
  xboxFromQuadratic,
  xboxHint,
  xboxSize,
} from "./xbox";
import { fromYDoc, toYDoc } from "./ydoc";

/** The guided X-box (roadmap 2.10, Track B step B3). */

const make = (a: number, b: number, c: number, entries = {}) =>
  createXBox({ id: "x", position: { x: 0, y: 0 }, a, b, c, entries });
const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
  schemaVersion: 1,
  objects: Object.fromEntries(objects.map((o) => [o.id, o])),
  order: objects.map((o) => o.id),
});

describe("reading a quadratic for the X-box", () => {
  it("takes an expression or an equation, moving everything to the left", () => {
    expect(xboxFromQuadratic("x^2+5x+6")).toEqual({ a: 1, b: 5, c: 6 });
    expect(xboxFromQuadratic("x^2+5x+6=0")).toEqual({ a: 1, b: 5, c: 6 });
    expect(xboxFromQuadratic("2x^2+3x=x-4")).toEqual({ a: 2, b: 2, c: 4 });
    expect(xboxFromQuadratic("(x+2)(x+3)=0")).toEqual({ a: 1, b: 5, c: 6 });
    expect(xboxFromQuadratic("x^2=9")).toEqual({ a: 1, b: 0, c: -9 });
  });

  it("says why it can't", () => {
    for (const bad of ["2x+3=7", "x^3=8", "y^2+1=0", "x^2+x/2=1", "", "x^2=x^2+1"])
      expect(xboxFromQuadratic(bad), bad).toHaveProperty("error");
  });

  it("writes the quadratic as LaTeX and as words", () => {
    expect(quadraticLatex({ a: 1, b: 5, c: 6 })).toBe("x^2+5x+6");
    expect(quadraticLatex({ a: -2, b: -1, c: 0 })).toBe("-2x^2-x");
    expect(quadraticSpoken({ a: 1, b: 5, c: 6 })).toBe("x squared plus 5 x plus 6");
    expect(quadraticSpoken({ a: -1, b: -3, c: 4 })).toBe("negative x squared minus 3 x plus 4");
  });
});

describe("the two numbers", () => {
  it("are found when they exist, and not when they don't", () => {
    expect(xboxFactors({ a: 1, b: 5, c: 6 })).toEqual([2, 3]);
    expect(xboxFactors({ a: 1, b: -1, c: -12 })).toEqual([-4, 3]);
    expect(xboxFactors({ a: 6, b: 5, c: -4 })).toEqual([-3, 8]);
    expect(xboxFactors({ a: 1, b: 5, c: 0 })).toEqual([0, 5]);
    expect(xboxFactors({ a: 1, b: 1, c: 1 })).toBeNull();
    expect(xboxFactors({ a: 1, b: 0, c: 4 })).toBeNull();
  });
});

describe("checking each box", () => {
  const q = { a: 1, b: 5, c: 6 };
  it("marks an empty box, a right one and a wrong one, each in words", () => {
    const empty = xboxChecks({ ...q, entries: {} });
    expect(Object.values(empty).every((c) => c.state === "empty")).toBe(true);
    const c = xboxChecks({ ...q, entries: { top: 6, bottom: 4 } });
    expect(c.top).toEqual({ state: "right", note: "Right" });
    expect(c.bottom.state).toBe("wrong");
    expect(c.bottom.note).toContain("number in front of x");
  });

  it("checks the product against a × c, with a negative leading number too", () => {
    expect(xboxChecks({ a: -2, b: 1, c: 3, entries: { top: -6 } }).top.state).toBe("right");
    expect(xboxChecks({ a: -2, b: 1, c: 3, entries: { top: 6 } }).top.state).toBe("wrong");
  });

  it("accepts one good number alone, rejects one that is not part of the pair, and checks a pair together", () => {
    expect(xboxChecks({ ...q, entries: { left: 2 } }).left.state).toBe("right");
    expect(xboxChecks({ ...q, entries: { left: 2 } }).left.note).toContain("one of the two numbers");
    expect(xboxChecks({ ...q, entries: { right: 4 } }).right.state).toBe("wrong");
    expect(xboxChecks({ ...q, entries: { left: 2, right: 3 } }).right.state).toBe("right");
    expect(xboxChecks({ ...q, entries: { left: 3, right: 2 } }).left.state).toBe("right");
    // Multiplies to the top but not the sum, adds to the bottom but not the product, neither.
    expect(xboxChecks({ ...q, entries: { left: 1, right: 6 } }).left.note).toContain("multiply to the top box but");
    expect(xboxChecks({ ...q, entries: { left: 4, right: 1 } }).left.note).toContain("add to the bottom box but");
    expect(xboxChecks({ ...q, entries: { left: 9, right: 9 } }).left.note).toContain("must multiply");
  });

  it("is done only when all four boxes are in and right", () => {
    expect(xboxDone({ ...q, entries: { top: 6, bottom: 5, left: 2 } })).toBe(false);
    expect(xboxDone({ ...q, entries: { top: 6, bottom: 5, left: 2, right: 3 } })).toBe(true);
    expect(xboxDone({ ...q, entries: { top: 6, bottom: 5, left: 2, right: 4 } })).toBe(false);
  });
});

describe("hints", () => {
  const q = { a: 1, b: 5, c: 6 };
  it("go in turn: the top, the bottom, then the pairs, then what to do with the answer", () => {
    expect(xboxHint({ ...q, entries: {} })).toContain(
      "Multiply the number in front of x² (1) by the number on its own (6)",
    );
    expect(xboxHint({ ...q, entries: { top: 6 } })).toContain("Write the number in front of x (5) in the bottom box");
    const pairs = xboxHint({ ...q, entries: { top: 6, bottom: 5 } });
    expect(pairs).toContain("multiply to 6 and add to 5");
    expect(pairs).toContain("2 and 3");
    expect(pairs).not.toContain("equals");
    expect(xboxHint({ ...q, entries: { top: 6, bottom: 5, left: 3 } })).toBe(
      "3 is one of them. What number added to 3 makes 5?",
    );
    expect(xboxHint({ ...q, entries: { top: 6, bottom: 5, left: 2, right: 3 } })).toContain(
      "Done: x squared plus 5 x plus 6 equals (x+2)(x+3)",
    );
  });

  it("says when the quadratic does not factor with whole numbers, and points to the solver's other methods", () => {
    expect(xboxHint({ a: 1, b: 1, c: 1, entries: { top: 1, bottom: 1 } })).toContain("quadratic formula");
  });

  it("does not hand over the answer before the boxes: the first hints leave the pair out", () => {
    expect(xboxHint({ ...q, entries: {} })).not.toMatch(/\b2\b.*\b3\b/);
  });
});

describe("the factored form, confirmed by the solver", () => {
  const done = (a: number, b: number, c: number) => {
    const pair = xboxFactors({ a, b, c })!;
    return { a, b, c, entries: { top: a * c, bottom: b, left: pair[0], right: pair[1] } };
  };
  it.each([
    [1, 5, 6],
    [1, -1, -12],
    [2, 7, 3],
    [6, 5, -4],
    [-1, 0, 9],
    [1, 5, 0],
    [3, -10, 8],
    [2, 4, 2],
  ])("%i x² + %i x + %i", (a, b, c) => {
    const factored = xboxFactored(done(a, b, c));
    expect(factored, `${a},${b},${c}`).not.toBeNull();
    expect(factored).toMatch(/^\(.*\)\(.*\)$/);
  });
  it("writes (x+2)(x+3) for x² + 5x + 6, and nothing until the boxes are right", () => {
    expect(xboxFactored(done(1, 5, 6))).toBe("(x+2)(x+3)");
    expect(xboxFactored({ a: 1, b: 5, c: 6, entries: { top: 6, bottom: 5, left: 2 } })).toBeNull();
    expect(xboxFactored({ a: 1, b: 5, c: 6, entries: { top: 6, bottom: 5, left: 1, right: 6 } })).toBeNull();
  });
});

describe("the X-box object", () => {
  it("is read aloud with each box and the link", () => {
    const box = make(1, 5, 6, { top: 6, bottom: 4, left: 2 });
    expect(describeXbox(box)).toBe(
      "X-box for x squared plus 5 x plus 6. Top box (the product): 6, right. Bottom box (the sum): 4, not yet. Left box (first number): 2, right. Right box (second number): empty",
    );
    expect(describeXbox(make(1, 5, 6, { top: 6, bottom: 5, left: 2, right: 3 }), "Equation 1")).toContain(
      "All four boxes are right. Linked to Equation 1",
    );
    expect(describeObject(box)).toContain("X-box for x squared");
  });

  it("is checked: whole numbers only, a nonzero x² number, and it survives Yjs", () => {
    const box = make(1, 5, 6, { top: 6 });
    expect(validateObject(JSON.parse(JSON.stringify(box)), "x")).toEqual(box);
    expect(() => validateObject({ ...box, a: 0 }, "x")).toThrow(DocumentFormatError);
    expect(() => validateObject({ ...box, b: 1.5 }, "x")).toThrow(DocumentFormatError);
    expect(() => validateObject({ ...box, entries: { top: "6" } }, "x")).toThrow(DocumentFormatError);
    expect(() => validateObject({ ...box, entries: { left: 1e6 } }, "x")).toThrow(DocumentFormatError);
    const linked = make(1, 5, 6);
    expect(fromYDoc(toYDoc(docOf(box, { ...linked, id: "y", equation: "e" })))).toEqual(
      docOf(box, { ...linked, id: "y", equation: "e" }),
    );
  });

  it("changes only through the checked update command, and undo restores it", () => {
    const box = make(1, 5, 6);
    const doc = docOf(box);
    const done = applyCommand(doc, { type: "update", id: "x", patch: { entries: { top: 6 } } });
    expect(done.changed).toBe(true);
    expect(applyCommand(done.doc, done.inverse).doc).toEqual(doc);
    expect(() =>
      applyCommand(doc, { type: "update", id: "x", patch: { size: { width: 1, height: 1 } } as never }),
    ).toThrow(CommandError);
  });

  it("lays its four boxes apart, inside its square", () => {
    const u = 56;
    const boxes = Object.values(xboxBoxes(u));
    const { width, height } = xboxSize(u);
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      expect(b.y + b.height).toBeLessThanOrEqual(height);
    }
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(
          true,
        );
  });
});
