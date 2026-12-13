import { beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import { endParts, nextPart, previousPart, readingParts, repeatPart, startParts, usePartReading } from "./parts";

vi.mock("./speech", async (original) => ({
  ...(await original<typeof import("./speech")>()),
  speak: vi.fn(() => true),
  stopSpeaking: vi.fn(),
}));
const { speak } = await import("./speech");

const PROBLEM =
  "Maria buys 3 notebooks at $2.50 each. She pays with a $20 bill. How much change does she get? Show your work.";

describe("readingParts", () => {
  it("makes a part of each sentence", () => {
    expect(readingParts(PROBLEM)).toEqual([
      "Maria buys 3 notebooks at $2.50 each.",
      "She pays with a $20 bill.",
      "How much change does she get?",
      "Show your work.",
    ]);
  });
  it("does not split at a decimal point or an abbreviation", () => {
    expect(readingParts("Mr. Lee runs 3.5 miles. He rests.")).toEqual(["Mr. Lee runs 3.5 miles.", "He rests."]);
  });
  it("breaks a long sentence at a comma", () => {
    const long = `${"a very long start, ".repeat(12)}and the end.`;
    const parts = readingParts(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 165)).toBe(true);
  });
  it("gives nothing for no words", () => {
    expect(readingParts("")).toEqual([]);
    expect(readingParts("   ")).toEqual([]);
  });
  it("keeps every word, in order", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (text) => {
        expect(readingParts(text).join(" ").split(/\s+/).filter(Boolean)).toEqual(text.split(/\s+/).filter(Boolean));
      }),
    );
  });
});

describe("moving through the parts", () => {
  beforeEach(() => {
    endParts();
    vi.mocked(speak).mockClear();
  });
  it("says the first part, then waits", () => {
    expect(startParts(PROBLEM)).toEqual({ ok: true, message: "Part 1 of 4" });
    expect(speak).toHaveBeenCalledTimes(1);
    expect(vi.mocked(speak).mock.calls[0]![0]).toBe("Maria buys 3 notebooks at $2.50 each.");
  });
  it("goes on, back and again, and stops at the ends in words", () => {
    startParts(PROBLEM);
    expect(previousPart()).toEqual({ ok: false, message: "That's the first part." });
    expect(nextPart().message).toBe("Part 2 of 4");
    expect(repeatPart().message).toBe("Part 2 of 4 again");
    expect(previousPart().message).toBe("Part 1 of 4");
    nextPart();
    nextPart();
    nextPart();
    expect(nextPart()).toEqual({ ok: false, message: "That was the last part." });
    expect(usePartReading.getState().index).toBe(3);
  });
  it("says what to do when nothing was started, and refuses an empty text", () => {
    expect(nextPart().ok).toBe(false);
    expect(nextPart().message).toMatch(/read in parts/);
    expect(startParts("  ")).toEqual({ ok: false, message: "There's nothing to read." });
  });
  it("ends cleanly", () => {
    startParts(PROBLEM);
    endParts();
    expect(usePartReading.getState()).toMatchObject({ active: false, parts: [] });
  });
});
