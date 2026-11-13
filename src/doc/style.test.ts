import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { ALL_COLORS, colorName, FILL_COLORS, STROKE_COLORS, widthName } from "./palette";
import { createWorkspaceStore } from "./store";
import { shownStyleOf, styleParts } from "./style";

function setup() {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  return { store, actions, state: () => store.getState() };
}

describe("palette", () => {
  it("names every colour once, so none is told apart by colour alone", () => {
    const names = ALL_COLORS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(ALL_COLORS.map((c) => c.value)).size).toBe(ALL_COLORS.length);
    // Black, white, and twelve hues in five shades.
    expect(ALL_COLORS).toHaveLength(2 + 12 * 5);
  });

  it("keeps the quick picks in the palette, with plain names", () => {
    for (const c of [...STROKE_COLORS, ...FILL_COLORS]) expect(colorName(c.value)).toBe(c.name);
    expect(STROKE_COLORS.slice(0, 5).map((c) => c.name)).toEqual(["black", "red", "green", "blue", "orange"]);
    expect(colorName("#099268")).toBe("teal");
    expect(colorName("#A5D8FF")).toBe("light blue");
    expect(colorName("#123456")).toBe("a custom colour");
  });

  it("names line widths", () => {
    expect([1, 2, 4, 3].map(widthName)).toEqual(["thin", "medium", "thick", "3 wide"]);
  });
});

describe("restyling from the style toolbar", () => {
  it("colours several objects in one undo step, each taking only what it has", () => {
    const { actions, state } = setup();
    const box = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const text = actions.addText({ text: "hi", position: { x: 0, y: 100 } });
    const graph = actions.addGraph({ position: { x: 0, y: 200 }, functions: ["y=x"] });

    expect(actions.restyle([box.id, text.id, graph.id], { stroke: "#e03131" })).toBe(true);
    expect(state().lastEvent?.label).toBe("Coloured 2 objects red");
    expect(state().doc.objects[box.id]!.style.stroke).toBe("#e03131");
    expect(state().doc.objects[text.id]!.style.stroke).toBe("#e03131");
    expect(state().doc.objects[graph.id]!.style).toEqual(graph.style);

    // Text has no fill or line width, so only the box changes.
    actions.restyle([box.id, text.id], { fill: "#a5d8ff" });
    expect(state().lastEvent?.label).toBe("Filled Rectangle 1 light blue");
    expect(state().doc.objects[text.id]!.style.fill).toBeNull();
    actions.restyle([box.id, text.id], { strokeWidth: 4 });
    expect(state().lastEvent?.label).toBe("Made the lines of Rectangle 1 thick");
    actions.restyle([box.id], { fill: null });
    expect(state().lastEvent?.label).toBe("Removed the fill from Rectangle 1");

    actions.undo();
    actions.undo();
    actions.undo();
    actions.undo();
    expect(state().doc.objects[box.id]!.style).toEqual(box.style);
    expect(state().doc.objects[text.id]!.style).toEqual(text.style);
  });

  it("doesn't record a change that changes nothing", () => {
    const { actions, state } = setup();
    const box = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const before = state().past.length;
    expect(actions.restyle([box.id], { stroke: box.style.stroke })).toBe(false);
    expect(state().past.length).toBe(before);
  });

  it("shows what the selection has in common", () => {
    const { actions, state } = setup();
    const a = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const b = actions.addShape({ kind: "ellipse", position: { x: 0, y: 100 } });
    const line = actions.addShape({ kind: "line", position: { x: 0, y: 200 } });
    actions.restyle([a.id], { fill: "#a5d8ff", strokeWidth: 4 });
    const objects = () => [a.id, b.id, line.id].map((id) => state().doc.objects[id]!);
    expect(shownStyleOf(objects())).toEqual({ stroke: "#1e1e1e", fill: undefined, strokeWidth: null });
    actions.restyle([b.id], { fill: "#a5d8ff" });
    actions.restyle([b.id, line.id], { strokeWidth: 4 });
    // The line has no fill, so the two boxes agree on light blue.
    expect(shownStyleOf(objects())).toEqual({ stroke: "#1e1e1e", fill: "#a5d8ff", strokeWidth: 4 });
    expect(styleParts(state().doc.objects[line.id]!)).toEqual({ stroke: true, fill: false, width: true });
  });
});
