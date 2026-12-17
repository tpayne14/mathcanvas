import { describe, expect, it } from "vitest";
import { bigKeyboardAvailable } from "../ui/math/keyboardPolicy";
import { DEFAULT_SETTINGS, migrateSettings, useSettings } from "./settings";

describe("settings version 15 (the math keyboard)", () => {
  it("is automatic by default, and the big one in the Switch and Eye gaze profiles", () => {
    expect(DEFAULT_SETTINGS.mathKeyboard).toBe("auto");
    const keyboard = (id: string) => DEFAULT_SETTINGS.profiles.find((p) => p.id === id)!.values.mathKeyboard;
    expect(keyboard("ready-switch")).toBe("big");
    expect(keyboard("ready-eye-gaze")).toBe("big");
    expect(keyboard("ready-voice")).toBe("auto");
    expect(keyboard("ready-keyboard-only")).toBe("auto");
  });

  it("gives profiles saved in version 14 the setting: its own for a ready-made one, automatic (after version 22) for the rest, a saved choice kept", () => {
    const saved = [
      { id: "ready-switch", name: "Switch", values: { textScale: 1 } },
      { id: "mine", name: "Mine", values: { textScale: 2 } },
      { id: "kept", name: "Kept", values: { mathKeyboard: "big" } },
    ];
    const { profiles } = migrateSettings({ profiles: saved }, 14) as { profiles: typeof saved };
    expect(profiles.map((p) => (p.values as { mathKeyboard: string }).mathKeyboard)).toEqual(["big", "auto", "big"]);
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
    expect(useSettings.getState().mathKeyboard).toBe("auto");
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

describe("settings version 22 (the big keyboard only for motor needs)", () => {
  it("is automatic by default", () => {
    expect(DEFAULT_SETTINGS.mathKeyboard).toBe("auto");
  });

  it("keeps a chosen big keyboard, in the settings and in a profile", () => {
    expect(migrateSettings({ mathKeyboard: "big" }, 21)).toEqual({ mathKeyboard: "big" });
    const saved = [{ id: "mine", name: "Mine", values: { mathKeyboard: "big" } }];
    const { profiles } = migrateSettings({ profiles: saved }, 21) as { profiles: typeof saved };
    expect(profiles[0]!.values.mathKeyboard).toBe("big");
  });

  it("turns the old default (standard) into automatic, but keeps standard where scanning or dwell is on", () => {
    expect(migrateSettings({ mathKeyboard: "standard" }, 21)).toEqual({ mathKeyboard: "auto" });
    expect(migrateSettings({ mathKeyboard: "standard", scanning: "one" }, 21)).toEqual({
      mathKeyboard: "standard",
      scanning: "one",
    });
    expect(migrateSettings({ mathKeyboard: "standard", dwell: true }, 21)).toEqual({
      mathKeyboard: "standard",
      dwell: true,
    });
    const saved = [
      { id: "a", name: "A", values: { mathKeyboard: "standard" } },
      { id: "b", name: "B", values: { mathKeyboard: "standard", scanning: "two" } },
    ];
    const { profiles } = migrateSettings({ profiles: saved }, 21) as { profiles: typeof saved };
    expect(profiles.map((p) => p.values.mathKeyboard)).toEqual(["auto", "standard"]);
  });

  it("drops a saved value that is not one of the three", () => {
    expect(migrateSettings({ mathKeyboard: "huge" }, 22)).toEqual({});
  });

  it("offers the big keyboard only for a motor need, or when chosen by hand", () => {
    const base = { mathKeyboard: "auto", scanning: "off", dwell: false, activeProfile: "" } as const;
    expect(bigKeyboardAvailable(base)).toBe(false);
    expect(bigKeyboardAvailable({ ...base, scanning: "one" })).toBe(true);
    expect(bigKeyboardAvailable({ ...base, scanning: "two" })).toBe(true);
    expect(bigKeyboardAvailable({ ...base, dwell: true })).toBe(true);
    expect(bigKeyboardAvailable({ ...base, mathKeyboard: "big" })).toBe(true);
    expect(bigKeyboardAvailable({ ...base, mathKeyboard: "standard", dwell: true })).toBe(false);
  });

  it("is available when a motor profile alone is chosen (follow-up of 17 December 2026)", () => {
    const base = { mathKeyboard: "auto", scanning: "off", dwell: false } as const;
    expect(bigKeyboardAvailable({ ...base, activeProfile: "ready-switch" })).toBe(true);
    expect(bigKeyboardAvailable({ ...base, activeProfile: "ready-eye-gaze" })).toBe(true);
    expect(bigKeyboardAvailable({ ...base, activeProfile: "ready-voice" })).toBe(false);
    expect(bigKeyboardAvailable({ ...base, activeProfile: "ready-switch", mathKeyboard: "standard" })).toBe(false);
  });

  it("is on in the Switch and Eye gaze profiles, off in the others", () => {
    const on = (id: string) => {
      useSettings.setState({ ...DEFAULT_SETTINGS });
      useSettings.getState().switchProfile(id);
      return bigKeyboardAvailable(useSettings.getState());
    };
    expect(on("ready-switch")).toBe(true);
    expect(on("ready-eye-gaze")).toBe(true);
    expect(on("ready-voice")).toBe(false);
    expect(on("ready-keyboard-only")).toBe(false);
  });
});
