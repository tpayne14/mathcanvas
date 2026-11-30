import { describe, expect, it } from "vitest";
import { curveSides, onKeptSides } from "./regionSides";

/** A shaded region keeps to its side of the graph's own curves (the owner's request, 30 November 2026). */

const fn = (latex: string, id = latex) => ({ id, latex, color: "#1971c2" });

describe("a region and the graph's curves", () => {
  it("stays above y = x² when placed above it, and below when placed below", () => {
    const above = curveSides({ x: 0, y: 5 }, [fn("y=x^2")], {});
    expect(onKeptSides(above, 1, 3)).toBe(true);
    expect(onKeptSides(above, 3, 3)).toBe(false);
    const below = curveSides({ x: 0, y: -1 }, [fn("y=x^2")], {});
    expect(onKeptSides(below, 3, 3)).toBe(true);
    expect(onKeptSides(below, 0, 1)).toBe(false);
  });

  it("is cut by every curve, inequalities by their edge, and follows sliders", () => {
    const sides = curveSides({ x: 0, y: 0.5 }, [fn("y=x^2"), fn("y<1"), fn("y=a x", "f3")], { a: 0.1 });
    // Above the parabola, below y = 1, above y = 0.1x.
    expect(onKeptSides(sides, 0, 0.5)).toBe(true);
    expect(onKeptSides(sides, 0, 2)).toBe(false);
    expect(onKeptSides(sides, -0.5, -0.2)).toBe(false);
  });

  it("isn't cut where a curve isn't defined, nor by a curve through the placed point or one that can't be read", () => {
    const sqrt = curveSides({ x: 4, y: 3 }, [fn("y=\\sqrt{x}")], {});
    expect(onKeptSides(sqrt, -4, -10)).toBe(true);
    expect(curveSides({ x: 1, y: 1 }, [fn("y=x"), fn("y=")], {})).toEqual([]);
  });
});
