import { useEffect, useState } from "react";
import { useBigKeyboard } from "./bigKeyboard";

/**
 * How many pixels of the screen's bottom the math keyboard covers now (0 while it's away): MathLive's, or the big-key
 * one (Step M6), whichever is up. The editors that open over the board use it to keep what's being typed above it: on a
 * phone the keyboard is half the screen.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  const big = useBigKeyboard((s) => s.height);
  useEffect(() => {
    const keyboard = window.mathVirtualKeyboard;
    if (!keyboard) return;
    const update = () => setInset(keyboard.visible ? Math.round(keyboard.boundingRect.height) : 0);
    keyboard.addEventListener("geometrychange", update);
    keyboard.addEventListener("virtual-keyboard-toggle", update);
    update();
    return () => {
      keyboard.removeEventListener("geometrychange", update);
      keyboard.removeEventListener("virtual-keyboard-toggle", update);
    };
  }, []);
  return Math.max(inset, big);
}
