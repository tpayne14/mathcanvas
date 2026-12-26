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

  it("reads a tile's answers only while it is in view", async () => {
    const asked: string[] = [];
    const work = async (workId: string) => {
      asked.push(workId);
      return {
        questions: [],
        keys: null,
        entries: [],
        results: {},
        settings: { points: false, check: "now", tries: null },
      } as never;
    };
    const thumbs = createThumbs(transport, 2000, work);
    thumbs.answersIn("w", 1);
    await later();
    expect(asked).toEqual([]);
    thumbs.seen("w", true);
    await later();
    expect(asked).toEqual(["w"]);
    expect(thumbs.answered("w")).not.toBeNull();
    thumbs.seen("w", false);
    thumbs.answersIn("w", 2);
    await later(5000);
    expect(asked).toEqual(["w"]);
    thumbs.seen("w", true);
    await later(5000);
    expect(asked).toEqual(["w", "w"]);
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

describe("the help on a wall board", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is read with the board, and again when the room says there is more", async () => {
    const read: string[] = [];
    const layer = (name: string) => () => ({
      pull: async () => {
        read.push(name);
        return { kind: "updates" as const, updates: { latest: 0, more: false, updates: [] } };
      },
    });
    const thumbs = createThumbs(layer("work"), 2000, undefined, layer("help"));
    thumbs.seen("w", true);
    await vi.advanceTimersByTimeAsync(0);
    expect(read.sort()).toEqual(["help", "work"]);
    thumbs.helped("w", 1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(read).toHaveLength(4);
    thumbs.close();
  });
});
