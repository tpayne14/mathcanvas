import { FOCUS_RING, TRANSITION, UNAVAILABLE } from "./styles";

/**
 * Every menu's look (the Direction C design: the canvas's Main menu and Right-click menus, the design system's
 * Menu): a panel on `bg` with a hairline edge, --mc-radius-lg and --mc-shadow; rows --mc-size-target tall, the
 * icon, the words, the key at the end in `muted`; groups split by a hairline; deleting last, in `danger`.
 */
export const MENU_PANEL = [
  // Never taller than the screen: at large text sizes the rows scroll inside the panel, and every one stays
  // reachable by mouse, touch, keyboard (focus scrolls to it) and switch (the owner, 17 December 2026, T4).
  "flex max-h-[calc(100dvh-1rem)] w-max min-w-58 flex-col gap-(--mc-size-gap) overflow-y-auto overscroll-contain p-1.5",
  "rounded-(--mc-radius-lg) border border-solid border-line bg-bg shadow-(--mc-shadow)",
  FOCUS_RING,
].join(" ");

export const MENU_ITEM = [
  "flex w-full shrink-0 items-center gap-2.5 ps-2.5 pe-2.5 text-start",
  "min-h-(--mc-size-target) rounded-(--mc-radius-sm) border-0 bg-transparent font-sans leading-tight text-(length:--mc-text-base) text-fg",
  "[&_svg]:size-4.5 [&_svg]:shrink-0",
  TRANSITION,
  FOCUS_RING,
  UNAVAILABLE,
  "not-aria-disabled:hover:bg-surface-2 focus-visible:bg-surface-2",
].join(" ");

/** A hairline between groups. */
export const MENU_SEPARATOR = "mx-1 my-0.5 h-px shrink-0 bg-line";

/** The key at the end of a row. */
export const MENU_KEY = "ms-auto ps-6 text-(length:--mc-text-sm) text-muted";

/** A small title at the top, saying what the menu is for ("Graph", "Board"). */
export const MENU_TITLE = "px-2.5 pt-1.5 pb-1 text-(length:--mc-text-sm) text-muted";

/** Deleting, in `danger`: the words say it too, so not color alone. */
export const dangerous = (label: string) => /^(delete|remove|clear)\b/i.test(label);
