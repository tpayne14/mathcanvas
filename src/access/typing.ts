import { announce } from "../a11y/announcer";
import { isTypingTarget } from "./scanning";

/**
 * What the typing panel's two buttons do (Step M5): a switch user in a text or math box needs a way out and a
 * keyboard that doesn't need a hand. Both also have a key typed in the box: Escape for Done typing, Alt + K for
 * Keyboard.
 */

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
