import { describe, expect, it } from "vitest";
import { stepHistory } from "./calculator";
import { CALCULATOR_KEYS, calculateLine, pressKey, type CalculatorKey } from "./calculatorKeys";
import { createCalculator } from "./factories";
import type { Calculator } from "./types";
import { wordsToExpression } from "../math/calculateWords";

const key = (id: string): CalculatorKey => CALCULATOR_KEYS.find((k) => k.id === id)!;
const calc = (extra = {}): Calculator => createCalculator({ id: "c", position: { x: 0, y: 0 }, ...extra });
/** Presses keys in turn, saving each patch as the app does. */
function press(start: Calculator, ...ids: string[]) {
  let c = start;
  let last = { message: "", ok: true };
  for (const id of ids) {
    const r = pressKey(c, key(id));
    c = { ...c, ...r.patch };
    last = r;
  }
  return { c, last };
}

describe("the calculator's keys", () => {
  it("types a sum, works it out and keeps the line", () => {
    const { c, last } = press(calc(), "3", "×", "4", "equals");
    expect(c.lines).toEqual([{ expr: "3×4", result: "12" }]);
    expect(c.input).toBe("");
    expect(last.message).toBe("3 times 4 equals 12");
  });

  it("closes open parentheses, so sin( 30 works", () => {
    const { c } = press(calc(), "sin", "3", "0", "equals");
    expect(c.lines[0]).toEqual({ expr: "sin(30)", result: "0.5" });
  });

  it("carries on from the last answer when a line starts with an operation", () => {
    const { c } = press(calc(), "2", "+", "3", "equals", "×", "4", "equals");
    expect(c.lines.map((l) => l.result)).toEqual(["5", "20"]);
    expect(c.lines[1]!.expr).toBe("Ans×4");
  });

  it("says what is wrong and leaves the line to fix", () => {
    const { c, last } = press(calc(), "1", "÷", "0", "equals");
    expect(last).toMatchObject({ ok: false, message: "Can't divide by zero" });
    expect(c.input).toBe("1÷0");
    expect(c.lines).toEqual([]);
  });

  it("takes back a whole function or Ans, and clears a line or everything", () => {
    expect(press(calc(), "1", "sin", "back").c.input).toBe("1");
    expect(press(calc(), "ans", "back").c.input).toBe("");
    expect(press(calc(), "1", "2", "ce").c.input).toBe("");
    const done = press(calc(), "1", "equals").c;
    expect(press(done, "ac").c.lines).toEqual([]);
    expect(pressKey(calc(), key("back")).ok).toBe(false);
  });

  it("changes sign and switches degrees and radians", () => {
    expect(press(calc(), "5", "sign").c.input).toBe("−5");
    expect(press(calc(), "5", "sign", "sign").c.input).toBe("5");
    const { c, last } = press(calc(), "angle");
    expect(c.angle).toBe("radians");
    expect(last.message).toBe("Now in radians");
    expect(press(c, "sin", "pi", "÷", "2", "equals").c.lines[0]!.result).toBe("1");
  });

  it("keeps at most 30 lines and refuses a line that is too long", () => {
    let c = calc();
    for (let i = 0; i < 35; i++) c = { ...c, ...calculateLine({ ...c, input: String(i) }, String(i)).patch };
    expect(c.lines).toHaveLength(30);
    expect(c.lines[29]!.expr).toBe("34");
    const full = calc({ input: "1".repeat(200) });
    expect(pressKey(full, key("1"))).toMatchObject({ ok: false, message: "That line is full" });
    expect(calculateLine(calc(), "  ")).toMatchObject({ ok: false });
  });

  it("every key has a name for a screen reader, and ids are unique", () => {
    expect(new Set(CALCULATOR_KEYS.map((k) => k.id)).size).toBe(CALCULATOR_KEYS.length);
    for (const k of CALCULATOR_KEYS) expect(k.name.length).toBeGreaterThan(0);
  });
});

describe("a sum said aloud", () => {
  it.each([
    ["3 times 4", "3 × 4"],
    ["the sine of 30 degrees", "sin(30)"],
    ["square root of 9", "√(9)"],
    ["5 factorial", "5 !"],
    ["2 to the power of 8", "2 ^ 8"],
    ["ten divided by four", "10 ÷ 4"],
    ["3 point 5 plus 2", "3.5 + 2"],
    ["pi times 2 squared", "π × 2 ^2"],
    ["the sine of pi over 2", "sin(π ÷ 2)"],
    ["sine of 30 plus 2", "sin(30) + 2"],
    ["twenty percent of 50", "20 % × 50"],
  ])("%s", (said, expr) => {
    expect(wordsToExpression(said).expr).toBe(expr);
  });
  it("says which angle was named", () => {
    expect(wordsToExpression("sine of pi over 2 in radians").angle).toBe("radians");
    expect(wordsToExpression("cosine of 60 degrees").angle).toBe("degrees");
    expect(wordsToExpression("3 plus 4").angle).toBeUndefined();
  });
});

describe("going back through earlier sums (T45)", () => {
  it("up goes to older entries and stops at the oldest; down goes newer, and past the newest comes back to a blank field", () => {
    expect(stepHistory(3, null, "up")).toBe(2);
    expect(stepHistory(3, 2, "up")).toBe(1);
    expect(stepHistory(3, 1, "up")).toBe(0);
    expect(stepHistory(3, 0, "up")).toBe(0);
    expect(stepHistory(3, 0, "down")).toBe(1);
    expect(stepHistory(3, 2, "down")).toBeNull();
    expect(stepHistory(3, null, "down")).toBeNull();
  });
  it("with no history there is nothing to go to", () => {
    expect(stepHistory(0, null, "up")).toBeNull();
    expect(stepHistory(0, null, "down")).toBeNull();
  });
});
