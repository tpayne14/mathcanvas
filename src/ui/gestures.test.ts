import { describe, expect, it } from "vitest";
import { moveView, tidyView, wheelScale } from "./math/graphGestures";
import { makeRoom, placePanel, type Box } from "./panelPlacement";
import { Pinch, PINCH_START_PX } from "./pinch";

describe("pinch threshold", () => {
  it("doesn't zoom while two fingers wobble apart and together, as they do when moving the view", () => {
    const pinch = new Pinch(120);
    for (const distance of [120, 130, 112, 141, 100, 125]) expect(pinch.scale(distance)).toBe(1);
    expect(pinch.zooming).toBe(false);
  });

  it("starts zooming once the fingers clearly pinch, without a jump, then follows them", () => {
    const pinch = new Pinch(100);
    expect(pinch.scale(100 + PINCH_START_PX - 1)).toBe(1);
    // Past the threshold, zooming starts from here: no sudden jump.
    expect(pinch.scale(140)).toBe(1);
    expect(pinch.zooming).toBe(true);
    expect(pinch.scale(280)).toBe(2);
    // From now on even small changes zoom.
    expect(pinch.scale(266)).toBeCloseTo(1.9);
  });

  it("asks for a bigger change when the fingers start far apart", () => {
    const pinch = new Pinch(400);
    expect(pinch.scale(450)).toBe(1);
    expect(pinch.scale(470)).toBe(1);
    expect(pinch.zooming).toBe(true);
  });
});

describe("moving and zooming a graph's view", () => {
  const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
  const box = { left: 100, top: 50, width: 400, height: 400 };

  it("drags the plane with the pointer", () => {
    // 40 px right is 2 units: the view moves 2 units left.
    expect(moveView(view, box, { x: 300, y: 250 }, { x: 340, y: 230 }, 1)).toEqual({
      xMin: -12,
      xMax: 8,
      yMin: -11,
      yMax: 9,
    });
  });

  it("zooms around the fingers, keeping what's under them there", () => {
    const zoomed = moveView(view, box, { x: 400, y: 150 }, { x: 400, y: 150 }, 2);
    expect(zoomed.xMax - zoomed.xMin).toBe(10);
    // (400, 150) is the point (5, 5) before and after.
    expect(zoomed.xMin + ((400 - 100) / 400) * 10).toBeCloseTo(5);
    expect(zoomed.yMax - ((150 - 50) / 400) * 10).toBeCloseTo(5);
  });

  it("stops zooming in or out too far", () => {
    const tiny = moveView(view, box, { x: 300, y: 250 }, { x: 300, y: 250 }, 1e9);
    expect(tiny.xMax - tiny.xMin).toBeCloseTo(1e-3);
    const huge = moveView(view, box, { x: 300, y: 250 }, { x: 300, y: 250 }, 1e-9);
    expect(huge.xMax - huge.xMin).toBeCloseTo(1e6);
  });

  it("zooms in for a wheel turned forward, more finely for a touchpad pinch", () => {
    expect(wheelScale(-100, 0, false, 600)).toBeGreaterThan(1.2);
    expect(wheelScale(100, 0, false, 600)).toBeLessThan(0.85);
    expect(wheelScale(-3, 1, false, 600)).toBeCloseTo(wheelScale(-48, 0, false, 600));
    expect(wheelScale(-10, 0, true, 600)).toBeCloseTo(Math.exp(0.1));
  });

  it("rounds a view to a thousandth of its range", () => {
    expect(tidyView({ xMin: -7.2381, xMax: 12.7619, yMin: -3.333333, yMax: 16.666667 })).toEqual({
      xMin: -7.2,
      xMax: 12.8,
      yMin: -3.3,
      yMax: 16.7,
    });
    expect(tidyView({ xMin: 0.12345, xMax: 0.62345, yMin: -1, yMax: 1 })).toEqual({
      xMin: 0.123,
      xMax: 0.623,
      yMin: -1,
      yMax: 1,
    });
  });
});

describe("placing the graph editor", () => {
  const area: Box = { left: 8, top: 64, right: 1272, bottom: 792 };
  const panel = { width: 416, height: 200 };
  const covers = (a: Box, b: Box) =>
    Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);

  it("goes above the graph when there's room", () => {
    const graph = { left: 300, top: 400, right: 700, bottom: 700 };
    const placed = placePanel(graph, panel, area, null);
    expect(placed).toMatchObject({ side: "above", clear: true });
    expect(placed.box.bottom).toBe(392);
  });

  it("goes below, then beside, never over the graph", () => {
    const tall = { left: 300, top: 150, right: 700, bottom: 560 };
    expect(placePanel(tall, panel, area, null).side).toBe("below");
    const taller = { left: 300, top: 100, right: 700, bottom: 700 };
    const beside = placePanel(taller, panel, area, null);
    expect(beside).toMatchObject({ side: "right", clear: true });
    expect(covers(beside.box, taller)).toBe(false);
    const atRight = { left: 700, top: 100, right: 1200, bottom: 700 };
    expect(placePanel(atRight, panel, area, null).side).toBe("left");
  });

  it("keeps its side while it still fits there", () => {
    const graph = { left: 300, top: 400, right: 700, bottom: 500 };
    expect(placePanel(graph, panel, area, "below").side).toBe("below");
  });

  it("with room nowhere, covers as little as it can and says so", () => {
    const huge = { left: 0, top: 0, right: 1280, bottom: 800 };
    const placed = placePanel(huge, panel, area, null);
    expect(placed.clear).toBe(false);
    expect(placed.box.left).toBeGreaterThanOrEqual(area.left);
    expect(placed.box.bottom).toBeLessThanOrEqual(area.bottom);
  });

  it("makes room by moving the board, and zooming out only if it must", () => {
    // Wide, and no room above or below until it moves up a little: no zoom.
    const wide = { left: 100, top: 150, right: 1000, bottom: 670 };
    expect(placePanel(wide, panel, area, null).clear).toBe(false);
    const moved = makeRoom(wide, panel, area)!;
    expect(moved.scale).toBe(1);
    expect(moved.dx).toBe(0);
    expect(moved.dy).toBe(-86);
    const after = { ...wide, top: wide.top + moved.dy, bottom: wide.bottom + moved.dy };
    expect(placePanel(after, panel, area, null)).toMatchObject({ side: "below", clear: true });

    // Too big for the screen with the panel: zoomed out until both fit.
    const huge = { left: 0, top: 0, right: 1280, bottom: 900 };
    const room = makeRoom(huge, panel, area)!;
    expect(room.scale).toBeLessThan(1);
    const scaled = (x: number, y: number) => ({
      x: room.around.x + (x - room.around.x) * room.scale + room.dx,
      y: room.around.y + (y - room.around.y) * room.scale + room.dy,
    });
    const [from, to] = [scaled(huge.left, huge.top), scaled(huge.right, huge.bottom)];
    const placed = placePanel({ left: from.x, top: from.y, right: to.x, bottom: to.y }, panel, area, null);
    expect(placed.clear).toBe(true);
  });
});
