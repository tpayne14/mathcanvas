import { beforeEach, describe, expect, it } from "vitest";
import {
  ACCOMMODATION_KEYS,
  cleanProfileName,
  makeProfile,
  profileSettings,
  readyMadeProfiles,
  snapshotAccommodations,
  uniqueProfileName,
} from "./profiles";
import { DEFAULT_SETTINGS, migrateSettings, useSettings } from "./settings";

const reset = () => useSettings.setState({ ...DEFAULT_SETTINGS });

describe("profiles", () => {
  beforeEach(reset);

  it("takes a snapshot of the accommodation fields only", () => {
    const snapshot = snapshotAccommodations({ ...DEFAULT_SETTINGS, textScale: 1.5, buttonSize: "largest" });
    expect(Object.keys(snapshot).sort()).toEqual([...ACCOMMODATION_KEYS].sort());
    expect(snapshot.textScale).toBe(1.5);
    expect(snapshot).not.toHaveProperty("theme");
    expect(snapshot).not.toHaveProperty("profiles");
  });

  it("applies a profile's settings and leaves the rest alone", () => {
    useSettings.setState({ theme: "dark", textScale: 1 });
    const profile = makeProfile("Big", { ...DEFAULT_SETTINGS, textScale: 2, voiceTap: true });
    useSettings.setState({ profiles: [profile] });
    useSettings.getState().switchProfile(profile.id);
    const s = useSettings.getState();
    expect(s.textScale).toBe(2);
    expect(s.voiceTap).toBe(true);
    expect(s.activeProfile).toBe(profile.id);
    expect(s.theme).toBe("dark");
  });

  it("only applies accommodation fields, even from a damaged profile", () => {
    const applied = profileSettings({
      id: "x",
      name: "x",
      values: { textScale: 2, theme: "light", profiles: [] } as never,
    });
    expect(applied).toEqual({ textScale: 2 });
  });

  it("makes a profile from the current settings and makes it active", () => {
    useSettings.getState().update({ textScale: 1.75, font: "opendyslexic" });
    const id = useSettings.getState().makeProfile("  Maya   at home ");
    const s = useSettings.getState();
    const made = s.profiles.find((p) => p.id === id)!;
    expect(made.name).toBe("Maya at home");
    expect(made.values.textScale).toBe(1.75);
    expect(made.values.font).toBe("opendyslexic");
    expect(s.activeProfile).toBe(id);
  });

  it("keeps the active profile up to date as accommodation settings change, and no other profile", () => {
    const first = useSettings.getState().makeProfile("First");
    const second = useSettings.getState().makeProfile("Second");
    useSettings.getState().update({ textScale: 2, theme: "dark" });
    const byId = (id: string) => useSettings.getState().profiles.find((p) => p.id === id)!;
    expect(byId(second).values.textScale).toBe(2);
    expect(byId(first).values.textScale).toBe(1);
    // Switching away and back brings the change back.
    useSettings.getState().switchProfile(first);
    expect(useSettings.getState().textScale).toBe(1);
    useSettings.getState().switchProfile(second);
    expect(useSettings.getState().textScale).toBe(2);
  });

  it("does not change a profile when a setting that isn't an accommodation changes, or none is active", () => {
    const id = useSettings.getState().makeProfile("Mine");
    const before = useSettings.getState().profiles;
    useSettings.getState().update({ theme: "dark" });
    expect(useSettings.getState().profiles).toBe(before);
    useSettings.getState().switchProfile("");
    useSettings.getState().update({ textScale: 2 });
    expect(useSettings.getState().profiles.find((p) => p.id === id)!.values.textScale).toBe(1);
  });

  it("renames to a name no other profile has, and deletes (an active one stops being active)", () => {
    const a = useSettings.getState().makeProfile("Alpha");
    const b = useSettings.getState().makeProfile("Beta");
    useSettings.getState().renameProfile(b, "alpha");
    expect(useSettings.getState().profiles.find((p) => p.id === b)!.name).toBe("alpha 2");
    useSettings.getState().deleteProfile(b);
    expect(useSettings.getState().activeProfile).toBe("");
    expect(useSettings.getState().profiles.some((p) => p.id === b)).toBe(false);
    expect(useSettings.getState().profiles.some((p) => p.id === a)).toBe(true);
  });

  it("starts with four ready-made profiles that differ, and can bring them back", () => {
    const names = DEFAULT_SETTINGS.profiles.map((p) => p.name);
    expect(names).toEqual(["Switch", "Eye gaze", "Voice", "Keyboard only"]);
    const ready = readyMadeProfiles(DEFAULT_SETTINGS);
    expect(new Set(ready.map((p) => JSON.stringify(p.values))).size).toBe(4);
    useSettings.getState().deleteProfile("ready-voice");
    expect(useSettings.getState().profiles.map((p) => p.name)).not.toContain("Voice");
    useSettings.getState().restoreReadyMadeProfiles();
    useSettings.getState().restoreReadyMadeProfiles();
    expect(useSettings.getState().profiles.filter((p) => p.name === "Voice")).toHaveLength(1);
  });

  it("switching from one ready-made profile to another leaves nothing of the first", () => {
    useSettings.getState().switchProfile("ready-eye-gaze");
    expect(useSettings.getState().buttonSize).toBe("largest");
    useSettings.getState().switchProfile("ready-keyboard-only");
    expect(useSettings.getState().buttonSize).toBe("compact");
    expect(useSettings.getState().voiceTap).toBe(false);
  });

  it("reset keeps the profiles and stops using one", () => {
    const id = useSettings.getState().makeProfile("Mine");
    useSettings.getState().reset();
    expect(useSettings.getState().activeProfile).toBe("");
    expect(useSettings.getState().profiles.some((p) => p.id === id)).toBe(true);
  });

  it("cleans and de-duplicates names", () => {
    expect(cleanProfileName("   ")).toBe("My profile");
    expect(cleanProfileName("x".repeat(100))).toHaveLength(40);
    const profiles = readyMadeProfiles(DEFAULT_SETTINGS);
    expect(uniqueProfileName("voice", profiles)).toBe("voice 2");
    expect(uniqueProfileName("Voice", profiles, "ready-voice")).toBe("Voice");
  });
});

describe("settings version 10 (profiles)", () => {
  it("leaves version 9 settings alone, so the ready-made profiles come from the defaults", () => {
    expect(migrateSettings({ textScale: 2, buttonSize: "largest" }, 9)).toEqual({
      textScale: 2,
      buttonSize: "largest",
    });
  });

  it("drops a profile list that is not a list, and profiles that are damaged or repeated", () => {
    expect(migrateSettings({ profiles: "nope" }, 10)).toEqual({});
    const good = { id: "a", name: "A", values: { textScale: 2 } };
    expect(
      migrateSettings(
        { profiles: [good, good, { id: 3 }, null, { id: "b", name: "B" }, { id: "c", name: " ", values: {} }] },
        10,
      ),
    ).toEqual({
      profiles: [good, { id: "c", name: "My profile", values: {} }],
    });
  });

  it("forgets an active profile that no longer exists", () => {
    expect(migrateSettings({ profiles: [], activeProfile: "gone" }, 10)).toEqual({ profiles: [], activeProfile: "" });
    expect(migrateSettings({ activeProfile: "ready-voice" }, 10)).toEqual({ activeProfile: "ready-voice" });
    expect(migrateSettings({ activeProfile: 4 }, 10)).toEqual({ activeProfile: "" });
  });

  it("loads version 9 settings saved on the device with the ready-made profiles and none in use", async () => {
    localStorage.setItem(
      "mathcanvas-settings",
      JSON.stringify({ state: { theme: "dark", textScale: 1.5 }, version: 9 }),
    );
    await useSettings.persist.rehydrate();
    const s = useSettings.getState();
    expect(s.textScale).toBe(1.5);
    expect(s.profiles.map((p) => p.name)).toEqual(["Switch", "Eye gaze", "Voice", "Keyboard only"]);
    expect(s.activeProfile).toBe("");
    localStorage.clear();
  });

  it("saves profiles and the active one in the settings, with no functions", async () => {
    useSettings.setState({ ...DEFAULT_SETTINGS });
    const id = useSettings.getState().makeProfile("Saved");
    const saved = JSON.parse(localStorage.getItem("mathcanvas-settings")!);
    expect(saved.version).toBe(10);
    expect(saved.state.activeProfile).toBe(id);
    expect(saved.state.profiles.some((p: { name: string }) => p.name === "Saved")).toBe(true);
    expect(Object.values(saved.state).every((v) => typeof v !== "function")).toBe(true);
    localStorage.clear();
  });
});
