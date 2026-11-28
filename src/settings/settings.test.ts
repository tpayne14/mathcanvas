import { describe, expect, it } from "vitest";
import { BUTTON_SIZES, DEFAULT_SETTINGS, migrateSettings } from "./settings";

describe("settings", () => {
  it("offers four button sizes, compact by default", () => {
    expect(BUTTON_SIZES.map((s) => s.value)).toEqual(["compact", "standard", "large", "largest"]);
    expect(DEFAULT_SETTINGS.buttonSize).toBe("compact");
  });

  it("turns version 2's Larger buttons into the Standard size, which is the same 44 pixels", () => {
    expect(migrateSettings({ largeTargets: true, theme: "dark" }, 2)).toEqual({
      theme: "dark",
      buttonSize: "standard",
    });
    expect(migrateSettings({ largeTargets: false, theme: "dark" }, 2)).toEqual({ theme: "dark" });
  });

  it("still moves version 1's Normal mic sensitivity up to Highest", () => {
    expect(migrateSettings({ micSensitivity: "normal", largeTargets: true }, 1)).toEqual({
      micSensitivity: "highest",
      buttonSize: "standard",
    });
    expect(migrateSettings({ micSensitivity: "normal" }, 2)).toEqual({ micSensitivity: "normal" });
  });

  it("leaves current settings alone", () => {
    expect(migrateSettings({ buttonSize: "largest" }, 3)).toEqual({ buttonSize: "largest" });
    expect(migrateSettings(undefined, 3)).toEqual({});
  });
});

describe("the board setting, gone with Excalidraw (1.8)", () => {
  it("is dropped from settings saved before version 5", () => {
    expect(migrateSettings({ theme: "dark", canvas: "excalidraw" }, 4)).toEqual({ theme: "dark" });
    expect(DEFAULT_SETTINGS).not.toHaveProperty("canvas");
  });
});
