import { useEffect } from "react";

/**
 * Puts the math keyboard away whenever no math field has the focus (the owner's report from an iPhone: pressing
 * Interactive while editing a graph opened the other editor and left the keyboard up, with nothing for it to
 * type into). MathLive does this on a field losing focus, but not when the field is removed while it has it,
 * and a button tapped on iOS doesn't take the focus, so the field keeps it until it's gone. While the keyboard
 * is showing, this looks every so often, and puts it away once nothing it could type into has the focus.
 */
export function useKeyboardGuard(): void {
  useEffect(() => {
    const keyboard = window.mathVirtualKeyboard;
    if (!keyboard) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let idle = 0;
    const fieldFocused = () => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return Boolean(document.activeElement?.closest("math-field") ?? active?.closest("math-field"));
    };
    const look = () => {
      if (!keyboard.visible) return;
      idle = fieldFocused() ? 0 : idle + 1;
      // Two looks in a row: the focus is often between two fields for a moment.
      if (idle >= 2) {
        idle = 0;
        keyboard.hide();
      }
    };
    const toggled = () => {
      idle = 0;
      if (keyboard.visible && !timer) timer = setInterval(look, 250);
      else if (!keyboard.visible && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    keyboard.addEventListener("virtual-keyboard-toggle", toggled);
    toggled();
    return () => {
      keyboard.removeEventListener("virtual-keyboard-toggle", toggled);
      if (timer) clearInterval(timer);
    };
  }, []);
}
