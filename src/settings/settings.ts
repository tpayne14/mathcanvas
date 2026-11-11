import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type ThemeSetting = "system" | "light" | "dark" | "high-contrast";
export type FontSetting = "hyperlegible" | "opendyslexic" | "system";
export type MotionSetting = "system" | "reduce" | "full";
export type ResolvedTheme = "light" | "dark" | "high-contrast";

export const TEXT_SCALES = [1, 1.25, 1.5, 1.75, 2] as const;

export interface SettingsValues {
  theme: ThemeSetting;
  font: FontSetting;
  textScale: number;
  motion: MotionSetting;
  /** Read-aloud speed: 0.5 (slow) to 2 (fast). */
  speechRate: number;
  /** A voice's voiceURI, or "" for the browser default. */
  voiceURI: string;
  /** Highlight each word in the reading strip as it is spoken. */
  highlightWords: boolean;
}

export const DEFAULT_SETTINGS: SettingsValues = {
  theme: "system",
  font: "hyperlegible",
  textScale: 1,
  motion: "system",
  speechRate: 1,
  voiceURI: "",
  highlightWords: true,
};

interface SettingsState extends SettingsValues {
  update(values: Partial<SettingsValues>): void;
  reset(): void;
}

/** Display preferences, kept in this browser only (localStorage). */
export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (values) => set(values),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: "mathcanvas-settings",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ theme, font, textScale, motion, speechRate, voiceURI, highlightWords }) => ({
        theme,
        font,
        textScale,
        motion,
        speechRate,
        voiceURI,
        highlightWords,
      }),
    },
  ),
);

function useMediaQuery(query: string): boolean {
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
}

/** Settings with "system" choices resolved against the operating system's preferences. */
export function useResolvedSettings(): ResolvedSettings {
  const { theme, motion, font, textScale } = useSettings();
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
  };
}

/** Writes the resolved settings onto <html> where the CSS reads them. */
export function useApplySettings(resolved: ResolvedSettings): void {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved.theme;
    root.dataset.font = resolved.font;
    root.dataset.motion = resolved.reducedMotion ? "reduce" : "full";
    root.style.setProperty("--mc-text-scale", String(resolved.textScale));
    root.style.colorScheme = resolved.theme === "light" ? "light" : "dark";
  }, [resolved.theme, resolved.font, resolved.reducedMotion, resolved.textScale]);
}
