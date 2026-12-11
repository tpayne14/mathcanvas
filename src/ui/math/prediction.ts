import type { MathfieldElement } from "mathlive";
import { useSettings } from "../../settings/settings";
import { MATH_KEYS, pressMathKey, type BigKey } from "./bigKeyboard";

/**
 * Math prediction (roadmap 2.7, Step M8): the few things worth offering above the big-key keyboard while a math box is
 * edited. Worked out by simple rules from the math before the caret, on this device: no model, nothing learned, stored
 * or sent. A suggestion is a key like any other (`BigKey`), so it goes in through the same path (`pressMathKey`), and
 * it can be pressed, scanned, dwelled on or chosen by voice ("choose two").
 */

export interface Suggestion {
  /** The key that is pressed. Its `name` is what is said and what a scan reads. */
  readonly key: BigKey;
  /** Why it is offered, for the tests and the spoken name. */
  readonly why: "bracket" | "step" | "symbol";
}

/** The most that are offered: a row a switch can scan quickly. */
export const MAX_SUGGESTIONS = 5;

export interface PredictContext {
  /** The math before the caret, as LaTeX. */
  readonly before: string;
  /** Solving step by step: the two sides are separate boxes, so "=" is never what comes next. */
  readonly solving?: boolean;
  /** The letter being solved for: offered after a number. */
  readonly variable?: string;
  /** The bracket the caret is inside, when the box knows it better than the text before the caret can say. */
  readonly enclosing?: "(" | "[";
  /** The solver's next step in words (a hint's move), when it has one to write in the boxes. */
  readonly nextStep?: string;
}

const key = (name: string): BigKey => MATH_KEYS.get(name)!;

/** `\left(` and `\right)` read as the brackets they are. */
const flat = (latex: string) => latex.replace(/\\left\s*([([])/g, "$1").replace(/\\right\s*([)\]])/g, "$1");

/** The brackets and parentheses opened and not closed yet, innermost last. */
export function openBrackets(latex: string): ("(" | "[")[] {
  const stack: ("(" | "[")[] = [];
  for (const ch of flat(latex)) {
    if (ch === "(" || ch === "[") stack.push(ch);
    else if (ch === ")" && stack.at(-1) === "(") stack.pop();
    else if (ch === "]" && stack.at(-1) === "[") stack.pop();
  }
  return stack;
}

type Place = "empty" | "open" | "operator" | "relation" | "number" | "letter" | "close";

/** Where the caret is: what the last thing typed was. */
function placeOf(before: string): Place {
  const t = flat(before).replace(/\s+$/, "");
  if (!t) return "empty";
  if (/(?:^|[^\\])[([{]$|\\sqrt\{$|\\frac\{[^}]*\}\{$|\^\{$|\\placeholder\{\}$/.test(t)) return "open";
  if (/(?:\\le|\\ge|\\leq|\\geq|\\ne|\\neq|[=<>])$/.test(t)) return "relation";
  if (/(?:[+\-*/]|\\times|\\cdot|\\div)$/.test(t)) return "operator";
  if (/[)\]}]$/.test(t)) return "close";
  if (/[0-9.]$/.test(t)) return "number";
  if (/[A-Za-z]$/.test(t)) return "letter";
  return "close";
}

const hasRelation = (before: string) => /[=<>]|\\(?:le|ge|ne)(?![A-Za-z])|\\(?:leq|geq|neq)(?![A-Za-z])/.test(before);

/** What to offer, in the order shown (the most likely first), at most `MAX_SUGGESTIONS`. */
export function predict(ctx: PredictContext): Suggestion[] {
  const { before, solving = false, variable = "x", nextStep, enclosing } = ctx;
  const out: Suggestion[] = [];
  const add = (k: BigKey, why: Suggestion["why"]) => {
    if (!out.some((s) => s.key.name === k.name)) out.push({ key: k, why });
  };

  const open = enclosing ?? openBrackets(before).at(-1);
  if (open) add(closer(open), "bracket");
  if (solving && nextStep) add(stepKey(nextStep), "step");

  const place = placeOf(before);
  // "=" comes after something complete, once.
  const equals = !solving && !hasRelation(before) ? [key("Equals")] : [];
  const names = (...n: string[]) => n.map(key);
  const symbols: BigKey[] = (() => {
    switch (place) {
      case "empty":
        return names("x", "Minus", "Fraction", "Parentheses");
      case "open":
        return names("x", "Minus", "Fraction", "Square root");
      case "operator":
        return names("x", "Parentheses", "Fraction", "Square root");
      case "relation":
        return names("x", "Minus", "Fraction", "Parentheses");
      case "number":
        return [key(/^[a-z]$/.test(variable) ? variable : "x"), ...equals, ...names("Plus", "Minus", "Times")];
      case "letter":
        return [key("Exponent"), ...equals, ...names("Plus", "Minus", "Times")];
      case "close":
        return [...equals, ...names("Plus", "Minus", "Times", "Exponent")];
    }
  })();
  for (const k of symbols) add(k, "symbol");
  return out.slice(0, MAX_SUGGESTIONS);
}

const CLOSERS: Record<"(" | "[", BigKey> = {
  "(": { label: ")", name: "Close bracket", speak: "Close the bracket", action: { command: "moveAfterParent" } },
  "[": {
    label: "]",
    name: "Close square bracket",
    speak: "Close the square bracket",
    action: { command: "moveAfterParent" },
  },
};
const closer = (open: "(" | "[") => CLOSERS[open];

/** The solver's next step as a key: pressing it writes that line in the boxes, as "Show me the next step" does. */
const stepKey = (move: string): BigKey => ({
  label: "Next step",
  name: `Next step: ${move}`,
  speak: `Next step: ${move.charAt(0).toLowerCase()}${move.slice(1).replace(/\.$/, "")}`,
  action: { step: "next" },
});

/** What a screen reader and a scan say: the number to choose it by, then the suggestion in words. */
export function suggestionName(n: number, s: Suggestion): string {
  return `Suggestion ${n}: ${s.key.speak ?? s.key.name}`;
}

/**
 * The bracket the caret is inside. MathLive writes the math before the caret from the start of the branch it is in, so the
 * brackets around it are not in that text: the branch's whole content (before and after the caret) is looked for between
 * a `\left(` and a `\right)` of the box's value instead.
 */
export function enclosingBracket(value: string, before: string, after: string): "(" | "[" | undefined {
  const content = before + after;
  if (!content || content === value) return undefined;
  if (value.includes(`\\left(${content}\\right)`)) return "(";
  if (value.includes(`\\left[${content}\\right]`)) return "[";
  return undefined;
}

/** The suggestions for a math box as it is now: the math before the caret, and the solving screen's next step. */
export function suggestionsFor(field: MathfieldElement): Suggestion[] {
  let before = "";
  let after = "";
  try {
    const at = Math.min(field.selection.ranges[0]?.[0] ?? field.position, field.position);
    before = field.getValue(0, at, "latex");
    after = field.getValue(field.position, field.lastOffset, "latex");
  } catch {
    before = field.value;
  }
  const solve = field.closest<HTMLElement>("[data-solve-steps]");
  return predict({
    before,
    solving: Boolean(solve),
    variable: solve?.dataset.solveVariable,
    nextStep: solve?.dataset.solveSuggest,
    enclosing: enclosingBracket(field.value, before, after),
  });
}

const NUMBER_WORDS = ["one", "two", "three", "four", "five"];

let lastField: MathfieldElement | null = null;
/** The math box last typed in with the big keyboard open, for the command box (which takes the focus). */
export const rememberMathField = (el: MathfieldElement | null) => {
  if (el) lastField = el;
};
export const lastMathField = () => (lastField?.isConnected ? lastField : null);

/**
 * Chooses suggestion `n` (1 to 5) of a box, through the same path as the keys. Says what happened: used by voice and the
 * command box. Needs the setting on.
 */
export function chooseSuggestion(n: number, field: MathfieldElement | null): { ok: boolean; message: string } {
  if (!useSettings.getState().mathSuggestions)
    return { ok: false, message: "Suggestions are off. Turn them on in Settings, under Keys and shortcuts." };
  if (!field?.isConnected) return { ok: false, message: "There is no math box to take a suggestion." };
  const list = suggestionsFor(field);
  const picked = list[n - 1];
  if (!picked)
    return {
      ok: false,
      message: list.length
        ? `There ${list.length === 1 ? "is only suggestion one" : `are only ${list.length} suggestions, one to ${NUMBER_WORDS[list.length - 1]}`}.`
        : "There are no suggestions now.",
    };
  if (!field.contains(document.activeElement)) field.focus();
  pressMathKey(picked.key, field);
  return { ok: true, message: `Chose ${picked.key.speak ?? picked.key.name}` };
}
