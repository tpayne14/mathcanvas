import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Point } from "../doc/types";
import { describeFigure, describeSide, describeVertex, sideReadout, vertexReadout } from "./geoDescribe";
import { addPolygon, setLabel, setMarks } from "./geoEdits";
import { ALL_MEASUREMENTS, marksOf, measureLabel, NO_MEASUREMENTS, polygonMarks } from "./geoMarks";
import { pointsById } from "./geoMeasure";

let n = 0;
const ids = () => `m${n++}`;
const style = { color: "#1971c2", filled: false, dashed: false };

/** Its corners as drawn: 40 drawing units per unit, y going down. */
const drawn = (corners: readonly Point[]) => corners.map((p) => ({ x: 100 + p.x * 40, y: 300 - p.y * 40 }));

const rightTriangle = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
];
const square = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

describe("measureLabel", () => {
  it("shows values only when all are shown, text in their place unless none are, and hidden ones as hidden", () => {
    expect(measureLabel("all", undefined, "5")).toEqual({ kind: "value", text: "5" });
    expect(measureLabel("unknown", undefined, "5")).toBeNull();
    expect(measureLabel("none", undefined, "5")).toBeNull();
    expect(measureLabel("unknown", { text: "x" }, "5")).toEqual({ kind: "custom", text: "x" });
    expect(measureLabel("none", { text: "x" }, "5")).toBeNull();
    expect(measureLabel("all", { hidden: true }, "5")).toEqual({ kind: "hidden" });
  });
});

describe("polygonMarks", () => {
  it("writes each side's length outside the shape, at its middle", () => {
    const marks = polygonMarks(drawn(rightTriangle), rightTriangle, ALL_MEASUREMENTS);
    expect(marks.sides.map((s) => s.label)).toEqual([
      { kind: "value", text: "4" },
      { kind: "value", text: "3" },
      { kind: "value", text: "5" },
    ]);
    // AB runs along the bottom: its length goes below it (y grows downward when drawn).
    expect(marks.sides[0]!.labelAt.x).toBeCloseTo(180, 9);
    expect(marks.sides[0]!.labelAt.y).toBeGreaterThan(300);
    // BC runs up the right: its length goes to the right of it.
    expect(marks.sides[1]!.labelAt.x).toBeGreaterThan(260);
  });

  it("draws a right angle's square instead of an arc, and arcs inside the other angles", () => {
    const marks = polygonMarks(drawn(rightTriangle), rightTriangle, ALL_MEASUREMENTS);
    const [a, b, c] = marks.angles;
    expect(b!.square).not.toBeNull();
    expect(b!.arcs).toEqual([]);
    expect(b!.label).toEqual({ kind: "value", text: "90°" });
    expect(a!.square).toBeNull();
    expect(a!.arcs).toHaveLength(1);
    expect(a!.label).toEqual({ kind: "value", text: "36.87°" });
    // A's arc and label are inside the triangle: up and to the right of A.
    expect(a!.labelAt.x).toBeGreaterThan(100);
    expect(a!.labelAt.y).toBeLessThan(300);
    expect(c!.label).toEqual({ kind: "value", text: "53.13°" });
  });

  it("works the same whichever way round the corners go", () => {
    const backwards = [...rightTriangle].reverse();
    const marks = polygonMarks(drawn(backwards), backwards, ALL_MEASUREMENTS);
    // Side CB (from (4, 3) to (4, 0)) still has its length to the right, outside.
    expect(marks.sides[0]!.labelAt.x).toBeGreaterThan(260);
  });

  it("puts one tick on each equal side of one group, two on another's", () => {
    const kite = [
      { x: 0, y: 0 },
      { x: 2, y: -1 },
      { x: 5, y: 0 },
      { x: 2, y: 1 },
    ];
    const marks = polygonMarks(drawn(kite), kite, ALL_MEASUREMENTS);
    expect(marks.sides.map((s) => s.ticks.length)).toEqual([1, 2, 2, 1]);
    const none = polygonMarks(drawn(kite), kite, { ...ALL_MEASUREMENTS, equalMarks: false });
    expect(none.sides.every((s) => s.ticks.length === 0)).toBe(true);
  });

  it("matches the arcs of equal angles, and leaves out angles when there are none to show", () => {
    const iso = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 2, y: 5 },
    ];
    const marks = polygonMarks(drawn(iso), iso, ALL_MEASUREMENTS);
    expect(marks.angles.map((a) => a.arcs.length)).toEqual([2, 2, 1]);
    expect(polygonMarks(drawn(iso), iso, NO_MEASUREMENTS).angles).toEqual([]);
  });

  it("draws a reflex angle's arc the long way round, inside the shape", () => {
    const arrow = [
      { x: 0, y: 0 },
      { x: 4, y: 2 },
      { x: 0, y: 4 },
      { x: 1, y: 2 },
    ];
    const marks = polygonMarks(drawn(arrow), arrow, ALL_MEASUREMENTS);
    const reflex = marks.angles[3]!;
    expect(Number(reflex.label?.kind === "value" && reflex.label.text.replace("°", ""))).toBeGreaterThan(180);
    // Its label is to the right of the corner (inside), not to its left.
    expect(reflex.labelAt.x).toBeGreaterThan(drawn(arrow)[3]!.x);
  });
});

describe("marks on what's in a geometry", () => {
  const geo = createGeometry({ position: { x: 0, y: 0 } });

  it("starts a polygon with no measurements, or with the ones it's given", () => {
    const plain = addPolygon(geo, square, style, ids);
    expect(marksOf(plain.figure)).toEqual(NO_MEASUREMENTS);
    const measured = addPolygon(geo, square, style, ids, ALL_MEASUREMENTS);
    expect(marksOf(measured.figure)).toEqual(ALL_MEASUREMENTS);
  });

  it("turns lengths or angles on and off for the polygons asked", () => {
    const { content, figure } = addPolygon(geo, square, style, ids);
    const on = setMarks(content, [figure.id], { lengths: "all" });
    expect(marksOf(on.figures[0]!)).toEqual({ ...NO_MEASUREMENTS, lengths: "all" });
  });

  it("hides one measurement, puts text in another's place, and takes them back", () => {
    const { content, figure } = addPolygon(geo, rightTriangle, style, ids, ALL_MEASUREMENTS);
    let next = setLabel(content, figure.id, "side", 2, { hidden: true });
    next = setLabel(next, figure.id, "angle", 0, { text: "x" });
    const marks = marksOf(next.figures[0]!);
    expect(marks.sideLabels).toEqual({ 2: { hidden: true } });
    expect(marks.angleLabels).toEqual({ 0: { text: "x" } });
    const back = setLabel(setLabel(next, figure.id, "side", 2, null), figure.id, "angle", 0, null);
    expect(marksOf(back.figures[0]!)).toEqual(ALL_MEASUREMENTS);
  });

  it("doesn't read out hidden or labeled measurements, nor totals that would give them away", () => {
    const { content, figure } = addPolygon(geo, rightTriangle, style, ids, ALL_MEASUREMENTS);
    let next = setLabel(content, figure.id, "side", 2, { hidden: true });
    next = setLabel(next, figure.id, "angle", 0, { text: "x" });
    const f = next.figures[0]!;
    const said = describeFigure(f, pointsById(next));
    expect(said).toBe(
      `${said.split(":")[0]}: sides AB 4, BC 3 and CA hidden; angles A labeled x, B 90 degrees and C 53.13 degrees; some measurements are hidden`,
    );
    expect(describeSide(next, f, 2)).toMatch(/, its length hidden$/);
    expect(describeVertex(next, next.geoPoints.at(-3)!.id)).toMatch(/angle labeled x$/);
  });
});

describe("readouts while dragging", () => {
  const geo = createGeometry({ position: { x: 0, y: 0 } });

  it("give a corner's two sides and its angle, and a right angle it snapped to", () => {
    const { content } = addPolygon(geo, rightTriangle, style, ids, ALL_MEASUREMENTS);
    const [a, b] = content.geoPoints.slice(-3);
    expect(vertexReadout(content, b!.id)).toBe("AB 4 · BC 3 · ∠B 90°");
    expect(vertexReadout(content, b!.id, b!.id)).toBe("AB 4 · BC 3 · ∠B 90° · right angle");
    expect(vertexReadout(content, b!.id, a!.id)).toBe("AB 4 · BC 3 · ∠B 90° · right angle at A");
  });

  it("don't give away a hidden measurement", () => {
    const { content, figure } = addPolygon(geo, rightTriangle, style, ids, ALL_MEASUREMENTS);
    const puzzle = setLabel(setLabel(content, figure.id, "side", 1, { hidden: true }), figure.id, "angle", 1, {
      text: "x",
    });
    const b = puzzle.geoPoints.at(-2)!;
    expect(vertexReadout(puzzle, b.id)).toBe("AB 4 · BC ? · ∠B x");
    expect(sideReadout(puzzle, puzzle.figures.at(-1)!, 0)).toBe("CA 5 · BC ?");
  });
});
