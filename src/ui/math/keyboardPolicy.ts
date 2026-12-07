import type { MathfieldElement } from "mathlive";

/**
 * Runs a math field's on-screen keyboard ourselves instead of leaving it to MathLive's "auto" policy.
 * In "auto" MathLive re-shows the keyboard 300 ms after any focus change and refocuses the field when
 * the keyboard toggles, which on a phone made the keyboard hide, come back, hide, come back.
 * Here it appears when the field is focused on a touch device, and goes away once no math field is.
 */
export function manageKeyboard(field: MathfieldElement): () => void {
  field.mathVirtualKeyboardPolicy = "manual";
  const touch = () => "ontouchstart" in window || navigator.maxTouchPoints > 0;
  const onFocusIn = () => {
    if (touch()) window.mathVirtualKeyboard?.show();
  };
  const onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget as Element | null;
    if (next?.closest?.("math-field, .ML__keyboard")) return;
    setTimeout(() => {
      if (!document.activeElement?.closest("math-field")) window.mathVirtualKeyboard?.hide();
    }, 50);
  };
  field.addEventListener("focusin", onFocusIn);
  field.addEventListener("focusout", onFocusOut);
  return () => {
    field.removeEventListener("focusin", onFocusIn);
    field.removeEventListener("focusout", onFocusOut);
  };
}
