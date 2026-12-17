import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { createWorkspaceStore } from "./store";
import type { Geometry } from "./types";
import { constraintHolds, setConstraints } from "../math/geoConstraints";
import { addPolygon, movePoints } from "../math/geoEdits";
import { figurePoints, pointsById } from "../math/geoMeasure";
import { buildPreset } from "../math/geoPresets";

const style = { color: "#1971c2", filled: false, dashed: false };

function setup() {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  const geo = actions.addGeometry({ position: { x: 0, y: 0 } });
  const get = () => store.getState().doc.objects[geo.id] as Geometry;
  let n = 0;
  const built = buildPreset("rectangle", {}) as { corners: { x: number; y: number }[] };
  const added = addPolygon(get(), built.corners, style, () => `p${n++}`);
  const content = setConstraints(added.content, [added.figure.id], { kind: "rectangle" });
  actions.setGeometryContent(geo.id, content, "Added a rectangle");
  return { store, actions, geo, get, figureId: added.figure.id };
}

describe("geometry actions and kept shapes", () => {
  it("move a kept rectangle's other corners when a corner is typed", () => {
    const { actions, geo, get } = setup();
    const c = get().geoPoints[2]!;
    expect(actions.moveGeoPoint(geo.id, c.id, { x: 8, y: 5 })).toBe(true);
    const figure = get().figures[0]!;
    expect(figure.type === "polygon" && figure.constraint).toEqual({ kind: "rectangle" });
    expect(constraintHolds({ kind: "rectangle" }, figurePoints(figure, pointsById(get())))).toBe(true);
  });

  it("free a shape that a change leaves not what it's kept as, and say so", () => {
    const { store, actions, geo, get } = setup();
    const c = get().geoPoints[2]!;
    const bent = { geoPoints: movePoints(get(), new Map([[c.id, { x: 9, y: 7 }]])).geoPoints, figures: get().figures };
    expect(actions.setGeometryContent(geo.id, bent, "Moved Vertex C")).toBe(true);
    expect(get().figures[0]).not.toHaveProperty("constraint");
    expect(store.getState().lastEvent?.label).toBe("Moved Vertex C. Quadrilateral ABCD is no longer kept a rectangle");
  });

  it("change the view in the same undo step as the content", () => {
    const { store, actions, geo, get } = setup();
    const before = { center: get().center, unit: get().unit };
    const content = { geoPoints: get().geoPoints, figures: [] };
    actions.setGeometryContent(geo.id, content, "Cleared", undefined, { center: { x: 1, y: 2 }, unit: 10 });
    expect(get().unit).toBe(10);
    store.getState().undo();
    expect({ center: get().center, unit: get().unit }).toEqual(before);
    expect(get().figures).toHaveLength(1);
  });

  it("start with the origin in the middle of the view, and turn bold axes on and off with undo", () => {
    const { actions, geo, get } = setup();
    expect(get().center).toEqual({ x: 0, y: 0 });
    expect(get().axesBold).toBeUndefined();
    expect(actions.setAxesBold(geo.id, true)).toBe(true);
    expect(get().axesBold).toBe(true);
    expect(actions.setAxesBold(geo.id, true)).toBe(false);
    actions.undo();
    expect(get().axesBold).toBeUndefined();
    expect(actions.setAxesBold(geo.id, true)).toBe(true);
    expect(actions.setAxesBold(geo.id, false)).toBe(true);
    expect("axesBold" in get()).toBe(false);
  });
});

describe("a geometry object's color (item 17 follow-up, 17 December 2026)", () => {
  it("colors every shape in one undo step, and shows the common color", async () => {
    const { actions, geo, get, store } = setup();
    const { styleParts, shownStyleOf } = await import("./style");
    expect(styleParts(get()).stroke).toBe(true);
    expect(shownStyleOf([get()]).stroke).toBe("#1971c2");
    expect(actions.restyle([geo.id], { stroke: "#e03131" })).toBe(true);
    expect(store.getState().lastEvent?.label).toBe("Colored Geometry 1 red");
    expect(get().figures.every((f) => f.style.color === "#e03131")).toBe(true);
    expect(shownStyleOf([get()]).stroke).toBe("#e03131");
    expect(actions.restyle([geo.id], { stroke: "#e03131" })).toBe(false);
    actions.undo();
    expect(get().figures.every((f) => f.style.color === "#1971c2")).toBe(true);
  });

  it("has no color control while it has no shapes", async () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const geo = actions.addGeometry({ position: { x: 0, y: 0 } });
    const { styleParts } = await import("./style");
    expect(styleParts(geo).stroke).toBe(false);
    expect(actions.restyle([geo.id], { stroke: "#e03131" })).toBe(false);
  });
});

describe("a spoken color name (owner follow-up, 17 December 2026)", () => {
  it("finds a hue's stroke shade, a shade by its name, and refuses what isn't a color", async () => {
    const { colorByName } = await import("./palette");
    expect(colorByName("red")?.value).toBe("#e03131");
    expect(colorByName("Blue")?.value).toBe("#1971c2");
    expect(colorByName("black")?.value).toBe("#1e1e1e");
    expect(colorByName("light blue")?.value).toBe("#a5d8ff");
    expect(colorByName("grey")?.value).toBe("#343a40");
    expect(colorByName("dark green")?.value).toBe("#2f9e44");
    expect(colorByName("dark orange")?.value).toBe("#e8590c");
    expect(colorByName("banana")).toBeNull();
    expect(colorByName("square")).toBeNull();
  });
});

describe("coloring one shape of a geometry", () => {
  it("sets only that shape's color, in one undo step", async () => {
    const { actions, geo, get, store } = setup();
    const { restyleFigures } = await import("../math/geoEdits");
    const second = addPolygon(
      get(),
      [
        { x: 10, y: 0 },
        { x: 14, y: 0 },
        { x: 12, y: 3 },
      ],
      style,
      (() => {
        let k = 0;
        return () => `q${k++}`;
      })(),
    );
    actions.setGeometryContent(geo.id, second.content, "Added a triangle");
    const [first, other] = get().figures;
    actions.setGeometryContent(geo.id, restyleFigures(get(), [other!.id], { color: "#e03131" }), "Made it red");
    expect(get().figures.map((f) => f.style.color)).toEqual([first!.style.color, "#e03131"]);
    expect(store.getState().lastEvent?.label).toBe("Made it red");
    actions.undo();
    expect(get().figures.map((f) => f.style.color)).toEqual([first!.style.color, first!.style.color]);
  });
});
