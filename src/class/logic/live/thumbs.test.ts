import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createThumbs } from "./thumbs";

const pulls: string[] = [];
const transport = (workId: string) => ({
  pull: async () => {
    pulls.push(workId);
    return { kind: "updates" as const, updates: { latest: 0, more: false, updates: [] } };
  },
});

describe("the wall's boards", () => {
  beforeEach(() => {
    pulls.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());
  const later = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  it("reads a board only while its tile is in view, and then what was poked meanwhile", async () => {
    const thumbs = createThumbs(transport);
    thumbs.poke("w", 1);
    await later();
    expect(pulls).toEqual([]);
    thumbs.seen("w", true);
    await later();
    expect(pulls).toEqual(["w"]);
    thumbs.seen("w", false);
    thumbs.poke("w", 2);
    await later(5000);
    expect(pulls).toEqual(["w"]);
    thumbs.seen("w", true);
    await later(5000);
    expect(pulls).toEqual(["w", "w"]);
    thumbs.close();
  });

  it("reads a poked board at most once every two seconds", async () => {
    const thumbs = createThumbs(transport);
    thumbs.seen("w", true);
    await later();
    for (let seq = 1; seq <= 20; seq++) {
      thumbs.poke("w", seq);
      await later(100);
    }
    expect(pulls.length).toBe(2);
    await later(5000);
    expect(pulls.length).toBe(2);
    thumbs.close();
  });
});
