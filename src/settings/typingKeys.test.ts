import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings, useSettings } from "./settings";

describe("settings version 14 (while typing, switch keys)", () => {
  it("types by default, and keeps scanning in the Switch profile only", () => {
    expect(DEFAULT_SETTINGS.typingKeys).toBe("type");
    const keys = (id: string) => DEFAULT_SETTINGS.profiles.find((p) => p.id === id)!.values.typingKeys;
    expect(keys("ready-switch")).toBe("scan");
    for (const id of ["ready-eye-gaze", "ready-voice", "ready-keyboard-only"]) expect(keys(id)).toBe("type");
  });

  it("gives profiles saved in version 13 the setting: the Switch one 'scan', the rest 'type', a saved choice kept", () => {
    const saved = [
      { id: "ready-switch", name: "Switch", values: { textScale: 1 } },
      { id: "mine", name: "Mine", values: { textScale: 2 } },
      { id: "kept", name: "Kept", values: { typingKeys: "scan" } },
    ];
    const { profiles } = migrateSettings({ profiles: saved }, 13) as { profiles: typeof saved };
    expect(profiles.map((p) => (p.values as { typingKeys: string }).typingKeys)).toEqual(["scan", "type", "scan"]);
  });

  it("drops a saved value that is not one of the two", () => {
    expect(migrateSettings({ typingKeys: "both" }, 14)).toEqual({});
    expect(migrateSettings({ typingKeys: "scan" }, 14)).toEqual({ typingKeys: "scan" });
  });

  it("switching to the Switch profile keeps the keys scanning, and another types", () => {
    useSettings.setState({ ...DEFAULT_SETTINGS });
    useSettings.getState().switchProfile("ready-switch");
    expect(useSettings.getState().typingKeys).toBe("scan");
    useSettings.getState().switchProfile("ready-voice");
    expect(useSettings.getState().typingKeys).toBe("type");
  });
});
