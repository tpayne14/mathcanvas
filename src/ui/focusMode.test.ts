import { beforeEach, describe, expect, it } from "vitest";
import { createShape } from "../doc/factories";
import { emptyDocument, type DocObject, type WorkspaceDocument } from "../doc/types";
import { endFocus, moveFocus, startFocus, useFocusMode } from "./focusMode";

const rect = (id: string, y: number): DocObject =>
  createShape({ id, kind: "rectangle", position: { x: 0, y }, size: { width: 100, height: 40 } });

function docOf(objects: DocObject[]): WorkspaceDocument {
  return {
    ...emptyDocument(),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

const doc = docOf([rect("c", 400), rect("a", 0), rect("b", 200)]);

describe("focus mode", () => {
  beforeEach(() => endFocus());

  it("starts on the selected object, or the first in reading order, and says where it is", () => {
    expect(startFocus(doc, []).id).toBe("a");
    endFocus();
    const out = startFocus(doc, ["b"]);
    expect(out.id).toBe("b");
    expect(out.message).toMatch(/problem 2 of 3$/);
    expect(useFocusMode.getState()).toMatchObject({ on: true, id: "b" });
  });

  it("moves along the reading order, not the stacking order, and stops at the ends in words", () => {
    startFocus(doc, []);
    expect(moveFocus(doc, -1)).toMatchObject({ ok: false, message: "That's the first problem." });
    expect(moveFocus(doc, 1).id).toBe("b");
    expect(moveFocus(doc, 1).id).toBe("c");
    expect(moveFocus(doc, 1)).toMatchObject({ ok: false, message: "That's the last problem." });
    expect(useFocusMode.getState().id).toBe("c");
  });

  it("says so on an empty board, and when moved with focus off", () => {
    expect(startFocus(docOf([]), [])).toEqual({ ok: false, message: "There's nothing on the board to focus on." });
    expect(useFocusMode.getState().on).toBe(false);
    expect(moveFocus(doc, 1).message).toMatch(/Focus mode is off/);
  });

  it("copes with the focused object being deleted", () => {
    startFocus(doc, ["b"]);
    expect(moveFocus(docOf([rect("a", 0)]), 1)).toMatchObject({ ok: false, message: expect.stringMatching(/gone/) });
  });

  it("turns off, and says if it already was", () => {
    startFocus(doc, []);
    expect(endFocus()).toEqual({ ok: true, message: "Focus mode off" });
    expect(useFocusMode.getState()).toMatchObject({ on: false, id: null });
    expect(endFocus().ok).toBe(false);
  });
});
