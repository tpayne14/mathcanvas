import { describe, expect, it } from "vitest";
import {
  createFrame,
  createGraph,
  createShape,
  createSystem,
  createTable,
  createNote,
  createText,
  createTiles,
} from "../../doc/factories";
import { barActions, showsMoveAndResize, type BarContext } from "./contextBarActions";

const can = {
  edit: true,
  command: true,
  describe: true,
  replace: true,
  rename: true,
  fontSize: true,
  align: true,
  read: true,
};
const context = (objects: BarContext["objects"], more: Partial<BarContext> = {}): BarContext => ({
  objects,
  simple: false,
  can,
  moveAndResize: false,
  squareGraph: false,
  frameHasContents: false,
  ...more,
});

const text = createText({ id: "t", text: "hi", position: { x: 0, y: 0 } });
const shape = createShape({ id: "s", kind: "rectangle", position: { x: 0, y: 0 } });
const words = createShape({ id: "w", kind: "rectangle", position: { x: 0, y: 0 }, text: "hello" });
const frame = createFrame({ id: "f", position: { x: 0, y: 0 }, size: { width: 100, height: 100 } });
const graph = createGraph({ id: "g", position: { x: 0, y: 0 } });

describe("what a context bar offers", () => {
  it("ends with Read aloud, More and Delete", () => {
    for (const o of [text, shape, frame, graph]) {
      const list = barActions(context([o]));
      expect(list.slice(-3)).toEqual(["readAloud", "more", "delete"]);
    }
  });

  it("offers Move and resize only when asked to (a motor setting)", () => {
    expect(barActions(context([text]))).not.toContain("move");
    expect(barActions(context([text], { moveAndResize: true }))).toContain("move");
  });

  it("offers the text size (A+ and A−) on a text, and on a shape only when it has words", () => {
    expect(barActions(context([text]))).toContain("textSize");
    expect(barActions(context([shape]))).not.toContain("textSize");
    expect(barActions(context([shape]))).not.toContain("editShapeText");
    expect(barActions(context([words]))).toEqual(expect.arrayContaining(["editShapeText", "textSize"]));
  });

  it("offers Make square on a graph only when its plane isn't square", () => {
    expect(barActions(context([graph]))).toContain("makeSquare");
    expect(barActions(context([graph], { squareGraph: true }))).not.toContain("makeSquare");
  });

  it("offers Empty frame only when something is in the frame", () => {
    expect(barActions(context([frame]))).not.toContain("emptyFrame");
    expect(barActions(context([frame], { frameHasContents: true }))).toContain("emptyFrame");
  });

  it("keeps each action out when the bar can't carry it out", () => {
    const none = { ...can, command: false, edit: false, read: false, fontSize: false };
    expect(barActions(context([graph], { can: none }))).toEqual(["describe", "more", "delete"]);
    expect(barActions(context([createTiles({ id: "x", position: { x: 0, y: 0 } })], { can: none }))).toEqual([
      "more",
      "delete",
    ]);
  });
});

describe("a table's bar (item 57)", () => {
  const table = createTable({ id: "tb", position: { x: 0, y: 0 } });

  it("offers Swap rows and columns beside Edit table, unless the table is locked or the bar can't run commands", () => {
    expect(barActions(context([table]))).toEqual(expect.arrayContaining(["editTable", "swapTable"]));
    expect(barActions(context([{ ...table, locked: true }]))).not.toContain("swapTable");
    expect(barActions(context([table], { can: { ...can, command: false } }))).not.toContain("swapTable");
  });
});

describe("a system's bar (P6)", () => {
  const system = createSystem({ id: "sys", position: { x: 0, y: 0 }, functions: ["y=x", "y=2x"] });
  const one = createSystem({ id: "one", position: { x: 0, y: 0 }, functions: ["y=x"] });

  it("offers Edit, Add function, Link to graph, Delete function, Solve, text size, Read aloud, More and Delete", () => {
    expect(barActions(context([system]))).toEqual([
      "edit",
      "addFunction",
      "linkSystem",
      "removeFunction",
      "solve",
      "textSize",
      "readAloud",
      "more",
      "delete",
    ]);
  });

  it("offers no Delete function when only one is left", () => {
    expect(barActions(context([one]))).not.toContain("removeFunction");
    expect(barActions(context([one]))).toContain("addFunction");
  });

  it("shares the text size with a text, and nothing of its own with a selection of several", () => {
    const list = barActions(context([system, text]));
    expect(list).toContain("textSize");
    expect(list).not.toContain("addFunction");
    expect(list).not.toContain("linkSystem");
  });
});

describe("a sticky note's bar (P9)", () => {
  const note = createNote({ id: "n", position: { x: 0, y: 0 }, text: "hi" });
  const other = createNote({ id: "n2", position: { x: 0, y: 0 }, color: "pink" });

  it("offers Edit, Note color, the text size, Read aloud, More and Delete", () => {
    expect(barActions(context([note]))).toEqual(["editText", "noteColor", "textSize", "readAloud", "more", "delete"]);
  });

  it("offers the color for several notes together, but not mixed with other objects", () => {
    expect(barActions(context([note, other]))).toContain("noteColor");
    expect(barActions(context([note, text]))).not.toContain("noteColor");
    expect(barActions(context([note], { can: { ...can, command: false } }))).not.toContain("noteColor");
  });
});

describe("Move and resize", () => {
  const base = { scanning: "off" as const, dwell: false, activeProfile: "", buttonSize: "compact" as const };
  it("shows for switch scanning, dwell, a larger button size and the motor profiles, not otherwise", () => {
    expect(showsMoveAndResize(base)).toBe(false);
    expect(showsMoveAndResize({ ...base, scanning: "two" })).toBe(true);
    expect(showsMoveAndResize({ ...base, dwell: true })).toBe(true);
    expect(showsMoveAndResize({ ...base, buttonSize: "accessible" })).toBe(true);
    expect(showsMoveAndResize({ ...base, buttonSize: "largest" })).toBe(true);
    expect(showsMoveAndResize({ ...base, activeProfile: "ready-switch" })).toBe(true);
    expect(showsMoveAndResize({ ...base, activeProfile: "ready-eye-gaze" })).toBe(true);
    expect(showsMoveAndResize({ ...base, activeProfile: "ready-keyboard-only" })).toBe(false);
  });

  describe("a selection of several objects", () => {
    const table = createTable({ id: "tb", position: { x: 0, y: 0 } });
    const graph2 = createGraph({ id: "g2", position: { x: 0, y: 0 } });

    it("offers the text size only when every object has text (a shape and a text: yes; a text and a graph: no)", () => {
      expect(barActions(context([text, words]))).toContain("textSize");
      expect(barActions(context([text, shape]))).not.toContain("textSize");
      expect(barActions(context([text, graph]))).not.toContain("textSize");
    });

    it("offers the selection's own actions and none that belong to one object", () => {
      const list = barActions(context([graph, graph2]));
      expect(list).toEqual(["align", "readAloud", "more", "delete"]);
      for (const mixed of [
        [shape, text],
        [graph, table],
        [text, words, frame],
      ]) {
        const l = barActions(context(mixed));
        expect(l).toEqual(expect.arrayContaining(["align", "more", "delete"]));
        for (const single of ["edit", "solve", "listen", "makeSquare", "editText", "editTable", "describe", "rename"])
          expect(l).not.toContain(single);
      }
    });

    it("still offers Move and resize on a selection when a motor setting is on", () => {
      expect(barActions(context([text, shape], { moveAndResize: true }))).toContain("move");
    });
  });
});
