import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyWheel,
  blendViews,
  bringIntoView,
  focusView,
  centeredOn,
  clampZoom,
  FIT_MARGIN,
  fitView,
  isInView,
  dragBy,
  INITIAL_VIEWPORT,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  pinchView,
  toScene,
  toScreen,
  viewportCenter,
  viewTransform,
  zoomAround,
  type PixelBox,
  type Viewport,
  type WheelInput,
} from "./viewport";

const coordinate = fc.double({ min: -1e5, max: 1e5, noNaN: true });
const zoom = fc.double({ min: MIN_ZOOM, max: MAX_ZOOM, noNaN: true });
const view = fc.record({ tx: coordinate, ty: coordinate, s: zoom });
const point = fc.record({ x: coordinate, y: coordinate });

const close = (a: number, b: number, scale = 1) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(scale));

const wheel = (input: Partial<WheelInput>): WheelInput => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...input,
});

describe("the board's viewport", () => {
  it("converts screen points to canvas units and back (property)", () => {
    fc.assert(
      fc.property(view, point, (v, p) => {
        const back = toScreen(v, toScene(v, p));
        return close(back.x, p.x, p.x) && close(back.y, p.y, p.y);
      }),
    );
    fc.assert(
      fc.property(view, point, (v, p) => {
        const back = toScene(v, toScreen(v, p));
        return close(back.x, p.x, p.x / v.s) && close(back.y, p.y, p.y / v.s);
      }),
    );
  });

  it("draws canvas units at the view's scale and offset", () => {
    const v: Viewport = { tx: 100, ty: -50, s: 2 };
    expect(toScreen(v, { x: 10, y: 20 })).toEqual({ x: 120, y: -10 });
    expect(toScene(v, { x: 120, y: -10 })).toEqual({ x: 10, y: 20 });
    expect(viewTransform(v)).toBe("translate(100 -50) scale(2)");
  });

  it("keeps the point under the pointer still when zooming around it (property)", () => {
    fc.assert(
      fc.property(view, zoom, point, (v, z, around) => {
        const before = toScene(v, around);
        const after = toScene(zoomAround(v, z, around), around);
        return close(after.x, before.x, before.x / z) && close(after.y, before.y, before.y / z);
      }),
    );
  });

  it("moves everything by the shift after zooming", () => {
    const zoomed = zoomAround(INITIAL_VIEWPORT, 2, { x: 100, y: 100 }, { x: 30, y: -10 });
    expect(toScreen(zoomed, { x: 100, y: 100 })).toEqual({ x: 130, y: 90 });
  });

  it("keeps the zoom between 10% and 3000%", () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(zoomAround(INITIAL_VIEWPORT, 1000, { x: 0, y: 0 }).s).toBe(MAX_ZOOM);
    expect(zoomAround(INITIAL_VIEWPORT, 0, { x: 0, y: 0 }).s).toBe(MIN_ZOOM);
    fc.assert(
      fc.property(view, fc.double({ min: -1e6, max: 1e6, noNaN: true }), point, (v, z, p) => {
        const s = zoomAround(v, z, p).s;
        return s >= MIN_ZOOM && s <= MAX_ZOOM;
      }),
    );
  });

  it("pans like scrolling, and drags with the pointer", () => {
    const v: Viewport = { tx: 10, ty: 10, s: 3 };
    // Scrolling right shows more of the right: the drawing slides left, the same pixels at any zoom.
    expect(panBy(v, 60, -20)).toEqual({ tx: -50, ty: 30, s: 3 });
    expect(dragBy(v, 60, -20)).toEqual({ tx: 70, ty: -10, s: 3 });
  });

  it("finds the middle of the view in canvas units", () => {
    expect(viewportCenter(INITIAL_VIEWPORT, 800, 600)).toEqual({ x: 400, y: 300 });
    expect(viewportCenter({ tx: -400, ty: 0, s: 2 }, 800, 600)).toEqual({ x: 400, y: 150 });
  });

  it("scrolls with the wheel, sideways with Shift, and by lines or pages", () => {
    expect(applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: 100 }), { x: 0, y: 0 }, 500)).toEqual({
      tx: 0,
      ty: -100,
      s: 1,
    });
    expect(applyWheel(INITIAL_VIEWPORT, wheel({ deltaX: 40 }), { x: 0, y: 0 }, 500)).toEqual({ tx: -40, ty: 0, s: 1 });
    expect(applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: 100, shiftKey: true }), { x: 0, y: 0 }, 500)).toEqual({
      tx: -100,
      ty: 0,
      s: 1,
    });
    expect(applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: 3, deltaMode: 1 }), { x: 0, y: 0 }, 500).ty).toBe(-48);
    expect(applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: 1, deltaMode: 2 }), { x: 0, y: 0 }, 500).ty).toBe(-500);
  });

  it("zooms around the pointer with Ctrl or ⌘ + scroll, in steps no bigger than double", () => {
    const at = { x: 200, y: 150 };
    const zoomIn = applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: -100, ctrlKey: true }), at, 500);
    expect(zoomIn.s).toBeCloseTo(Math.exp(0.2));
    expect(toScene(zoomIn, at).x).toBeCloseTo(200);
    expect(toScene(zoomIn, at).y).toBeCloseTo(150);
    const zoomOut = applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: 100, metaKey: true }), at, 500);
    expect(zoomOut.s).toBeLessThan(1);
    expect(applyWheel(INITIAL_VIEWPORT, wheel({ deltaY: -10_000, ctrlKey: true }), at, 500).s).toBe(2);
    expect(applyWheel({ tx: 0, ty: 0, s: 25 }, wheel({ deltaY: -10_000, ctrlKey: true }), at, 500).s).toBe(MAX_ZOOM);
  });

  it("keeps the canvas point between two fingers between them as they pinch and move (property)", () => {
    fc.assert(
      fc.property(zoom, point, point, fc.double({ min: 0.01, max: 100, noNaN: true }), (z, anchor, middle, scale) => {
        const v = pinchView(z, anchor, middle, scale);
        const under = toScene(v, middle);
        const ok = v.s >= MIN_ZOOM && v.s <= MAX_ZOOM;
        return ok && close(under.x, anchor.x, middle.x / v.s) && close(under.y, anchor.y, middle.y / v.s);
      }),
    );
    expect(pinchView(1, { x: 0, y: 0 }, { x: 0, y: 0 }, 2).s).toBe(2);
  });
});

describe("fitting and scrolling to objects", () => {
  it("fits a big drawing in the middle with a margin, and never zooms a small one past 100%", () => {
    const big = fitView({ minX: 0, minY: 0, maxX: 2000, maxY: 500 }, 800, 600);
    expect(big.s).toBeCloseTo(0.4 * FIT_MARGIN);
    expect(toScreen(big, { x: 1000, y: 250 })).toEqual({ x: 400, y: 300 });
    const small = fitView({ minX: 10, minY: 10, maxX: 20, maxY: 20 }, 800, 600);
    expect(small.s).toBe(1);
    expect(toScreen(small, { x: 15, y: 15 })).toEqual({ x: 400, y: 300 });
    expect(fitView({ minX: 0, minY: 0, maxX: 1e9, maxY: 1 }, 800, 600).s).toBe(MIN_ZOOM);
  });

  it("centers on a box at the same zoom, and knows when a box is all in view", () => {
    const view = { tx: -100, ty: 0, s: 2 };
    const box = { minX: 500, minY: 500, maxX: 520, maxY: 540 };
    expect(isInView(view, box, 800, 600)).toBe(false);
    const centered = centeredOn(view, box, 800, 600);
    expect(centered.s).toBe(2);
    expect(toScreen(centered, { x: 510, y: 520 })).toEqual({ x: 400, y: 300 });
    expect(isInView(centered, box, 800, 600)).toBe(true);
  });
});

describe("focusView and blendViews", () => {
  const box = { minX: 100, minY: 100, maxX: 300, maxY: 200 };

  it("fills the board's width with the margins left clear", () => {
    const v = focusView(box, 800, 600, { margin: 32, top: 60 });
    expect(v.s).toBeCloseTo((800 - 64) / 200);
    const left = 100 * v.s + v.tx;
    expect(left).toBeCloseTo(32);
  });

  it("is limited by the height when the object is tall, keeping the room at the top clear", () => {
    const tall = { minX: 0, minY: 0, maxX: 100, maxY: 400 };
    const v = focusView(tall, 800, 600, { margin: 32, top: 60 });
    expect(v.s).toBeCloseTo((600 - 64 - 60) / 400);
    expect(0 * v.s + v.ty).toBeCloseTo(60 + 32);
  });

  it("zooms in past 100% on a small object", () => {
    expect(focusView({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, 800, 600, { margin: 32, top: 60 }).s).toBeGreaterThan(5);
  });

  it("never zooms in past maxZoom", () => {
    expect(focusView({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, 800, 600, { margin: 32, maxZoom: 1.5 }).s).toBe(1.5);
  });

  it("blends from the start to the end, easing, and ends exactly on them", () => {
    const a = { tx: 0, ty: 0, s: 1 };
    const b = { tx: 100, ty: -50, s: 4 };
    expect(blendViews(a, b, 0)).toEqual(a);
    expect(blendViews(a, b, 1)).toEqual(b);
    const mid = blendViews(a, b, 0.5);
    expect(mid.s).toBeCloseTo(2);
    expect(mid.tx).toBeCloseTo(50);
    expect(blendViews(a, b, 0.25).tx).toBeLessThan(25);
  });
});

describe("bringIntoView (T11)", () => {
  const area = { left: 0, top: 60, right: 1000, bottom: 700 };
  const view = { tx: 100, ty: 50, s: 1.5 };
  const inside = (b: PixelBox, a: PixelBox, margin = 16) =>
    b.left >= a.left + margin - 1e-6 &&
    b.top >= a.top + margin - 1e-6 &&
    b.right <= a.right - margin + 1e-6 &&
    b.bottom <= a.bottom - margin + 1e-6;
  /** Where the box ends up after the view changes (the box lives on the board, so it moves and scales with it). */
  const after = (before: Viewport, to: Viewport, box: PixelBox): PixelBox => {
    const k = to.s / before.s;
    const at = (x: number, tx0: number, tx1: number) => (x - tx0) * k + tx1;
    return {
      left: at(box.left, before.tx, to.tx),
      right: at(box.right, before.tx, to.tx),
      top: at(box.top, before.ty, to.ty),
      bottom: at(box.bottom, before.ty, to.ty),
    };
  };

  it("does nothing when the box already fits with its margin", () => {
    const box = { left: 200, top: 200, right: 600, bottom: 500 };
    expect(bringIntoView(view, box, area)).toBe(view);
  });

  it("only pans, and just enough, when the box is partly off an edge but would fit", () => {
    const box = { left: 700, top: 400, right: 1100, bottom: 800 };
    const next = bringIntoView(view, box, area);
    expect(next.s).toBe(view.s);
    expect(next.tx).toBe(view.tx - (1100 - (1000 - 16)));
    expect(next.ty).toBe(view.ty - (800 - (700 - 16)));
    expect(inside(after(view, next, box), area)).toBe(true);
  });

  it("pans toward the top and left edges as well", () => {
    const box = { left: -50, top: 20, right: 300, bottom: 300 };
    const next = bringIntoView(view, box, area);
    expect(next).toEqual({ s: 1.5, tx: view.tx + 66, ty: view.ty + (60 + 16 - 20) });
  });

  it("zooms out, never in, when the box is bigger than the visible area, and ends inside it", () => {
    const box = { left: 100, top: 100, right: 1400, bottom: 1300 };
    const next = bringIntoView(view, box, area);
    expect(next.s).toBeLessThan(view.s);
    expect(inside(after(view, next, box), area)).toBe(true);
  });

  it("never zooms in, however small the box", () => {
    const next = bringIntoView(view, { left: 10, top: 10, right: 40, bottom: 40 }, area);
    expect(next.s).toBe(view.s);
  });

  it("keeps every step of a growing card inside the visible area", () => {
    // A card growing down a line at a time, as step by step does: each time it is brought into view.
    let v = view;
    let box = { left: 300, top: 400, right: 700, bottom: 460 };
    for (let step = 0; step < 12; step++) {
      box = { ...box, bottom: box.bottom + 90 };
      const to = bringIntoView(v, box, area);
      box = after(v, to, box);
      v = to;
      expect(inside(box, area)).toBe(true);
    }
  });

  it("stops at the zoom limit instead of going past it", () => {
    const next = bringIntoView({ tx: 0, ty: 0, s: MIN_ZOOM }, { left: 0, top: 0, right: 90000, bottom: 90000 }, area);
    expect(next.s).toBe(MIN_ZOOM);
  });
});

describe("bringIntoView without zooming", () => {
  it("only pans a box that is too big to fit, keeping its top left in view", () => {
    const view = { s: 1, tx: 0, ty: 0 };
    const to = bringIntoView(
      view,
      { left: 10, top: 300, right: 700, bottom: 900 },
      { left: 0, top: 0, right: 500, bottom: 500 },
      16,
      false,
    );
    expect(to.s).toBe(1);
    expect(to.ty).toBe(-284);
    expect(to.tx).toBe(6);
  });
});
