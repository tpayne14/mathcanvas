import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { createShape } from "./factories";
import { createWorkspaceStore, HISTORY_LIMIT } from "./store";
import type { Graph } from "./types";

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
    expect([one.label, two.label, three.label]).toEqual(["Oval 1", "Oval 2", "Oval 3"]);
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
    expect(state().lastEvent?.label).toBe("Drew Oval 1");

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

describe("equation and graph actions", () => {
  it("edits an equation and announces it in words", () => {
    const { actions, state } = setup();
    const eq = actions.addEquation({ latex: "x+1=2", position: { x: 0, y: 0 } });
    expect(state().lastEvent?.label).toBe("Added equation x plus 1 equals 2");
    actions.setLatex(eq.id, "x=1");
    expect(state().lastEvent?.label).toBe("Changed equation to x equals 1");
  });

  it("adds sliders for new letters and keeps values of letters still in use", () => {
    const { actions, state } = setup();
    const g = actions.addGraph({ position: { x: 0, y: 0 }, functions: ["y=mx"] });
    actions.setParameter(g.id, "m", 3);
    const fnId = (state().doc.objects[g.id] as Graph).functions[0]!.id;
    actions.updateGraphFunction(g.id, fnId, { latex: "y=mx+b" });
    const graph = state().doc.objects[g.id] as Graph;
    expect(graph.parameters.map((p) => [p.name, p.value])).toEqual([
      ["b", 1],
      ["m", 3],
    ]);
  });

  it("merges a burst of slider moves into one undo step", () => {
    const { actions, state } = setup();
    const g = actions.addGraph({ position: { x: 0, y: 0 }, functions: ["y=mx"] });
    const before = state().past.length;
    for (const v of [1.1, 1.2, 1.3, 1.4]) actions.setParameter(g.id, "m", v);
    expect(state().past.length).toBe(before + 1);
    expect(state().lastEvent?.label).toBe("Set m to 1.4 on Graph 1");
    actions.undo();
    expect((state().doc.objects[g.id] as Graph).parameters[0]!.value).toBe(1);
    actions.redo();
    expect((state().doc.objects[g.id] as Graph).parameters[0]!.value).toBe(1.4);
  });

  it("clamps slider values to the slider's range", () => {
    const { actions, state } = setup();
    const g = actions.addGraph({ position: { x: 0, y: 0 }, functions: ["y=mx"] });
    actions.setParameter(g.id, "m", 99);
    expect((state().doc.objects[g.id] as Graph).parameters[0]!.value).toBe(10);
    expect(actions.setParameterRange(g.id, "m", { min: 5, max: 1 })).toBe(false);
  });

  it("widens a slider's range to fit a value typed exactly, in one undo step", () => {
    const { actions, state } = setup();
    const g = actions.addGraph({ position: { x: 0, y: 0 }, functions: ["y=mx"] });
    const m = () => (state().doc.objects[g.id] as Graph).parameters[0]!;
    expect(actions.typeParameter(g.id, "m", 2.5)).toBe(true);
    expect(state().lastEvent?.label).toBe("Set m to 2.5 on Graph 1");
    actions.typeParameter(g.id, "m", 15);
    expect(m()).toMatchObject({ value: 15, min: -10, max: 15 });
    expect(state().lastEvent?.label).toBe("Set m to 15 on Graph 1; its slider now goes up to 15");
    actions.typeParameter(g.id, "m", -20);
    expect(m()).toMatchObject({ value: -20, min: -20, max: 15 });
    expect(state().lastEvent?.label).toBe("Set m to -20 on Graph 1; its slider now goes down to -20");
    actions.undo();
    expect(m()).toMatchObject({ value: 15, min: -10, max: 15 });
    expect(actions.typeParameter(g.id, "m", Number.NaN)).toBe(false);
  });

  it("adds, moves, renames and removes points with clear labels", () => {
    const { actions, state } = setup();
    const g = actions.addGraph({ position: { x: 0, y: 0 } });
    actions.addPlotPoint(g.id, { x: 1, y: 2 });
    actions.addPlotPoint(g.id, { x: 3, y: 4 });
    const [a, b] = (state().doc.objects[g.id] as Graph).plotPoints;
    expect([a!.name, b!.name]).toEqual(["A", "B"]);
    actions.movePlotPoint(g.id, a!.id, { x: 5, y: 6 });
    expect(state().lastEvent?.label).toBe("Moved point A to (5, 6)");
    actions.renamePlotPoint(g.id, b!.id, "Peak");
    actions.removePlotPoint(g.id, a!.id);
    expect((state().doc.objects[g.id] as Graph).plotPoints.map((p) => p.name)).toEqual(["Peak"]);
  });

  it("zooms and pans the graph view", () => {
    const { actions, state } = setup();
    const g = actions.addGraph({ position: { x: 0, y: 0 } });
    actions.zoomGraph(g.id, 2);
    expect((state().doc.objects[g.id] as Graph).viewport).toEqual({ xMin: -5, xMax: 5, yMin: -5, yMax: 5 });
    actions.panGraph(g.id, 0.5, 0);
    expect((state().doc.objects[g.id] as Graph).viewport.xMin).toBe(0);
    expect(actions.setViewport(g.id, { xMin: 1, xMax: 1, yMin: 0, yMax: 1 })).toBe(false);
    actions.resetGraphView(g.id);
    expect((state().doc.objects[g.id] as Graph).viewport).toEqual({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
  });
});
