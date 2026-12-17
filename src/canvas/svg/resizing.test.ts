import { describe, expect, it } from "vitest";
import {
  createEquation,
  createFrame,
  createFreehand,
  createGeometry,
  createShape,
  createText,
} from "../../doc/factories";
import type { DocObject } from "../../doc/types";
import { drawnBounds, equationSize, localBox, rotatePoint, rotationCenter } from "./drawing";
import {
  cornerPoint,
  HANDLE_GAP,
  handleLayout,
  keepsProportions,
  movePoint,
  resizeBy,
  resizeChange,
  rotationTo,
  screenCorners,
} from "./resizing";

/** Resizing and rotating on the new board, the pure parts (docs/canvas-plan.md, step 10). */

const rect = (rotation = 0): DocObject => ({
  ...createShape({ id: "r", kind: "rectangle", position: { x: 100, y: 100 }, size: { width: 200, height: 100 } }),
  rotation,
});
const at100 = { tx: 0, ty: 0, s: 1 };

/** Where a point of the object (its own units) is on the board. */
function onBoard(obj: DocObject, p: { x: number; y: number }) {
  const r = rotatePoint(p, rotationCenter(obj), obj.rotation);
  return { x: obj.position.x + r.x, y: obj.position.y + r.y };
}

describe("handles", () => {
  it("sit on the corners, and the rotation handle clears them above", () => {
    const layout = handleLayout(rect(), at100, 44);
    expect(layout.corners).toEqual([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      { x: 300, y: 200 },
      { x: 100, y: 200 },
    ]);
    // A handle and a gap above the top edge: 8 px clear of the middle side handle (which reaches half a handle above it).
    expect(layout.rotate).toEqual({ x: 200, y: 100 - 44 - HANDLE_GAP });
    const side = layout.sides.find((h) => h.side === "n")!;
    expect(side.at.y - 22 - (layout.rotate!.y + 22)).toBe(HANDLE_GAP);
  });

  it("stay on the corners however small the object is on screen (the owner's request)", () => {
    const corners = screenCorners(rect(), { tx: 0, ty: 0, s: 0.25 });
    expect(handleLayout(rect(), { tx: 0, ty: 0, s: 0.25 }, 64).corners).toEqual(corners);
  });

  it("turn with the object, and a frame has no rotation handle", () => {
    const turned = handleLayout(rect(90), at100, 44);
    // Turned 90° about its middle (200, 150), "up" points right.
    expect(turned.rotate!.x).toBeCloseTo(200 + 50 + 44 + HANDLE_GAP);
    expect(turned.rotate!.y).toBeCloseTo(150);
    const frame = createFrame({ position: { x: 0, y: 0 }, size: { width: 300, height: 200 } });
    expect(handleLayout(frame, at100, 44).rotate).toBeNull();
  });
});

describe("resizing", () => {
  it("grows a geometry's shapes with its box, keeping its units square", () => {
    const geo = createGeometry({ id: "geo", position: { x: 0, y: 0 } });
    const r = resizeBy(geo, 2, { x: geo.size.width * 2, y: geo.size.height * 1.5 }, false);
    const change = resizeChange(geo, r)!;
    expect(change).toMatchObject({ kind: "update", patch: { size: { width: geo.size.width * 2 } } });
    // Units square: scaled by the smaller stretch, so the shapes grow and nothing is cut off.
    expect((change as { patch: { unit: number } }).patch.unit).toBeCloseTo(geo.unit * 1.5, 1);
  });

  it("drags a corner with the opposite one staying put", () => {
    const obj = rect();
    const r = resizeBy(obj, 2, { x: 400, y: 250 }, false);
    expect(r.sx).toBe(1.5);
    expect(r.sy).toBe(1.5);
    const change = resizeChange(obj, r)!;
    expect(change).toEqual({
      kind: "update",
      id: "r",
      patch: { size: { width: 300, height: 150 }, position: { x: 100, y: 100 } },
    });
    // Dragging the top-left corner keeps the bottom right.
    const fromTopLeft = resizeChange(obj, resizeBy(obj, 0, { x: 200, y: 150 }, false))!;
    expect(fromTopLeft).toMatchObject({ patch: { size: { width: 100, height: 50 }, position: { x: 200, y: 150 } } });
  });

  it("keeps the opposite corner of a turned object where it is on the board", () => {
    const obj = rect(30);
    const fixed = onBoard(obj, { x: 0, y: 0 });
    const target = onBoard(obj, { x: 260, y: 140 });
    const r = resizeBy(obj, 2, target, false);
    const change = resizeChange(obj, r)!;
    const after = { ...obj, ...(change.kind === "update" ? change.patch : {}) } as DocObject;
    const stillFixed = onBoard(after, { x: 0, y: 0 });
    expect(stillFixed.x).toBeCloseTo(fixed.x, 1);
    expect(stillFixed.y).toBeCloseTo(fixed.y, 1);
    expect(localBox(after)).toMatchObject({ maxX: 260, maxY: 140 });
  });

  it("with Shift, stretches both ways by the larger amount", () => {
    const r = resizeBy(rect(), 2, { x: 500, y: 210 }, true);
    expect(r.sx).toBe(2);
    expect(r.sy).toBe(2);
  });

  it("scales a line's or pen stroke's points, and leaves a flat side flat", () => {
    const line = createShape({ id: "l", kind: "line", position: { x: 0, y: 0 } });
    const flat = {
      ...line,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      size: { width: 100, height: 0 },
    };
    const change = resizeChange(flat, resizeBy(flat, 2, { x: 300, y: 50 }, false))!;
    expect(change).toMatchObject({
      patch: {
        points: [
          { x: 0, y: 0 },
          { x: 300, y: 0 },
        ],
        size: { width: 300, height: 0 },
      },
    });
    const pen = createFreehand({
      id: "p",
      position: { x: 0, y: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 20 },
      ],
    });
    const scaled = resizeChange(pen, resizeBy(pen, 2, { x: 20, y: 40 }, false))!;
    expect(scaled).toMatchObject({
      patch: {
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 40 },
        ],
      },
    });
  });

  it("scales an equation's or text's font by the smaller stretch, its opposite corner staying put", () => {
    const eq = createEquation({ id: "e", latex: "x+1=2", position: { x: 0, y: 0 }, fontSize: 40 });
    const { width, height } = equationSize(eq);
    // Much further down than across: across (1.5 times) wins.
    const r = resizeBy(eq, 2, { x: width * 1.5, y: height * 4 }, false);
    const change = resizeChange(eq, r)!;
    expect(change).toMatchObject({ patch: { fontSize: 60 } });
    const after = { ...eq, ...(change.kind === "update" ? change.patch : {}) } as DocObject;
    const b = drawnBounds(after);
    expect(b.minX).toBeCloseTo(0, 0);
    expect(b.minY).toBeCloseTo(0, 0);
    const text = createText({ id: "t", text: "hi", position: { x: 0, y: 0 }, fontSize: 20 });
    const tb = localBox(text);
    expect(resizeChange(text, resizeBy(text, 2, { x: tb.maxX * 2, y: tb.maxY * 2 }, false))).toMatchObject({
      patch: { fontSize: 40 },
    });
    // No change of size, no change.
    expect(resizeChange(text, resizeBy(text, 2, { x: tb.maxX, y: tb.maxY }, false))).toBeNull();
  });
});

describe("resizing follows the pointer (the owner's reports, 30 November 2026)", () => {
  it("puts the dragged corner where the pointer is, the opposite one staying put", () => {
    const obj = rect(30);
    const fixed = cornerPoint(obj, 0);
    const r = resizeBy(obj, 2, { x: 400, y: 300 }, false);
    const change = resizeChange(obj, r);
    const resized = { ...obj, ...(change?.kind === "update" ? change.patch : {}) } as DocObject;
    expect(cornerPoint(resized, 0).x).toBeCloseTo(fixed.x, 1);
    expect(cornerPoint(resized, 0).y).toBeCloseTo(fixed.y, 1);
    expect(cornerPoint(resized, 2).x).toBeCloseTo(400, 1);
    expect(cornerPoint(resized, 2).y).toBeCloseTo(300, 1);
  });

  it("stays at its smallest when dragged past the opposite corner, instead of growing again", () => {
    const r = resizeBy(rect(), 2, { x: 0, y: 0 }, false);
    expect(r.sx * 200).toBeCloseTo(4);
    expect(r.sy * 100).toBeCloseTo(4);
  });

  it("keeps text, equations and geometry in proportion", () => {
    expect(keepsProportions(rect())).toBe(false);
    expect(keepsProportions(createGeometry({ position: { x: 0, y: 0 } }))).toBe(true);
    expect(keepsProportions(createText({ text: "Hi", position: { x: 0, y: 0 } }))).toBe(true);
  });
});

describe("a line's or arrow's points (the owner's request)", () => {
  const line = createShape({
    id: "l",
    kind: "line",
    position: { x: 100, y: 100 },
    points: [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
    ],
  });
  it("have a handle each, and no corners or turn handle", () => {
    const layout = handleLayout(line, at100, 44);
    expect(layout.corners).toEqual([]);
    expect(layout.points).toEqual([
      { x: 100, y: 100 },
      { x: 150, y: 100 },
    ]);
    expect(layout.rotate).toBeNull();
  });
  it("move one point, the other staying where it is", () => {
    expect(movePoint(line, 0, { x: 80, y: 130 })).toEqual({
      position: { x: 80, y: 130 },
      points: [
        { x: 0, y: 0 },
        { x: 70, y: -30 },
      ],
      rotation: 0,
      size: { width: 70, height: 30 },
    });
  });
});

describe("rotating", () => {
  it("points the handle at the pointer, snapping to 15° unless Alt is held", () => {
    const obj = rect();
    // The middle is (200, 150). Straight up is 0°, right is 90°, down is 180°.
    expect(rotationTo(obj, { x: 200, y: 0 }, false)).toBe(0);
    expect(rotationTo(obj, { x: 400, y: 150 }, false)).toBe(90);
    expect(rotationTo(obj, { x: 200, y: 400 }, false)).toBe(180);
    expect(rotationTo(obj, { x: 0, y: 150 }, false)).toBe(270);
    // About 7° right of up snaps to 0, or stays 7.1 with Alt.
    expect(rotationTo(obj, { x: 212.5, y: 50 }, false)).toBe(0);
    expect(rotationTo(obj, { x: 212.5, y: 50 }, true)).toBeCloseTo(7.1, 1);
  });
});

describe("resizing text by a corner keeps the opposite corner (the owner's report, 4 December 2026)", () => {
  it("never moves it, even when dragged past the smallest size", () => {
    for (const rotation of [0, 30]) {
      const text = {
        ...createText({ id: "t", text: "hello there", position: { x: 100, y: 80 }, fontSize: 24 }),
        rotation,
      };
      for (const corner of [0, 1, 2, 3] as const) {
        const opposite = ((corner + 2) % 4) as 0 | 1 | 2 | 3;
        const fixed = cornerPoint(text, opposite);
        // Dragged right across the fixed corner, so the writing is as small as it goes.
        const r = resizeBy(text, corner, { x: fixed.x, y: fixed.y }, true);
        const change = resizeChange(text, r)!;
        const after = { ...text, ...(change.kind === "update" ? change.patch : {}) } as DocObject;
        expect(after.type === "text" && after.fontSize).toBe(8);
        const now = cornerPoint(after, opposite);
        expect(now.x).toBeCloseTo(fixed.x, 0);
        expect(now.y).toBeCloseTo(fixed.y, 0);
      }
    }
  });

  it("scales the writing and its wrap width by the same amount, stopping together", () => {
    const text = {
      ...createText({ id: "t", text: "hello there friend", position: { x: 0, y: 0 }, fontSize: 24 }),
      width: 40,
    };
    const r = resizeBy(text, 2, { x: 1, y: 1 }, true);
    const change = resizeChange(text, r)!;
    // The wrap width stops at its smallest (20), and the font stops with it.
    expect(change).toMatchObject({ patch: { fontSize: 12, width: 20 } });
  });
});
