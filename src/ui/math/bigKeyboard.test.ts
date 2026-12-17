import { describe, expect, it, vi } from "vitest";
import { SOLVE_STEP_EVENT } from "../../voice/solvingCommands";
import {
  keyboardTabs,
  mathTabs,
  pressMathKey,
  ROW_UNITS,
  showKeyboardTab,
  SOLVING_ROW,
  STEP_KEYS,
  TAB_BAR_KEYS,
  TEMPLATES,
  textTabs,
  toggleBigKeyboard,
  useBigKeyboard,
  type BigKey,
  type MathTarget,
} from "./bigKeyboard";

const allMath = (capitals = false): BigKey[] => [
  ...mathTabs(capitals).flatMap((t) => t.rows.flatMap((r) => r.cells.map((c) => c.key))),
  ...SOLVING_ROW.cells.map((c) => c.key),
];
const key = (name: string): BigKey => {
  const found = allMath().find((k) => k.name === name);
  if (!found) throw new Error(`No key named ${name}`);
  return found;
};

function fakeField() {
  const commands: unknown[] = [];
  const events: Event[] = [];
  const field: MathTarget = {
    executeCommand: (c) => void commands.push(c),
    dispatchEvent: (e) => (events.push(e), true),
  };
  return { field, commands, events };
}

describe("what each math key puts in the box", () => {
  const inserts: [string, string][] = [
    ["Fraction", String.raw`\frac{#@}{#?}`],
    ["Exponent", String.raw`#@^{#?}`],
    ["Square root", String.raw`\sqrt{#?}`],
    ["Parentheses", String.raw`\left(#?\right)`],
    ["Plus", "+"],
    ["Minus", "-"],
    ["Times", String.raw`\times`],
    ["Divided by", String.raw`\div`],
    ["Equals", "="],
    ["x", "x"],
    ["y", "y"],
    ["0", "0"],
    ["7", "7"],
    ["Decimal point", "."],
    ["Less than", "<"],
    ["Greater than", ">"],
    ["Less than or equal to", String.raw`\le`],
    ["Greater than or equal to", String.raw`\ge`],
    ["Not equal to", String.raw`\ne`],
    ["And", String.raw`\land`],
    ["Or", String.raw`\lor`],
    ["Absolute value", String.raw`\left|#?\right|`],
  ];
  it.each(inserts)("%s inserts %s", (name, latex) => {
    const { field, commands } = fakeField();
    pressMathKey(key(name), field);
    expect(commands).toEqual([["insert", latex]]);
  });

  it("has the one-tap templates in the Structures row of the Math tab, and the piecewise key beside the letters", () => {
    const math = mathTabs(false).find((t) => t.id === "math")!;
    expect(math.rows[0]!.name).toBe("Structures");
    expect(math.rows[0]!.cells.map((c) => c.key.name)).toEqual([
      "Fraction",
      "Exponent",
      "Square root",
      "Parentheses",
      "Absolute value",
    ]);
    expect(TEMPLATES.map((k) => k.name)).toContain("Piecewise");
    expect(allMath().some((k) => k.name === "Piecewise")).toBe(true);
  });

  it("moves and deletes with MathLive's commands", () => {
    const { field, commands } = fakeField();
    pressMathKey(key("Left"), field);
    pressMathKey(key("Right"), field);
    pressMathKey(key("Delete"), field);
    pressMathKey(key("Clear all"), field);
    pressMathKey(key("Enter"), field);
    expect(commands).toEqual(["moveToPreviousChar", "moveToNextChar", "deleteBackward", "deleteAll", "commit"]);
  });

  it("has all ten digits in the number pad, in phone order: 7 8 9 / 4 5 6 / 1 2 3 / 0", () => {
    const num = mathTabs(false).find((t) => t.id === "num")!;
    const pad = num.rows.map((r) => r.cells.map((c) => c.key.name).filter((n) => /^\d$/.test(n)));
    expect(pad).toEqual([["7", "8", "9"], ["4", "5", "6"], ["1", "2", "3"], ["0"]]);
    for (const d of pad.flat()) {
      const { field, commands } = fakeField();
      pressMathKey(key(d), field);
      expect(commands).toEqual([["insert", d]]);
    }
  });

  it("lines the number pad up in the same three columns in every row, to the right of the operations", () => {
    const num = mathTabs(false).find((t) => t.id === "num")!;
    for (const r of num.rows) {
      let at = 0;
      const starts = new Map<string, number>();
      for (const c of r.cells) {
        starts.set(c.key.name, at);
        at += c.width;
      }
      const digits = [...starts].filter(([n]) => /^\d$/.test(n));
      expect(digits.map(([, x]) => x)).toEqual(digits.length === 3 ? [4, 5, 6] : [4]);
    }
  });

  it("has every letter of the alphabet in QWERTY rows, and capitals when Shift is on", () => {
    const abc = (c: boolean) => mathTabs(c).find((t) => t.id === "abc")!.rows;
    const letters = (c: boolean) =>
      abc(c)
        .slice(0, 3)
        .map((r) =>
          r.cells
            .map((x) => x.key.label)
            .filter((l) => /^[a-z]$/i.test(l))
            .join(""),
        );
    expect(letters(false)).toEqual(["qwertyuiop", "asdfghjkl", "zxcvbnm"]);
    expect(letters(true)).toEqual(["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]);
    const { field, commands } = fakeField();
    pressMathKey(
      allMath(true).find((k) => k.name === "Capital q")!,
      field,
    );
    expect(commands).toEqual([["insert", "Q"]]);
  });

  it("makes every row of every tab exactly as wide as the others, so the keys line up in columns", () => {
    for (const tabs of [mathTabs(false), mathTabs(true), textTabs(false), textTabs(true)])
      for (const t of tabs)
        for (const r of t.rows) {
          expect(
            r.cells.reduce((sum, c) => sum + c.width, 0),
            `${t.id} / ${r.name}`,
          ).toBe(ROW_UNITS);
          for (const c of r.cells) expect(Number.isInteger(c.width) && c.width >= 1).toBe(true);
        }
    expect(SOLVING_ROW.cells.reduce((sum, c) => sum + c.width, 0)).toBe(ROW_UNITS);
  });

  it("gives every key a name, and no two keys in a tab the same one", () => {
    for (const tabs of [mathTabs(false), textTabs(false)])
      for (const t of tabs) {
        const names = t.rows.flatMap((r) => r.cells.map((c) => c.key.name));
        expect(new Set(names).size, t.id).toBe(names.length);
        for (const n of names) expect(n.trim()).not.toBe("");
      }
  });

  it("keeps every key the keyboard had before the new layout", () => {
    const names = new Set(allMath().map((k) => k.name));
    const before = [
      "Fraction",
      "Exponent",
      "Square root",
      "Parentheses",
      "Absolute value",
      "Piecewise",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "0",
      "Plus",
      "Minus",
      "Times",
      "Divided by",
      "Equals",
      "x",
      "y",
      "a",
      "b",
      "n",
      "Decimal point",
      "Less than",
      "Greater than",
      "Less than or equal to",
      "Greater than or equal to",
      "Not equal to",
      "And",
      "Or",
      "Left",
      "Right",
      "Delete",
      "Clear all",
      "Add to both sides",
      "Subtract from both sides",
      "Multiply both sides",
      "Divide both sides",
      "Check the line",
    ];
    for (const n of before) expect(names.has(n), n).toBe(true);
  });

  it("says what it shows: a key's spoken name holds its visible label, so 'click a/b' works by voice", () => {
    const keys = [
      ...allMath(),
      ...allMath(true),
      ...[true, false].flatMap((c) => textTabs(c).flatMap((t) => t.rows.flatMap((r) => r.cells.map((x) => x.key)))),
      ...Object.values(TAB_BAR_KEYS),
    ];
    for (const k of keys)
      if (/[a-z]/i.test(k.label)) expect((k.speak ?? k.name).toLowerCase(), k.name).toContain(k.label.toLowerCase());
  });

  it("has the three tabs, in the order ABC, 123, Math, and only two for a text box", () => {
    expect(keyboardTabs("math", false).map((t) => t.id)).toEqual(["abc", "num", "math"]);
    expect(keyboardTabs("text", false).map((t) => t.id)).toEqual(["abc", "num"]);
  });

  it("puts a heading on each row of the Math tab", () => {
    const math = mathTabs(false).find((t) => t.id === "math")!;
    for (const r of math.rows) expect(r.heading, r.name).toBe(r.name);
  });

  it("remembers the last tab used", () => {
    expect(useBigKeyboard.getState().tabs).toEqual({ math: "num", text: "abc" });
    showKeyboardTab("math", "math");
    showKeyboardTab("text", "num");
    expect(useBigKeyboard.getState().tabs).toEqual({ math: "math", text: "num" });
    expect(JSON.parse(localStorage.getItem("mathcanvas-keyboard-tabs")!)).toEqual({ math: "math", text: "num" });
    showKeyboardTab("math", "num");
    showKeyboardTab("text", "abc");
  });
});

describe("the solving step keys", () => {
  it("are one row of their own, kept out of the tabs (the keyboard shows it above the open tab only while solving)", () => {
    expect(SOLVING_ROW.name).toBe("Step by step keys");
    expect(SOLVING_ROW.cells.map((c) => c.key.name)).toEqual(STEP_KEYS.map((k) => k.name));
    for (const t of mathTabs(false)) expect(t.rows.some((r) => r.name === "Step by step keys")).toBe(false);
  });

  it("are the four both-sides steps and a Check the line key", () => {
    expect(STEP_KEYS.map((k) => k.name)).toEqual([
      "Add to both sides",
      "Subtract from both sides",
      "Multiply both sides",
      "Divide both sides",
      "Check the line",
    ]);
  });

  it("send the step to the box as an event, and put nothing in it", () => {
    const { field, commands, events } = fakeField();
    pressMathKey(key("Multiply both sides"), field);
    pressMathKey(key("Check the line"), field);
    expect(commands).toEqual([]);
    expect(events.map((e) => [e.type, (e as CustomEvent).detail])).toEqual([
      [SOLVE_STEP_EVENT, { op: "multiply" }],
      [SOLVE_STEP_EVENT, { op: "check" }],
    ]);
  });

  it("can be heard by the box as a real event", () => {
    const box = document.createElement("div");
    const heard = vi.fn();
    box.addEventListener(SOLVE_STEP_EVENT, (e) => heard((e as CustomEvent).detail));
    pressMathKey(key("Divide both sides"), box as unknown as MathTarget);
    expect(heard).toHaveBeenCalledWith({ op: "divide" });
  });
});

describe("the keyboard for a text box", () => {
  const rows = (c: boolean) => textTabs(c).find((t) => t.id === "abc")!.rows;
  const keys = (c: boolean) => textTabs(c).flatMap((t) => t.rows.flatMap((r) => r.cells.map((x) => x.key)));

  it("has the alphabet in QWERTY rows", () => {
    const letters = rows(false)
      .slice(0, 3)
      .map((r) =>
        r.cells
          .map((x) => x.key.label)
          .filter((l) => /^[a-z]$/.test(l))
          .join(""),
      );
    expect(letters).toEqual(["qwertyuiop", "asdfghjkl", "zxcvbnm"]);
  });

  it("types capitals when they are on, with the Shift key saying so", () => {
    expect(keys(true).find((k) => k.name === "Capital a")!.action).toEqual({ text: "A" });
    expect(keys(true).find((k) => k.name === "Capital letters")!.label).toBe("Shift on");
  });

  it("has space, delete and enter (a new line)", () => {
    const k = keys(false);
    expect(k.find((x) => x.name === "Space")!.action).toEqual({ text: " " });
    expect(k.find((x) => x.name === "Delete")!.action).toEqual({ edit: "deleteBackward" });
    expect(k.find((x) => x.name === "Enter")!.action).toEqual({ edit: "newLine" });
  });
});

describe("toggleBigKeyboard", () => {
  it("brings it up when it is asked for but not on screen (the box it was shown for is gone), and puts it away when it is", () => {
    // Left open by the last box: asked for, nothing on screen.
    useBigKeyboard.setState({ open: true, height: 0 });
    toggleBigKeyboard();
    expect(useBigKeyboard.getState().open).toBe(true);
    // On screen now: the next press puts it away.
    useBigKeyboard.setState({ open: true, height: 300 });
    toggleBigKeyboard();
    expect(useBigKeyboard.getState().open).toBe(false);
    toggleBigKeyboard();
    expect(useBigKeyboard.getState().open).toBe(true);
    useBigKeyboard.setState({ open: false, height: 0 });
  });
});
