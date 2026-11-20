import { describe, expect, it } from "vitest";
import type { GraphLine, Point } from "../../doc/types";
import type { ScreenPoint } from "../math/arrowheads";
import {
  heldShapes,
  placeHeldReadout,
  placeReadout,
  readoutText,
  READOUT_GAP,
  type Box,
  type Held,
  type PlaneLook,
  type Shape,
} from "./dragReadout";
import { movedPiece, type Piece } from "./pieceEdits";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
/** A graph 800 × 600 on screen, from (0, 0). */
const BOUNDS: Box = { left: 0, top: 0, right: 800, bottom: 600 };
const toScreen = (p: Point): ScreenPoint => ({ x: ((p.x + 10) / 20) * 800, y: ((10 - p.y) / 20) * 600 });
const PLANE: PlaneLook = { kind: "plane", view: VIEW, lineWidth: 5 };

const lineOf = (a: [number, number], b: [number, number], more: Partial<GraphLine> = {}): Piece => ({
  list: "plotLines",
  value: {
    id: "l",
    kind: "line",
    a: { x: a[0], y: a[1] },
    b: { x: b[0], y: b[1] },
    dashed: false,
    color: "#e03131",
    ...more,
  },
});

/**
 * How close a box comes to a shape's middle, worked out independently of the
 * code under test: a stroke is walked in tiny steps, each step's distance to the box measured.
 */
function nearest(box: Box, shape: Shape): number {
  const toBox = (p: ScreenPoint) =>
    Math.hypot(Math.max(box.left - p.x, 0, p.x - box.right), Math.max(box.top - p.y, 0, p.y - box.bottom));
  if (shape.kind === "circle") return toBox(shape.at);
  const steps = Math.max(1, Math.ceil(Math.hypot(shape.b.x - shape.a.x, shape.b.y - shape.a.y) / 0.1));
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    least = Math.min(
      least,
      toBox({ x: shape.a.x + (shape.b.x - shape.a.x) * t, y: shape.a.y + (shape.b.y - shape.a.y) * t }),
    );
  }
  return least;
}

/** The readout's box covers none of the shapes, and stays in bounds. */
function expectClear(
  at: { left: number; top: number },
  size: { width: number; height: number },
  shapes: readonly Shape[],
) {
  const box = { left: at.left, top: at.top, right: at.left + size.width, bottom: at.top + size.height };
  for (const shape of shapes) expect(nearest(box, shape)).toBeGreaterThanOrEqual(shape.r);
  expect(box.left).toBeGreaterThanOrEqual(BOUNDS.left);
  expect(box.top).toBeGreaterThanOrEqual(BOUNDS.top);
  expect(box.right).toBeLessThanOrEqual(BOUNDS.right);
  expect(box.bottom).toBeLessThanOrEqual(BOUNDS.bottom);
  return box;
}

const POINT_SIZE = { width: 80, height: 30 };
const LINE_SIZE = { width: 190, height: 30 };
const pointer = (at: ScreenPoint) => ({ at, r: 22 });

describe("what the readout says", () => {
  it("says only the point held when it's one of a line's points, and both when the whole line moves", () => {
    const line = lineOf([-4, -2], [-2, 0]);
    const moved = movedPiece(line, "b", { x: -2, y: 0 }, { x: 0, y: 4 }, VIEW);
    expect(readoutText({ original: line, current: moved, part: "b" })).toBe("(0, 4)");
    expect(readoutText({ original: line, current: moved, part: "a" })).toBe("(-4, -2)");
    expect(readoutText({ original: line, current: line, part: "body" })).toBe("(-4, -2) and (-2, 0)");
    const point: Piece = { list: "plotPoints", value: { id: "p", name: "A", x: 3, y: 4 } };
    expect(readoutText({ original: point, current: point, part: "point" })).toBe("(3, 4)");
  });

  it("follows a number line segment's end when it's dragged past the other end", () => {
    const segment: Piece = {
      list: "numberLinePieces",
      value: { id: "s", kind: "segment", from: 0, to: 2, fromOpen: false, toOpen: true, color: "#e03131" },
    };
    const past = movedPiece(segment, "to", { x: 2, y: 0 }, { x: -3, y: 0 }, VIEW);
    expect(past.value).toMatchObject({ from: -3, to: 0 });
    expect(readoutText({ original: segment, current: past, part: "to" })).toBe("-3");
    expect(readoutText({ original: segment, current: segment, part: "from" })).toBe("0");
    expect(readoutText({ original: segment, current: segment, part: "body" })).toBe("from 0 to 2");
  });
});

describe("where the readout goes", () => {
  it("goes just above a point in the middle of the graph", () => {
    const at = { x: 400, y: 300 };
    const shapes: Shape[] = [{ kind: "circle", at, r: 20 }];
    const place = placeReadout({ size: POINT_SIZE, anchor: at, shapes, bounds: BOUNDS });
    const box = expectClear(place, POINT_SIZE, shapes);
    expect(box.bottom).toBeLessThan(at.y);
    expect(box.bottom).toBeGreaterThan(at.y - 20 - READOUT_GAP - 4);
    expect((box.left + box.right) / 2).toBeCloseTo(at.x, 0);
  });

  it("never covers a point, wherever it is, and stays on the graph", () => {
    for (const x of [0, 10, 60, 400, 740, 790, 800]) {
      for (const y of [0, 10, 40, 300, 560, 590, 600]) {
        const at = { x, y };
        const shapes: Shape[] = [
          { kind: "circle", at, r: 20 },
          { kind: "circle", at: { x: x + 3, y: y + 3 }, r: 22 },
        ];
        expectClear(placeReadout({ size: POINT_SIZE, anchor: at, shapes, bounds: BOUNDS }), POINT_SIZE, shapes);
      }
    }
  });

  it("goes beside a point at the top edge rather than off the graph, and stays on it in a top corner", () => {
    const top = { x: 400, y: 4 };
    const beside = placeReadout({
      size: POINT_SIZE,
      anchor: top,
      shapes: [{ kind: "circle", at: top, r: 20 }],
      bounds: BOUNDS,
    });
    expect(beside.top).toBe(0);
    expect(Math.abs(beside.left + POINT_SIZE.width / 2 - top.x)).toBeGreaterThanOrEqual(20 + POINT_SIZE.width / 2);
    const corner = { x: 796, y: 4 };
    const below = placeReadout({
      size: LINE_SIZE,
      anchor: corner,
      shapes: [{ kind: "circle", at: corner, r: 20 }],
      bounds: BOUNDS,
    });
    expect(below.left + LINE_SIZE.width).toBeLessThanOrEqual(BOUNDS.right);
  });

  it("never covers a whole line, at any slope, wherever it's held, and stays on the graph", () => {
    const slopes: [number, number][] = [
      [1, 0], // across
      [0, 1], // straight up and down
      [1, 1],
      [1, -1],
      [1, 5],
      [5, 1],
      [1, -0.2],
      [-3, 7],
    ];
    const anchors = [
      { x: 400, y: 300 },
      { x: 30, y: 300 },
      { x: 770, y: 300 },
      { x: 400, y: 20 },
      { x: 400, y: 580 },
      { x: 25, y: 25 },
      { x: 780, y: 585 },
    ];
    for (const [dx, dy] of slopes) {
      for (const anchor of anchors) {
        // The line through the spot, out past the graph's edges both ways (as drawn, clipped, it's shorter).
        const far = 2000 / Math.hypot(dx, dy);
        const shapes: Shape[] = [
          {
            kind: "segment",
            a: { x: anchor.x - dx * far, y: anchor.y - dy * far },
            b: { x: anchor.x + dx * far, y: anchor.y + dy * far },
            r: 10,
          },
          { kind: "circle", at: anchor, r: 22 },
        ];
        const place = placeReadout({ size: LINE_SIZE, anchor, shapes, bounds: BOUNDS, along: { x: dx, y: dy } });
        expectClear(place, LINE_SIZE, shapes);
      }
    }
  });

  it("goes above a line across the graph, below it at the top edge, and right of one straight up and down", () => {
    const across = (y: number): Shape[] => [{ kind: "segment", a: { x: 0, y }, b: { x: 800, y }, r: 10 }];
    const above = placeReadout({
      size: LINE_SIZE,
      anchor: { x: 400, y: 300 },
      shapes: across(300),
      bounds: BOUNDS,
      along: { x: 1, y: 0 },
    });
    expect(above.top + LINE_SIZE.height).toBeLessThanOrEqual(300 - 10);
    const below = placeReadout({
      size: LINE_SIZE,
      anchor: { x: 400, y: 15 },
      shapes: across(15),
      bounds: BOUNDS,
      along: { x: 1, y: 0 },
    });
    expect(below.top).toBeGreaterThanOrEqual(15 + 10);
    const upright = (x: number): Shape[] => [{ kind: "segment", a: { x, y: 0 }, b: { x, y: 600 }, r: 10 }];
    const right = placeReadout({
      size: LINE_SIZE,
      anchor: { x: 400, y: 300 },
      shapes: upright(400),
      bounds: BOUNDS,
      along: { x: 0, y: 1 },
    });
    expect(right.left).toBeGreaterThanOrEqual(400 + 10);
    const left = placeReadout({
      size: LINE_SIZE,
      anchor: { x: 700, y: 300 },
      shapes: upright(700),
      bounds: BOUNDS,
      along: { x: 0, y: 1 },
    });
    expect(left.left + LINE_SIZE.width).toBeLessThanOrEqual(700 - 10);
  });

  it("stays on the side it was on while that still works", () => {
    const at = { x: 400, y: 300 };
    const shapes: Shape[] = [{ kind: "circle", at, r: 20 }];
    const first = placeReadout({ size: POINT_SIZE, anchor: at, shapes, bounds: BOUNDS });
    const again = placeReadout({
      size: POINT_SIZE,
      anchor: { x: 401, y: 300 },
      shapes,
      bounds: BOUNDS,
      side: first.side,
    });
    expect(again.side).toBe(first.side);
  });

  it("leaves the graph's numbers uncovered where there's room, but never covers the piece to do it", () => {
    const at = { x: 400, y: 300 };
    const shapes: Shape[] = [
      { kind: "segment", a: { x: 0, y: 300 }, b: { x: 800, y: 300 }, r: 10 },
      { kind: "circle", at, r: 20 },
    ];
    const request = { size: POINT_SIZE, anchor: at, shapes, bounds: BOUNDS, along: { x: 1, y: 0 } };
    const plain = placeReadout(request);
    // A number just where it went: it moves off it, still clear of the line.
    const number = { left: plain.left + 10, top: plain.top + 5, right: plain.left + 40, bottom: plain.top + 25 };
    const moved = placeReadout({ ...request, avoid: [number] });
    const box = expectClear(moved, POINT_SIZE, shapes);
    expect(
      box.left < number.right && number.left < box.right && box.top < number.bottom && number.top < box.bottom,
    ).toBe(false);
    // Numbers everywhere near it: it covers one rather than going far away.
    const everywhere = Array.from({ length: 40 }, (_, i) => ({ left: 0, top: i * 15, right: 800, bottom: i * 15 + 5 }));
    const crowded = placeReadout({ ...request, avoid: everywhere });
    expectClear(crowded, POINT_SIZE, shapes);
    expect(Math.abs(crowded.top + POINT_SIZE.height / 2 - at.y)).toBeLessThan(120);
  });
});

describe("a piece held on the graph", () => {
  const place = (held: Held, client: ScreenPoint, size = LINE_SIZE) => {
    const shapes: Shape[] = [...heldShapes(held.current, PLANE, toScreen, 1.5), { kind: "circle", ...pointer(client) }];
    const at = placeHeldReadout(held, PLANE, toScreen, 1.5, pointer(client), { size, bounds: BOUNDS });
    return { box: expectClear(at, size, shapes), shapes };
  };

  it("covers no part of a line held by one of its points: its line, arrows, points or highlight", () => {
    // Slanted, straight up and down, straight across, and by the edges and corners of the graph.
    const lines: [[number, number], [number, number]][] = [
      [
        [-4, -2],
        [0, 4],
      ],
      [
        [0, -9],
        [0, 9],
      ],
      [
        [-9, 3],
        [9, 3],
      ],
      [
        [8, 8],
        [10, 10],
      ],
      [
        [-10, 10],
        [-8, 9],
      ],
    ];
    for (const [a, b] of lines) {
      for (const kind of ["line", "segment"] as const) {
        const line = lineOf(a, b, { kind });
        const end = toScreen((line.value as GraphLine).b);
        place({ original: line, current: line, part: "b" }, { x: end.x + 4, y: end.y - 3 }, POINT_SIZE);
        place(
          { original: line, current: line, part: "body" },
          toScreen({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }),
        );
      }
    }
  });

  it("keeps clear of a whole line's drawn ends: it runs edge to edge, with arrows there", () => {
    const shapes = heldShapes(lineOf([0, 0], [1, 1]), PLANE, toScreen, 1.5);
    expect(shapes[0]).toMatchObject({ kind: "segment", a: { x: 0, y: 600 }, b: { x: 800, y: 0 } });
    // As wide as the arrowheads, which are wider than the line's highlight.
    expect(shapes[0]!.r).toBeGreaterThanOrEqual(6 * (5 / 3) * 1.5);
  });

  it("covers no part of a number line piece, nor the number written above its dot", () => {
    const look = { kind: "numberLine" as const, dot: 7, answer: 6, text: 22, ends: [-11, 11] as const };
    const onLine = (p: Point): ScreenPoint => ({ x: ((p.x + 11) / 22) * 800, y: 300 });
    const ray: Piece = {
      list: "numberLinePieces",
      value: { id: "r", kind: "ray", at: 3, open: true, toward: "left", color: "#e03131" },
    };
    const shapes = heldShapes(ray, look, onLine, 1.5);
    const at = placeHeldReadout(
      { original: ray, current: ray, part: "at" },
      look,
      onLine,
      1.5,
      pointer(onLine({ x: 3, y: 0 })),
      {
        size: LINE_SIZE,
        bounds: BOUNDS,
      },
    );
    const box = expectClear(at, LINE_SIZE, shapes);
    // Above the line, past the number over the dot.
    expect(box.bottom).toBeLessThan(300 - (7 + 5 + 22 * 0.9 * 0.35) * 1.5);
  });
});
