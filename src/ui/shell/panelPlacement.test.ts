import { describe, expect, it } from "vitest";
import { placeClear } from "./panelPlacement";

const viewport = { width: 1366, height: 768 };
const size = { width: 140, height: 80 };
const field = { left: 400, top: 300, width: 200, height: 50 };

describe("placing the Keyboard button clear of the bars", () => {
  it("goes below the box when nothing is there", () => {
    expect(placeClear(size, field, [], viewport, 700)).toEqual({ left: 400, top: 358 });
  });

  it("goes above the box when a bar (the formula's edit menu) is below it", () => {
    const menu = { left: 380, top: 350, width: 500, height: 90 };
    const at = placeClear(size, field, [menu], viewport, 700);
    expect(at.top + size.height).toBeLessThanOrEqual(field.top);
  });

  it("goes beside the box when a bar is above and below it", () => {
    const below = { left: 300, top: 350, width: 250, height: 90 };
    const above = { left: 300, top: 150, width: 250, height: 90 };
    const at = placeClear(size, field, [below, above], viewport, 700);
    expect(at.left).toBeGreaterThanOrEqual(field.left + field.width);
  });

  it("stays above the keyboard and on screen", () => {
    const at = placeClear(size, { ...field, top: 600 }, [], viewport, 640);
    expect(at.top + size.height).toBeLessThanOrEqual(640);
    expect(at.top).toBeGreaterThanOrEqual(8);
    const edge = placeClear(size, { ...field, left: 1300, width: 60 }, [], viewport, 700);
    expect(edge.left + size.width).toBeLessThanOrEqual(viewport.width - 8);
  });
});
