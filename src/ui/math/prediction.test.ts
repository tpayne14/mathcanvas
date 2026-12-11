import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, useSettings } from "../../settings/settings";
import { SOLVE_STEP_EVENT } from "../../voice/solvingCommands";
import { chooseSuggestion, enclosingBracket, openBrackets, predict, suggestionName } from "./prediction";

const names = (before: string, rest: Partial<Parameters<typeof predict>[0]> = {}) =>
  predict({ before, ...rest }).map((s) => s.key.name);

describe("open brackets", () => {
  it("counts the ones still open, innermost last", () => {
    expect(openBrackets("(2+3")).toEqual(["("]);
    expect(openBrackets(String.raw`\left(2+\left[3`)).toEqual(["(", "["]);
    expect(openBrackets(String.raw`\left(2+3\right)`)).toEqual([]);
    expect(openBrackets("2+3")).toEqual([]);
  });
});

describe("the bracket the caret is in", () => {
  it("finds it from the whole content of the branch, as MathLive writes the math before the caret", () => {
    // `\left(2+x|\right)`: before the caret MathLive says "2+x", with no bracket in it.
    expect(enclosingBracket(String.raw`\left(2+x\right)`, "2+x", "")).toBe("(");
    expect(enclosingBracket(String.raw`3\cdot\left(2+x\right)`, "2+", "x")).toBe("(");
    expect(enclosingBracket(String.raw`\left(2+\left[3\right]\right)`, "3", "")).toBe("[");
  });

  it("is nothing at the top level, or inside a fraction", () => {
    expect(enclosingBracket("2+x", "2+x", "")).toBeUndefined();
    expect(enclosingBracket("", "", "")).toBeUndefined();
    expect(enclosingBracket(String.raw`\frac{1}{2}`, "2", "")).toBeUndefined();
  });

  it("makes the close suggestion first", () => {
    expect(predict({ before: "2+x", enclosing: "(" })[0]!.key.name).toBe("Close bracket");
  });
});

describe("what is suggested", () => {
  it("offers to close an open bracket first", () => {
    expect(names("(2x+1")[0]).toBe("Close bracket");
    expect(names(String.raw`\left(2x+\left[1`).slice(0, 1)).toEqual(["Close square bracket"]);
    expect(names("(2x+1)")).not.toContain("Close bracket");
  });

  it("starts with the usual openers in an empty box", () => {
    expect(names("")).toEqual(["x", "Minus", "Fraction", "Parentheses"]);
  });

  it("after a number offers the letter, then =, then an operator", () => {
    expect(names("2")).toEqual(["x", "Equals", "Plus", "Minus", "Times"]);
    expect(names("2", { variable: "y" })[0]).toBe("y");
    expect(names("2x")).toEqual(["Exponent", "Equals", "Plus", "Minus", "Times"]);
    expect(names("2x+3")[0]).toBe("x");
    expect(names("2+3")).toContain("Equals");
    expect(names("2+3=5")).not.toContain("Equals");
  });

  it("offers = once after something complete, and not again after it", () => {
    expect(names("x")).toContain("Equals");
    expect(names("2x=")).not.toContain("Equals");
    expect(names("2x=4")).not.toContain("Equals");
  });

  it("after an operator or = offers something to go on with", () => {
    expect(names("2x+")).toEqual(["x", "Parentheses", "Fraction", "Square root"]);
    expect(names("2x=")).toEqual(["x", "Minus", "Fraction", "Parentheses"]);
    expect(names(String.raw`2x\le`)[0]).toBe("x");
    expect(names(String.raw`2\times`)[0]).toBe("x");
  });

  it("after a closed bracket offers an operator", () => {
    expect(names(String.raw`\left(x+1\right)`)).toEqual(["Equals", "Plus", "Minus", "Times", "Exponent"]);
  });

  it("while solving never offers =, and puts the solver's next step after a bracket", () => {
    expect(names("2x", { solving: true })).not.toContain("Equals");
    const list = names("(2x", { solving: true, nextStep: "Subtract 3 from both sides." });
    expect(list.slice(0, 2)).toEqual(["Close bracket", "Next step: Subtract 3 from both sides."]);
    expect(names("", { nextStep: "Subtract 3" })).not.toContain("Next step: Subtract 3");
  });

  it("is never more than five, and never the same one twice", () => {
    for (const before of ["", "2", "x", "(2x+", "2x=(3", String.raw`\frac{1}{`]) {
      const list = names(before, { solving: true, nextStep: "Divide" });
      expect(list.length).toBeLessThanOrEqual(5);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it("names each in words, with its number", () => {
    const [first] = predict({ before: "(2" });
    expect(suggestionName(1, first!)).toBe("Suggestion 1: Close the bracket");
    const step = predict({ before: "", solving: true, nextStep: "Divide both sides by 2." })[0]!;
    expect(suggestionName(2, step)).toBe("Suggestion 2: Next step: divide both sides by 2");
  });

  it("inserts through the keys' own path", () => {
    expect(predict({ before: "(2" })[0]!.key.action).toEqual({ command: "moveAfterParent" });
    expect(predict({ before: "", solving: true, nextStep: "x" })[0]!.key.action).toEqual({ step: "next" });
  });
});

describe("choosing one", () => {
  beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));

  function fakeField(before: string) {
    const commands: unknown[] = [];
    const events: Event[] = [];
    const el = document.createElement("div");
    document.body.append(el);
    Object.assign(el, {
      value: before,
      position: before.length,
      selection: { ranges: [] },
      getValue: (start: number) => (start === 0 ? before : ""),
      lastOffset: before.length,
      executeCommand: (c: unknown) => void commands.push(c),
      focus: vi.fn(),
    });
    el.addEventListener(SOLVE_STEP_EVENT, (e) => events.push(e));
    return { el: el as never, commands, events };
  }

  it("says suggestions are off when the setting is off", () => {
    const { el, commands } = fakeField("(2");
    const done = chooseSuggestion(1, el);
    expect(done.ok).toBe(false);
    expect(done.message).toMatch(/off/);
    expect(commands).toEqual([]);
  });

  it("inserts the chosen suggestion like a key press", () => {
    useSettings.setState({ mathSuggestions: true });
    const { el, commands } = fakeField("(2");
    expect(chooseSuggestion(1, el)).toEqual({ ok: true, message: "Chose Close the bracket" });
    expect(commands).toEqual(["moveAfterParent"]);
  });

  it("says when there is no such suggestion", () => {
    useSettings.setState({ mathSuggestions: true });
    const { el, commands } = fakeField("(2");
    const done = chooseSuggestion(6, el);
    expect(done.ok).toBe(false);
    expect(done.message).toMatch(/only 5 suggestions/);
    expect(commands).toEqual([]);
    expect(chooseSuggestion(1, null).ok).toBe(false);
  });
});
