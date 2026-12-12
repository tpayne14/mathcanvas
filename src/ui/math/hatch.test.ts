import { describe, expect, it } from "vitest";
import { HATCH_ON, HATCH_PERIOD, onHatch } from "./hatch";

describe("hatching", () => {
  it("is diagonal stripes: some cells, in a repeating pattern that runs along a diagonal", () => {
    let on = 0;
    for (let i = 0; i < HATCH_PERIOD * 4; i++) {
      for (let j = 0; j < HATCH_PERIOD * 4; j++) {
        if (onHatch(i, j)) on++;
        // Down and left along the stripe, and a whole period across, are the same.
        expect(onHatch(i, j)).toBe(onHatch(i + 1, j - 1));
        expect(onHatch(i, j)).toBe(onHatch(i + HATCH_PERIOD, j));
      }
    }
    expect(on / (HATCH_PERIOD * 4) ** 2).toBeCloseTo(HATCH_ON / HATCH_PERIOD);
  });

  it("leaves room between stripes, so it never reads as a plain fill", () => {
    const row = Array.from({ length: HATCH_PERIOD }, (_, i) => onHatch(i, 0));
    expect(row.filter(Boolean)).toHaveLength(HATCH_ON);
    expect(row.some((on) => !on)).toBe(true);
  });
});
