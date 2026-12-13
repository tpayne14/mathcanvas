import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings, useSettings } from "./settings";

describe("settings version 15 (the math keyboard)", () => {
  it("is the standard one by default, and the big one in the Switch and Eye gaze profiles", () => {
    expect(DEFAULT_SETTINGS.mathKeyboard).toBe("standard");
    const keyboard = (id: string) => DEFAULT_SETTINGS.profiles.find((p) => p.id === id)!.values.mathKeyboard;
    expect(keyboard("ready-switch")).toBe("big");
    expect(keyboard("ready-eye-gaze")).toBe("big");
    expect(keyboard("ready-voice")).toBe("standard");
    expect(keyboard("ready-keyboard-only")).toBe("standard");
  });

  it("gives profiles saved in version 14 the setting: its own for a ready-made one, standard for the rest, a saved choice kept", () => {
    const saved = [
      { id: "ready-switch", name: "Switch", values: { textScale: 1 } },
      { id: "mine", name: "Mine", values: { textScale: 2 } },
      { id: "kept", name: "Kept", values: { mathKeyboard: "big" } },
    ];
    const { profiles } = migrateSettings({ profiles: saved }, 14) as { profiles: typeof saved };
    expect(profiles.map((p) => (p.values as { mathKeyboard: string }).mathKeyboard)).toEqual([
      "big",
      "standard",
      "big",
    ]);
  });

  it("drops a saved value that is not one of the two", () => {
    expect(migrateSettings({ mathKeyboard: "huge" }, 15)).toEqual({});
    expect(migrateSettings({ mathKeyboard: "big" }, 15)).toEqual({ mathKeyboard: "big" });
  });

  it("switching profile changes the keyboard", () => {
    useSettings.setState({ ...DEFAULT_SETTINGS });
    useSettings.getState().switchProfile("ready-switch");
    expect(useSettings.getState().mathKeyboard).toBe("big");
    useSettings.getState().switchProfile("ready-voice");
    expect(useSettings.getState().mathKeyboard).toBe("standard");
  });
});

describe("settings version 16 (the math suggestions)", () => {
  it("are off by default, and on in the Switch and Eye gaze profiles", () => {
    expect(DEFAULT_SETTINGS.mathSuggestions).toBe(false);
    const on = (id: string) => DEFAULT_SETTINGS.profiles.find((p) => p.id === id)!.values.mathSuggestions;
    expect(on("ready-switch")).toBe(true);
    expect(on("ready-eye-gaze")).toBe(true);
    expect(on("ready-voice")).toBe(false);
    expect(on("ready-keyboard-only")).toBe(false);
  });

  it("gives profiles saved in version 15 the setting: on for the two ready-made ones, off for the rest, a saved choice kept", () => {
    const saved = [
      { id: "ready-eye-gaze", name: "Eye gaze", values: { textScale: 1 } },
      { id: "mine", name: "Mine", values: { textScale: 2 } },
      { id: "kept", name: "Kept", values: { mathSuggestions: true } },
    ];
    const { profiles } = migrateSettings({ profiles: saved }, 15) as { profiles: typeof saved };
    expect(profiles.map((p) => (p.values as { mathSuggestions: boolean }).mathSuggestions)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it("drops a saved value that is not true or false", () => {
    expect(migrateSettings({ mathSuggestions: "yes" }, 16)).toEqual({});
    expect(migrateSettings({ mathSuggestions: true }, 16)).toEqual({ mathSuggestions: true });
  });

  it("switching profile turns them on and off", () => {
    useSettings.setState({ ...DEFAULT_SETTINGS });
    useSettings.getState().switchProfile("ready-switch");
    expect(useSettings.getState().mathSuggestions).toBe(true);
  });
});

describe("settings version 17 (color-coded terms)", () => {
  it("are off by default, and off in every ready-made profile", () => {
    expect(DEFAULT_SETTINGS.colorTerms).toBe(false);
    for (const p of DEFAULT_SETTINGS.profiles) expect(p.values.colorTerms ?? false).toBe(false);
  });

  it("gives profiles saved in version 16 the setting off, a saved choice kept", () => {
    const saved = [
      { id: "mine", name: "Mine", values: { textScale: 2 } },
      { id: "kept", name: "Kept", values: { colorTerms: true } },
    ];
    const { profiles } = migrateSettings({ profiles: saved }, 16) as { profiles: typeof saved };
    expect(profiles.map((p) => (p.values as { colorTerms: boolean }).colorTerms)).toEqual([false, true]);
  });

  it("drops a saved value that is not true or false", () => {
    expect(migrateSettings({ colorTerms: "yes" }, 17)).toEqual({});
    expect(migrateSettings({ colorTerms: true }, 17)).toEqual({ colorTerms: true });
  });
});
