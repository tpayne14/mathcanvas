import { describe, expect, it } from "vitest";
import {
  LABEL_GAP,
  LABEL_PITCH_HORIZONTAL,
  LABEL_PITCH_VERTICAL,
  nextSide,
  nudgeAlong,
  placeLabels,
  placeOf,
  snapLabel,
} from "./labelPlaces";

const box = { minX: 100, minY: 100, maxX: 500, maxY: 400 };

describe("snapLabel", () => {
  it("snaps to the nearest side, with the place along it", () => {
    expect(snapLabel({ x: 300, y: 60 }, box)).toEqual({ side: "top", t: 0.5 });
    expect(snapLabel({ x: 560, y: 250 }, box)).toEqual({ side: "right", t: 0.5 });
    expect(snapLabel({ x: 200, y: 470 }, box)).toEqual({ side: "bottom", t: 0.25 });
    expect(snapLabel({ x: 40, y: 250 }, box)).toEqual({ side: "left", t: 0.5 });
  });
  it("keeps the place along the side inside the side", () => {
    expect(snapLabel({ x: 900, y: 40 }, box)).toEqual({ side: "top", t: 1 });
    expect(snapLabel({ x: 20, y: -500 }, box).t).toBe(0);
  });
  it("lands inside the graph on its nearest edge", () => {
    expect(snapLabel({ x: 310, y: 130 }, box).side).toBe("top");
  });
});

describe("placeLabels", () => {
  it("puts unplaced labels in the default column on the right, one row each", () => {
    const out = placeLabels(box, [
      { id: "a", place: null, index: 0 },
      { id: "b", place: null, index: 1 },
    ]);
    expect(out.map((o) => o.side)).toEqual(["right", "right"]);
    expect(out[0]!.at).toEqual({ x: box.maxX + LABEL_GAP, y: box.minY + LABEL_PITCH_VERTICAL / 2 });
    expect(out[1]!.at.y - out[0]!.at.y).toBe(LABEL_PITCH_VERTICAL);
  });
  it("puts a stored label on its side at its place", () => {
    const [top] = placeLabels(box, [{ id: "a", place: { side: "top", t: 0.5 }, index: 0 }]);
    expect(top!.at).toEqual({ x: 300, y: box.minY - LABEL_GAP });
    const [left] = placeLabels(box, [{ id: "a", place: { side: "left", t: 0 }, index: 0 }]);
    expect(left!.at).toEqual({ x: box.minX - LABEL_GAP, y: box.minY });
  });
  it("stacks two labels that land on the same spot, in their order", () => {
    const out = placeLabels(box, [
      { id: "a", place: { side: "right", t: 0.5 }, index: 0 },
      { id: "b", place: { side: "right", t: 0.5 }, index: 1 },
    ]);
    expect(out[1]!.along - out[0]!.along).toBe(LABEL_PITCH_VERTICAL);
    const top = placeLabels(box, [
      { id: "a", place: { side: "top", t: 0.2 }, index: 0 },
      { id: "b", place: { side: "top", t: 0.2 }, index: 1 },
    ]);
    expect(top[1]!.along - top[0]!.along).toBe(LABEL_PITCH_HORIZONTAL);
  });
  it("never lets two labels on one side come closer than the pitch", () => {
    const wanted = Array.from({ length: 6 }, (_, i) => ({
      id: `f${i}`,
      place: { side: "left" as const, t: (i % 3) / 10 },
      index: i,
    }));
    const out = placeLabels(box, wanted);
    for (const a of out)
      for (const b of out)
        if (a !== b && a.lane === b.lane)
          expect(Math.abs(a.along - b.along)).toBeGreaterThanOrEqual(LABEL_PITCH_VERTICAL);
  });
  it("starts a further row outside when a side is full", () => {
    const wanted = Array.from({ length: 8 }, (_, i) => ({
      id: `f${i}`,
      place: { side: "right" as const, t: 0.9 },
      index: i,
    }));
    const out = placeLabels(box, wanted);
    expect(Math.max(...out.map((o) => o.lane))).toBeGreaterThan(0);
    expect(out.every((o) => o.along <= box.maxY - box.minY)).toBe(true);
  });
});

describe("moving a label", () => {
  it("goes to the next side clockwise and keeps its place", () => {
    expect([nextSide("top"), nextSide("right"), nextSide("bottom"), nextSide("left")]).toEqual([
      "right",
      "bottom",
      "left",
      "top",
    ]);
  });
  it("is nudged along its side and stops at the ends", () => {
    expect(nudgeAlong({ side: "top", t: 0.5 }, 1)).toEqual({ side: "top", t: 0.55 });
    expect(nudgeAlong({ side: "top", t: 0.98 }, 1).t).toBe(1);
    expect(nudgeAlong({ side: "top", t: 0.02 }, -1).t).toBe(0);
  });
  it("reads a placed label back as a stored place", () => {
    const [p] = placeLabels(box, [{ id: "a", place: { side: "bottom", t: 0.25 }, index: 0 }]);
    expect(placeOf(box, p!)).toEqual({ side: "bottom", t: 0.25 });
  });
});
