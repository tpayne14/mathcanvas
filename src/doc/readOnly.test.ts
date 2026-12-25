import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createWorkspace } from "./workspace";
import { createShape } from "./factories";

describe("a board that is read-only", () => {
  const board = () => {
    const ws = createWorkspace(() => true);
    ws.actions.addObjects([createShape({ kind: "rectangle", position: { x: 0, y: 0 } })]);
    return ws;
  };

  it("refuses every change from here: add, move, remove, undo, redo", () => {
    const ws = board();
    const [shape] = Object.values(ws.store.getState().doc.objects);
    ws.actions.setReadOnly(true);
    const before = ws.store.getState().doc;
    ws.actions.addObjects([createShape({ kind: "rectangle", position: { x: 5, y: 5 } })]);
    expect(ws.actions.moveBy([shape!.id], 10, 10)).toBe(false);
    expect(ws.actions.remove([shape!.id])).toBe(false);
    expect(ws.store.getState().undo()).toBe(false);
    expect(ws.store.getState().redo()).toBe(false);
    expect(ws.store.getState().doc).toBe(before);
  });

  it("still takes in what comes from the server, and works again when turned off", () => {
    const ws = board();
    ws.actions.setReadOnly(true);
    // Another copy of the board makes a change, which arrives as an update.
    const other = createWorkspace(() => true);
    Y.applyUpdate(other.store.getState().ydoc, Y.encodeStateAsUpdate(ws.store.getState().ydoc));
    other.actions.addObjects([createShape({ kind: "ellipse", position: { x: 50, y: 50 } })]);
    ws.store
      .getState()
      .restore(Y.encodeStateAsUpdate(other.store.getState().ydoc, Y.encodeStateVector(ws.store.getState().ydoc)), "x");
    expect(ws.store.getState().doc.order).toHaveLength(2);
    ws.actions.setReadOnly(false);
    ws.actions.addObjects([createShape({ kind: "rectangle", position: { x: 1, y: 1 } })]);
    expect(ws.store.getState().doc.order).toHaveLength(3);
  });
});
