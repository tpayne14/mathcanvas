import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings, useSettings } from "./settings";

const reset = () => useSettings.setState({ ...DEFAULT_SETTINGS });
const state = () => useSettings.getState();

/** Each profile choice, "No profile" included, remembers the settings last used with it (T49, T50). */
describe("a profile choice remembers its settings", () => {
  beforeEach(reset);

  it("turning Eye gaze off takes its dwell, motion and large buttons with it (T49)", () => {
    state().switchProfile("ready-eye-gaze");
    expect(state()).toMatchObject({
      dwell: true,
      motion: "reduce",
      buttonSize: "largest",
      activeProfile: "ready-eye-gaze",
    });
    state().switchProfile("");
    expect(state()).toMatchObject({
      dwell: DEFAULT_SETTINGS.dwell,
      motion: DEFAULT_SETTINGS.motion,
      buttonSize: DEFAULT_SETTINGS.buttonSize,
      activeProfile: "",
      noProfileSettings: null,
    });
  });

  it("No profile restores what was set before any profile, even after changes made with the profile on", () => {
    state().update({ textScale: 1.5, speechRate: 1.2 });
    state().switchProfile("ready-eye-gaze");
    state().update({ textScale: 1 });
    state().switchProfile("");
    expect(state().textScale).toBe(1.5);
    expect(state().speechRate).toBe(1.2);
  });

  it("a profile remembers what was changed while it was on, and No profile keeps its own", () => {
    state().switchProfile("ready-eye-gaze");
    state().update({ dwellMs: 2000 });
    state().switchProfile("ready-voice");
    expect(state().dwell).toBe(false);
    state().switchProfile("ready-eye-gaze");
    expect(state().dwellMs).toBe(2000);
    // Going from one profile to another does not lose what No profile had.
    state().switchProfile("");
    expect(state().dwell).toBe(false);
    expect(state().buttonSize).toBe(DEFAULT_SETTINGS.buttonSize);
  });

  it("settings changed with no profile are kept when a profile is chosen and left again", () => {
    state().switchProfile("");
    state().update({ textScale: 1.75 });
    state().switchProfile("ready-switch");
    state().switchProfile("");
    expect(state().textScale).toBe(1.75);
  });

  it("deleting the profile in use brings the earlier settings back", () => {
    state().update({ textScale: 1.5 });
    state().switchProfile("ready-eye-gaze");
    state().deleteProfile("ready-eye-gaze");
    expect(state().activeProfile).toBe("");
    expect(state().textScale).toBe(1.5);
    expect(state().dwell).toBe(false);
  });

  it("settings saved while a profile was on (nothing remembered) go back to the defaults on No profile", () => {
    useSettings.setState({ ...profileOn("ready-eye-gaze"), noProfileSettings: null });
    state().switchProfile("");
    expect(state().dwell).toBe(false);
    expect(state().buttonSize).toBe(DEFAULT_SETTINGS.buttonSize);
  });
});

function profileOn(id: string) {
  const profile = DEFAULT_SETTINGS.profiles.find((p) => p.id === id)!;
  return { ...DEFAULT_SETTINGS, ...profile.values, activeProfile: id };
}

describe("settings version 23: the settings No profile goes back to", () => {
  it("settings saved before have none", () => {
    const migrated = migrateSettings({ textScale: 1.5, noProfileSettings: { dwell: true } }, 22);
    expect(migrated).not.toHaveProperty("noProfileSettings");
    expect(migrated).toMatchObject({ textScale: 1.5 });
  });

  it("keeps only accommodation fields of a saved set, and drops one that is not a set", () => {
    const kept = migrateSettings({ noProfileSettings: { dwell: true, theme: "dark", textScale: 2 } }, 23) as {
      noProfileSettings: Record<string, unknown>;
    };
    expect(kept.noProfileSettings).toEqual({ dwell: true, textScale: 2 });
    expect(migrateSettings({ noProfileSettings: "dwell" }, 23)).not.toHaveProperty("noProfileSettings");
    expect(migrateSettings({ noProfileSettings: [1] }, 23)).not.toHaveProperty("noProfileSettings");
  });
});
