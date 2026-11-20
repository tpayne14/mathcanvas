import { describe, expect, it } from "vitest";
import { axisSteps, GRID_GAP, gridLines, labelGap } from "./gridSteps";

const TEXT = 22;

describe("labelGap", () => {
  it("leaves about 2.4 numbers' height for short numbers, more for longer ones", () => {
    expect(labelGap(1, TEXT)).toBeCloseTo(2.4 * TEXT);
    expect(labelGap(5, TEXT)).toBeCloseTo(2.4 * TEXT);
    // "−4.5", "−0.45", "−180": wider, so further apart.
    expect(labelGap(0.5, TEXT)).toBeGreaterThan(labelGap(5, TEXT));
    expect(labelGap(0.05, TEXT)).toBeGreaterThan(labelGap(0.5, TEXT));
    expect(labelGap(20, TEXT)).toBeGreaterThan(labelGap(5, TEXT));
    // And it grows with the text.
    expect(labelGap(5, 30)).toBeGreaterThan(labelGap(5, 14));
  });
});

describe("axisSteps", () => {
  it("numbers every 5 and a gridline at every whole number on a new graph (−10 to 10 across 360 pixels)", () => {
    expect(axisSteps(360 / 20, TEXT)).toEqual({ label: 5, line: 1 });
  });

  it("always uses tidy steps, with gridlines splitting the numbered step evenly", () => {
    for (let perUnit = 0.01; perUnit < 1e5; perUnit *= 1.07) {
      for (const scale of [0.5, 1, 2.2]) {
        const { label, line } = axisSteps(perUnit, TEXT, scale);
        for (const step of [label, line]) {
          const leading = step / 10 ** Math.floor(Math.log10(step) + 1e-9);
          expect([1, 2, 5]).toContainEqual(Math.round(leading));
          expect(Math.abs(leading - Math.round(leading))).toBeLessThan(1e-9);
        }
        const parts = label / line;
        expect([1, 2, 4, 5]).toContain(Math.round(parts));
        expect(Math.abs(parts - Math.round(parts))).toBeLessThan(1e-9);
      }
    }
  });

  it("zooming in brings in finer numbers as soon as they fit, and never lets them crowd", () => {
    for (const text of [14, 18, 22, 30]) {
      for (let perUnit = 0.01; perUnit < 1e5; perUnit *= 1.03) {
        const { label } = axisSteps(perUnit, text);
        const px = label * perUnit;
        expect(px).toBeGreaterThanOrEqual(labelGap(label, text) - 1e-6);
        // At most 2.5 times the room they need (or 140 pixels, where 10s stand in for 5s).
        expect(px).toBeLessThan(Math.max(2.5 * labelGap(label, text), 10 * GRID_GAP) + 1e-6);
      }
    }
  });

  it("keeps gridlines at least 14 and at most 70 pixels apart, whatever the zoom and number size", () => {
    for (const text of [14, 18, 22, 30]) {
      for (let perUnit = 0.01; perUnit < 1e5; perUnit *= 1.03) {
        const px = axisSteps(perUnit, text).line * perUnit;
        expect(px).toBeGreaterThanOrEqual(GRID_GAP);
        expect(px).toBeLessThan(5 * GRID_GAP);
      }
    }
  });

  it("fills in gridlines promptly: 14 to 40 pixels apart while zooming a graph from 1000 wide to 0.1 wide (it was 30 to 124)", () => {
    for (let perUnit = 360 / 1000; perUnit < 360 / 0.1; perUnit *= 1.01) {
      const px = axisSteps(perUnit, TEXT).line * perUnit;
      expect(px).toBeGreaterThanOrEqual(GRID_GAP);
      expect(px).toBeLessThan(40);
    }
  });

  it("numbers every 10 rather than every 5 while fifths of 5 would be too close", () => {
    // −16 to 16 across 360 pixels: 5s fit (56 pixels apart), but 1s would be 11 pixels apart.
    expect(axisSteps(360 / 32, TEXT)).toEqual({ label: 10, line: 2 });
    // Zoomed in a little more, 1s fit: numbers every 5 again, a gridline at every whole number.
    expect(axisSteps(360 / 25, TEXT)).toEqual({ label: 5, line: 1 });
  });

  it("on screen, not on the board: an enlarged graph fills in gridlines, a shrunken one leaves them out", () => {
    // Zoomed in on the board so −10 to 10 takes 360 × 0.7 = 252 pixels: whole numbers would be too close.
    expect(axisSteps(18, TEXT, 0.7)).toEqual({ label: 5, line: 5 });
    expect(axisSteps(18, TEXT, 1)).toEqual({ label: 5, line: 1 });
    // At most 5 gridlines per numbered step, however big it's shown.
    expect(axisSteps(18, TEXT, 4)).toEqual({ label: 5, line: 1 });
    // Numbers are 1 apart; enlarged, gridlines every 0.2.
    expect(axisSteps(60, TEXT, 1)).toEqual({ label: 1, line: 0.5 });
    expect(axisSteps(60, TEXT, 2.2)).toEqual({ label: 1, line: 0.2 });
  });

  it("works each axis out on its own, for a graph that isn't square", () => {
    // 360 pixels showing x from −10 to 10 and y from −2 to 2.
    expect(axisSteps(360 / 20, TEXT)).toEqual({ label: 5, line: 1 });
    expect(axisSteps(360 / 4, TEXT)).toEqual({ label: 1, line: 0.2 });
  });

  it("gives up gracefully on a board with no size", () => {
    expect(axisSteps(0, TEXT)).toEqual({ label: 1, line: 1 });
    expect(axisSteps(Number.NaN, TEXT)).toEqual({ label: 1, line: 1 });
  });
});

describe("gridLines", () => {
  it("lists every step across the view, leaving out the numbered ones", () => {
    expect(gridLines(-2.3, 2.3, 1)).toEqual([-2, -1, 0, 1, 2]);
    expect(gridLines(-10, 10, 1, 5)).toEqual([-9, -8, -7, -6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 7, 8, 9]);
    expect(gridLines(0, 1, 0.2, 1)).toEqual([0.2, 0.4, 0.6, 0.8]);
  });

  it("has nothing for an empty view or one that would need thousands", () => {
    expect(gridLines(1, 1, 1)).toEqual([]);
    expect(gridLines(0, 1e6, 1)).toEqual([]);
    expect(gridLines(0, 1, 0)).toEqual([]);
  });
});
