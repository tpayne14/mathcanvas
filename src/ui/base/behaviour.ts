import type { MouseEvent, MouseEventHandler, ReactNode, Ref } from "react";
import { useSettings } from "../../settings/settings";

/**
 * The words-or-icon rule (design system principle 2), as types: a button has words (children), with an
 * icon if it helps; or, only where space forces it, an icon alone with an `aria-label`, which TypeScript
 * then requires. An icon-only button also gets the label as its tooltip (`title`).
 */
export type Labelled =
  | {
      /** The words on the button. */
      children: ReactNode;
      /** An icon beside the words, if it helps. Hidden from screen readers: the words are the name. */
      icon?: ReactNode;
      iconOnly?: false;
    }
  | {
      /** Only where space forces it (a phone held sideways). */
      iconOnly: true;
      icon: ReactNode;
      /** Required with `iconOnly`: the button's name, and its tooltip. */
      "aria-label": string;
      children?: never;
    };

/** Warns in development when an icon-only button has no name (when the types were bypassed). */
export function checkIconOnlyLabel(component: string, iconOnly: boolean | undefined, label: string | undefined) {
  if (import.meta.env.DEV && iconOnly && !label?.trim()) {
    console.error(`${component}: an icon-only button needs an aria-label (docs/design-system.md, principle 2).`);
  }
}

/** When each control was last pressed (not counting presses the repeat guard ignored). */
const lastPressed = new WeakMap<Element, number>();

/**
 * The repeat guard (roadmap 2.5, Settings → Drawing → Ignore a repeated press): with `repeatGuardMs` above 0, a
 * second press on the same control within that many milliseconds is ignored, so a tremor or a switch that
 * bounces doesn't press twice. A press that is ignored doesn't start the wait again. Off by default.
 * Returns true when this press is to be ignored; otherwise notes it.
 */
export function repeatBlocked(control: Element | null, now: number = Date.now()): boolean {
  const wait = useSettings.getState().repeatGuardMs;
  if (!control || !(wait > 0)) return false;
  const before = lastPressed.get(control);
  if (before !== undefined && now - before < wait) return true;
  lastPressed.set(control, now);
  return false;
}

/**
 * A click handler that does nothing while the button is unavailable (it uses `aria-disabled`, not
 * `disabled`, so it stays focusable and can say why), or when the repeat guard ignores the press, and
 * otherwise calls `onClick` and then `then`, unless `onClick` called `preventDefault()`.
 */
export function guardedClick(
  unavailable: boolean,
  onClick: MouseEventHandler<HTMLButtonElement> | undefined,
  then?: () => void,
): MouseEventHandler<HTMLButtonElement> {
  return (event: MouseEvent<HTMLButtonElement>) => {
    if (unavailable || repeatBlocked(event.currentTarget)) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
    if (!event.defaultPrevented) then?.();
  };
}

/** True when `disabled` or `aria-disabled` asks for the unavailable state. */
export function isUnavailable(disabled: boolean | undefined, ariaDisabled: boolean | "true" | "false" | undefined) {
  return Boolean(disabled) || ariaDisabled === true || ariaDisabled === "true";
}

/**
 * The index `step` places from `from` (wrapping round), skipping indexes `canUse` rejects; `from` itself
 * if none other can be used. With `from` of -1 and a step of 1 it finds the first usable index, and with
 * `from` of `count` and a step of -1 the last.
 */
export function stepIndex(count: number, from: number, step: 1 | -1, canUse: (index: number) => boolean) {
  for (let i = 1; i <= count; i++) {
    const index = (((from + step * i) % count) + count) % count;
    if (canUse(index)) return index;
  }
  return from;
}

/** Sets a ref given as a prop (React 19: a callback or an object) as well as the component's own. */
export function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

/** What Tab can reach, as the browser decides it, near enough without layout (jsdom has none). */
const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "summary",
  "[contenteditable]:not([contenteditable=false])",
  "math-field",
  "[tabindex]",
].join(",");

/** The elements inside `root` that Tab reaches, in order: not tabindex="-1", hidden or inert. */
export function focusableIn(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !(Number(el.getAttribute("tabindex")) < 0) && !el.closest("[hidden],[inert]"),
  );
}

let scrollLocks = 0;
let scrollBefore = "";

/**
 * Stops the page scrolling behind a dialog (`overflow: hidden` on <body>) until the returned function is
 * called. Counted, so a dialog opened over another (or over a drawer) doesn't unlock it when it closes.
 */
export function lockScroll(): () => void {
  if (scrollLocks === 0) {
    scrollBefore = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLocks -= 1;
    if (scrollLocks === 0) document.body.style.overflow = scrollBefore;
  };
}

/** Focuses `el` if it's still on the page; true if it did. */
export function focusIfConnected(el: HTMLElement | null | undefined) {
  if (!el?.isConnected) return false;
  el.focus();
  return true;
}

/**
 * Focuses `target()` on the next frame, once what it names is on the page, but only if focus is nowhere then (it
 * fell to <body> when a menu closed, say). On a busy device that frame can come late, after Tab or a tap has already
 * put focus somewhere on purpose: taking it back from there would send the next key to the wrong thing.
 */
export function focusNextFrameIfLost(target: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => {
    const now = document.activeElement;
    if (!now || now === document.body) target()?.focus();
  });
}
