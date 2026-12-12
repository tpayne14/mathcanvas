import { describe, expect, it } from "vitest";
import { BOARD_CLIPBOARD, clipboardText, copiedObjects, pasteCopies, readClipboard } from "./clipboard";
import { createFrame, createShape, createText } from "./factories";
import type { Shape } from "./types";
import { documentOf } from "../test/documents";

/** Copy, cut and paste on the new board, and what copy as picture takes (1.8's board-only part). */

const box = (id: string, x: number, frameId?: string) => ({
  ...createShape({ id, kind: "rectangle", position: { x, y: 0 }, size: { width: 50, height: 50 } }),
  ...(frameId ? { frameId } : {}),
});

describe("what a copy takes", () => {
  const doc = documentOf([
    createFrame({ id: "f", position: { x: 0, y: 0 }, size: { width: 300, height: 200 } }),
    box("a", 10, "f"),
    box("b", 400),
  ]);

  it("the whole board, bottom first, when nothing is selected (or only what's gone)", () => {
    expect(copiedObjects(doc, []).map((o) => o.id)).toEqual(["f", "a", "b"]);
    expect(copiedObjects(doc, ["gone"]).map((o) => o.id)).toEqual(["f", "a", "b"]);
  });

  it("the selection, with what's inside a frame in it, in stacking order", () => {
    expect(copiedObjects(doc, ["b"]).map((o) => o.id)).toEqual(["b"]);
    expect(copiedObjects(doc, ["b", "f"]).map((o) => o.id)).toEqual(["f", "a", "b"]);
    expect(copiedObjects(doc, ["a"]).map((o) => o.id)).toEqual(["a"]);
  });
});

describe("the board's clipboard", () => {
  const doc = documentOf([
    createFrame({ id: "f", position: { x: 0, y: 0 }, size: { width: 300, height: 200 } }),
    box("a", 10, "f"),
    box("b", 400),
    {
      ...createShape({
        id: "arrow",
        kind: "arrow",
        position: { x: 60, y: 25 },
        points: [
          { x: 0, y: 0 },
          { x: 332, y: 0 },
        ],
      }),
      from: "a",
      to: "b",
    } as Shape,
  ]);

  it("reads back what it wrote, and nothing from other text or junk", () => {
    const objects = copiedObjects(doc, ["a", "b"]);
    expect(readClipboard(clipboardText(objects))).toEqual(objects);
    expect(readClipboard("x^2+1")).toEqual([]);
    expect(readClipboard(`{"type":"${BOARD_CLIPBOARD}","objects":"no"}`)).toEqual([]);
    expect(readClipboard(`{"type":"${BOARD_CLIPBOARD}"`)).toEqual([]);
  });

  it("leaves out anything that isn't a valid object, as a loaded board does", () => {
    const bad = JSON.stringify({
      type: BOARD_CLIPBOARD,
      objects: [
        { ...createText({ id: "t", text: "ok", position: { x: 0, y: 0 } }) },
        { id: "x", type: "script", position: { x: 0, y: 0 } },
        { id: "p", type: "image", src: "https://example.com/a.png", position: { x: 0, y: 0 } },
        null,
      ],
    });
    expect(readClipboard(bad).map((o) => o.id)).toEqual(["t"]);
  });

  it("pastes copies with new ids, a little way off, keeping frames and joins among themselves", () => {
    let n = 0;
    const copies = pasteCopies(copiedObjects(doc, ["f", "arrow"]), 24, () => `new${++n}`);
    expect(copies.map((o) => o.id)).toEqual(["new1", "new2", "new3"]);
    const [frame, inside, arrow] = copies as [Shape, Shape, Shape];
    expect(frame.position).toEqual({ x: 24, y: 24 });
    expect(inside.frameId).toBe("new1");
    // Joined to a (copied) but not to b (not copied).
    expect(arrow.from).toBe("new2");
    expect(arrow).not.toHaveProperty("to");
    // On its own, a copy of something in a frame is in no frame.
    expect(pasteCopies(copiedObjects(doc, ["a"]))[0]).not.toHaveProperty("frameId");
  });

  it("goes on the page it is pasted to, never the page it came from", () => {
    const paged = documentOf([{ ...box("a", 10), page: "pb" }]);
    const [copy] = pasteCopies(copiedObjects(paged, ["a"]));
    expect(copy).not.toHaveProperty("page");
  });
});
