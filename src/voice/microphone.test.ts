import { describe, expect, it } from "vitest";
import { levelOf, MIC_GAIN, microphoneProblem, QUIET_LEVEL, quietAdvice } from "./microphone";

/** A steady tone whose loudness (RMS) is `db` decibels. */
function tone(db: number, length = 1024): Float32Array {
  const amplitude = Math.SQRT2 * 10 ** (db / 20);
  return Float32Array.from({ length }, (_, i) => amplitude * Math.sin((2 * Math.PI * i) / 32));
}

describe("microphone levels", () => {
  it("runs from 0 at -60 dB (or silence) to 1 at full scale", () => {
    expect(levelOf(new Float32Array(1024))).toBe(0);
    expect(levelOf([])).toBe(0);
    expect(levelOf(tone(-70))).toBe(0);
    expect(levelOf(tone(-60))).toBeCloseTo(0, 2);
    expect(levelOf(tone(-30))).toBeCloseTo(0.5, 2);
    expect(levelOf(tone(0))).toBeCloseTo(1, 2);
    // A square wave at full scale can't go past 1.
    expect(levelOf(Float32Array.from({ length: 64 }, (_, i) => (i % 2 ? 1 : -1)))).toBe(1);
  });

  it("counts a voice at -40 dB or quieter as too quiet to make out", () => {
    expect(levelOf(tone(-45))).toBeLessThan(QUIET_LEVEL);
    expect(levelOf(tone(-35))).toBeGreaterThan(QUIET_LEVEL);
    // A voice close to a microphone, about -25 dB, is well clear of it.
    expect(levelOf(tone(-25))).toBeGreaterThan(QUIET_LEVEL + 0.2);
  });

  it("turns the microphone up more at each sensitivity", () => {
    expect(MIC_GAIN.normal).toBe(1);
    expect(MIC_GAIN.high).toBeGreaterThan(MIC_GAIN.normal);
    expect(MIC_GAIN.highest).toBeGreaterThan(MIC_GAIN.high);
  });
});

describe("microphone messages", () => {
  it("suggests turning sensitivity up, until it's as high as it goes", () => {
    expect(quietAdvice("normal")).toContain("turn up Mic sensitivity in Settings");
    expect(quietAdvice("high")).toContain("turn up Mic sensitivity in Settings");
    expect(quietAdvice("highest")).not.toContain("Mic sensitivity");
    expect(quietAdvice("highest")).toContain("choose another microphone");
  });

  it.each([
    ["NotAllowedError", "isn't allowed to use the microphone"],
    ["SecurityError", "isn't allowed to use the microphone"],
    ["NotFoundError", "No microphone was found."],
    ["NotReadableError", "Another app may be using it"],
    ["AbortError", "Try again in a moment."],
  ])("explains %s", (name, message) => {
    expect(microphoneProblem(new DOMException("", name))).toContain(message);
  });

  it("explains a failure that isn't the browser's", () => {
    expect(microphoneProblem(new Error("Audio couldn't start"))).toBe(
      "The microphone couldn't start. Try again in a moment.",
    );
  });
});
