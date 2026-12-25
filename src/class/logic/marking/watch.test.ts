import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../api";
import { watchGrid, type GridSource } from "./watch";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("keeping the grid up to date", () => {
  it("asks at once and every 30 seconds, and keeps the last grid when asking fails", async () => {
    let fail = false;
    let asked = 0;
    const source: GridSource = {
      students: async () => {
        asked++;
        if (fail) throw new ApiFailure("offline");
        return { students: [{ id: "s", name: "Ana R.", version: 1 }] };
      },
      given: async () => ({ given: [] }),
      detail: async () => {
        throw new ApiFailure("not_found");
      },
    };
    const watch = watchGrid(source);
    const stop = watch.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(watch.store.getState().grid?.rows).toHaveLength(1);
    fail = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(asked).toBe(2);
    expect(watch.store.getState()).toMatchObject({ failure: "offline" });
    expect(watch.store.getState().grid?.rows).toHaveLength(1);
    stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(asked).toBe(2);
  });
});
