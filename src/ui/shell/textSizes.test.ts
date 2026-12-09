import { describe, expect, it } from "vitest";
import { stepFontSize } from "./textSizes";

describe("stepFontSize", () => {
  it("goes to the next size on the list", () => {
    expect(stepFontSize(28, 1)).toBe(36);
    expect(stepFontSize(28, -1)).toBe(20);
  });
  it("stays at the ends", () => {
    expect(stepFontSize(64, 1)).toBe(64);
    expect(stepFontSize(16, -1)).toBe(16);
  });
  it("steps from a size the list does not have", () => {
    expect(stepFontSize(30, 1)).toBe(36);
    expect(stepFontSize(30, -1)).toBe(28);
    expect(stepFontSize(100, -1)).toBe(64);
  });
});
