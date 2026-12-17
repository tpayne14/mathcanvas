import type { MathfieldElement } from "mathlive";
import { MOTOR_PROFILE_IDS } from "../../settings/profiles";
import { useSettings, type SettingsValues } from "../../settings/settings";
import { hideBigKeyboard, showBigKeyboard, toggleBigKeyboard, useBigKeyboard } from "./bigKeyboard";

/**
 * Whether the big-key keyboard is available: when a motor need is on (switch scanning, dwell, or a motor profile: the Switch and
 * Eye gaze profiles), or it was turned on by hand in Settings ("Big keys"). Everyone else uses the math
 * box's own virtual keyboard. "Standard" in Settings keeps it away even with scanning or dwell on.
 */
export function bigKeyboardAvailable(
  s: Pick<SettingsValues, "mathKeyboard" | "scanning" | "dwell" | "activeProfile">,
): boolean {
  if (s.mathKeyboard === "big") return true;
  if (s.mathKeyboard === "standard") return false;
  return s.scanning !== "off" || s.dwell || MOTOR_PROFILE_IDS.includes(s.activeProfile);
}

/** Whether the keyboard in use is the big-key one (see `bigKeyboardAvailable`). */
export const bigKeyboardChosen = () => bigKeyboardAvailable(useSettings.getState());

/**
 * Brings up the math keyboard that is chosen: ours (big keys) or MathLive's. Ours also types into text boxes. With
 * `toggle`, a second press puts it away again.
 */
export function showMathKeyboard(toggle = false): void {
  if (bigKeyboardChosen()) {
    window.mathVirtualKeyboard?.hide();
    if (toggle) toggleBigKeyboard();
    else showBigKeyboard();
    return;
  }
  const keyboard = window.mathVirtualKeyboard;
  if (toggle && keyboard?.visible) keyboard.hide();
  else keyboard?.show();
}

/** Whether the keyboard that is chosen is showing now. */
export const mathKeyboardShowing = () =>
  bigKeyboardChosen() ? useBigKeyboard.getState().open : Boolean(window.mathVirtualKeyboard?.visible);

/** Puts both keyboards away. */
export function hideMathKeyboard(): void {
  hideBigKeyboard();
  window.mathVirtualKeyboard?.hide();
}

/**
 * Runs a math field's on-screen keyboard ourselves instead of leaving it to MathLive's "auto" policy.
 * In "auto" MathLive re-shows the keyboard 300 ms after any focus change and refocuses the field when
 * the keyboard toggles, which on a phone made the keyboard hide, come back, hide, come back.
 * Here it appears only when the student taps the field on a phone or tablet (a coarse pointer): never on
 * a desktop, and never because a panel opened and focused the field by itself. On a desktop it comes up only
 * from the keyboard icon, which calls `show()` itself. It goes away once no math field is focused.
 */
export function manageKeyboard(field: MathfieldElement): () => void {
  field.mathVirtualKeyboardPolicy = "manual";
  const coarse = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;
  let tapped = false;
  const onPointerDown = (e: PointerEvent) => {
    tapped = e.pointerType !== "mouse" && coarse();
    // Already focused (so no focusin follows): a tap brings it up.
    if (tapped && document.activeElement === field) showMathKeyboard();
  };
  const onFocusIn = () => {
    if (tapped) showMathKeyboard();
  };
  const onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget as Element | null;
    if (next?.closest?.("math-field, .ML__keyboard, [data-big-keyboard]")) return;
    tapped = false;
    setTimeout(() => {
      if (!document.activeElement?.closest("math-field")) window.mathVirtualKeyboard?.hide();
    }, 50);
  };
  field.addEventListener("pointerdown", onPointerDown);
  field.addEventListener("focusin", onFocusIn);
  field.addEventListener("focusout", onFocusOut);
  return () => {
    field.removeEventListener("pointerdown", onPointerDown);
    field.removeEventListener("focusin", onFocusIn);
    field.removeEventListener("focusout", onFocusOut);
  };
}
