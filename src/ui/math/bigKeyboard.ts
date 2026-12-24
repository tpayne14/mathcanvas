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
  | {
      readonly command:
        "moveToPreviousChar" | "moveToNextChar" | "moveAfterParent" | "deleteBackward" | "deleteAll" | "commit";
    }
  /** Text: these characters. */
  | { readonly text: string }
  /** Text: delete the character before the caret, or start a new line. */
  | { readonly edit: "deleteBackward" | "newLine" }
  /** Solving: a step done to both sides, with the number typed in the box. */
  | { readonly step: SolveKey }
  /** The keyboard itself: shift between capitals and small letters, or put the keyboard away. */
  | { readonly self: "capitals" | "hide" }
  /** The keyboard itself: show another tab (ABC, 123 or Math). */
  | { readonly tab: "abc" | "num" | "math" };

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

const PI = insert("π", "Pi", String.raw`\pi`, "π pi");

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
  insert(",", "Comma"),
  PI,
];

const MOVING: readonly BigKey[] = [
  { label: "←", name: "Left", action: { command: "moveToPreviousChar" } },
  { label: "→", name: "Right", action: { command: "moveToNextChar" } },
  { label: "⌫", name: "Delete", action: { command: "deleteBackward" } },
  { label: "Clear", name: "Clear all", action: { command: "deleteAll" } },
  { label: "Enter", name: "Enter", action: { command: "commit" } },
];

export const HIDE: BigKey = { label: "Hide", name: "Hide keyboard", action: { self: "hide" } };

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

/** A key in a row, and how many units wide it is (the keyboard is `ROW_UNITS` units across; a wide key is whole units). */
export interface KeyCell {
  readonly key: BigKey;
  readonly width: number;
}

/** A row of keys: one scan group. `heading` is a label shown above it (and read as its name). */
export interface KeyRow {
  readonly name: string;
  readonly heading?: string;
  readonly cells: readonly KeyCell[];
}

export type KeyboardTabId = "abc" | "num" | "math";

export interface KeyTab {
  readonly id: KeyboardTabId;
  /** Shown on its tab key. */
  readonly label: string;
  readonly rows: readonly KeyRow[];
}

/** Every row of every tab is this many units wide, so the keys line up in columns like a real keyboard's. */
export const ROW_UNITS = 10;

const cell = (key: BigKey, width = 1): KeyCell => ({ key, width });
const cells = (keys: readonly BigKey[], width = 1): KeyCell[] => keys.map((k) => cell(k, width));
const row = (name: string, list: KeyCell[], heading?: string): KeyRow => ({
  name,
  ...(heading ? { heading } : {}),
  cells: list,
});

const TAB_KEYS: Record<KeyboardTabId, BigKey> = {
  abc: { label: "ABC", name: "Letters tab", speak: "ABC letters tab", action: { tab: "abc" } },
  num: { label: "123", name: "Numbers tab", speak: "123 numbers tab", action: { tab: "num" } },
  math: { label: "Math", name: "Math tab", speak: "Math tab", action: { tab: "math" } },
};

const SHIFT = (capitals: boolean): BigKey => ({
  label: capitals ? "Shift on" : "Shift off",
  name: "Capital letters",
  speak: capitals ? "Shift on, capital letters" : "Shift off, capital letters",
  action: { self: "capitals" },
});

const textKey = (label: string, name: string = label, text: string = label): BigKey => ({
  label,
  name,
  action: { text },
});

const byName = (...names: string[]): BigKey[] => names.map(key);
const key = (name: string): BigKey => MATH_KEYS.get(name) ?? MOVING.find((k) => k.name === name)!;
const digit = (d: string): BigKey => DIGITS.find((k) => k.name === d)!;
const QWERTY = ["qwertyuiop", "asdfghjkl", "zxcvbnm"].map((r) => r.split(""));
const MATH_SPACE = insert("Space", "Space", String.raw`\ `);
const TEXT_SPACE = textKey("Space", "Space", " ");
const TEXT_DELETE: BigKey = { label: "⌫", name: "Delete", action: { edit: "deleteBackward" } };
const TEXT_NEWLINE: BigKey = { label: "Enter", name: "Enter", action: { edit: "newLine" } };

/**
 * The tabs of the math keyboard, in a real keyboard's layout: ABC (QWERTY), 123 (a number pad in phone order with the
 * operations beside it) and Math (the templates, comparisons and symbols, in headed rows). The solving step keys are
 * not here: they sit above whichever tab is open (`SOLVING_ROW`).
 */
export function mathTabs(capitals: boolean): KeyTab[] {
  const letter = (l: string) =>
    insert(capitals ? l.toUpperCase() : l, capitals ? `Capital ${l}` : l, capitals ? l.toUpperCase() : l);
  const [r1, r2, r3] = QWERTY.map((r) => r.map(letter)) as [BigKey[], BigKey[], BigKey[]];
  const abc: KeyTab = {
    id: "abc",
    label: "ABC",
    rows: [
      row("Letters, first row", cells(r1)),
      row("Letters, second row", [...cells(r2), cell(key("Enter"))]),
      row("Letters, third row", [cell(SHIFT(capitals)), ...cells(r3), cell(key("Delete"), 2)]),
      row("Space and moving", [
        cell(key("Comma")),
        cell(key("Left")),
        cell(MATH_SPACE, 6),
        cell(key("Right")),
        cell(key("Decimal point")),
      ]),
    ],
  };
  const num: KeyTab = {
    id: "num",
    label: "123",
    rows: [
      row("Operations, 7 8 9", [
        ...cells(byName("Plus", "Minus", "Times", "Divided by")),
        ...cells(["7", "8", "9"].map(digit)),
        cell(key("Delete"), 3),
      ]),
      row("Comparing, 4 5 6", [
        ...cells(byName("Less than", "Greater than", "Less than or equal to", "Greater than or equal to")),
        ...cells(["4", "5", "6"].map(digit)),
        cell(key("Left")),
        cell(key("Right")),
        cell(key("Clear all")),
      ]),
      row("Templates, 1 2 3", [
        ...cells(byName("Fraction", "Exponent", "Square root", "Parentheses")),
        ...cells(["1", "2", "3"].map(digit)),
        cell(key("Enter"), 3),
      ]),
      row("Letters, 0 point equals", [
        ...cells(byName("x", "y", "Pi", "Comma")),
        cell(digit("0")),
        cell(key("Decimal point")),
        cell(key("Equals")),
        cell(MATH_SPACE, 3),
      ]),
    ],
  };
  const math: KeyTab = {
    id: "math",
    label: "Math",
    rows: [
      row(
        "Structures",
        cells(
          TEMPLATES.filter((t) => t.name !== "Piecewise"),
          2,
        ),
        "Structures",
      ),
      row(
        "Comparing and joining",
        [
          ...cells(
            byName(
              "Less than",
              "Less than or equal to",
              "Equals",
              "Greater than or equal to",
              "Greater than",
              "Not equal to",
            ),
          ),
          ...cells(byName("And", "Or"), 2),
        ],
        "Comparing and joining",
      ),
      row(
        "Letters and cases",
        [...cells(byName("x", "y", "a", "b", "n", "Pi")), cell(key("Piecewise"), 4)],
        "Letters and cases",
      ),
      row(
        "Editing",
        [
          cell(key("Left")),
          cell(key("Right")),
          cell(key("Delete"), 2),
          cell(key("Clear all"), 2),
          cell(key("Enter"), 2),
          cell(MATH_SPACE, 2),
        ],
        "Editing",
      ),
    ],
  };
  return [abc, num, math];
}

/** The tabs for a plain text box: letters, and numbers with the marks most used (no math). */
export function textTabs(capitals: boolean): KeyTab[] {
  const letter = (l: string) =>
    textKey(capitals ? l.toUpperCase() : l, capitals ? `Capital ${l}` : l, capitals ? l.toUpperCase() : l);
  const [r1, r2, r3] = QWERTY.map((r) => r.map(letter)) as [BigKey[], BigKey[], BigKey[]];
  const marks = (...m: [string, string][]) => m.map(([c, n]) => textKey(c, n));
  const abc: KeyTab = {
    id: "abc",
    label: "ABC",
    rows: [
      row("Letters, first row", cells(r1)),
      row("Letters, second row", [...cells(r2), cell(TEXT_NEWLINE)]),
      row("Letters, third row", [cell(SHIFT(capitals)), ...cells(r3), cell(TEXT_DELETE, 2)]),
      row("Space and marks", [
        ...cells(marks([",", "Comma"], ["?", "Question mark"])),
        cell(TEXT_SPACE, 6),
        ...cells(marks(["!", "Exclamation mark"], [".", "Full stop"])),
      ]),
    ],
  };
  const num: KeyTab = {
    id: "num",
    label: "123",
    rows: [
      row("Signs, 7 8 9", [
        ...cells(marks(["+", "Plus"], ["-", "Hyphen"], ["×", "Times"], ["÷", "Divided by"])),
        ...cells(["7", "8", "9"].map((d) => textKey(d))),
        cell(TEXT_DELETE, 3),
      ]),
      row("Brackets, 4 5 6", [
        ...cells(marks(["(", "Open bracket"], [")", "Close bracket"], ["=", "Equals"], ["/", "Slash"])),
        ...cells(["4", "5", "6"].map((d) => textKey(d))),
        cell(TEXT_NEWLINE, 3),
      ]),
      row("Marks, 1 2 3", [
        ...cells(marks(["'", "Apostrophe"], [":", "Colon"], [";", "Semicolon"], ["%", "Percent"])),
        ...cells(["1", "2", "3"].map((d) => textKey(d))),
        cell(TEXT_SPACE, 3),
      ]),
      row("More marks, 0 point comma", [
        ...cells(marks(["?", "Question mark"], ["!", "Exclamation mark"], ['"', "Quote"], ["@", "At sign"])),
        cell(textKey("0")),
        cell(textKey(".", "Full stop")),
        cell(textKey(",", "Comma")),
        ...cells(marks(["_", "Underscore"], ["*", "Star"], ["#", "Hash sign"])),
      ]),
    ],
  };
  return [abc, num];
}

/** The tabs for the kind of box being typed in. */
export const keyboardTabs = (kind: "math" | "text", capitals: boolean): KeyTab[] =>
  kind === "math" ? mathTabs(capitals) : textTabs(capitals);

/** Solving's steps as one row, above whichever tab is open: four steps and Check the line, in two-unit keys. */
export const SOLVING_ROW: KeyRow = row("Step by step keys", cells(STEP_KEYS, 2), "Step by step keys");

/** The keys of the tab bar, then Hide: its own scan group. */
export const TAB_BAR_KEYS = TAB_KEYS;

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
  const text = el?.closest(".mc-text-editor,[data-text-entry]");
  if (text instanceof HTMLElement) return { kind: "text", el: text };
  return null;
}

interface BigKeyboardStore {
  /** Asked for: it is on screen when a box that can be typed in has the focus too. */
  open: boolean;
  /** Capital letters (the Shift key). */
  capitals: boolean;
  /** The tab that is open for a math box and for a text box (ABC, 123 or Math); the last one used comes up next time. */
  tabs: Record<"math" | "text", KeyboardTabId>;
  /** How tall it is on screen now (0 while it is away), so what is typed in can be kept above it. */
  height: number;
}

const TAB_STORAGE = "mathcanvas-keyboard-tabs";
const FIRST_TABS: Record<"math" | "text", KeyboardTabId> = { math: "num", text: "abc" };
function savedTabs(): Record<"math" | "text", KeyboardTabId> {
  try {
    const saved = JSON.parse(localStorage.getItem(TAB_STORAGE) ?? "{}") as Partial<Record<"math" | "text", string>>;
    const ok = (t: unknown): t is KeyboardTabId => t === "abc" || t === "num" || t === "math";
    return {
      math: ok(saved.math) ? saved.math : FIRST_TABS.math,
      text: ok(saved.text) && saved.text !== "math" ? saved.text : FIRST_TABS.text,
    };
  } catch {
    return { ...FIRST_TABS };
  }
}

export const useBigKeyboard = create<BigKeyboardStore>()(() => ({
  open: false,
  capitals: false,
  tabs: savedTabs(),
  height: 0,
}));

/** Opens a tab for a kind of box, and remembers it for next time. */
export function showKeyboardTab(kind: "math" | "text", tab: KeyboardTabId): void {
  const tabs = { ...useBigKeyboard.getState().tabs, [kind]: tab };
  useBigKeyboard.setState({ tabs });
  try {
    localStorage.setItem(TAB_STORAGE, JSON.stringify(tabs));
  } catch {
    // Storage may be off: the tab is simply not remembered.
  }
}

export const showBigKeyboard = () => useBigKeyboard.setState({ open: true });
export const hideBigKeyboard = () => useBigKeyboard.setState({ open: false });
/**
 * Puts it away if it is on screen, otherwise brings it up. `open` alone isn't enough to decide: it stays true after
 * the box is left (nothing is shown with no box in focus), so the next press, in the next dialog, would have put it
 * away. What is on screen has a height.
 */
export const toggleBigKeyboard = () => useBigKeyboard.setState((s) => ({ open: !(s.open && s.height > 0) }));
