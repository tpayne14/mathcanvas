/**
 * What each key of the scientific calculator does (roadmap 2.15, Track F step F3). Pure functions of plain data:
 * `pressKey` gives the patch to save and a sentence to say; the details panel, the text field's Enter and voice all
 * go through them, so every way of working does the same thing.
 */
import { calculate, CALCULATOR_MAX_INPUT, formatResult } from "../math/calculate";
import { CALCULATOR_MAX_LINES, lastAnswer, speakLine } from "./calculator";
import type { Calculator } from "./types";

export type KeyAction = "equals" | "back" | "clearEntry" | "clearAll" | "sign" | "angle";
export interface CalculatorKey {
  readonly id: string;
  /** What is on the key. */
  readonly label: string;
  /** What it is called aloud and to a screen reader. */
  readonly name: string;
  /** What it types, if it types something. */
  readonly insert?: string;
  readonly action?: KeyAction;
}

const digit = (d: string): CalculatorKey => ({ id: d, label: d, name: d, insert: d });
const op = (label: string, name: string): CalculatorKey => ({ id: label, label, name, insert: label });
const fn = (word: string, name = word): CalculatorKey => ({
  id: word,
  label: word,
  name: `${name}`,
  insert: `${word}(`,
});

/** The keys in groups, each group a row of the panel, in the order a switch user scans them. */
export const CALCULATOR_KEY_GROUPS: readonly { readonly name: string; readonly keys: readonly CalculatorKey[] }[] = [
  {
    name: "Numbers",
    keys: [
      ..."789456123".split("").map(digit),
      digit("0"),
      op(".", "point"),
      { id: "ans", label: "Ans", name: "last answer", insert: "Ans" },
    ],
  },
  {
    name: "Operations",
    keys: [
      op("+", "plus"),
      op("−", "minus"),
      op("×", "times"),
      op("÷", "divided by"),
      op("^", "to the power of"),
      op("(", "open parenthesis"),
      op(")", "close parenthesis"),
      op("!", "factorial"),
      op("%", "percent"),
      { id: "pi", label: "π", name: "pi", insert: "π" },
      { id: "e", label: "e", name: "e", insert: "e" },
      { id: "sqrt", label: "√", name: "square root", insert: "√(" },
    ],
  },
  {
    name: "Functions",
    keys: [
      fn("sin", "sine"),
      fn("cos", "cosine"),
      fn("tan", "tangent"),
      fn("asin", "arcsine"),
      fn("acos", "arccosine"),
      fn("atan", "arctangent"),
      fn("ln", "natural log"),
      fn("log", "log base 10"),
      fn("abs", "absolute value"),
    ],
  },
  {
    name: "Edit",
    keys: [
      { id: "equals", label: "=", name: "equals", action: "equals" },
      { id: "back", label: "⌫", name: "backspace", action: "back" },
      { id: "ce", label: "CE", name: "clear this line", action: "clearEntry" },
      { id: "ac", label: "AC", name: "clear everything", action: "clearAll" },
      { id: "sign", label: "±", name: "change sign", action: "sign" },
      { id: "angle", label: "DEG/RAD", name: "switch degrees and radians", action: "angle" },
    ],
  },
];

export const CALCULATOR_KEYS: readonly CalculatorKey[] = CALCULATOR_KEY_GROUPS.flatMap((g) => g.keys);

export interface KeyResult {
  /** What to save on the calculator (nothing if nothing changed). */
  readonly patch: Partial<Pick<Calculator, "input" | "lines" | "angle">>;
  /** What to say. */
  readonly message: string;
  /** False for a refusal (a mistake in the sum, a full line). */
  readonly ok: boolean;
}

const BINARY = new Set(["+", "−", "×", "÷", "^"]);
const LAST_TOKEN = /(?:asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|ln\(|log\(|abs\(|√\(|Ans|.)$/u;

/** Works out a line and adds it to the history; unmatched opening parentheses are closed first, as on a calculator. */
export function calculateLine(calc: Calculator, text: string): KeyResult {
  const typed = text.trim();
  if (!typed) return { patch: {}, message: "Type something to calculate", ok: false };
  const open = [...typed].filter((c) => c === "(").length - [...typed].filter((c) => c === ")").length;
  const expr = open > 0 ? typed + ")".repeat(open) : typed;
  const r = calculate(expr, { angle: calc.angle, ans: lastAnswer(calc) });
  if (!r.ok) return { patch: {}, message: r.error, ok: false };
  const line = { expr, result: formatResult(r.value) };
  return {
    patch: { lines: [...calc.lines, line].slice(-CALCULATOR_MAX_LINES), input: "" },
    message: speakLine(line),
    ok: true,
  };
}

/** Presses one key. */
export function pressKey(calc: Calculator, key: CalculatorKey): KeyResult {
  if (key.insert !== undefined) {
    // Starting a line with an operation carries on from the last answer: "+ 5" is "Ans + 5".
    const text = calc.input === "" && calc.lines.length > 0 && BINARY.has(key.insert) ? `Ans${key.insert}` : key.insert;
    if (calc.input.length + text.length > CALCULATOR_MAX_INPUT)
      return { patch: {}, message: "That line is full", ok: false };
    return { patch: { input: calc.input + text }, message: key.name, ok: true };
  }
  switch (key.action) {
    case "equals":
      return calculateLine(calc, calc.input);
    case "back":
      return calc.input === ""
        ? { patch: {}, message: "Nothing to take back", ok: false }
        : { patch: { input: calc.input.replace(LAST_TOKEN, "") }, message: "Took back the last key", ok: true };
    case "clearEntry":
      return { patch: { input: "" }, message: "Cleared this line", ok: true };
    case "clearAll":
      return { patch: { input: "", lines: [] }, message: "Cleared the calculator", ok: true };
    case "sign":
      return {
        patch: {
          input: calc.input.startsWith("−") ? calc.input.slice(1) : `−${calc.input}`.slice(0, CALCULATOR_MAX_INPUT),
        },
        message: calc.input.startsWith("−") ? "Positive" : "Negative",
        ok: true,
      };
    case "angle": {
      const angle = calc.angle === "degrees" ? "radians" : "degrees";
      return { patch: { angle }, message: `Now in ${angle}`, ok: true };
    }
    default:
      return { patch: {}, message: "", ok: false };
  }
}
