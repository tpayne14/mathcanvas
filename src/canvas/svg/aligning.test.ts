import { describe, expect, it } from "vitest";
import { alignMove } from "./aligning";

/** Objects lining up with each other as they're moved (the owner's request, 1 December 2026). */
describe("lining objects up", () => {
  const moving = { minX: 0, minY: 0, maxX: 80, maxY: 40 };
  const other = { minX: 300, minY: 200, maxX: 400, maxY: 260 };

  it("snaps an edge to another object's when it comes very close, with a guide across both", () => {
    // Moved so its left is 3 units right of the other's left: it snaps back onto it.
    const r = alignMove(moving, [other], 303, 0, 6);
    expect(r).toMatchObject({ dx: 300, dy: 0 });
    expect(r.guides).toEqual([{ axis: "x", at: 300, from: 0, to: 260 }]);
  });

  it("lines up middles, and both directions at once", () => {
    // Its middle (40, 20) moved to (348, 227): the other's middle is (350, 230).
    const r = alignMove(moving, [other], 308, 207, 6);
    expect(r).toMatchObject({ dx: 310, dy: 210 });
    expect(r.guides.map((g) => [g.axis, g.at])).toEqual([
      ["x", 350],
      ["y", 230],
    ]);
  });

  it("doesn't snap from further away, and shows no guide then", () => {
    expect(alignMove(moving, [other], 290, 100, 6)).toEqual({ dx: 290, dy: 100, guides: [] });
  });

  it("keeps a Shift + drag on its direction: the other isn't snapped", () => {
    expect(alignMove(moving, [other], 303, 0, 6, "y")).toEqual({ dx: 303, dy: 0, guides: [] });
    expect(alignMove(moving, [other], 303, 0, 6, "x").dx).toBe(300);
  });

  it("takes the nearest line when several are near", () => {
    const near = { minX: 78, minY: 500, maxX: 150, maxY: 520 };
    // Its right (80) moved by 1 is 81: the other's left at 78 is 3 away, but `other`'s lines are far.
    expect(alignMove(moving, [other, near], 1, 0, 6).dx).toBe(-2);
  });
});
