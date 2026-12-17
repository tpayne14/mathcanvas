import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { describe as describeObject, readAloudText } from "./describe";
import { createNote } from "./factories";
import { displayName, typeName } from "./naming";
import { NOTE_COLOR_INFO, noteColor } from "./palette";
import { styleParts } from "./style";
import { NOTE_COLORS, NOTE_DEFAULT_SIZE, NOTE_MIN_SIZE, type Note } from "./types";
import { validateObject } from "./validate";
import { createWorkspace } from "./workspace";
import { runBoardCommand, type BoardContext } from "../voice/boardCommands";
import { noteLayout } from "../canvas/svg/drawing";
import { resizeBy, resizeChange, sidesOf } from "../canvas/svg/resizing";

const at = { x: 10, y: 20 };

describe("a sticky note (Phase 2, P9)", () => {
  it("starts yellow, square and empty, with its own ink", () => {
    const n = createNote({ position: at });
    expect(n).toMatchObject({ type: "note", color: "yellow", text: "", size: { width: 200, height: 200 } });
    expect(NOTE_DEFAULT_SIZE).toBe(200);
    expect(styleParts(n)).toEqual({ stroke: true, fill: false, width: false });
  });

  it("has six colors, each with a spoken name and a light fill, the first being the default", () => {
    expect(NOTE_COLORS).toEqual(["yellow", "pink", "blue", "green", "orange", "purple"]);
    expect(NOTE_COLOR_INFO.map((c) => c.name)).toEqual([...NOTE_COLORS]);
    expect(new Set(NOTE_COLOR_INFO.map((c) => c.value)).size).toBe(6);
    expect(noteColor("green").name).toBe("green");
  });

  it("is named and described by what it says and its color, for a screen reader", () => {
    const n = createNote({ position: at, text: "Check the slope", color: "pink" });
    expect(typeName(n)).toBe("Sticky note");
    expect(displayName(n)).toBe("Check the slope");
    expect(displayName(createNote({ position: at }))).toBe("Empty sticky note");
    expect(describeObject(n)).toBe("Sticky note, pink, at (10, 20): “Check the slope”");
    expect(describeObject(createNote({ position: at }))).toBe("Sticky note, yellow, at (10, 20), empty");
    expect(readAloudText(n)).toBe("Sticky note: Check the slope");
  });

  it("is checked when a board is loaded: a color it doesn't know is refused, a missing size becomes the usual one", () => {
    const n = createNote({ id: "n", position: at, text: "hi", color: "blue", size: { width: 150, height: 120 } });
    expect(validateObject(JSON.parse(JSON.stringify(n)), "n")).toEqual(n);
    expect(() => validateObject({ ...n, color: "mauve" }, "n")).toThrow(/note color/);
    const { size: _size, ...bare } = n;
    expect(validateObject(JSON.parse(JSON.stringify(bare)), "n")).toMatchObject({
      size: { width: NOTE_DEFAULT_SIZE, height: NOTE_DEFAULT_SIZE },
    });
  });

  it("is added, written on, recolored and resized, each one undo step", () => {
    const { actions, store } = createWorkspace();
    const n = actions.addNote({ position: at, text: "a", color: "orange" }) as Note;
    const note = () => store.getState().doc.objects[n.id] as Note;
    expect(note().color).toBe("orange");
    expect(actions.setText(n.id, "ab")).toBe(true);
    expect(actions.setFontSize(n.id, 30)).toBe(true);
    expect(note()).toMatchObject({ text: "ab", fontSize: 30 });
    expect(actions.update(n.id, { color: "purple" })).toBe(true);
    expect(store.getState().past.at(-1)?.label).toMatch(/^Restyled/);
    actions.undo();
    expect(note().color).toBe("orange");
  });

  it("draws in yellow if a color is somehow one it doesn't know, rather than failing", () => {
    expect(noteColor("mauve" as never).name).toBe("yellow");
  });

  it("wraps its text inside the card and grows downward as more is written", () => {
    const short = createNote({ position: at, text: "hi" });
    expect(noteLayout(short).height).toBe(short.size.height);
    const long = createNote({ position: at, text: "word ".repeat(200) });
    const laid = noteLayout(long);
    expect(laid.width).toBe(long.size.width);
    expect(laid.height).toBeGreaterThan(long.size.height);
    expect(laid.lines.length).toBeGreaterThan(5);
  });

  it("has all four sides to drag, and resizing sets its size (never under the least)", () => {
    const n = createNote({ position: { x: 0, y: 0 } });
    expect(sidesOf(n)).toEqual(["n", "e", "s", "w"]);
    const bigger = resizeChange(n, resizeBy(n, 2, { x: 300, y: 260 }, false));
    expect(bigger).toMatchObject({ kind: "update", patch: { size: { width: 300, height: 260 } } });
    const tiny = resizeChange(n, resizeBy(n, 2, { x: 5, y: 5 }, false));
    expect(tiny).toMatchObject({ patch: { size: { width: NOTE_MIN_SIZE, height: NOTE_MIN_SIZE } } });
  });
});

describe("sticky notes by voice and the command box (P9)", () => {
  function board() {
    const workspace = createWorkspace();
    const edited: unknown[][] = [];
    const ctx = {
      workspace,
      canvas: null,
      read() {},
      editOnBoard: (...args: unknown[]) => edited.push(args),
    } as unknown as BoardContext;
    const run = (command: Parameters<typeof runBoardCommand>[0]) => runBoardCommand(command, ctx);
    const notes = () =>
      Object.values(workspace.store.getState().doc.objects).filter((o): o is Note => o.type === "note");
    return { workspace, run, edited, notes };
  }

  it("adds a note and opens it for typing, or adds one with the words said", () => {
    const { run, edited, notes } = board();
    expect(run({ kind: "addNote", words: "", color: "blue" })).toMatchObject({ ok: true });
    expect(notes()).toHaveLength(1);
    expect(notes()[0]).toMatchObject({ color: "blue", text: "" });
    expect(edited).toEqual([[notes()[0]!.id]]);
    run({ kind: "addNote", words: "check my work" });
    expect(notes().map((n) => n.text)).toContain("Check my work");
    expect(edited).toHaveLength(1);
  });

  it("recolors the selected notes, or the only note, and says what to select otherwise", () => {
    const { workspace, run, notes } = board();
    expect(run({ kind: "noteColor", color: "pink" })).toMatchObject({ ok: false });
    run({ kind: "addNote", words: "a" });
    run({ kind: "noteColor", color: "pink" });
    expect(notes()[0]!.color).toBe("pink");
    run({ kind: "addNote", words: "b" });
    workspace.actions.select([]);
    expect(run({ kind: "noteColor", color: "green" })).toMatchObject({ ok: false });
    workspace.actions.select(notes().map((n) => n.id));
    expect(run({ kind: "noteColor", color: "green" })).toMatchObject({ ok: true });
    expect(notes().map((n) => n.color)).toEqual(["green", "green"]);
    workspace.actions.undo();
    expect(notes().map((n) => n.color)).toEqual(["pink", "yellow"]);
  });

  it("is chosen by name as a sticky note, apart from text boxes", () => {
    const { workspace, run } = board();
    workspace.actions.addText({ text: "t", position: at });
    run({ kind: "addNote", words: "n" });
    run({ kind: "select", target: { by: "name", name: "sticky note" } });
    const picked = workspace.store.getState().selection.map((id) => workspace.store.getState().doc.objects[id]!.type);
    expect(picked).toEqual(["note"]);
  });
});

describe("any board with notes survives being saved and loaded", () => {
  it("keeps every note exactly", () => {
    fc.assert(
      fc.property(fc.constantFrom(...NOTE_COLORS), fc.string({ maxLength: 40 }), (color, text) => {
        const n = createNote({ id: "n", position: at, color, text });
        expect(validateObject(JSON.parse(JSON.stringify(n)), "n")).toEqual(n);
      }),
    );
  });
});
