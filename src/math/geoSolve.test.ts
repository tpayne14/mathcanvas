import { describe, expect, it } from "vitest";
import { createGeometry } from "../doc/factories";
import type { Point } from "../doc/types";
import { addPolygon } from "./geoEdits";
import { figurePoints, interiorAngles, pointsById, sideLengths } from "./geoMeasure";
import { parseAngle, parseLength, setAngle, setSideLength } from "./geoSolve";

let n = 0;
const ids = () => `v${n++}`;
const style = { color: "#1971c2", filled: false, dashed: false };

function polygon(corners: Point[]) {
  const { content, figure } = addPolygon(createGeometry({ position: { x: 0, y: 0 } }), corners, style, ids);
  return { content, figure };
}

const square = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

describe("typed measurements", () => {
  it.each([
    ["5", 5],
    [" 2.5 ", 2.5],
    ["3/2", 1.5],
    ["sqrt(2)", Math.SQRT2],
    ["√2", Math.SQRT2],
    ["2√3", 2 * Math.sqrt(3)],
    ["2 sqrt(3)", 2 * Math.sqrt(3)],
    ["sqrt 9", 3],
    ["1/2 sqrt(8)", Math.sqrt(2)],
  ])("“%s” is %s long", (text, value) => {
    const read = parseLength(text);
    expect("value" in read && read.value).toBeCloseTo(value, 9);
  });

  it.each([
    ["", "Type a length, like 5."],
    ["banana", "Type a number, like 5, 2.5, 3/2 or sqrt(2)."],
    ["0", "A side has to be longer than 0."],
    ["-3", "A side has to be longer than 0."],
    ["sqrt(-1)", "Type a number, like 5, 2.5, 3/2 or sqrt(2)."],
  ])("turns away “%s”, saying why", (text, error) => {
    expect(parseLength(text)).toEqual({ error });
  });

  it("reads angles, with or without “degrees”", () => {
    expect(parseAngle("90")).toEqual({ value: 90 });
    expect(parseAngle("22.5°")).toEqual({ value: 22.5 });
    expect(parseAngle("45 degrees")).toEqual({ value: 45 });
    expect(parseAngle("0")).toEqual({ error: "An angle has to be more than 0 and less than 360 degrees." });
    expect(parseAngle("360")).toEqual({ error: "An angle has to be more than 0 and less than 360 degrees." });
    expect(parseAngle("x")).toEqual({ error: "Type an angle in degrees, like 90 or 22.5." });
  });
});

describe("setSideLength", () => {
  it("moves the side's later end along it", () => {
    const { content, figure } = polygon(square);
    const solved = setSideLength(content, figure.id, 0, 5);
    if (!("content" in solved)) throw new Error(solved.error);
    const corners = figurePoints(figure, pointsById(solved.content));
    expect(corners.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [5, 0],
      [2, 2],
      [0, 2],
    ]);
    expect(sideLengths(corners)[0]).toBe(5);
  });

  it("keeping the middle still, moves both ends", () => {
    const { content, figure } = polygon(square);
    const solved = setSideLength(content, figure.id, 0, 4, true);
    if (!("content" in solved)) throw new Error(solved.error);
    const corners = figurePoints(figure, pointsById(solved.content));
    expect(corners.slice(0, 2).map((p) => [p.x, p.y])).toEqual([
      [-1, 0],
      [3, 0],
    ]);
  });

  it("works on the last side, which ends back at the first corner", () => {
    const { content, figure } = polygon(square);
    const solved = setSideLength(content, figure.id, 3, 3);
    if (!("content" in solved)) throw new Error(solved.error);
    const corners = figurePoints(figure, pointsById(solved.content));
    expect(corners[0]).toMatchObject({ x: 0, y: -1 });
    expect(sideLengths(corners)[3]).toBeCloseTo(3, 9);
  });
});

describe("setAngle", () => {
  it("turns the next side about the corner, keeping its length", () => {
    const { content, figure } = polygon(square);
    const solved = setAngle(content, figure.id, 1, 60);
    if (!("content" in solved)) throw new Error(solved.error);
    const corners = figurePoints(figure, pointsById(solved.content));
    expect(interiorAngles(corners)[1]).toBeCloseTo(60, 6);
    expect(sideLengths(corners)[1]).toBeCloseTo(2, 9);
  });

  it("works whichever way round the corners go", () => {
    const { content, figure } = polygon([...square].reverse());
    const solved = setAngle(content, figure.id, 0, 120);
    if (!("content" in solved)) throw new Error(solved.error);
    expect(interiorAngles(figurePoints(figure, pointsById(solved.content)))[0]).toBeCloseTo(120, 6);
  });

  it("makes a 3-4-5 triangle's angle exactly 90", () => {
    const { content, figure } = polygon([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4.2, y: 3 },
    ]);
    const solved = setAngle(content, figure.id, 1, 90);
    if (!("content" in solved)) throw new Error(solved.error);
    expect(interiorAngles(figurePoints(figure, pointsById(solved.content)))[1]).toBeCloseTo(90, 6);
  });

  it("can't set the angle of a corner with a side of no length", () => {
    const { content, figure } = polygon([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 3, y: 0 },
    ]);
    expect(setAngle(content, figure.id, 1, 60)).toMatchObject({ error: expect.stringMatching(/no length/) });
  });
});
