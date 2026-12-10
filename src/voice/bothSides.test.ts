import { describe, expect, it } from "vitest";
import { checkStep } from "../math/solving";
import { bothSidesStep } from "./solvingCommands";

describe("bothSidesStep: the same thing done to both sides of the last line", () => {
  it("adds and subtracts, with the number after each side", () => {
    expect(bothSidesStep("add", "x-3=5", "3")).toBe("x-3+3 = 5+3");
    expect(bothSidesStep("subtract", "2x+3=7", "3")).toBe("2x+3-3 = 7-3");
  });

  it("multiplies, with brackets round a side that has a sign in it", () => {
    expect(bothSidesStep("multiply", String.raw`\frac{x}{2}=3`, "2")).toBe(String.raw`\frac{x}{2}\cdot 2 = 3\cdot 2`);
    expect(bothSidesStep("multiply", "x+1=4", "2")).toBe(String.raw`\left(x+1\right)\cdot 2 = 4\cdot 2`);
  });

  it("divides into a fraction", () => {
    expect(bothSidesStep("divide", "2x=6", "2")).toBe(String.raw`\frac{2x}{2} = \frac{6}{2}`);
  });

  it("puts a negative or longer number in brackets", () => {
    expect(bothSidesStep("add", "x=1", "-2")).toBe(String.raw`x+\left(-2\right) = 1+\left(-2\right)`);
    expect(bothSidesStep("subtract", "x=5", "a+1")).toBe(String.raw`x-\left(a+1\right) = 5-\left(a+1\right)`);
  });

  it("keeps the relation", () => {
    expect(bothSidesStep("add", String.raw`x\le 4`, "1")).toBe(String.raw`x+1 \le 4+1`);
  });

  it("gives nothing without a number or without a relation", () => {
    expect(bothSidesStep("add", "x=1", "  ")).toBeNull();
    expect(bothSidesStep("add", "x+1", "2")).toBeNull();
    expect(bothSidesStep("add", "=1", "2")).toBeNull();
  });

  it("makes a line the checker accepts as the same equation", () => {
    for (const [op, line, n] of [
      ["multiply", String.raw`\frac{x}{2}=3`, "2"],
      ["add", "x-3=5", "3"],
      ["subtract", "2x+3=7", "3"],
      ["divide", "2x=6", "2"],
    ] as const) {
      const next = bothSidesStep(op, line, n)!;
      expect(checkStep(line, next, "x").kind).toBe("same");
    }
  });
});
