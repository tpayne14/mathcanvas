import { describe, expect, it } from "vitest";
import {
  createEquation,
  createFrame,
  createFreehand,
  createPicture,
  createShape,
  createText,
} from "../../doc/factories";
import { estimatedBounds } from "../../doc/frameActions";
import { emptyDocument, type DocObject, type WorkspaceDocument } from "../../doc/types";
import { toExcalidrawWidth } from "./strokeWidths";
import {
  ARROWHEAD_SIZE,
  arrowheadPoints,
  boundsOfObjects,
  clipFrameOf,
  clipIdFor,
  cornerRadius,
  darkHighlighterColor,
  diamondPoints,
  drawnBounds,
  drawnStrokeWidth,
  equationSize,
  freehandPath,
  PEN_SIZE_PER_WIDTH,
  localBox,
  midpointAlong,
  objectTransform,
  placedBox,
  rotatePoint,
  setEquationMeasure,
} from "./drawing";

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x);
  expect(a.y).toBeCloseTo(b.y);
};

describe("drawing geometry for the SVG board", () => {
  it("draws shapes, lines and arrows as thick as the Excalidraw board does, and pen strokes at their width", () => {
    for (const kind of ["rectangle", "ellipse", "diamond", "line", "arrow"]) {
      for (const width of [1, 2, 4]) expect(drawnStrokeWidth(kind, width)).toBe(toExcalidrawWidth(kind, width));
    }
    expect(drawnStrokeWidth("rectangle", 2)).toBe(8);
    expect(drawnStrokeWidth("freedraw", 2)).toBe(2);
  });

  it("places an object at its position and turns it about the middle of its box", () => {
    const box = createShape({ kind: "rectangle", position: { x: 10, y: 20 }, size: { width: 100, height: 40 } });
    expect(objectTransform(box)).toBe("translate(10 20)");
    expect(objectTransform({ ...box, rotation: 90 })).toBe("translate(10 20) rotate(90 50 20)");
    const line = createShape({
      kind: "line",
      position: { x: 0, y: 0 },
      points: [
        { x: 0, y: 0 },
        { x: -40, y: 30 },
      ],
    });
    // A line's box is its points' box, which can reach left of its first point.
    expect(localBox(line)).toEqual({ minX: -40, minY: 0, maxX: 0, maxY: 30 });
    expect(objectTransform({ ...line, rotation: 45 })).toBe("translate(0 0) rotate(45 -20 15)");
  });

  it("measures objects as drawn, with rotation, and unrotated for their screen box", () => {
    const box = createShape({ kind: "rectangle", position: { x: 10, y: 20 }, size: { width: 100, height: 40 } });
    expect(drawnBounds(box)).toEqual({ minX: 10, minY: 20, maxX: 110, maxY: 60 });
    const turned = drawnBounds({ ...box, rotation: 90 });
    // Turned a quarter about its middle (60, 40): 40 wide and 100 tall.
    expect(turned.minX).toBeCloseTo(40);
    expect(turned.maxX).toBeCloseTo(80);
    expect(turned.minY).toBeCloseTo(-10);
    expect(turned.maxY).toBeCloseTo(90);
    expect(placedBox({ ...box, rotation: 90 })).toEqual({ minX: 10, minY: 20, maxX: 110, maxY: 60 });
  });

  it("estimates text as the document does, sizes equations as typeset, and unions many objects", () => {
    const text = createText({ text: "two\nlines", position: { x: 5, y: 5 }, fontSize: 20 });
    expect(drawnBounds(text)).toEqual(estimatedBounds([text]));
    const eq = createEquation({ latex: "x^2", position: { x: 100, y: 0 } });
    // An equation's box is its measured size (MathLayer.tsx sets MathLive's measuring; here, the estimate).
    const { width, height } = equationSize(eq);
    expect(width).toBeGreaterThan(0);
    expect(drawnBounds(eq)).toEqual({ minX: 100, minY: 0, maxX: 100 + width, maxY: height });
    setEquationMeasure(() => ({ width: 40, height: 30 }));
    expect(drawnBounds(eq)).toEqual({ minX: 100, minY: 0, maxX: 140, maxY: 30 });
    const pic = createPicture({
      position: { x: -50, y: 300 },
      size: { width: 20, height: 10 },
      src: "data:image/png,",
    });
    expect(boundsOfObjects([text, pic])).toEqual({ minX: -50, minY: 5, maxX: drawnBounds(text).maxX, maxY: 310 });
    expect(boundsOfObjects([])).toBeNull();
  });

  it("rounds rectangles as Excalidraw does: a quarter of the shorter side, at most 32", () => {
    expect(cornerRadius(100, 40)).toBe(10);
    expect(cornerRadius(400, 300)).toBe(32);
    expect(diamondPoints(100, 40)).toBe("50,0 100,20 50,40 0,20");
  });

  it("points an arrowhead back along the last segment, 20 degrees either side", () => {
    const [a, tip, b] = arrowheadPoints([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ])!;
    expect(tip).toEqual({ x: 100, y: 0 });
    close(a, rotatePoint({ x: 100 - ARROWHEAD_SIZE, y: 0 }, tip, -20));
    close(b, { x: 100 - ARROWHEAD_SIZE * Math.cos(Math.PI / 9), y: -ARROWHEAD_SIZE * Math.sin(Math.PI / 9) });
    // A short last segment gets a head half its length; a point alone, none.
    const short = arrowheadPoints([
      { x: 0, y: 0 },
      { x: 0, y: 10 },
    ])!;
    expect(Math.hypot(short[0].x, short[0].y - 10)).toBeCloseTo(5);
    expect(arrowheadPoints([{ x: 0, y: 0 }])).toBeNull();
    expect(
      arrowheadPoints([
        { x: 3, y: 3 },
        { x: 3, y: 3 },
      ]),
    ).toBeNull();
  });

  it("finds the middle of a bent line along its length", () => {
    close(
      midpointAlong([
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 10 },
      ]),
      { x: 20, y: 0 },
    );
    expect(midpointAlong([])).toEqual({ x: 0, y: 0 });
  });

  it("draws a pen stroke the same thickness whether it was drawn slowly or quickly", () => {
    // The same straight line: slow (points close together) and fast (points far apart).
    const slow = Array.from({ length: 101 }, (_, i) => ({ x: i * 2, y: 0 }));
    const fast = Array.from({ length: 11 }, (_, i) => ({ x: i * 20, y: 0 }));
    const thickness = (d: string) => {
      const ys = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((_, i) => i % 2 === 1);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(thickness(freehandPath(slow, 2))).toBeCloseTo(thickness(freehandPath(fast, 2)), 0);
    expect(thickness(freehandPath(slow, 2))).toBeCloseTo(2 * PEN_SIZE_PER_WIDTH, 0);
  });

  it("outlines a pen stroke with perfect-freehand, wider for a thicker line", () => {
    const stroke = createFreehand({
      position: { x: 0, y: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 10 },
        { x: 100, y: 0 },
      ],
    });
    const path = freehandPath(stroke.points, 2);
    expect(path).toMatch(/^M [-\d.]+ [-\d.]+ Q .* Z$/);
    const height = (d: string) => {
      const ys = d
        .replace(/[MQZ]/g, "")
        .trim()
        .split(/\s+/)
        .map(Number)
        .filter((_, i) => i % 2 === 1);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(height(freehandPath(stroke.points, 4))).toBeGreaterThan(height(path));
    expect(freehandPath([], 2)).not.toBe("");
  });

  it("names clip paths safely, and clips only objects whose frame is on the board", () => {
    expect(clipIdFor("abc-_1")).toBe("mc-clip-abc-_1");
    expect(clipIdFor('a b")')).toBe("mc-clip-a_20_b_22__29_");
    const frame = createFrame({ position: { x: 0, y: 0 }, size: { width: 10, height: 10 }, id: "f" });
    const inside: DocObject = { ...createText({ text: "a", position: { x: 1, y: 1 } }), frameId: "f" };
    const lost: DocObject = { ...inside, id: "lost", frameId: "gone" };
    const doc: WorkspaceDocument = {
      ...emptyDocument(),
      objects: { f: frame, [inside.id]: inside, lost },
      order: ["f", inside.id, "lost"],
    };
    expect(clipFrameOf(doc, inside)).toBe("f");
    expect(clipFrameOf(doc, lost)).toBeUndefined();
    expect(clipFrameOf(doc, frame)).toBeUndefined();
  });
});

describe("darkHighlighterColor", () => {
  const lightness = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return (r! + g! + b!) / 3;
  };

  it("makes the band dark, so the dark theme's inversion makes it light", () => {
    for (const picked of ["#ffec99", "#b2f2bb", "#a5d8ff", "#fcc2d7", "#ffd8a8"]) {
      expect(darkHighlighterColor(picked)).toMatch(/^#[0-9a-f]{6}$/);
      expect(lightness(darkHighlighterColor(picked))).toBeLessThan(0.5);
    }
  });

  it("reads short hex, and returns what it can't read as it was", () => {
    expect(darkHighlighterColor("#fff")).toBe(darkHighlighterColor("#ffffff"));
    expect(darkHighlighterColor("rebeccapurple")).toBe("rebeccapurple");
  });
});
