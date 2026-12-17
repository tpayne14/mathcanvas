import { afterEach, describe, expect, it } from "vitest";
import { createEquation, createGraph } from "../../doc/factories";
import type { Graph } from "../../doc/types";
import { documentOf } from "../../test/documents";
import { portAt, wiresOf } from "./wires";
import { clearLive, liveDoc, queueLive, useLiveDrag } from "./liveDrag";

const base = () => {
  const doc = documentOf([
    createGraph({ id: "g", position: { x: 400, y: 0 }, functions: ["y=2x"] }),
    createEquation({ id: "e", position: { x: 0, y: 0 }, latex: "y=3x" }),
  ]);
  return { ...doc, links: { l1: { from: { object: "e" }, to: { object: "g" } } } } as typeof doc;
};
const none = { base: null, move: null, objects: null, label: null };

afterEach(() => clearLive());

describe("the live drag state (T7, T20, T21, T38)", () => {
  it("leaves the document alone when nothing is being dragged, or when it began on another document", () => {
    const doc = base();
    expect(liveDoc(doc, none)).toBe(doc);
    expect(liveDoc(doc, { ...none, base: base(), move: { ids: ["e"], dx: 50, dy: 0 } })).toBe(doc);
  });

  it("a move shifts the moving objects, so their wire ends follow without the document being written", () => {
    const doc = base();
    const before = wiresOf(doc)[0]!;
    const live = liveDoc(doc, { ...none, base: doc, move: { ids: ["e"], dx: 30, dy: 70 } });
    expect(live).not.toBe(doc);
    const after = wiresOf(live)[0]!;
    expect(after.from).toEqual({ x: before.from.x + 30, y: before.from.y + 70 });
    expect(after.to).toEqual(before.to);
    // The saved document is untouched: one command is made on drop.
    expect(doc.objects.e!.position).toEqual({ x: 0, y: 0 });
  });

  it("T20: moving a graph moves its shown equations' points with it", () => {
    const doc = base();
    const fn = (doc.objects.g as Graph).functions[0]!.id;
    const point = (d: typeof doc) => portAt(d, { object: "g", function: fn })!;
    const live = liveDoc(doc, { ...none, base: doc, move: { ids: ["g"], dx: -20, dy: 40 } });
    expect(point(live)).toEqual({ x: point(doc).x - 20, y: point(doc).y + 40 });
  });

  it("T38: a resize in progress is drawn from the live object", () => {
    const doc = base();
    const g = doc.objects.g as Graph;
    const live = liveDoc(doc, {
      ...none,
      base: doc,
      objects: { g: { ...g, size: { ...g.size, width: g.size.width + 100 } } },
    });
    const input = (d: typeof doc) => wiresOf(d)[0]!.to;
    expect(input(live)).toEqual(input(doc));
    expect((live.objects.g as Graph).size.width).toBe(g.size.width + 100);
  });

  it("T21: a label being dragged is drawn at the place it would snap to", () => {
    const doc = base();
    const g = doc.objects.g as Graph;
    const fn = g.functions[0]!.id;
    const live = liveDoc(doc, { ...none, base: doc, label: { graph: "g", fn, place: { side: "top", t: 0.5 } } });
    expect((live.objects.g as Graph).labelPlaces?.[fn]).toEqual({ side: "top", t: 0.5 });
    expect((doc.objects.g as Graph).labelPlaces).toBeUndefined();
  });

  it("writes are batched to one a frame, and clearing drops what was waiting", async () => {
    let renders = 0;
    const stop = useLiveDrag.subscribe(() => renders++);
    queueLive({ wire: { from: { object: "e" }, to: { x: 1, y: 1 } } });
    queueLive({ wire: { from: { object: "e" }, to: { x: 2, y: 2 } } });
    queueLive({ wire: { from: { object: "e" }, to: { x: 3, y: 3 } } });
    expect(renders).toBe(0);
    await new Promise((r) => setTimeout(r, 60));
    expect(renders).toBe(1);
    expect(useLiveDrag.getState().wire?.to).toEqual({ x: 3, y: 3 });
    queueLive({ wire: { from: { object: "e" }, to: { x: 4, y: 4 } } });
    clearLive();
    await new Promise((r) => setTimeout(r, 60));
    expect(useLiveDrag.getState().wire).toBeNull();
    stop();
  });
});
