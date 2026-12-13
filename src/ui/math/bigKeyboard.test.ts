import { describe, expect, it, vi } from "vitest";
import { SOLVE_STEP_EVENT } from "../../voice/solvingCommands";
import {
  mathGroups,
  pressMathKey,
  STEP_KEYS,
  TEMPLATES,
  textGroups,
  toggleBigKeyboard,
  useBigKeyboard,
  type BigKey,
  type MathTarget,
} from "./bigKeyboard";

const key = (name: string, solving = false): BigKey => {
  for (const g of mathGroups(solving)) {
    const found = g.keys.find((k) => k.name === name);
    if (found) return found;
  }
  throw new Error(`No key named ${name}`);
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

  it("has the one-tap templates first, each one key", () => {
    expect(TEMPLATES.map((k) => k.name)).toEqual([
      "Fraction",
      "Exponent",
      "Square root",
      "Parentheses",
      "Absolute value",
      "Piecewise",
    ]);
    expect(mathGroups(false)[0]!.name).toBe("Templates");
  });

  it("moves and deletes with MathLive's commands", () => {
    const { field, commands } = fakeField();
    pressMathKey(key("Left"), field);
    pressMathKey(key("Right"), field);
    pressMathKey(key("Delete"), field);
    pressMathKey(key("Clear all"), field);
    expect(commands).toEqual(["moveToPreviousChar", "moveToNextChar", "deleteBackward", "deleteAll"]);
  });

  it("has all ten digits, each inserting itself", () => {
    const digits = mathGroups(false).find((g) => g.name === "Numbers")!.keys;
    expect(digits.map((k) => k.name).sort()).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    for (const d of digits) {
      const { field, commands } = fakeField();
      pressMathKey(d, field);
      expect(commands).toEqual([["insert", d.name]]);
    }
  });

  it("gives every key a name, and no two keys in a group the same one", () => {
    for (const solving of [false, true])
      for (const g of mathGroups(solving)) {
        expect(g.keys.length).toBeGreaterThan(0);
        expect(new Set(g.keys.map((k) => k.name)).size).toBe(g.keys.length);
        for (const k of g.keys) expect(k.name.trim()).not.toBe("");
      }
  });

  it("says what it shows: a key's spoken name holds its visible label, so 'click a/b' works by voice", () => {
    for (const groups of [mathGroups(true), textGroups(false), textGroups(true)])
      for (const g of groups)
        for (const k of g.keys)
          if (/[a-z]/i.test(k.label))
            expect((k.speak ?? k.name).toLowerCase(), k.name).toContain(k.label.toLowerCase());
  });

  it("ends with a key that puts the keyboard away", () => {
    const last = mathGroups(false).at(-1)!;
    expect(last.keys[0]!.action).toEqual({ self: "hide" });
  });
});

describe("the solving step keys", () => {
  it("come only while solving, after the symbols", () => {
    expect(mathGroups(false).some((g) => g.name === "Solving steps")).toBe(false);
    const names = mathGroups(true).map((g) => g.name);
    expect(names).toContain("Solving steps");
    expect(names.indexOf("Solving steps")).toBeGreaterThan(names.indexOf("Symbols"));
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
    pressMathKey(key("Multiply both sides", true), field);
    pressMathKey(key("Check the line", true), field);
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
    pressMathKey(key("Divide both sides", true), box as unknown as MathTarget);
    expect(heard).toHaveBeenCalledWith({ op: "divide" });
  });
});

describe("the letters keyboard for a text box", () => {
  it("has the alphabet in order, in groups a switch can scan", () => {
    const letters = textGroups(false).filter((g) => g.name.startsWith("Letters"));
    expect(letters.map((g) => g.name)).toEqual([
      "Letters a to g",
      "Letters h to n",
      "Letters o to u",
      "Letters v to z",
    ]);
    expect(letters.flatMap((g) => g.keys.map((k) => k.label)).join("")).toBe("abcdefghijklmnopqrstuvwxyz");
  });

  it("types capitals when they are on, with the toggle saying so", () => {
    const keys = textGroups(true).flatMap((g) => g.keys);
    expect(keys.find((k) => k.name === "Capital a")!.action).toEqual({ text: "A" });
  });

  it("has space, delete, a new line and the capitals toggle", () => {
    const editing = textGroups(false).find((g) => g.name === "Editing")!;
    expect(editing.keys.map((k) => k.name)).toEqual(["Space", "Delete", "New line", "Capital letters"]);
    expect(editing.keys[0]!.action).toEqual({ text: " " });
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
