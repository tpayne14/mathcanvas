import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { sanitizeColorSlots, type ColorSlots } from "../doc/colorSlots";
import type { MicSensitivity } from "../voice/microphone";
import {
  makeProfile,
  profileSettings,
  snapshotAccommodations,
  readyMadeProfiles,
  sanitizeProfiles,
  touchesAccommodations,
  uniqueProfileName,
  updatedProfile,
  type Accommodations,
  type Profile,
} from "./profiles";

export type ThemeSetting = "system" | "light" | "dark" | "high-contrast";
export type FontSetting = "hyperlegible" | "opendyslexic" | "system";
export type MotionSetting = "system" | "reduce" | "full";
export type ResolvedTheme = "light" | "dark" | "high-contrast";

export const TEXT_SCALES = [0.75, 0.875, 1, 1.25, 1.5, 1.75, 2] as const;

/**
 * How big buttons and fields are (src/design/tokens.css). Compact is the default for everyone; Accessible
 * sizes turns on 56 pixel targets, 8 pixels apart, with names under every tool; Largest is a step above.
 */
export type ButtonSize = "compact" | "accessible" | "largest";

export const BUTTON_SIZES: readonly { value: ButtonSize; label: string; hint: string }[] = [
  { value: "compact", label: "Compact", hint: "40 pixels, with a tooltip on each tool" },
  { value: "accessible", label: "Accessible sizes", hint: "56 pixels, 8 pixels apart, with names under every tool" },
  { value: "largest", label: "Largest (64 px)", hint: "64 pixels, for eye gaze, a head pointer or a switch" },
];

const isButtonSize = (value: unknown): value is ButtonSize => BUTTON_SIZES.some((s) => s.value === value);

/** The Board panel (Track Q, Q5): one floating panel with a List tab and a Details tab. Closed by default. */
export interface BoardPanelState {
  open: boolean;
  tab: "list" | "details";
}

export interface SettingsValues {
  theme: ThemeSetting;
  font: FontSetting;
  textScale: number;
  motion: MotionSetting;
  /** Read-aloud speed: 0.5 (slow) to 2 (fast). */
  speechRate: number;
  /** A voice's voiceURI, or "" for the most natural voice available. */
  voiceURI: string;
  /** Highlight each word in the reading strip as it is spoken. */
  highlightWords: boolean;
  /** Ignored since 8 December 2026 (Accessible sizes shows names): kept so settings saved with it still load. */
  showToolNames: boolean;
  /** Single-letter tool shortcuts (R for Rectangle…). Speech-input users may need them off (WCAG 2.1.4). */
  letterShortcuts: boolean;
  /** A one-line key hint at the top center for the tool, mode or editor in hand (docs/design-system.md). */
  keyHints: boolean;
  /**
   * Solving step by step shows a green check or a red X beside each line (the owner's decision, 8 December 2026).
   * A teacher's choice for now; it moves to class settings in Phase 3.
   */
  solveMarks: boolean;
  /** Solving step by step offers hints. A teacher's choice for now; it moves to class settings in Phase 3. */
  solveHints: boolean;
  /** The old sidebar (before the List and Details drawers); kept so settings saved with it still load. */
  sidebarOpen: boolean;
  /** The Board panel (the list and the details of what's on the board): open or not, and which tab it shows. */
  boardPanel: BoardPanelState;
  /** Details sections the student opened (true) or closed (false), by section name; a section not here is as it starts (Track Q, Q6). */
  detailsSections: Record<string, boolean>;
  /** The course workspace whose tools the dock shows after the everyday ones ("all": every tool). */
  workspace: string;
  /** Who is using the board: a student (Simple view) or a teacher (Advanced view, and the Class button). */
  mode: "student" | "teacher";
  /** Simple: the contextual bar's main actions and More. Advanced: all of its controls. */
  view: "simple" | "advanced";
  /** How big buttons and fields are: 40, 56 or 64 pixels. Set from Aa and Settings → Look and text (Accessible sizes, Largest). */
  buttonSize: ButtonSize;
  /**
   * Once a stylus is used, only it draws: fingers move and zoom the board, so a
   * hand resting on the screen leaves no marks. Off, fingers always draw too.
   */
  stylusOnly: boolean;
  /** A grid on the board, behind everything (the right-click menu, Ctrl + '), as Excalidraw's. */
  boardGrid: boolean;
  /**
   * Snap to grid (item 20, 16 December 2026): objects land on the board grid's lines as they are moved, drawn,
   * resized and nudged. Works only while the grid is shown. Off by default; Alt held turns it off for a drag.
   */
  snapToGrid: boolean;
  /** Hold Shift + Space to talk (voice input). Can be turned off (WCAG 2.1.4). */
  voiceShortcut: boolean;
  /** Tap the mic (or Shift + Space) to start and again to stop, instead of holding it. */
  voiceTap: boolean;
  /** Whole utterances like "add equation" or "undo" are commands, not words to type. */
  voiceCommands: boolean;
  /** The microphone to listen to (a deviceId), or "" for the browser's default. */
  micDeviceId: string;
  /** How far voice input turns the microphone up, for a quiet voice or a far-off mic. */
  micSensitivity: MicSensitivity;
  /** How long a graph's sound takes to play across the graph, in seconds. */
  graphSoundSeconds: number;
  /** Say each point aloud while exploring a graph with the arrow keys. */
  sayPoints: boolean;
  /**
   * Which new shapes in Geometry mode have their side lengths and angles written
   * on them: the ready-made ones from the sidebar (not polygons drawn corner by
   * corner), all of them, or none.
   */
  geometryMeasurements: GeometryMeasurements;
  /** In Geometry mode, an angle dragged within 2 degrees of 90 becomes exactly 90. */
  snapRightAngles: boolean;
  /**
   * The text size last chosen for each kind of object: the next new one of that kind starts at it (the
   * owner's request, 4 December 2026). Missing: the kind's own default.
   */
  textSizes: TextSizes;
  /** Colors changed in the color rows (pen, highlighter), kept in this browser only; see `src/doc/colorSlots.ts`. */
  colorSlots: ColorSlots;
  /**
   * Accommodation profiles (roadmap 2.1): named snapshots of the accommodation settings, on this device only.
   * They start with the ready-made ones (Switch, Eye gaze, Voice, Keyboard only).
   */
  profiles: Profile[];
  /**
   * The repeat guard (roadmap 2.5): a second press on the same control within this many milliseconds is ignored.
   * 0 is off, the default. Kept in profiles.
   */
  repeatGuardMs: number;
  /**
   * Dwell to click (roadmap 2.3): resting the pointer on a button, a menu item or an object for `dwellMs` presses
   * it (src/access/dwell.ts), for eye gaze, a head pointer or a mouse that can't click. Off by default; kept in profiles.
   */
  dwell: boolean;
  /** How long the pointer rests before dwell presses, in milliseconds. */
  dwellMs: number;
  /**
   * Switch scanning (roadmap 2.2, src/access/scanning.ts): a ring moves over the screen and a switch chooses.
   * "one": it moves by itself every `scanIntervalMs` and the select key chooses; "two": the next key moves it
   * on and the select key chooses. Off by default; kept in profiles.
   */
  scanning: "off" | "one" | "two";
  scanIntervalMs: number;
  /** The key that moves the ring on (two switches), as `KeyboardEvent.key` (" " is Space). */
  scanKeyNext: string;
  /** The key that chooses. */
  scanKeySelect: string;
  /**
   * What the switch keys do in a text or math box (Step M6): "scan" keeps them driving scanning (the typing panel and the
   * on-screen keyboard are what is scanned), for someone with a single switch who cannot also hold Alt; "type" types
   * them, and reaches the panel with Alt held. Kept in profiles; the Switch profile has "scan".
   */
  typingKeys: "scan" | "type";
  /**
   * The on-screen math keyboard (roadmap 2.4, src/ui/math/BigKeyboard.tsx): "standard" is MathLive's; "big" is ours, with
   * large keys laid out like a keyboard, one-tap templates and, while solving, step keys, for scanning and dwell. "auto"
   * (the default, since version 22) is the big one only when switch scanning or dwell is on, and MathLive's otherwise;
   * "big" turns it on by hand. Kept in profiles.
   */
  mathKeyboard: "auto" | "standard" | "big";
  /**
   * A row of suggestions above the big-key math keyboard (roadmap 2.7, src/ui/math/prediction.ts): the closing bracket,
   * the likely next symbol and, while solving, the next step. Worked out by rules on the device. Kept in profiles; on in
   * the Switch and Eye gaze ones.
   */
  mathSuggestions: boolean;
  /**
   * Color-coded terms (roadmap 2.19, src/math/colorTerms.ts): like terms look alike and each side of an equation has
   * its own tint, on every equation shown on the board. Off by default; kept in profiles.
   */
  colorTerms: boolean;
  /**
   * Show wires (Track N, step N3): the dashed wires between linked attachment points. On by default; kept in
   * profiles, so a student who needs less on screen can hide them.
   */
  showWires: boolean;
  /** Show wire letters: the letter at each end of a wire, so matching ends are clear. Off by default; kept in profiles. */
  showWireLetters: boolean;
  /** The profile in use ("" for none): changing an accommodation setting updates it. */
  activeProfile: string;
  /**
   * The accommodation settings the student had before choosing a profile, taken the moment one is first chosen: "No
   * profile" puts them back, so turning a profile off takes its settings (its dwell, its largest buttons, its still
   * dashed outlines) with it (the owner, 17 December 2026, T49 and T50). Null while no profile has been chosen.
   */
  noProfileSettings: Partial<Accommodations> | null;
}

/** The kinds of object whose text size is remembered. */
export type TextSizeKind = "text" | "equation" | "geometry" | "graph" | "table";
export type TextSizes = Partial<Record<TextSizeKind, number>>;

export type GeometryMeasurements = "ready" | "all" | "none";

export const GRAPH_SOUND_LENGTHS = [
  { value: 2, label: "2 seconds (quick)" },
  { value: 4, label: "4 seconds" },
  { value: 8, label: "8 seconds (slow)" },
] as const;

const BASE_SETTINGS: Omit<SettingsValues, "profiles" | "activeProfile" | "noProfileSettings"> = {
  theme: "system",
  font: "hyperlegible",
  textScale: 1,
  motion: "system",
  speechRate: 1,
  voiceURI: "",
  highlightWords: true,
  showToolNames: false,
  letterShortcuts: true,
  keyHints: true,
  solveMarks: true,
  solveHints: true,
  sidebarOpen: false,
  boardPanel: { open: false, tab: "list" },
  detailsSections: {},
  workspace: "all",
  view: "advanced",
  mode: "student",
  buttonSize: "compact",
  stylusOnly: false,
  boardGrid: false,
  snapToGrid: false,
  voiceShortcut: true,
  voiceTap: false,
  voiceCommands: true,
  micDeviceId: "",
  // Highest: in testing, a laptop's built-in microphone only heard a student at their seat with it.
  micSensitivity: "highest",
  graphSoundSeconds: 4,
  sayPoints: true,
  geometryMeasurements: "ready",
  snapRightAngles: true,
  textSizes: {},
  colorSlots: {},
  repeatGuardMs: 0,
  dwell: false,
  dwellMs: 1000,
  scanning: "off",
  scanIntervalMs: 1500,
  scanKeyNext: " ",
  scanKeySelect: "Enter",
  typingKeys: "type",
  mathKeyboard: "auto",
  mathSuggestions: false,
  colorTerms: false,
  showWires: true,
  showWireLetters: false,
};

export const DEFAULT_SETTINGS: SettingsValues = {
  ...BASE_SETTINGS,
  profiles: readyMadeProfiles(BASE_SETTINGS),
  activeProfile: "",
  noProfileSettings: null,
};

interface SettingsState extends SettingsValues {
  update(values: Partial<SettingsValues>): void;
  reset(): void;
  /** Saves the current accommodations as a new profile and makes it the active one. Returns its id. */
  makeProfile(name: string): string;
  /** Applies a profile's settings and makes it active ("" stops using one and puts back the settings from before the first was chosen). */
  switchProfile(id: string): void;
  renameProfile(id: string, name: string): void;
  deleteProfile(id: string): void;
  /** Puts back any ready-made profile that was deleted. */
  restoreReadyMadeProfiles(): void;
}

/** What "No profile" holds after a profile is chosen: the ones in use now if none is, else what was saved before. */
function withoutProfile(s: SettingsValues): Partial<Accommodations> | null {
  const inUse = s.profiles.some((p) => p.id === s.activeProfile);
  return inUse ? s.noProfileSettings : snapshotAccommodations(s);
}

/** Choosing "No profile" (or deleting the profile in use): the settings from before any profile come back. */
function leaveProfile(s: SettingsValues): Partial<SettingsValues> {
  const inUse = s.profiles.some((p) => p.id === s.activeProfile);
  // Nothing saved (settings from before profiles remembered this): the defaults, so the profile's own settings go.
  const back = inUse ? (s.noProfileSettings ?? snapshotAccommodations(BASE_SETTINGS)) : {};
  return { ...back, activeProfile: "", noProfileSettings: null };
}

/** Display preferences, kept in this browser only (localStorage). */
export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SETTINGS,
      // While a profile is active, a change to an accommodation setting goes into the profile too.
      update: (values) =>
        set((s) => {
          const active = s.profiles.find((p) => p.id === s.activeProfile);
          if (!active || !touchesAccommodations(values)) return values;
          const next = { ...s, ...values };
          return { ...values, profiles: s.profiles.map((p) => (p === active ? updatedProfile(p, next) : p)) };
        }),
      // The board choice is hidden from Settings, so resetting the settings there doesn't change it. The
      // student's profiles stay (they are not a setting to reset), but none is active any more.
      reset: () => set({ ...DEFAULT_SETTINGS, profiles: get().profiles, activeProfile: "", noProfileSettings: null }),
      makeProfile: (name) => {
        const { profiles } = get();
        const profile = makeProfile(uniqueProfileName(name, profiles), get());
        set({ profiles: [...profiles, profile], activeProfile: profile.id, noProfileSettings: withoutProfile(get()) });
        return profile.id;
      },
      switchProfile: (id) => {
        const state = get();
        const profile = state.profiles.find((p) => p.id === id);
        if (profile) set({ ...profileSettings(profile), activeProfile: id, noProfileSettings: withoutProfile(state) });
        else set(leaveProfile(state));
      },
      renameProfile: (id, name) =>
        set((s) => ({
          profiles: s.profiles.map((p) => (p.id === id ? { ...p, name: uniqueProfileName(name, s.profiles, id) } : p)),
        })),
      deleteProfile: (id) =>
        set((s) => ({
          profiles: s.profiles.filter((p) => p.id !== id),
          ...(s.activeProfile === id ? leaveProfile(s) : {}),
        })),
      restoreReadyMadeProfiles: () =>
        set((s) => ({
          profiles: [
            ...s.profiles,
            ...readyMadeProfiles(BASE_SETTINGS).filter((r) => !s.profiles.some((p) => p.id === r.id)),
          ],
        })),
    }),
    {
      name: "mathcanvas-settings",
      version: 25,
      storage: createJSONStorage(() => localStorage),
      migrate: migrateSettings,
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<SettingsValues>) }),
      // Only the values, not the actions.
      partialize: (state): SettingsValues =>
        Object.fromEntries(
          Object.entries(state).filter(([, v]) => typeof v !== "function"),
        ) as unknown as SettingsValues,
    },
  ),
);

/** Remembers the text size just chosen for a kind of object, for the next new one of that kind. */
export function rememberTextSize(kind: TextSizeKind, size: number): void {
  if (!(size > 0) || !Number.isFinite(size)) return;
  const { textSizes, update } = useSettings.getState();
  if (textSizes[kind] === size) return;
  update({ textSizes: { ...textSizes, [kind]: size } });
}

/** The size a new object of this kind starts at: the one last chosen for its kind, else `fallback`. */
export function rememberedTextSize(kind: TextSizeKind, fallback: number): number {
  const size = useSettings.getState().textSizes?.[kind];
  return size !== undefined && size > 0 && Number.isFinite(size) ? size : fallback;
}

/** Brings settings saved by an earlier version up to date. */
export function migrateSettings(persisted: unknown, version: number): Partial<SettingsValues> {
  const { largeTargets, ...values } = (persisted ?? {}) as Partial<SettingsValues> & { largeTargets?: boolean };
  // Version 1 started Mic sensitivity at Normal, which few laptops heard well.
  // Whoever still has it there gets the new default; any other choice is kept.
  if (version < 2 && values.micSensitivity === "normal") values.micSensitivity = "highest";
  // Version 2 had an on/off "Larger buttons" (44 pixels), which is now the Standard button size.
  if (version < 3 && largeTargets) values.buttonSize = "compact";
  // Up to version 4 a hidden setting chose the board; since 1.8 removed Excalidraw there's only one.
  if (version < 5) delete (values as { canvas?: unknown }).canvas;
  // Version 6 added the remembered text sizes: settings saved before simply have none (the default `{}`).
  // Version 7 added the course workspace and the Simple or Advanced view: saved settings take the defaults
  // (All tools, Advanced), so nobody loses a tool or a control.
  // Version 8 added the Student or Teacher mode: saved settings start as Student, keeping the view they have.
  // Version 9 turned Button size into Compact, Accessible sizes or Largest: Compact and Standard become Compact
  // (the default for everyone), Large becomes Accessible, and Largest stays.
  if (version < 9) {
    const old = (values as { buttonSize?: string }).buttonSize;
    if (old === "large") values.buttonSize = "accessible";
    else if (old === "standard" || old === "compact") values.buttonSize = "compact";
  }
  // Version 10 added accommodation profiles and the active one. Saved settings have none, so they start with
  // the ready-made profiles (the defaults fill in what is missing) and no profile active. Whatever is stored is
  // checked: a profile list that isn't one is dropped, and the active profile must still exist.
  const stored = values as Partial<SettingsValues>;
  if ("profiles" in stored) {
    const profiles = sanitizeProfiles(stored.profiles);
    if (profiles) stored.profiles = profiles;
    else delete stored.profiles;
  }
  if ("activeProfile" in stored) {
    const known = stored.profiles ?? DEFAULT_SETTINGS.profiles;
    if (typeof stored.activeProfile !== "string" || !known.some((p) => p.id === stored.activeProfile))
      stored.activeProfile = "";
  }
  // Version 11 added the repeat guard (off) and put it in profiles: a profile saved before has it off, except
  // the ready-made ones, which have their own value. A saved value that isn't a time from 0 up is dropped.
  if (version < 11 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) => {
      if (p.values.repeatGuardMs !== undefined) return p;
      const ready = readyMadeProfiles(DEFAULT_SETTINGS).find((r) => r.id === p.id);
      return { ...p, values: { ...p.values, repeatGuardMs: ready?.values.repeatGuardMs ?? 0 } };
    });
  }
  if ("repeatGuardMs" in stored && !(typeof stored.repeatGuardMs === "number" && stored.repeatGuardMs >= 0))
    delete stored.repeatGuardMs;
  // Version 12 added dwell (off, 1 second) and put it in profiles: a profile saved before has it off, except the
  // ready-made ones, which have their own. A saved dwell that isn't on or off, or a time under a third of a
  // second, is dropped (the defaults then apply).
  if (version < 12 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) => {
      if (p.values.dwell !== undefined) return p;
      const ready = readyMadeProfiles(DEFAULT_SETTINGS).find((r) => r.id === p.id);
      return { ...p, values: { ...p.values, dwell: ready?.values.dwell ?? false, dwellMs: p.values.dwellMs ?? 1000 } };
    });
  }
  if ("dwell" in stored && typeof stored.dwell !== "boolean") delete stored.dwell;
  if ("dwellMs" in stored && !(typeof stored.dwellMs === "number" && stored.dwellMs >= 300)) delete stored.dwellMs;
  // Version 13 added switch scanning (off, 1.5 seconds, Space to move and Enter to choose) and put it in profiles: a
  // profile saved before has it off, except the ready-made Switch one, which has it on. Whatever is stored is
  // checked: a mode that isn't one of the three, a time under a third of a second, a key that isn't one short
  // key name, or the same key for both, is dropped (the defaults then apply).
  if (version < 13 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) => {
      if (p.values.scanning !== undefined) return p;
      const ready = readyMadeProfiles(DEFAULT_SETTINGS).find((r) => r.id === p.id);
      return { ...p, values: { ...p.values, scanning: ready?.values.scanning ?? "off" } };
    });
  }
  if ("scanning" in stored && !["off", "one", "two"].includes(stored.scanning as string)) delete stored.scanning;
  if ("scanIntervalMs" in stored && !(typeof stored.scanIntervalMs === "number" && stored.scanIntervalMs >= 300))
    delete stored.scanIntervalMs;
  for (const k of ["scanKeyNext", "scanKeySelect"] as const) {
    const key = stored[k];
    if (k in stored && !(typeof key === "string" && key.length > 0 && key.length <= 20)) delete stored[k];
  }
  if (stored.scanKeyNext !== undefined && stored.scanKeyNext === stored.scanKeySelect) {
    delete stored.scanKeyNext;
    delete stored.scanKeySelect;
  }
  // Version 14 added "While typing, switch keys" (type) and put it in profiles: a profile saved before has "type", except
  // the ready-made Switch one, which has "scan". A saved value that is not one of the two is dropped.
  if (version < 14 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) => {
      if (p.values.typingKeys !== undefined) return p;
      const ready = readyMadeProfiles(DEFAULT_SETTINGS).find((r) => r.id === p.id);
      return { ...p, values: { ...p.values, typingKeys: ready?.values.typingKeys ?? "type" } };
    });
  }
  if ("typingKeys" in stored && !["scan", "type"].includes(stored.typingKeys as string)) delete stored.typingKeys;
  // Version 15 added the math keyboard (standard) and put it in profiles: a profile saved before has the standard one,
  // except the ready-made Switch and Eye gaze ones, which have the big one. A saved value that is not one of the two
  // is dropped.
  if (version < 15 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) => {
      if (p.values.mathKeyboard !== undefined) return p;
      const ready = readyMadeProfiles(DEFAULT_SETTINGS).find((r) => r.id === p.id);
      return { ...p, values: { ...p.values, mathKeyboard: ready?.values.mathKeyboard ?? "standard" } };
    });
  }
  // Version 22 made "auto" the default: the big keyboard shows by itself only for switch scanning or dwell. A saved
  // "standard" becomes "auto", unless scanning or dwell is on (then it was a choice not to have the big one); a saved
  // "big" is kept. A saved value that is not one of the three is dropped.
  if (version < 22) {
    const motor = (v: Record<string, unknown>) =>
      (v.scanning !== undefined && v.scanning !== "off") || v.dwell === true;
    if (stored.mathKeyboard === "standard" && !motor(stored)) stored.mathKeyboard = "auto";
    if (Array.isArray(stored.profiles)) {
      stored.profiles = stored.profiles.map((p) =>
        p.values.mathKeyboard === "standard" && !motor(p.values)
          ? { ...p, values: { ...p.values, mathKeyboard: "auto" } }
          : p,
      );
    }
  }
  if ("mathKeyboard" in stored && !["auto", "standard", "big"].includes(stored.mathKeyboard as string))
    delete stored.mathKeyboard;
  // Version 16 added the math suggestions (off) and put them in profiles: a profile saved before has them off, except
  // the ready-made Switch and Eye gaze ones. A saved value that is not true or false is dropped.
  if (version < 16 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) => {
      if (p.values.mathSuggestions !== undefined) return p;
      const ready = readyMadeProfiles(DEFAULT_SETTINGS).find((r) => r.id === p.id);
      return { ...p, values: { ...p.values, mathSuggestions: ready?.values.mathSuggestions ?? false } };
    });
  }
  if ("mathSuggestions" in stored && typeof stored.mathSuggestions !== "boolean") delete stored.mathSuggestions;
  // Version 17 added color-coded terms (off) and put them in profiles: a profile saved before has them off. A saved
  // value that is not true or false is dropped.
  if (version < 17 && Array.isArray(stored.profiles)) {
    stored.profiles = stored.profiles.map((p) =>
      p.values.colorTerms !== undefined ? p : { ...p, values: { ...p.values, colorTerms: false } },
    );
  }
  if ("colorTerms" in stored && typeof stored.colorTerms !== "boolean") delete stored.colorTerms;
  // Version 19 split Show connections into Show wires (the same choice, kept) and Show wire letters (off).
  if (version < 19) {
    const old = stored as { showConnections?: unknown };
    if (typeof old.showConnections === "boolean") stored.showWires = old.showConnections;
    delete old.showConnections;
    if (Array.isArray(stored.profiles)) {
      stored.profiles = stored.profiles.map((p) => {
        const { showConnections, ...rest } = p.values as Record<string, unknown>;
        return {
          ...p,
          values: {
            ...rest,
            showWires: typeof showConnections === "boolean" ? showConnections : true,
            showWireLetters: false,
          },
        };
      });
    }
  }
  if ("showWires" in stored && typeof stored.showWires !== "boolean") delete stored.showWires;
  if ("showWireLetters" in stored && typeof stored.showWireLetters !== "boolean") delete stored.showWireLetters;
  // Version 20 added the editable color slots: settings saved before have none (the originals). A saved value that
  // is not a list of named colors per row is cleaned.
  if ("colorSlots" in stored) stored.colorSlots = sanitizeColorSlots(stored.colorSlots);
  // Version 21 added Snap to grid: settings saved before have it off. A saved value that isn't on or off is cleaned.
  if ("snapToGrid" in stored && typeof stored.snapToGrid !== "boolean") delete stored.snapToGrid;
  // Version 23 added the settings "No profile" goes back to (null until a profile is chosen): settings saved before
  // have none. A saved value that is not a set of settings is dropped, and one that is keeps only accommodation fields.
  if (version < 23) delete (stored as { noProfileSettings?: unknown }).noProfileSettings;
  // Version 24 replaced the List and Details drawers with one Board panel (Track Q, Q5): whichever drawer was open
  // (the List, if somehow both) is the panel open on that tab. A saved panel that isn't one is dropped.
  const old = stored as { listOpen?: unknown; detailsOpen?: unknown; e2eBothDrawers?: unknown };
  if (version < 24) {
    if (old.listOpen === true) stored.boardPanel = { open: true, tab: "list" };
    else if (old.detailsOpen === true) stored.boardPanel = { open: true, tab: "details" };
    delete old.listOpen;
    delete old.detailsOpen;
    delete old.e2eBothDrawers;
  }
  if ("boardPanel" in stored) {
    const panel = stored.boardPanel as Partial<BoardPanelState> | null | undefined;
    stored.boardPanel =
      panel && typeof panel.open === "boolean" && (panel.tab === "list" || panel.tab === "details")
        ? { open: panel.open, tab: panel.tab }
        : DEFAULT_SETTINGS.boardPanel;
  }
  // Version 25 added which Details sections are open: settings saved before have none. A saved value that isn't a
  // set of true and false is dropped.
  if ("detailsSections" in stored) {
    const saved = stored.detailsSections as unknown;
    const clean: Record<string, boolean> = {};
    if (saved && typeof saved === "object" && !Array.isArray(saved))
      for (const [name, open] of Object.entries(saved)) if (typeof open === "boolean") clean[name] = open;
    stored.detailsSections = clean;
  }
  if ("noProfileSettings" in stored) {
    const saved = stored.noProfileSettings as unknown;
    if (saved && typeof saved === "object" && !Array.isArray(saved))
      stored.noProfileSettings = profileSettings({ id: "", name: "", values: saved as Partial<Accommodations> });
    else delete stored.noProfileSettings;
  }
  return values;
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export interface ResolvedSettings {
  theme: ResolvedTheme;
  /** Excalidraw has only light and dark; high contrast uses dark. */
  canvasTheme: "light" | "dark";
  reducedMotion: boolean;
  font: FontSetting;
  textScale: number;
  buttonSize: ButtonSize;
}

/** Settings with "system" choices resolved against the operating system's preferences. */
export function useResolvedSettings(): ResolvedSettings {
  const { theme, motion, font, textScale, buttonSize } = useSettings();
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const prefersMoreContrast = useMediaQuery("(prefers-contrast: more)");
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  const resolvedTheme: ResolvedTheme =
    theme !== "system" ? theme : prefersMoreContrast ? "high-contrast" : prefersDark ? "dark" : "light";
  return {
    theme: resolvedTheme,
    canvasTheme: resolvedTheme === "light" ? "light" : "dark",
    reducedMotion: motion === "reduce" || (motion === "system" && prefersReducedMotion),
    font,
    textScale,
    buttonSize: isButtonSize(buttonSize) ? buttonSize : DEFAULT_SETTINGS.buttonSize,
  };
}

/** Writes the resolved settings onto <html> where the CSS reads them. */
export function useApplySettings(resolved: ResolvedSettings): void {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved.theme;
    root.dataset.font = resolved.font;
    root.dataset.motion = resolved.reducedMotion ? "reduce" : "full";
    root.dataset.targets = resolved.buttonSize;
    root.style.setProperty("--mc-text-scale", String(resolved.textScale));
    root.style.colorScheme = resolved.theme === "light" ? "light" : "dark";
  }, [resolved.theme, resolved.font, resolved.reducedMotion, resolved.textScale, resolved.buttonSize]);
}

/** Opens or closes one Details section, and remembers it. */
export function setDetailsSection(name: string, open: boolean): void {
  const { detailsSections, update } = useSettings.getState();
  update({ detailsSections: { ...detailsSections, [name]: open } });
}
