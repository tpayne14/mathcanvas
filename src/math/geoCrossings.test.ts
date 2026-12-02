import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Point } from "../doc/types";
import { crossingsOf } from "./geoCrossings";
import { addLine, addPolygon, type GeoContent } from "./geoEdits";

let n = 0;
const ids = () => `c${n++}`;
const style = { color: "#1971c2", filled: false, dashed: false };
const empty = (): GeoContent => createGeometry({ position: { x: 0, y: 0 } });
const line = (content: GeoContent, a: Point, b: Point) => addLine(content, a, b, style, ids).content;
const sum = (values: readonly number[]) => values.reduce((s, v) => s + v, 0);

describe("crossingsOf", () => {
  it("finds the four angles where two lines cross, adding up to 360, and no length (lines have no ends)", () => {
    let c = line(empty(), { x: 0, y: 0 }, { x: 4, y: 0 });
    c = line(c, { x: 1, y: -1 }, { x: 3, y: 1 });
    const { angles, lengths } = crossingsOf(c);
    expect(angles).toHaveLength(4);
    expect(angles.map((a) => Math.round(a.degrees)).sort()).toEqual([135, 135, 45, 45]);
    expect(sum(angles.map((a) => a.degrees))).toBeCloseTo(360, 9);
    expect(angles.every((a) => Math.abs(a.at.x - 2) < 1e-9 && Math.abs(a.at.y) < 1e-9)).toBe(true);
    expect(lengths).toEqual([]);
    expect(angles[0]!.name).toMatch(/^angle 1 where Line (AB|CD) meets Line (AB|CD)$/);
  });

  it("finds eight angles and the length between two parallel lines cut by a transversal", () => {
    let c = line(empty(), { x: 0, y: 0 }, { x: 6, y: 0 });
    c = line(c, { x: 0, y: 3 }, { x: 6, y: 3 });
    c = line(c, { x: 1, y: -1 }, { x: 5, y: 4 });
    const { angles, lengths } = crossingsOf(c);
    expect(angles).toHaveLength(8);
    // Corresponding angles are equal: four of one size, four of the other.
    const sizes = angles.map((a) => a.degrees.toFixed(6));
    expect(new Set(sizes).size).toBe(2);
    expect(lengths).toHaveLength(1);
    // From (1.8, 0) to (4.2, 3): the transversal between them.
    expect(lengths[0]!.length).toBeCloseTo(Math.hypot(2.4, 3), 9);
    expect(lengths[0]!.name).toMatch(/^the length along Line EF from Line (AB|CD) to Line (AB|CD)$/);
    // Keys stay the same while the shapes move.
    const moved = { ...c, geoPoints: c.geoPoints.map((p) => (p.name === "F" ? { ...p, x: 5.5 } : p)) };
    expect(crossingsOf(moved).angles.map((a) => a.key)).toEqual(angles.map((a) => a.key));
  });

  it("cuts a triangle's sides where a line crosses them, and leaves the triangle's own corners alone", () => {
    const { content } = addPolygon(
      empty(),
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 0, y: 4 },
      ],
      style,
      ids,
    );
    const c = line(content, { x: -1, y: 1 }, { x: 5, y: 1 });
    const { angles, lengths } = crossingsOf(c);
    // Two crossings (sides CA and BC), four angles each.
    expect(angles).toHaveLength(8);
    // Inside the triangle along the line, and each cut side's two pieces.
    expect(lengths).toHaveLength(5);
    const along = lengths.find((l) => l.key.startsWith(`l:${c.figures[1]!.id}:`));
    expect(along?.length).toBeCloseTo(3, 9);
    const names = lengths.map((l) => l.name);
    expect(names).toContain("the length along side CA of Triangle ABC from C to Line DE");
    expect(names).toContain("the length along side CA of Triangle ABC from Line DE to A");
  });

  it("finds nothing without lines, or where lines don't meet", () => {
    expect(crossingsOf(empty())).toEqual({ angles: [], lengths: [] });
    let c = line(empty(), { x: 0, y: 0 }, { x: 4, y: 0 });
    c = line(c, { x: 0, y: 2 }, { x: 4, y: 2 });
    expect(crossingsOf(c)).toEqual({ angles: [], lengths: [] });
  });
});
