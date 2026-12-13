import { create } from "zustand";
import { BOTH_SIDES, SOLVE_STEP_EVENT, type SolveKey } from "../../voice/solvingCommands";

/**
 * The big-key math keyboard (roadmap 2.4, Step M6): what it holds, what each key does, and whether it is open. The
 * component is `BigKeyboard.tsx`. Kept here, with no React, so each key's effect is unit-tested on its own.
 */

/** What a key does to the box being typed in. */
export type KeyAction =
  /** Math: put this LaTeX in (`#@` is what is selected, or the last thing typed; `#?` is a place to fill). */
  | { readonly insert: string }
  /** Math: a MathLive command, such as moving the caret or deleting. */
  | { readonly command: "moveToPreviousChar" | "moveToNextChar" | "moveAfterParent" | "deleteBackward" | "deleteAll" }
  /** Text: these characters. */
  | { readonly text: string }
  /** Text: delete the character before the caret, or start a new line. */
  | { readonly edit: "deleteBackward" | "newLine" }
  /** Solving: a step done to both sides, with the number typed in the box. */
  | { readonly step: SolveKey }
  /** The keyboard itself: shift between capitals and small letters, or put the keyboard away. */
  | { readonly self: "capitals" | "hide" };

export interface BigKey {
  /** What it shows (decorative: the name below is what is read). */
  readonly label: string;
  /** What it is called. */
  readonly name: string;
  /**
   * What a screen reader, a scan and a voice command say when that has to hold the visible label too (a key marked "a/b"
   * is "a/b fraction", so someone who says what they see is understood). Defaults to `name`.
   */
  readonly speak?: string;
  readonly action: KeyAction;
}

export interface KeyGroup {
  readonly name: string;
  readonly keys: readonly BigKey[];
}

const insert = (label: string, name: string, latex: string = label, speak?: string): BigKey => ({
  label,
  name,
  ...(speak ? { speak } : {}),
  action: { insert: latex },
});

/** The one-tap templates. `#@` takes in what is selected or just typed, so "x" then Fraction is x over a blank. */
export const TEMPLATES: readonly BigKey[] = [
  insert("a/b", "Fraction", String.raw`\frac{#@}{#?}`, "a/b fraction"),
  insert("xⁿ", "Exponent", String.raw`#@^{#?}`, "xⁿ exponent"),
  insert("√", "Square root", String.raw`\sqrt{#?}`),
  insert("( )", "Parentheses", String.raw`\left(#?\right)`),
  // Absolute value, for a graph's V-shape: the bars around what is typed or selected.
  insert("|x|", "Absolute value", String.raw`\left|#?\right|`, "|x| absolute value"),
  // Cases, for a graph's piecewise function: an expression and where it holds, on each row.
  insert(
    "{ cases",
    "Piecewise",
    String.raw`\begin{cases}\placeholder{}&\placeholder{}\\\placeholder{}&\placeholder{}\end{cases}`,
    "{ cases piecewise",
  ),
];

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((d) => insert(d, d));

const OPERATIONS: readonly BigKey[] = [
  insert("+", "Plus"),
  insert("−", "Minus", "-"),
  insert("×", "Times", String.raw`\times`),
  insert("÷", "Divided by", String.raw`\div`),
  insert("=", "Equals"),
];

const LETTERS: readonly BigKey[] = ["x", "y", "a", "b", "n"].map((l) => insert(l, l));

const SYMBOLS: readonly BigKey[] = [
  insert(".", "Decimal point"),
  insert("<", "Less than"),
  insert(">", "Greater than"),
  insert("≤", "Less than or equal to", String.raw`\le`),
  insert("≥", "Greater than or equal to", String.raw`\ge`),
  insert("≠", "Not equal to", String.raw`\ne`),
  // Joining inequalities into a compound one: y > 1 and y < 3, x < −1 or x > 3.
  insert("and", "And", String.raw`\land`),
  insert("or", "Or", String.raw`\lor`),
];

const MOVING: readonly BigKey[] = [
  { label: "←", name: "Left", action: { command: "moveToPreviousChar" } },
  { label: "→", name: "Right", action: { command: "moveToNextChar" } },
  { label: "⌫", name: "Delete", action: { command: "deleteBackward" } },
  { label: "Clear", name: "Clear all", action: { command: "deleteAll" } },
];

const HIDE: BigKey = { label: "Hide", name: "Hide keyboard", action: { self: "hide" } };

/** Solving's steps: the number is typed in the box first, then one of these does it to both sides. */
export const STEP_KEYS: readonly BigKey[] = [
  ...BOTH_SIDES.map((s): BigKey => ({ label: s.label, name: s.name, action: { step: s.op } })),
  // Enter is the switch's "choose" while typing, so checking the line needs a key of its own.
  { label: "Check the line", name: "Check the line", action: { step: "check" } },
];

/** Every key that inserts math, by its name: what the suggestions (prediction.ts) offer is these same keys. */
export const MATH_KEYS: ReadonlyMap<string, BigKey> = new Map(
  [...TEMPLATES, ...DIGITS, ...OPERATIONS, ...LETTERS, ...SYMBOLS].map((k) => [k.name, k]),
);

/** The math keyboard's rows, in the order they are scanned. The step keys come only while solving. */
export function mathGroups(solving: boolean): KeyGroup[] {
  return [
    { name: "Templates", keys: TEMPLATES },
    { name: "Numbers", keys: DIGITS },
    { name: "Operations", keys: OPERATIONS },
    { name: "Letters", keys: LETTERS },
    { name: "Symbols", keys: SYMBOLS },
    ...(solving ? [{ name: "Solving steps", keys: STEP_KEYS }] : []),
    { name: "Moving and deleting", keys: MOVING },
    { name: "Keyboard", keys: [HIDE] },
  ];
}

const textKey = (label: string, name: string = label, text: string = label): BigKey => ({
  label,
  name,
  action: { text },
});

/** The letters keyboard for a text box: the alphabet in order (nothing to learn), numbers and the marks most used. */
export function textGroups(capitals: boolean): KeyGroup[] {
  const alphabet = "abcdefghijklmnopqrstuvwxyz".split("");
  const groups: KeyGroup[] = [];
  for (let i = 0; i < alphabet.length; i += 7) {
    const chunk = alphabet.slice(i, i + 7);
    groups.push({
      name: `Letters ${chunk[0]} to ${chunk.at(-1)}`,
      keys: chunk.map((l) => textKey(capitals ? l.toUpperCase() : l, capitals ? `Capital ${l}` : l)),
    });
  }
  return [
    ...groups,
    { name: "Numbers", keys: DIGITS.map((d) => textKey(d.label)) },
    {
      name: "Marks",
      keys: [
        textKey(".", "Full stop"),
        textKey(",", "Comma"),
        textKey("?", "Question mark"),
        textKey("!", "Exclamation mark"),
        textKey("'", "Apostrophe"),
        textKey("-", "Hyphen"),
        textKey("=", "Equals"),
        textKey("+", "Plus"),
      ],
    },
    {
      name: "Editing",
      keys: [
        textKey("Space", "Space", " "),
        { label: "⌫", name: "Delete", action: { edit: "deleteBackward" } },
        { label: "New line", name: "New line", action: { edit: "newLine" } },
        {
          label: capitals ? "abc" : "ABC",
          name: "Capital letters",
          speak: `${capitals ? "abc" : "ABC"} capital letters`,
          action: { self: "capitals" },
        },
      ],
    },
    { name: "Keyboard", keys: [HIDE] },
  ];
}

/** The part of a MathLive field that a key uses (so a test can stand in for it). */
export interface MathTarget {
  executeCommand(command: string | [string, ...unknown[]]): unknown;
  dispatchEvent(event: Event): boolean;
}

/** Presses a math key: puts its LaTeX in, runs its command, or asks the solving screen to do a step. */
export function pressMathKey(key: BigKey, field: MathTarget): void {
  const action = key.action;
  if ("insert" in action) field.executeCommand(["insert", action.insert]);
  else if ("command" in action) field.executeCommand(action.command);
  else if ("step" in action) field.dispatchEvent(new CustomEvent(SOLVE_STEP_EVENT, { detail: { op: action.step } }));
}

/** Types into a plain text box (a text area, or the editable text of a text object). */
export function pressTextKey(key: BigKey, box: HTMLElement): void {
  const action = key.action;
  const doc = box.ownerDocument;
  if ("text" in action) {
    if (!doc.execCommand("insertText", false, action.text) && box instanceof HTMLTextAreaElement)
      box.setRangeText(action.text, box.selectionStart, box.selectionEnd, "end");
  } else if ("edit" in action) {
    if (action.edit === "deleteBackward") doc.execCommand("delete");
    else if (!doc.execCommand("insertLineBreak") && box instanceof HTMLTextAreaElement)
      box.setRangeText("\n", box.selectionStart, box.selectionEnd, "end");
  }
}

/** What a box can be typed into by this keyboard: a math field (also inside a text), or a text box. Null for any other. */
export function keyboardTarget(el: Element | null): { kind: "math" | "text"; el: HTMLElement } | null {
  const math = el?.closest("math-field");
  if (math instanceof HTMLElement) return { kind: "math", el: math };
  const text = el?.closest(".mc-text-editor");
  if (text instanceof HTMLElement) return { kind: "text", el: text };
  return null;
}

interface BigKeyboardStore {
  /** Asked for: it is on screen when a box that can be typed in has the focus too. */
  open: boolean;
  /** Capital letters on the text keyboard. */
  capitals: boolean;
  /** How tall it is on screen now (0 while it is away), so what is typed in can be kept above it. */
  height: number;
}

export const useBigKeyboard = create<BigKeyboardStore>()(() => ({ open: false, capitals: false, height: 0 }));

export const showBigKeyboard = () => useBigKeyboard.setState({ open: true });
export const hideBigKeyboard = () => useBigKeyboard.setState({ open: false });
/**
 * Puts it away if it is on screen, otherwise brings it up. `open` alone isn't enough to decide: it stays true after
 * the box is left (nothing is shown with no box in focus), so the next press, in the next dialog, would have put it
 * away. What is on screen has a height.
 */
export const toggleBigKeyboard = () => useBigKeyboard.setState((s) => ({ open: !(s.open && s.height > 0) }));
