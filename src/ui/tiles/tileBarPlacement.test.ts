import { describe, expect, it } from "vitest";
import { placeTileBar, type Box } from "./tileBarPlacement";

const within: Box = { left: 0, top: 60, width: 800, height: 500 };
const bar = { width: 200, height: 52 };
const hits = (a: Box, b: Box) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

describe("the tile mode's small bar", () => {
  it("goes just under the selection when that is clear", () => {
    const sel = { left: 300, top: 200, width: 100, height: 40 };
    const at = placeTileBar(sel, bar, within, []);
    expect(at.top).toBeGreaterThan(sel.top + sel.height);
    expect(hits({ ...at, ...bar }, sel)).toBe(false);
  });
  it("moves above when below is taken by the tray", () => {
    const sel = { left: 300, top: 400, width: 100, height: 40 };
    const tray = { left: 0, top: 460, width: 800, height: 100 };
    const at = placeTileBar(sel, bar, within, [tray]);
    expect(hits({ ...at, ...bar }, tray)).toBe(false);
    expect(hits({ ...at, ...bar }, sel)).toBe(false);
  });
  it("keeps clear of other tiles and the corners wherever there is room", () => {
    const sel = { left: 300, top: 200, width: 100, height: 40 };
    const others: Box[] = [
      { left: 280, top: 250, width: 160, height: 60 },
      { left: 280, top: 120, width: 160, height: 60 },
      { left: 410, top: 190, width: 80, height: 60 },
      { left: 200, top: 190, width: 90, height: 60 },
      { left: 0, top: 500, width: 120, height: 60 },
    ];
    const at = placeTileBar(sel, bar, within, others);
    for (const o of [...others, sel]) expect(hits({ ...at, ...bar }, o)).toBe(false);
  });
  it("stays inside the area", () => {
    const sel = { left: 700, top: 70, width: 90, height: 40 };
    const at = placeTileBar(sel, bar, within, []);
    expect(at.left + bar.width).toBeLessThanOrEqual(within.left + within.width);
    expect(at.top).toBeGreaterThanOrEqual(within.top);
  });
});
