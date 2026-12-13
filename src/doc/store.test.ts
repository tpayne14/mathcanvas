import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { createFrame, createGraphFunction, createShape } from "./factories";
import { squaredGraph, STANDARD_VIEWPORT } from "./mathActions";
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

describe("frames", () => {
  function twoShapes() {
    const ws = setup();
    const rect = ws.actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const oval = ws.actions.addShape({ kind: "ellipse", position: { x: 200, y: 0 } });
    return { ...ws, rect, oval };
  }
  const box = { position: { x: -16, y: -16 }, size: { width: 392, height: 132 } };

  it("keeps a frame wrapped on the canvas, named and holding its objects, as one undo step", () => {
    const { actions, state, rect, oval } = twoShapes();
    const frame = createFrame({ id: "fr", ...box });
    actions.applyChanges([
      { kind: "update", id: rect.id, patch: { frameId: "fr" } },
      { kind: "update", id: oval.id, patch: { frameId: "fr" } },
      { kind: "add", object: frame },
    ]);
    expect(state().doc.objects.fr).toMatchObject({ type: "frame", label: "Frame 1" });
    expect(state().doc.objects[rect.id]).toMatchObject({ frameId: "fr" });
    expect(state().lastEvent?.label).toBe("Put 2 objects in a new frame, Frame 1");

    actions.undo();
    expect(state().doc.objects.fr).toBeUndefined();
    expect(state().doc.objects[rect.id]).not.toHaveProperty("frameId");
    expect(state().doc.objects[oval.id]).not.toHaveProperty("frameId");
    actions.redo();
    expect(state().doc.objects[oval.id]).toMatchObject({ frameId: "fr" });
  });

  it("announces things dragged into and out of a frame, and a frame moved or deleted on the canvas", () => {
    const { actions, state, rect, oval } = twoShapes();
    const frame = actions.wrapInFrame([rect.id], { minX: 0, minY: 0, maxX: 160, maxY: 100 })!;
    actions.applyChanges([{ kind: "update", id: oval.id, patch: { position: { x: 100, y: 20 }, frameId: frame.id } }]);
    expect(state().lastEvent?.label).toBe("Moved Oval 1 into Frame 1");
    actions.applyChanges([{ kind: "update", id: rect.id, patch: { frameId: null } }]);
    expect(state().lastEvent?.label).toBe("Took Rectangle 1 out of Frame 1");
    actions.applyChanges([
      { kind: "update", id: frame.id, patch: { position: { x: 0, y: 50 } } },
      { kind: "update", id: oval.id, patch: { position: { x: 100, y: 86 } } },
    ]);
    expect(state().lastEvent?.label).toBe("Moved Frame 1 and the object in it");
    // Its name typed on the board.
    actions.applyChanges([{ kind: "update", id: frame.id, patch: { label: "Warm-up" } }]);
    expect(state().lastEvent?.label).toBe("Renamed Frame 1 to Warm-up");
    actions.applyChanges([{ kind: "update", id: frame.id, patch: { label: "Frame 1" } }]);
    actions.applyChanges([
      { kind: "update", id: oval.id, patch: { frameId: null } },
      { kind: "delete", id: frame.id },
    ]);
    expect(state().lastEvent?.label).toBe("Deleted Frame 1. The object in it stayed on the board");
    expect(state().doc.order).toEqual([rect.id, oval.id]);
  });

  it("gives a frame pasted on the canvas a name of its own, unless someone named it", () => {
    const { actions, state, rect } = twoShapes();
    const frame = actions.wrapInFrame([rect.id], { minX: 0, minY: 0, maxX: 160, maxY: 100 })!;
    // Excalidraw copies the name along with the frame.
    actions.applyChanges([{ kind: "add", object: { ...frame, id: "copy" } }]);
    expect(state().doc.objects.copy?.label).toBe("Frame 2");
    actions.rename(frame.id, "Warm-up");
    actions.applyChanges([{ kind: "add", object: { ...frame, id: "copy2", label: "Warm-up" } }]);
    expect(state().doc.objects.copy2?.label).toBe("Warm-up");
  });

  it("puts objects in a new frame from the details panel, one undo step, the frame selected", () => {
    const { actions, state, rect, oval } = twoShapes();
    const frame = actions.wrapInFrame([rect.id, oval.id], { minX: 0, minY: 0, maxX: 360, maxY: 100 })!;
    expect(frame).toMatchObject({ label: "Frame 1", ...box });
    expect(state().selection).toEqual([frame.id]);
    expect(state().lastEvent?.label).toBe("Put 2 objects in a new frame, Frame 1");
    actions.undo();
    expect(state().doc.order).toEqual([rect.id, oval.id]);
    expect(state().doc.objects[rect.id]).not.toHaveProperty("frameId");
  });

  it("puts objects in a frame and takes them out", () => {
    const { actions, state, rect, oval } = twoShapes();
    const frame = actions.wrapInFrame([rect.id], { minX: 0, minY: 0, maxX: 160, maxY: 100 })!;
    expect(actions.putInFrame([oval.id], frame.id)).toBe(true);
    expect(state().lastEvent?.label).toBe("Put Oval 1 in Frame 1");
    expect(actions.putInFrame([oval.id], frame.id)).toBe(false);
    expect(actions.putInFrame([rect.id, oval.id], null)).toBe(true);
    expect(state().lastEvent?.label).toBe("Took 2 objects out of Frame 1");
    expect(actions.putInFrame([rect.id], "not-a-frame")).toBe(false);
    expect(actions.putInFrame([frame.id], frame.id)).toBe(false);
  });

  it("moves what's in a frame along with it, and keeps it on the board when the frame is deleted", () => {
    const { actions, state, rect, oval } = twoShapes();
    const frame = actions.wrapInFrame([rect.id, oval.id], { minX: 0, minY: 0, maxX: 360, maxY: 100 })!;
    actions.moveTo(frame.id, { x: 0, y: 0 });
    expect(state().doc.objects[rect.id]!.position).toEqual({ x: 16, y: 16 });
    expect(state().doc.objects[oval.id]!.position).toEqual({ x: 216, y: 16 });
    expect(state().lastEvent?.label).toBe("Moved Frame 1 to (0, 0), with the 2 objects in it");
    actions.moveBy([frame.id, rect.id], 10, 0);
    expect(state().doc.objects[rect.id]!.position).toEqual({ x: 26, y: 16 });
    actions.undo();
    actions.undo();
    expect(state().doc.objects[rect.id]!.position).toEqual({ x: 0, y: 0 });

    expect(actions.rotate(frame.id, 45)).toBe(false);
    actions.remove([frame.id]);
    expect(state().lastEvent?.label).toBe("Deleted Frame 1. The 2 objects in it stayed on the board");
    expect(state().doc.order).toEqual([rect.id, oval.id]);
    expect(state().doc.objects[rect.id]).not.toHaveProperty("frameId");
    actions.undo();
    expect(state().doc.objects[rect.id]).toMatchObject({ frameId: frame.id });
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

describe("making a graph square", () => {
  it("squares its plot with the same area, and the same scale on both axes, in one undo step", () => {
    const { actions, state } = setup();
    const graph = actions.addGraph({
      position: { x: 0, y: 0 },
      functions: ["x^2+y^2=25"],
      size: { width: 400, height: 225 },
    });
    actions.setViewport(graph.id, { xMin: -10, xMax: 10, yMin: -5, yMax: 5 });
    expect(actions.squareGraph(graph.id, 0)).toBe(true);
    const squared = state().doc.objects[graph.id] as Graph;
    expect(squared.size).toEqual({ width: 300, height: 300 });
    expect(squared.position).toEqual({ x: 0, y: 0 });
    // The narrower range widens to match: nothing that showed is cut off.
    expect(squared.viewport).toEqual({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
    expect(state().lastEvent?.label).toBe("Made Graph 1 square, showing x from -10 to 10 and y from -10 to 10");

    actions.undo();
    expect((state().doc.objects[graph.id] as Graph).size).toEqual({ width: 400, height: 225 });
    expect((state().doc.objects[graph.id] as Graph).viewport.yMax).toBe(5);
  });

  it("leaves room for the sliders under the plot, and says nothing changed when it's already square", () => {
    const { actions, state } = setup();
    const graph = actions.addGraph({
      position: { x: 0, y: 0 },
      functions: ["y=mx"],
      size: { width: 360, height: 360 },
    });
    expect(actions.squareGraph(graph.id, 41)).toBe(true);
    expect((state().doc.objects[graph.id] as Graph).size).toEqual({ width: 339, height: 380 });
    expect(state().lastEvent?.label).toBe("Made Graph 1 square");
    expect(actions.squareGraph(graph.id, 41)).toBe(false);
  });

  it("never squares a graph down to nothing", () => {
    expect(squaredGraph({ size: { width: 600, height: 30 }, viewport: STANDARD_VIEWPORT }, 0)?.size).toEqual({
      width: 134,
      height: 134,
    });
    expect(squaredGraph({ size: { width: 20, height: 20 }, viewport: STANDARD_VIEWPORT }, 0)?.size).toBeUndefined();
    expect(squaredGraph({ size: { width: 20, height: 30 }, viewport: STANDARD_VIEWPORT }, 0)?.size).toEqual({
      width: 120,
      height: 120,
    });
  });
});

describe("pictures", () => {
  it("adds a picture with its description, and describes one added without", () => {
    const { actions, state } = setup();
    const src = "data:image/png;base64,iVBORw0KGgo=";
    const picture = actions.addPicture({ position: { x: 0, y: 0 }, size: { width: 300, height: 200 }, src });
    expect(picture).toMatchObject({ type: "image", label: "Picture 1", alt: "" });
    expect(state().lastEvent?.label).toBe("Added Picture 1. Describe it in the details panel so it can be read aloud");
    expect(actions.describePicture(picture.id, "A number line from 0 to 10")).toBe(true);
    expect(state().lastEvent?.label).toBe("Described Picture 1 as “A number line from 0 to 10”");
    expect(state().doc.objects[picture.id]).toMatchObject({ alt: "A number line from 0 to 10" });
    actions.undo();
    expect(state().doc.objects[picture.id]).toMatchObject({ alt: "" });
  });
});

describe("number lines", () => {
  const at = { x: 0, y: 0 };
  const graphOf = (state: ReturnType<typeof setup>["state"], id: string) => state().doc.objects[id] as Graph;

  it("makes a new graph a number line when its first function is an inequality in one variable", () => {
    const { actions, state } = setup();
    const line = actions.addGraph({ position: at, functions: ["-2\\le x<5"] });
    expect(line).toMatchObject({
      display: "numberLine",
      label: "Number line 1",
      size: { width: 560, height: 78 },
      viewport: { xMin: -6, xMax: 6, yMin: -10, yMax: 10 },
    });
    expect(state().lastEvent?.label).toBe("Added Number line 1");
    // Compound and absolute value inequalities too, with room for their sliders.
    expect(actions.addGraph({ position: at, functions: ["x<-1\\lor x>3"] })).toMatchObject({ display: "numberLine" });
    expect(actions.addGraph({ position: at, functions: ["|x-a|\\ge 3"] })).toMatchObject({
      display: "numberLine",
      size: { width: 560, height: 78 + 41 },
    });
  });

  it("keeps equations and inequalities in x and y on the coordinate plane", () => {
    const { actions } = setup();
    expect(actions.addGraph({ position: at, functions: ["y<2x+1"] })).toMatchObject({
      display: "plane",
      label: "Graph 1",
      size: { width: 360, height: 360 },
    });
    expect(actions.addGraph({ position: at, functions: ["x=3"] })).toMatchObject({ display: "plane" });
    expect(actions.addGraph({ position: at, functions: [] })).not.toHaveProperty("display");
  });

  it("lets an empty graph's first function decide, in one undo step", () => {
    const { actions, state } = setup();
    const graph = actions.addGraph({ position: at, functions: [] });
    actions.setGraphFunctions(graph.id, [createGraphFunction("x>3", 0)]);
    expect(graphOf(state, graph.id)).toMatchObject({
      display: "numberLine",
      label: "Number line 1",
      size: { width: 560, height: 78 },
    });
    actions.undo();
    expect(graphOf(state, graph.id)).toMatchObject({ label: "Graph 1", size: { width: 360, height: 360 } });
    expect(graphOf(state, graph.id)).not.toHaveProperty("display");
  });

  it("grows a row for each function and slider added", () => {
    const { actions, state } = setup();
    const line = actions.addGraph({ position: at, functions: ["x>3"] });
    actions.addGraphFunction(line.id, "x<a");
    expect(graphOf(state, line.id).size).toEqual({ width: 560, height: 78 * 2 + 41 });
    expect(graphOf(state, line.id).parameters.map((p) => p.name)).toEqual(["a"]);
    actions.removeGraphFunction(line.id, graphOf(state, line.id).functions[1]!.id);
    expect(graphOf(state, line.id).size).toEqual({ width: 560, height: 78 });
  });

  it("switches between a number line and the coordinate plane, renaming automatic labels", () => {
    const { actions, state } = setup();
    const line = actions.addGraph({ position: at, functions: ["x>3"] });
    expect(actions.setGraphDisplay(line.id, "plane", 0)).toBe(true);
    expect(graphOf(state, line.id)).toMatchObject({
      display: "plane",
      label: "Graph 1",
      size: { width: 560, height: 560 },
      // Square: y gets the same range as x.
      viewport: { xMin: -6, xMax: 6, yMin: -6, yMax: 6 },
    });
    expect(state().lastEvent?.label).toBe("Showed Number line 1 as a graph on the coordinate plane");
    expect(actions.setGraphDisplay(line.id, "plane", 0)).toBe(false);
    expect(actions.setGraphDisplay(line.id, "numberLine", 0)).toBe(true);
    expect(graphOf(state, line.id)).toMatchObject({
      display: "numberLine",
      label: "Number line 1",
      size: { height: 78 },
    });
    // A label the student chose stays.
    actions.rename(line.id, "Homework");
    actions.setGraphDisplay(line.id, "plane", 0);
    expect(graphOf(state, line.id).label).toBe("Homework");
  });

  it("draws lines thicker and numbers bigger as chosen, a number line's rows growing to fit", () => {
    const { actions, state } = setup();
    const line = actions.addGraph({ position: at, functions: ["x>3"] });
    expect(actions.setGraphLook(line.id, { textSize: 30 })).toBe(true);
    expect(graphOf(state, line.id)).toMatchObject({ textSize: 30, size: { height: 95 } });
    expect(state().lastEvent?.label).toBe("Set the numbers on Number line 1 to Largest");
    const graph = actions.addGraph({ position: at, functions: ["y=x"] });
    actions.setGraphLook(graph.id, { lineWidth: 2 });
    expect(graphOf(state, graph.id)).toMatchObject({ lineWidth: 2, size: { width: 360, height: 360 } });
    expect(state().lastEvent?.label).toBe("Set the lines on Graph 1 to Thin");
    expect(actions.setGraphLook(graph.id, { lineWidth: 2 })).toBe(false);
    actions.undo();
    expect(graphOf(state, graph.id)).not.toHaveProperty("lineWidth");
  });

  it("zooms only along its numbers, and resets to show what it marks", () => {
    const { actions, state } = setup();
    const line = actions.addGraph({ position: at, functions: ["x\\ge 20"] });
    expect(graphOf(state, line.id).viewport).toMatchObject({ xMin: -5, xMax: 25 });
    actions.zoomGraph(line.id, 2);
    expect(graphOf(state, line.id).viewport).toEqual({ xMin: 2.5, xMax: 17.5, yMin: -10, yMax: 10 });
    expect(state().lastEvent?.label).toBe("Number line now shows 2.5 to 17.5");
    actions.resetGraphView(line.id);
    expect(graphOf(state, line.id).viewport).toMatchObject({ xMin: -5, xMax: 25 });
  });

  it("keeps an equation's steps, one undo step each, and takes them back", () => {
    const { actions, state } = setup();
    const eq = actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    expect(actions.addSolveStep(eq.id, "2x=4", "x")).toBe(true);
    expect(state().lastEvent).toMatchObject({ label: "Added step 1, 2 x equals 4, to 2 x plus 3 equals 7" });
    actions.addSolveStep(eq.id, "x=2", "x");
    const solving = () => {
      const obj = state().doc.objects[eq.id];
      return obj?.type === "equation" ? obj.solving : undefined;
    };
    expect(solving()?.steps.map((s) => s.latex)).toEqual(["2x=4", "x=2"]);
    expect(solving()?.variable).toBe("x");

    actions.undo();
    expect(solving()?.steps.map((s) => s.latex)).toEqual(["2x=4"]);
    expect(actions.removeSolveStep(eq.id)).toBe(true);
    // The last one taken back leaves the equation as it was before it was solved.
    expect(state().doc.objects[eq.id]).not.toHaveProperty("solving");
    expect(actions.removeSolveStep(eq.id)).toBe(false);
    actions.undo();
    expect(solving()?.steps).toHaveLength(1);

    expect(actions.setSolveVariable(eq.id, "y")).toBe(true);
    expect(solving()?.variable).toBe("y");
    expect(actions.clearSolveSteps(eq.id)).toBe(true);
    expect(state().doc.objects[eq.id]).not.toHaveProperty("solving");
    actions.undo();
    expect(solving()?.steps).toHaveLength(1);
    // Only equations have steps, and an empty step isn't one.
    expect(actions.addSolveStep(eq.id, "  ", "x")).toBe(false);
  });

  it("counts hints, keeps the count with the steps, caps it, and resets it with the steps", () => {
    const { actions, state } = setup();
    const eq = actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    const hints = () => {
      const o = state().doc.objects[eq.id];
      return o?.type === "equation" ? o.solving?.hintsUsed : undefined;
    };
    expect(hints()).toBeUndefined();
    expect(actions.countHint(eq.id, "x")).toBe(true);
    expect(actions.countHint(eq.id, "x")).toBe(true);
    expect(hints()).toBe(2);
    actions.addSolveStep(eq.id, "2x=4", "x");
    expect(hints()).toBe(2);
    actions.removeSolveStep(eq.id);
    expect(hints()).toBe(2);
    actions.undo();
    actions.undo();
    expect(hints()).toBe(2);
    actions.undo();
    expect(hints()).toBe(1);
    actions.clearSolveSteps(eq.id);
    expect(hints()).toBeUndefined();
    const text = actions.addText({ text: "hi", position: { x: 0, y: 0 } });
    expect(actions.countHint(text.id, "x")).toBe(false);
  });
});
