import { describe, expect, it } from "vitest";
import { axisSteps, GRID_GAP, gridLines, labelGap, MIN_TEXT, SMALL_GRID_GAP } from "./gridSteps";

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
    expect(axisSteps(360 / 20, TEXT)).toMatchObject({ label: 5, line: 1 });
  });

  it("puts a gridline at every whole number between whole numbers when there's room, else one halfway (the owner's request)", () => {
    for (let perUnit = 0.01; perUnit < 1e5; perUnit *= 1.07) {
      const { label, line } = axisSteps(perUnit, TEXT);
      if (label >= 2 && perUnit >= GRID_GAP) expect(line, `${perUnit}`).toBe(1);
      else if ((label / 2) * perUnit >= GRID_GAP) expect(line, `${perUnit}`).toBeCloseTo(label / 2, 12);
      else expect(line, `${perUnit}`).toBe(label);
    }
    // Numbers every 5, whole numbers 18 pixels apart: a line at each.
    expect(axisSteps(18, TEXT)).toMatchObject({ label: 5, line: 1 });
    // Numbers every 5, whole numbers 11 pixels apart (too close): one line halfway, at 2.5.
    expect(axisSteps(360 / 32, TEXT)).toMatchObject({ label: 5, line: 2.5 });
    // Numbers every 10, whole numbers too close: at the 5s.
    expect(axisSteps(5, TEXT)).toMatchObject({ label: 20 });
    expect(axisSteps(5, TEXT).line).toBe(10);
    // Numbers every 1 (no whole numbers between): halfway, at the halves.
    expect(axisSteps(60, TEXT)).toMatchObject({ label: 1, line: 0.5 });
    // Numbers every 0.2: halfway, at 0.1.
    expect(axisSteps(300, TEXT)).toMatchObject({ label: 0.2, line: 0.1 });
  });

  it("zooming in brings in finer numbers as soon as they fit, and never lets them crowd", () => {
    for (const text of [14, 18, 22, 30]) {
      for (let perUnit = 0.01; perUnit < 1e5; perUnit *= 1.03) {
        const { label } = axisSteps(perUnit, text);
        const px = label * perUnit;
        expect(px).toBeGreaterThanOrEqual(labelGap(label, text) - 1e-6);
        expect(px).toBeLessThan(2.5 * labelGap(label, text) + 1e-6);
      }
    }
  });

  it("keeps light gridlines at least 14 pixels apart, whatever the zoom and number size", () => {
    for (const text of [14, 18, 22, 30]) {
      for (let perUnit = 0.01; perUnit < 1e5; perUnit *= 1.03) {
        const { label, line } = axisSteps(perUnit, text);
        if (line !== label) expect(line * perUnit).toBeGreaterThanOrEqual(GRID_GAP - 1e-9);
      }
    }
  });

  it("works each axis out on its own, for a graph that isn't square", () => {
    // 360 pixels showing x from −10 to 10 and y from −2 to 2.
    expect(axisSteps(360 / 20, TEXT)).toMatchObject({ label: 5, line: 1 });
    expect(axisSteps(360 / 4, TEXT)).toMatchObject({ label: 1, line: 0.5 });
  });

  it("numbers a graph made small on the board at least 2 steps across, so some numbers are always in view", () => {
    // −10 to 10 across 180 pixels: numbered every 10, only its edges would be numbered, with no room there.
    expect(axisSteps(180 / 20, TEXT)).toMatchObject({ label: 10 });
    const small = axisSteps(180 / 20, TEXT, 180);
    expect(small.label).toBe(5);
    // Gridlines at every whole number still, 9 pixels apart, rather than only at the numbers.
    expect(small.line).toBe(1);
    // The numbers fit at nearly their usual size.
    expect(small.text).toBeGreaterThan(18);
    expect(small.text).toBeLessThanOrEqual(TEXT);
    // Smaller still, the numbers shrink to fit, but never below MIN_TEXT.
    const tiny = axisSteps(100 / 20, TEXT, 100);
    expect(tiny.label).toBe(5);
    expect(tiny.text).toBeLessThan(small.text);
    expect(tiny.text).toBeGreaterThanOrEqual(MIN_TEXT);
    expect(axisSteps(30 / 20, TEXT, 30).text).toBe(MIN_TEXT);
  });

  it("leaves a graph big enough for its numbers just as it was", () => {
    for (let perUnit = 0.05; perUnit < 1e4; perUnit *= 1.05) {
      const free = axisSteps(perUnit, TEXT);
      // The usual step fits 3 times across: nothing changes.
      const length = free.label * perUnit * 3;
      expect(axisSteps(perUnit, TEXT, length)).toEqual(free);
      expect(axisSteps(perUnit, TEXT, length * 4)).toEqual(free);
    }
  });

  it("whatever the size, the step fits twice across with room for a number, tidy, numbers never crowding", () => {
    for (const length of [40, 70, 100, 150, 200, 260, 360, 800]) {
      for (let perUnit = 0.05; perUnit < 1e4; perUnit *= 1.07) {
        const { label, line, text } = axisSteps(perUnit, TEXT, length);
        const across = (length / perUnit) * (1 + 1e-9);
        expect(label * 2).toBeLessThanOrEqual(across);
        // With room for a number at the edge too, on any graph that can hold three numbers across.
        if (length >= 3 * TEXT) expect(label * 2 + TEXT / perUnit).toBeLessThanOrEqual(across);
        const leading = label / 10 ** Math.floor(Math.log10(label) + 1e-9);
        expect([1, 2, 5]).toContainEqual(Math.round(leading));
        expect(Math.round(label / line)).toBeGreaterThanOrEqual(1);
        expect(line * perUnit).toBeGreaterThanOrEqual(Math.min(SMALL_GRID_GAP, label * perUnit) - 1e-6);
        expect(text).toBeGreaterThanOrEqual(MIN_TEXT);
        expect(text).toBeLessThanOrEqual(TEXT);
      }
    }
  });

  it("changes a full-size graph only where its numbers would be left at the edges, however it's zoomed", () => {
    for (const length of [300, 360, 500]) {
      for (let perUnit = length / 1000; perUnit < length / 0.1; perUnit *= 1.01) {
        const free = axisSteps(perUnit, TEXT);
        const fitted = axisSteps(perUnit, TEXT, length);
        if (free.label * 2 + TEXT / perUnit <= length / perUnit) expect(fitted).toEqual(free);
        else expect(fitted.line * perUnit).toBeGreaterThanOrEqual(SMALL_GRID_GAP - 1e-6);
      }
    }
    // A new graph, zoomed in and out on the board: just as before.
    for (let perUnit = 360 / 1000; perUnit < 360 / 0.1; perUnit *= 1.01) {
      const span = 360 / perUnit;
      if (span <= 100 && span >= 1) expect(axisSteps(perUnit, TEXT, 360)).toEqual(axisSteps(perUnit, TEXT));
    }
  });

  it("gives up gracefully on a board with no size", () => {
    expect(axisSteps(0, TEXT)).toMatchObject({ label: 1, line: 1 });
    expect(axisSteps(Number.NaN, TEXT)).toMatchObject({ label: 1, line: 1 });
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
