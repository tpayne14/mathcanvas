import { describe, expect, it } from "vitest";
import { nextTermStop, previousTermStop } from "./cursor";

// 2x + 3 - 4 = y, as MathLive counts it: the atom before each place.
const atoms = ["", "2", "x", "+", "3", "-", "4", "=", "y"];

describe("moving by terms", () => {
  it("goes to just after the next operator", () => {
    expect(nextTermStop(atoms, 0)).toBe(3);
    expect(nextTermStop(atoms, 1)).toBe(3);
    expect(nextTermStop(atoms, 3)).toBe(5);
    expect(nextTermStop(atoms, 5)).toBe(7);
  });

  it("goes to the end after the last operator, and says when it is there", () => {
    expect(nextTermStop(atoms, 7)).toBe(8);
    expect(nextTermStop(atoms, 8)).toBeNull();
  });

  it("goes back to the start of the term, then of the one before", () => {
    expect(previousTermStop(atoms, 8)).toBe(7);
    expect(previousTermStop(atoms, 7)).toBe(5);
    expect(previousTermStop(atoms, 6)).toBe(5);
    expect(previousTermStop(atoms, 3)).toBe(0);
    expect(previousTermStop(atoms, 2)).toBe(0);
  });

  it("says when it is at the start", () => {
    expect(previousTermStop(atoms, 0)).toBeNull();
  });

  it("reads comparisons and plus-or-minus as operators", () => {
    const more = ["", "x", "\\geq", "2", "\\pm", "1"];
    expect(nextTermStop(more, 0)).toBe(2);
    expect(nextTermStop(more, 2)).toBe(4);
    expect(previousTermStop(more, 5)).toBe(4);
  });
});
