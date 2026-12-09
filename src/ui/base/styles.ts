/**
 * The Tailwind classes the base buttons share (docs/design-system.md, sections 5 to 7). Every value is a
 * design token (src/design/tokens.css), read through its CSS variable or its Tailwind color (bg-surface…).
 */

/** Motion for hover and press: --mc-duration-fast. Reduce motion makes it instant (index.css, data-motion). */
export const TRANSITION =
  "transition-[background-color,border-color,box-shadow] duration-(--mc-duration-fast) ease-(--mc-ease)";

/**
 * Focus: a ring of --mc-focus-width in `focus`, --mc-focus-offset outside. Also set globally in index.css;
 * repeated here so the components carry it wherever they're used. Never removed.
 */
export const FOCUS_RING =
  "focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-(--mc-focus-offset) focus-visible:outline-focus focus-visible:outline-solid";

/** Unavailable: 50% opacity with aria-disabled (section 7); the control stays focusable. */
export const UNAVAILABLE = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * Shape, motion and the focus ring: what every base button has. Each adds its own size (TARGET or larger),
 * gap and text size, so no two classes set the same property.
 */
export const BUTTON_BASE = [
  "inline-flex items-center justify-center",
  "rounded-(--mc-radius) border-(length:--mc-border-width) border-solid",
  "font-sans leading-tight",
  TRANSITION,
  FOCUS_RING,
  UNAVAILABLE,
].join(" ");

/** At least --mc-size-target (44px, or 56/64px at Large/Largest Button size) both ways. */
export const TARGET = "min-h-(--mc-size-target) min-w-(--mc-size-target)";

/** Hover is a `surface-2` fill, never on an unavailable or pressed button (the pressed fill stays). */
export const HOVER = "not-aria-disabled:not-aria-pressed:hover:bg-surface-2";

/**
 * Pressed or on (section 7): the `selected` fill, a 2px `accent` outline and bold text, so it never
 * differs by color alone. The outline is the accent border plus an inset ring making up the rest of the
 * 2px, so the focus ring (an outline) can still show around it, and nothing moves when it's pressed.
 */
export const PRESSED =
  "aria-pressed:border-accent aria-pressed:bg-selected aria-pressed:font-bold aria-pressed:shadow-[inset_0_0_0_calc(2px_-_var(--mc-border-width))_var(--mc-accent)]";

/** The icon beside or above a name, at --mc-size-icon. */
export const ICON = "inline-flex shrink-0 items-center justify-center [&>svg]:size-(--mc-size-icon)";

/**
 * A floating island over the board (the dock, the style bars, the zoom and undo corners, as in the design's
 * `.pn`): `bg`, a 1px `line` edge, radius 14 and `--mc-shadow` (solid edges instead of shadows in high contrast).
 */
export const ISLAND =
  "pointer-events-auto flex items-center gap-(--mc-size-gap) rounded-[14px] border border-line bg-bg p-1.5 shadow-(--mc-shadow)";
