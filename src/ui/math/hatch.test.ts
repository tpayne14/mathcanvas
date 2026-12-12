import { describe, expect, it } from "vitest";
import { HATCH_ON, HATCH_PERIOD, onHatch, onPattern, type Pattern } from "./hatch";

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

describe("patterns for and and or", () => {
  const share = (pattern: Pattern) => {
    let on = 0;
    const n = HATCH_PERIOD * 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (onPattern(pattern, i, j)) on++;
    return on / n ** 2;
  };

  it("are three patterns that are none of them a fill, and that differ from each other cell by cell", () => {
    for (const pattern of ["diagonal", "cross", "horizontal"] as const) {
      expect(share(pattern)).toBeGreaterThan(0.2);
      expect(share(pattern)).toBeLessThan(0.6);
    }
    const cells = (pattern: Pattern) =>
      Array.from({ length: HATCH_PERIOD ** 2 }, (_, k) =>
        onPattern(pattern, k % HATCH_PERIOD, Math.floor(k / HATCH_PERIOD)),
      ).join();
    expect(new Set(["diagonal", "cross", "horizontal"].map((p) => cells(p as Pattern))).size).toBe(3);
  });

  it("cross-hatching runs both ways, and horizontal lines run along a row", () => {
    // A cell on the "/" stripe and one on the "\\" stripe are both on the cross-hatching.
    expect(onPattern("cross", 0, 0)).toBe(true);
    expect(onPattern("cross", 1, HATCH_PERIOD - 1)).toBe(true);
    expect(onPattern("cross", 4, 0)).toBe(false);
    for (let i = 0; i < HATCH_PERIOD; i++) expect(onPattern("horizontal", i, 0)).toBe(onPattern("horizontal", 0, 0));
    expect(onPattern("horizontal", 0, HATCH_ON)).toBe(false);
  });
});
