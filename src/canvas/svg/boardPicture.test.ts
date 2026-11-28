import { describe, expect, it, vi } from "vitest";
import { createFrame, createShape } from "../../doc/factories";
import { documentOf } from "../../test/documents";
import { copiedObjects } from "./boardPicture";

vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));

/** What "Copy to clipboard as PNG" (and SVG) takes on the new board (1.8's board-only part). */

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
