import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Point } from "../doc/types";
import { describeFigure, describeSide, describeVertex, handMarkLabel, sideReadout, vertexReadout } from "./geoDescribe";
import { addLine, addPolygon, setHandMark, setLabel, setMarks, setSegmentDisplay } from "./geoEdits";
import { ALL_MEASUREMENTS, fewestArcs, marksOf, measureLabel, NO_MEASUREMENTS, polygonMarks } from "./geoMarks";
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
    expect(measureLabel("unknown", undefined, "5")).toEqual({ kind: "unknown", text: "?" });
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
    // As few arcs as tell them apart: one at each equal base angle, two at the third.
    expect(marks.angles.map((a) => a.arcs.length)).toEqual([1, 1, 2]);
    expect(polygonMarks(drawn(iso), iso, NO_MEASUREMENTS).angles).toEqual([]);
  });

  it("puts one arc at each corner of an equilateral triangle, and of any shape whose angles are all equal", () => {
    const h = Math.sqrt(3);
    const tri = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 1, y: h },
    ];
    expect(polygonMarks(drawn(tri), tri, ALL_MEASUREMENTS).angles.map((a) => a.arcs.length)).toEqual([1, 1, 1]);
    const hexagon = Array.from({ length: 6 }, (_, k) => ({
      x: Math.cos((k * Math.PI) / 3),
      y: Math.sin((k * Math.PI) / 3),
    }));
    expect(polygonMarks(drawn(hexagon), hexagon, ALL_MEASUREMENTS).angles.every((a) => a.arcs.length === 1)).toBe(true);
  });

  it("gives each set of equal angles its own number of arcs, as few in all as it can", () => {
    // A parallelogram: two pairs of equal angles, one arc and two.
    expect([...fewestArcs([60, 120, 60, 120]).entries()].sort()).toEqual([
      [0, 1],
      [1, 2],
      [2, 1],
      [3, 2],
    ]);
    // A kite with two different angles beside its equal pair: those take one arc each, the pair two.
    expect([...fewestArcs([70, 100, 95, 100]).entries()].sort()).toEqual([
      [0, 1],
      [1, 2],
      [2, 1],
      [3, 2],
    ]);
    // No equal angles: one arc each. Right angles (NaN) get none.
    expect([...fewestArcs([30, NaN, 60]).entries()].sort()).toEqual([
      [0, 1],
      [2, 1],
    ]);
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

describe("arcs and ticks chosen by hand", () => {
  const geo = createGeometry({ position: { x: 0, y: 0 } });
  const marksAt = (marks: ReturnType<typeof marksOf>, corners = square) => polygonMarks(drawn(corners), corners, marks);

  it("puts exactly that many arcs on an angle, or none, whatever the angles are set to", () => {
    const marks = { ...NO_MEASUREMENTS, angleArcs: { 0: 2, 2: 1 } };
    const angles = marksAt(marks).angles;
    // Angles aren't written, but the arcs chosen show (and no square at these right angles).
    expect(angles.map((a) => a.arcs.length)).toEqual([2, 0, 1, 0]);
    expect(angles.every((a) => a.square === null && a.label === null)).toBe(true);
    // With angles shown: a corner set to none has no square or arc, the others are as usual.
    const shown = marksAt({ ...ALL_MEASUREMENTS, angleArcs: { 1: 0 } }).angles;
    expect(shown[1]!.square).toBeNull();
    expect(shown[1]!.arcs).toEqual([]);
    expect(shown[1]!.label).toEqual({ kind: "value", text: "90°" });
    expect(shown[0]!.square).not.toBeNull();
  });

  it("puts that many ticks on a side, or none, instead of the equal-side ticks", () => {
    // A square's sides are all equal: one tick each, automatically.
    expect(marksAt(ALL_MEASUREMENTS).sides.map((side) => side.ticks.length)).toEqual([1, 1, 1, 1]);
    const chosen = marksAt({ ...ALL_MEASUREMENTS, sideTicks: { 0: 3, 1: 0 } });
    expect(chosen.sides.map((side) => side.ticks.length)).toEqual([3, 0, 1, 1]);
    // With equal marks off, only the chosen ones.
    const off = marksAt({ ...ALL_MEASUREMENTS, equalMarks: false, sideTicks: { 2: 2 } }, rightTriangle);
    expect(off.sides.map((side) => side.ticks.length)).toEqual([0, 0, 2]);
  });

  it("is set one by one, back to automatic with null, and said in descriptions and announcements", () => {
    const { content, figure } = addPolygon(geo, rightTriangle, style, ids, NO_MEASUREMENTS);
    let next = setHandMark(content, figure.id, "angle", 0, 2);
    next = setHandMark(next, figure.id, "angle", 2, 2);
    next = setHandMark(next, figure.id, "side", 1, 1);
    const f = next.figures.at(-1)!;
    expect(marksOf(f)).toMatchObject({ angleArcs: { 0: 2, 2: 2 }, sideTicks: { 1: 1 } });
    expect(describeFigure(f, pointsById(next))).toContain(
      "side BC marked with 1 tick mark; angles A and C marked with 2 arcs",
    );
    expect(handMarkLabel(next, f, "angle", 0, 2)).toMatch(/^Marked angle A of Triangle \w+ with 2 arcs$/);
    expect(handMarkLabel(next, f, "side", 1, 0)).toMatch(/^Took the tick marks off side BC of /);
    const back = setHandMark(
      setHandMark(setHandMark(next, figure.id, "angle", 0, null), figure.id, "angle", 2, null),
      figure.id,
      "side",
      1,
      null,
    );
    expect(marksOf(back.figures.at(-1)!)).toEqual(NO_MEASUREMENTS);
  });

  it("sets labels further out when the text is bigger", () => {
    const usual = polygonMarks(drawn(rightTriangle), rightTriangle, ALL_MEASUREMENTS);
    const big = polygonMarks(drawn(rightTriangle), rightTriangle, ALL_MEASUREMENTS, { textScale: 2 });
    expect(big.sides[0]!.labelAt.y - 300).toBeCloseTo(2 * (usual.sides[0]!.labelAt.y - 300));
  });
});

describe("a line's letters and points", () => {
  const start = () => createGeometry({ position: { x: 0, y: 0 } });
  const lineOf = () => {
    const { content, figure } = addLine(start(), { x: 0, y: 0 }, { x: 4, y: 1 }, style, ids);
    return { content, id: figure.id };
  };

  it("are hidden until asked for", () => {
    const { content, id } = lineOf();
    const f = content.figures.find((x) => x.id === id)!;
    expect(marksOf(f).letters).toBe(false);
    expect(f.type === "segment" && f.pointsShown).toBeFalsy();
  });

  it("show their letters and points once set, and drop the flag again when turned off", () => {
    const { content, id } = lineOf();
    const on = setSegmentDisplay(content, [id], { lettersShown: true, pointsShown: true });
    const f = on.figures.find((x) => x.id === id)!;
    expect(marksOf(f).letters).toBe(true);
    expect(f).toMatchObject({ lettersShown: true, pointsShown: true });
    const off = setSegmentDisplay(on, [id], { lettersShown: false });
    expect(off.figures.find((x) => x.id === id)).not.toHaveProperty("lettersShown");
    expect(off.figures.find((x) => x.id === id)).toHaveProperty("pointsShown", true);
  });

  it("leave a polygon's own letters alone", () => {
    const { content } = addPolygon(start(), rightTriangle, style, ids);
    const before = content.figures.map((f) => marksOf(f).letters);
    expect(
      setSegmentDisplay(
        content,
        content.figures.map((f) => f.id),
        { lettersShown: true },
      ).figures.map((f) => marksOf(f).letters),
    ).toEqual(before);
  });
});
