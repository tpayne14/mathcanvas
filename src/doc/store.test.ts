import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { createShape } from "./factories";
import { createWorkspaceStore, HISTORY_LIMIT } from "./store";

function setup() {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  return { store, actions, state: () => store.getState() };
}

describe("workspace store and actions", () => {
  it("adds, undoes and redoes with spoken labels", () => {
    const { actions, state } = setup();
    const rect = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    expect(rect.label).toBe("Rectangle 1");
    expect(state().lastEvent).toMatchObject({ kind: "do", label: "Added Rectangle 1" });
    expect(state().selection).toEqual([rect.id]);

    expect(actions.undo()).toBe(true);
    expect(state().doc.order).toEqual([]);
    expect(state().selection).toEqual([]);
    expect(state().lastEvent).toMatchObject({ kind: "undo", label: "Added Rectangle 1" });

    expect(actions.redo()).toBe(true);
    expect(state().doc.order).toEqual([rect.id]);
    expect(state().lastEvent).toMatchObject({ kind: "redo" });
  });

  it("clears redo history when a new change is made", () => {
    const { actions, state } = setup();
    actions.addText({ text: "a", position: { x: 0, y: 0 } });
    actions.undo();
    expect(state().future).toHaveLength(1);
    actions.addText({ text: "b", position: { x: 0, y: 0 } });
    expect(state().future).toHaveLength(0);
    expect(actions.redo()).toBe(false);
  });

  it("does not record no-op changes", () => {
    const { actions, state } = setup();
    const rect = actions.addShape({ kind: "rectangle", position: { x: 5, y: 5 } });
    expect(actions.moveTo(rect.id, { x: 5, y: 5 })).toBe(false);
    expect(state().past).toHaveLength(1);
  });

  it("numbers automatic labels without reusing a taken number", () => {
    const { actions } = setup();
    const one = actions.addShape({ kind: "ellipse", position: { x: 0, y: 0 } });
    const two = actions.addShape({ kind: "ellipse", position: { x: 0, y: 0 } });
    actions.remove([one.id]);
    const three = actions.addShape({ kind: "ellipse", position: { x: 0, y: 0 } });
    expect([one.label, two.label, three.label]).toEqual(["Ellipse 1", "Ellipse 2", "Ellipse 3"]);
  });

  it("keeps a label the student typed", () => {
    const { actions } = setup();
    const shape = actions.addShape({ kind: "diamond", position: { x: 0, y: 0 }, label: "Decision" });
    expect(shape.label).toBe("Decision");
  });

  it("caps undo history", () => {
    const { actions, state } = setup();
    const rect = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) actions.moveTo(rect.id, { x: i, y: 0 });
    expect(state().past).toHaveLength(HISTORY_LIMIT);
  });

  it("drops deleted objects from the selection", () => {
    const { actions, state } = setup();
    const a = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const b = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    actions.select([a.id, b.id]);
    actions.remove([a.id]);
    expect(state().selection).toEqual([b.id]);
  });

  it("moves several objects as one undoable step", () => {
    const { actions, state } = setup();
    const a = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const b = actions.addShape({ kind: "rectangle", position: { x: 100, y: 0 } });
    actions.moveBy([a.id, b.id], 10, 5);
    expect(state().lastEvent?.label).toBe("Moved 2 objects");
    expect(state().doc.objects[b.id]?.position).toEqual({ x: 110, y: 5 });
    actions.undo();
    expect(state().doc.objects[b.id]?.position).toEqual({ x: 100, y: 0 });
  });

  it("scales line points when an arrow is resized", () => {
    const { actions, state } = setup();
    const arrow = actions.addShape({ kind: "arrow", position: { x: 0, y: 0 }, size: { width: 100, height: 50 } });
    actions.resize(arrow.id, { width: 200, height: 25 });
    const after = state().doc.objects[arrow.id];
    expect(after?.type === "shape" && after.points).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 25 },
    ]);
  });

  it("logs every command", () => {
    const { actions, state } = setup();
    const t = actions.addText({ text: "2x = 4", position: { x: 0, y: 0 } });
    actions.setText(t.id, "x = 2");
    actions.undo();
    expect(state().log.map((l) => `${l.kind}:${l.command}`)).toEqual(["do:add", "do:update", "undo:update"]);
  });

  it("replaces the document undoably and clears the board", () => {
    const { actions, state } = setup();
    actions.addText({ text: "keep me", position: { x: 0, y: 0 } });
    const before = state().doc;
    expect(actions.clear()).toBe(true);
    expect(state().doc.order).toEqual([]);
    actions.undo();
    expect(state().doc).toBe(before);
    expect(actions.clear()).toBe(true);
    expect(actions.clear()).toBe(false);
  });

  it("load resets history without an undo step", () => {
    const { store, actions, state } = setup();
    actions.addText({ text: "old", position: { x: 0, y: 0 } });
    store.getState().load({ schemaVersion: 1, objects: {}, order: [] });
    expect(state().past).toHaveLength(0);
    expect(actions.undo()).toBe(false);
  });
});

describe("applyChanges (from the canvas)", () => {
  it("turns several canvas changes into one undo step with a clear label", () => {
    const { actions, state } = setup();
    const a = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const drawn = createShape({ kind: "ellipse", position: { x: 50, y: 50 } });

    actions.applyChanges([{ kind: "add", object: drawn }]);
    expect(state().lastEvent?.label).toBe("Drew Ellipse 1");

    actions.applyChanges([{ kind: "update", id: a.id, patch: { position: { x: 30, y: 30 } } }]);
    expect(state().lastEvent?.label).toBe("Moved Rectangle 1");

    actions.applyChanges([
      { kind: "delete", id: a.id },
      { kind: "update", id: drawn.id, patch: { size: { width: 10, height: 10 } } },
    ]);
    expect(state().lastEvent?.label).toBe("Changed 2 objects");
    expect(state().doc.order).toEqual([drawn.id]);

    actions.undo();
    expect(state().doc.order).toEqual([a.id, drawn.id]);
  });

  it("ignores changes that no longer apply", () => {
    const { actions, state } = setup();
    const a = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const past = state().past.length;
    expect(
      actions.applyChanges([
        { kind: "update", id: "gone", patch: { position: { x: 1, y: 1 } } },
        { kind: "delete", id: "gone" },
        { kind: "add", object: a },
      ]),
    ).toBe(false);
    expect(state().past).toHaveLength(past);
  });

  it("applies a stacking-order change, tolerating ids it doesn't know", () => {
    const { actions, state } = setup();
    const a = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const b = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    actions.applyChanges([{ kind: "reorder", order: [b.id, "unknown", a.id] }]);
    expect(state().doc.order).toEqual([b.id, a.id]);
    expect(state().lastEvent?.label).toBe("Changed the stacking order");
  });
});
