import type { MathfieldElement } from "mathlive";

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
    if (tapped && document.activeElement === field) window.mathVirtualKeyboard?.show();
  };
  const onFocusIn = () => {
    if (tapped) window.mathVirtualKeyboard?.show();
  };
  const onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget as Element | null;
    if (next?.closest?.("math-field, .ML__keyboard")) return;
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
