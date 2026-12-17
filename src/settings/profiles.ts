import type { SettingsValues } from "./settings";

/**
 * Accommodation profiles (roadmap 2.1, docs/phase2-plan.md Step M1): a name and a snapshot of the settings a
 * student's access needs depend on, so a whole setup is chosen in one step. Profiles stay on this device
 * (docs/security-design.md treats accommodations like health data): they are in the settings in localStorage
 * and are never sent anywhere. Later steps add their own fields to ACCOMMODATION_KEYS (dwell, scanning, the
 * repeat guard, the math keyboard and turning time limits off).
 */
export const ACCOMMODATION_KEYS = [
  "buttonSize",
  "textScale",
  "font",
  "motion",
  "speechRate",
  "voiceURI",
  "highlightWords",
  "voiceTap",
  "voiceCommands",
  "keyHints",
  "solveHints",
  "repeatGuardMs",
  "dwell",
  "dwellMs",
  "scanning",
  "scanIntervalMs",
  "scanKeyNext",
  "scanKeySelect",
  "typingKeys",
  "mathKeyboard",
  "mathSuggestions",
  "colorTerms",
  "showWires",
  "showWireLetters",
] as const satisfies readonly (keyof SettingsValues)[];

export type AccommodationKey = (typeof ACCOMMODATION_KEYS)[number];
export type Accommodations = Pick<SettingsValues, AccommodationKey>;

export interface Profile {
  id: string;
  name: string;
  values: Partial<Accommodations>;
}

export const MAX_PROFILE_NAME = 40;

/** The accommodation fields of some settings, as a new object. */
export function snapshotAccommodations(settings: Accommodations): Accommodations {
  const snapshot: Record<string, unknown> = {};
  for (const key of ACCOMMODATION_KEYS) snapshot[key] = settings[key];
  return snapshot as unknown as Accommodations;
}

/** A new profile with this name, taking the given settings' accommodations. */
export function makeProfile(name: string, settings: Accommodations, id: string = newProfileId()): Profile {
  return { id, name: cleanProfileName(name), values: snapshotAccommodations(settings) };
}

/** The settings a profile sets: only accommodation fields it has, so a damaged or older profile can't set others. */
export function profileSettings(profile: Profile): Partial<Accommodations> {
  const values: Record<string, unknown> = {};
  const saved = (profile.values ?? {}) as Record<string, unknown>;
  for (const key of ACCOMMODATION_KEYS) if (saved[key] !== undefined) values[key] = saved[key];
  return values as Partial<Accommodations>;
}

/** Whether changing these settings changes what a profile holds. */
export function touchesAccommodations(values: Partial<SettingsValues>): boolean {
  return ACCOMMODATION_KEYS.some((key) => key in values);
}

/** The profile with these settings taken into it (its other fields kept). */
export function updatedProfile(profile: Profile, settings: Accommodations): Profile {
  return { ...profile, values: { ...profile.values, ...snapshotAccommodations(settings) } };
}

/** A name with no stray spaces, never empty and never long. */
export function cleanProfileName(name: string): string {
  const trimmed = name.replace(/\s+/g, " ").trim().slice(0, MAX_PROFILE_NAME);
  return trimmed || "My profile";
}

/** A name not used by another profile: "Voice 2" if "Voice" is taken. */
export function uniqueProfileName(name: string, profiles: readonly Profile[], ignore?: string): string {
  const base = cleanProfileName(name);
  const taken = new Set(profiles.filter((p) => p.id !== ignore).map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, MAX_PROFILE_NAME - 3)} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

export function newProfileId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The ready-made profiles for a motor need: choosing one makes the big math keyboard available (item 38 follow-up). */
export const MOTOR_PROFILE_IDS: readonly string[] = ["ready-switch", "ready-eye-gaze"];

/**
 * The ready-made profiles, named for how the student works the device, never for a diagnosis. Each is the
 * defaults with a few changes, so switching from one to another leaves nothing of the first behind.
 */
export function readyMadeProfiles(defaults: Accommodations): Profile[] {
  const make = (id: string, name: string, changes: Partial<Accommodations>): Profile => ({
    id,
    name,
    values: { ...snapshotAccommodations(defaults), ...changes },
  });
  return [
    // A switch can press but not hold: tap to talk, the biggest targets, no animation, and no hints about keys.
    make("ready-switch", "Switch", {
      buttonSize: "largest",
      motion: "reduce",
      voiceTap: true,
      keyHints: false,
      repeatGuardMs: 500,
      scanning: "one",
      typingKeys: "scan",
      mathKeyboard: "big",
      mathSuggestions: true,
    }),
    // Eye gaze needs the biggest targets and text, steady screens and a mic that does not need holding.
    make("ready-eye-gaze", "Eye gaze", {
      buttonSize: "largest",
      textScale: 1.25,
      motion: "reduce",
      voiceTap: true,
      repeatGuardMs: 500,
      dwell: true,
      mathKeyboard: "big",
      mathSuggestions: true,
    }),
    // Voice: tap to talk, commands on, names under every tool so there is something to say.
    make("ready-voice", "Voice", { buttonSize: "accessible", voiceTap: true, voiceCommands: true }),
    // Keyboard only: the hints say which key does what; speech commands are out of the way.
    make("ready-keyboard-only", "Keyboard only", { keyHints: true, voiceCommands: false }),
  ];
}

/** Profiles read from storage: only well-formed ones, with unique ids. Null when it isn't a list at all. */
export function sanitizeProfiles(value: unknown): Profile[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const profiles: Profile[] = [];
  for (const item of value) {
    const p = item as Partial<Profile> | null;
    if (!p || typeof p.id !== "string" || typeof p.name !== "string" || seen.has(p.id)) continue;
    if (!p.values || typeof p.values !== "object") continue;
    seen.add(p.id);
    profiles.push({ id: p.id, name: cleanProfileName(p.name), values: p.values });
  }
  return profiles;
}
