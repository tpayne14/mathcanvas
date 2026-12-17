import { describe, expect, it } from "vitest";
import { oneDrawerOnly, useSettings } from "./settings";

describe("the List and Details drawers are never open together (T24)", () => {
  it("keeps only the List when a saved state has both open", () => {
    expect(oneDrawerOnly({ listOpen: true, detailsOpen: true })).toEqual({ listOpen: true, detailsOpen: false });
  });
  it("leaves every other state alone", () => {
    for (const [listOpen, detailsOpen] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const) {
      expect(oneDrawerOnly({ listOpen, detailsOpen })).toEqual({ listOpen, detailsOpen });
    }
  });
  it("is applied when settings are loaded", async () => {
    localStorage.setItem(
      "mathcanvas-settings",
      JSON.stringify({ state: { listOpen: true, detailsOpen: true }, version: 22 }),
    );
    await useSettings.persist.rehydrate();
    expect(useSettings.getState().listOpen).toBe(true);
    expect(useSettings.getState().detailsOpen).toBe(false);
  });
});
