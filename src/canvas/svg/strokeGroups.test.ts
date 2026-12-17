import { describe, expect, it } from "vitest";
import { createFreehand, createShape } from "../../doc/factories";
import type { DocObject, Freehand } from "../../doc/types";
import { GAP_FACTOR, groupName, groupStrokes, MIN_GAP } from "./strokeGroups";

/** A stroke: a 20 by 40 scribble at x, y. */
function stroke(id: string, x: number, y = 0, extra: Partial<Freehand["style"]> & { highlighter?: boolean } = {}) {
  const { highlighter, ...style } = extra;
  const s = createFreehand({
    id,
    position: { x, y },
    highlighter,
    points: [
      { x: 0, y: 0 },
      { x: 20, y: 40 },
    ],
  });
  return { ...s, style: { ...s.style, ...style } } as Freehand;
}

const ids = (objs: DocObject[]) => groupStrokes(objs).map((g) => g.ids);

describe("grouping pen strokes for the list", () => {
  it("groups the letters of a written word", () => {
    expect(ids([stroke("a", 0), stroke("b", 25), stroke("c", 50), stroke("d", 75)])).toEqual([["a", "b", "c", "d"]]);
  });

  it("keeps two separate words apart, and leaves single strokes out", () => {
    const word1 = [stroke("a", 0), stroke("b", 25)];
    const word2 = [stroke("c", 600), stroke("d", 625)];
    expect(ids([...word1, ...word2, stroke("lone", 2000)])).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("does not group different colors, widths or tools", () => {
    expect(ids([stroke("a", 0), stroke("b", 25, 0, { stroke: "#e03131" })])).toEqual([]);
    expect(ids([stroke("a", 0), stroke("b", 25, 0, { strokeWidth: 9 })])).toEqual([]);
    expect(ids([stroke("a", 0), stroke("b", 25, 0, { highlighter: true })])).toEqual([]);
  });

  it("does not group strokes with another object between them in the list", () => {
    expect(
      ids([stroke("a", 0), createShape({ id: "r", kind: "rectangle", position: { x: 500, y: 500 } }), stroke("b", 25)]),
    ).toEqual([]);
  });

  it("does not group strokes a person has named", () => {
    expect(ids([stroke("a", 0), { ...stroke("b", 25), label: "My circle" }])).toEqual([]);
  });

  it("chains strokes: each only needs to be near another in the group", () => {
    const row = Array.from({ length: 10 }, (_, i) => stroke(`s${i}`, i * 38));
    expect(ids(row)).toEqual([row.map((s) => s.id)]);
  });

  it("does not group strokes a little too far apart: the reach is half what it was (T13)", () => {
    // 20 wide strokes 55 apart leave a gap of 35: the old reach (the stroke's 40 height) caught it, half of it (20) does not.
    expect(ids([stroke("a", 0), stroke("b", 55)])).toEqual([]);
    // A gap of 15 (inside the half reach) still groups.
    expect(ids([stroke("a", 0), stroke("b", 35)])).toEqual([["a", "b"]]);
    expect(GAP_FACTOR).toBe(0.5);
    expect(MIN_GAP).toBe(12);
  });

  it("is fast with hundreds of strokes and still groups them", () => {
    const many = Array.from({ length: 600 }, (_, i) => stroke(`s${i}`, (i % 30) * 30, Math.floor(i / 30) * 1000));
    const started = performance.now();
    const groups = groupStrokes(many);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(groups).toHaveLength(20);
    expect(groups.every((g) => g.ids.length === 30)).toBe(true);
  });

  it("names a group by tool, count and color", () => {
    const [g] = groupStrokes([stroke("a", 0), stroke("b", 25)]);
    expect(groupName(g!)).toMatch(/^Pen writing, 2 strokes, /);
    const [h] = groupStrokes([stroke("a", 0, 0, { highlighter: true }), stroke("b", 25, 0, { highlighter: true })]);
    expect(groupName(h!)).toMatch(/^Highlighter writing/);
  });
});
