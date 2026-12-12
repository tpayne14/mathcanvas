import { describe, expect, it } from "vitest";
import { GAP_ABOVE, GAP_BELOW, GAP_SIDE, placeBar } from "./contextBarPlacement";

const area = { left: 0, top: 0, width: 800, height: 600 };
const bar = { width: 200, height: 52 };

describe("placeBar", () => {
  it("centres the bar under the object, clear of its corner handles", () => {
    const at = placeBar({ left: 300, top: 300, width: 100, height: 80 }, bar, area, false);
    expect(at).toEqual({ left: 250, top: 300 + 80 + GAP_BELOW });
  });
  it("keeps 8 px inside the board's sides", () => {
    expect(placeBar({ left: 0, top: 300, width: 20, height: 20 }, bar, area, false).left).toBe(8);
    expect(placeBar({ left: 790, top: 300, width: 10, height: 20 }, bar, area, false).left).toBe(800 - 8 - 200);
  });
  it("goes above the object, clear of its rotation handle, only when there's no room below", () => {
    const at = placeBar({ left: 300, top: 400, width: 100, height: 160 }, bar, area, false);
    expect(at.top).toBe(400 - GAP_ABOVE - 52);
  });
  it("never goes past the board's bottom, which ends where the dock begins", () => {
    const shorter = { ...area, height: 500 };
    const at = placeBar({ left: 300, top: 300, width: 100, height: 120 }, bar, shorter, false);
    expect(at.top).toBe(300 - GAP_ABOVE - 52);
    expect(at.top + 52).toBeLessThanOrEqual(500 - 8);
  });
  it("overlaps the object at the bottom of the board, never at the top edge, when the object fills the board", () => {
    const at = placeBar({ left: 0, top: 0, width: 800, height: 600 }, bar, area, false);
    expect(at).toEqual({ left: 300, top: 600 - 8 - 52 });
  });
  it("goes beside a tall object with no room above or below, centred on it and on screen", () => {
    const tall = { left: 100, top: 20, width: 100, height: 570 };
    const at = placeBar(tall, bar, area, false);
    expect(at.left).toBe(100 + 100 + GAP_SIDE);
    expect(at.top).toBeGreaterThanOrEqual(8);
    expect(at.top + 52).toBeLessThanOrEqual(600 - 8);
    expect(at.top).toBe(20 + (570 - 52) / 2);
  });
  it("goes to the left of a tall object that has no room on its right", () => {
    const tall = { left: 600, top: 20, width: 190, height: 570 };
    const at = placeBar(tall, bar, area, false);
    expect(at.left).toBe(600 - GAP_SIDE - 200);
    expect(at.left).toBeGreaterThanOrEqual(8);
  });
  it("keeps the bar on screen beside an object that starts above the board", () => {
    const at = placeBar({ left: 100, top: -300, width: 100, height: 1200 }, bar, area, false);
    expect(at.top).toBeGreaterThanOrEqual(8);
    expect(at.top + 52).toBeLessThanOrEqual(600 - 8);
  });
  it("is pinned to the bottom edge, centred, on a portrait phone", () => {
    const at = placeBar({ left: 10, top: 10, width: 20, height: 20 }, bar, area, true);
    expect(at).toEqual({ left: 300, top: 600 - 8 - 52 });
  });
});
