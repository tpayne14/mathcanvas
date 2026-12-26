// How the class's pauses move a test's end (server/src/pauses.ts). Times in ms; the test began at 1000 and has 100.
import { describe, expect, it } from "vitest";
import { endAfterPauses, type Pause } from "../src/pauses";

const end = (pauses: Pause[], now = 10_000) => endAfterPauses(1000, 100, pauses, now);

describe("a test's end with the class's pauses", () => {
  it("is the start and the time without any", () => {
    expect(end([])).toBe(1100);
  });

  it("counts nothing of a pause over before the test began, and only the rest of one running then", () => {
    expect(end([{ from: 200, to: 900 }])).toBe(1100);
    expect(end([{ from: 900, to: 1040 }])).toBe(1140);
  });

  it("adds back a pause during the test", () => {
    expect(end([{ from: 1030, to: 1500 }])).toBe(1570);
  });

  it("adds back the whole of a pause that spans the old end", () => {
    expect(end([{ from: 1090, to: 2000 }])).toBe(2010);
  });

  it("adds several, those in time added by the ones before too", () => {
    const pauses = [
      { from: 1010, to: 1060 },
      // Past the first end (1100), within the end the first pause made (1150).
      { from: 1120, to: 1220 },
      // Past the end: nothing.
      { from: 1250, to: 3000 },
    ];
    expect(end(pauses)).toBe(1250);
  });

  it("stops the clock while a pause runs: what is left stays as it was", () => {
    const running = [{ from: 1030, to: null }];
    for (const now of [1030, 1101, 5000]) expect(end(running, now) - now).toBe(70);
  });

  it("leaves alone a test whose time was over when the class was paused", () => {
    expect(end([{ from: 1100, to: null }])).toBe(1100);
  });

  it("never ends before it would have, whatever the clocks say", () => {
    expect(end([{ from: 1050, to: null }], 1040)).toBe(1100);
  });
});
