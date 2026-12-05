import { KeyboardOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../base";

/**
 * A way to close the math keyboard (the owner's report, 5 December 2026: on an iPhone the keyboard that opens
 * with a function or a graph's field had no way to close). While it's showing, a button sits at the top
 * right of the board, which the keyboard can't cover. It doesn't finish the edit: it only puts the keyboard
 * away, so the rest of the editor and its Done can be reached. Fields in a dialog have the keyboard's own
 * toggle, and the dialog is above this, so it stays out of their way.
 */
export function HideKeyboard() {
  const [shown, setShown] = useState(false);
  const [at, setAt] = useState({ top: 12, right: 12 });
  useEffect(() => {
    const keyboard = window.mathVirtualKeyboard;
    if (!keyboard) return;
    const update = () => {
      const board = document.getElementById("canvas-region")?.getBoundingClientRect();
      if (board) setAt({ top: board.top + 12, right: Math.max(12, window.innerWidth - board.right + 12) });
      setShown(Boolean(keyboard.visible) && !document.querySelector("dialog[open]"));
    };
    keyboard.addEventListener("virtual-keyboard-toggle", update);
    update();
    return () => keyboard.removeEventListener("virtual-keyboard-toggle", update);
  }, []);
  if (!shown) return null;
  return (
    <div className="fixed z-(--mc-z-toast)" style={{ top: at.top, right: at.right }}>
      <Button
        variant="primary"
        icon={<KeyboardOff size={20} />}
        // Pressing it keeps the focus in the field, so the edit isn't taken as "clicking away".
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => window.mathVirtualKeyboard?.hide()}
      >
        Hide keyboard
      </Button>
    </div>
  );
}
