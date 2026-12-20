import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings, useSettings } from "./settings";

describe("the Board panel setting (Track Q, Q5)", () => {
  it("starts closed, on the List", () => {
    expect(DEFAULT_SETTINGS.boardPanel).toEqual({ open: false, tab: "list" });
  });
  it("turns an open List drawer into the panel open on the List", () => {
    expect(migrateSettings({ listOpen: true, detailsOpen: false }, 23).boardPanel).toEqual({ open: true, tab: "list" });
  });
  it("turns an open Details drawer into the panel open on Details", () => {
    expect(migrateSettings({ listOpen: false, detailsOpen: true }, 23).boardPanel).toEqual({
      open: true,
      tab: "details",
    });
  });
  it("keeps the List when both were saved open", () => {
    expect(migrateSettings({ listOpen: true, detailsOpen: true }, 22).boardPanel).toEqual({ open: true, tab: "list" });
  });
  it("leaves the panel at its default when neither drawer was open, and forgets the old settings", () => {
    const migrated = migrateSettings({ listOpen: false, detailsOpen: false, e2eBothDrawers: true }, 23);
    expect(migrated).not.toHaveProperty("boardPanel");
    expect(migrated).not.toHaveProperty("listOpen");
    expect(migrated).not.toHaveProperty("detailsOpen");
    expect(migrated).not.toHaveProperty("e2eBothDrawers");
  });
  it("drops a saved panel that isn't one", () => {
    expect(migrateSettings({ boardPanel: { open: "yes", tab: "other" } }, 24).boardPanel).toEqual({
      open: false,
      tab: "list",
    });
  });
  it("is applied when settings are loaded", async () => {
    localStorage.setItem(
      "mathcanvas-settings",
      JSON.stringify({ state: { listOpen: false, detailsOpen: true }, version: 23 }),
    );
    await useSettings.persist.rehydrate();
    expect(useSettings.getState().boardPanel).toEqual({ open: true, tab: "details" });
  });
});
