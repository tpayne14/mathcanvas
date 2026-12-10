import { announce } from "../a11y/announcer";
import { isTypingTarget } from "./scanning";

/**
 * What the typing panel's two buttons do (Step M5): a switch user in a text or math box needs a way out and a
 * keyboard that doesn't need a hand. Both also have a key typed in the box: Escape for Done typing, Alt + K for
 * Keyboard.
 */

/** What a key press is to switch scanning: it moves the ring on, chooses, opens the on-screen keyboard, or is not scanning's. */
export type SwitchKey = "next" | "select" | "keyboard" | null;

export interface SwitchKeyContext {
  /** Whether the key is going into a text or math box. */
  inField: boolean;
  /** Whether the ring is on (a press outside a box starts it; in a box, Alt + a key only reaches the panel once it is). */
  active: boolean;
  scanning: "off" | "one" | "two";
  /** "scan": in a box the plain switch keys keep scanning; "type": they type, and Alt + the key reaches the panel. */
  typingKeys: "scan" | "type";
  scanKeyNext: string;
  scanKeySelect: string;
}

/**
 * What a key press does for scanning (Step M5, and "While typing, switch keys" in Step M6). Outside a box, the two
 * keys are the switches. In a box with "keep scanning" they still are (a real switch sends one key and cannot hold
 * Alt), and Alt + K opens the keyboard; with "type", the plain keys type and only Alt + the switch key, or Alt + K,
 * reach the typing panel (and only while scanning is running).
 */
export function switchKey(
  e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey">,
  c: SwitchKeyContext,
): SwitchKey {
  if (e.ctrlKey || e.metaKey) return null;
  const is = (key: string) => e.key === key || (key === " " && e.code === "Space");
  const keys = (): SwitchKey => {
    if (is(c.scanKeySelect)) return "select";
    return c.scanning === "two" && is(c.scanKeyNext) ? "next" : null;
  };
  if (c.inField && c.typingKeys === "type") {
    if (!c.active || !e.altKey) return null;
    return e.code === "KeyK" ? "keyboard" : keys();
  }
  if (e.altKey) return c.inField && c.active && e.code === "KeyK" ? "keyboard" : null;
  return keys();
}

/** Ends the typing: what Escape does in the box, then the focus is taken off it and put back on the board. */
export function doneTyping(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !isTypingTarget(field)) return;
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  setTimeout(() => {
    const now = document.activeElement;
    if (now instanceof HTMLElement && isTypingTarget(now)) now.blur();
    if (!document.activeElement || document.activeElement === document.body)
      document.querySelector<HTMLElement>(".mc-board")?.focus({ preventScroll: true });
  }, 30);
}

/** Opens MathLive's on-screen keyboard for the math box being typed in (the big-key one comes with Step M6). */
export function showKeyboard(): void {
  const field = document.activeElement;
  if (field instanceof Element && field.closest("math-field") && window.mathVirtualKeyboard) {
    window.mathVirtualKeyboard.show();
    announce("On-screen keyboard shown", "polite");
  } else {
    announce("The on-screen keyboard types into math boxes. Use the device's keyboard for this text.", "polite");
  }
}
