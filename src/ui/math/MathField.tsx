import type { MathfieldElement } from "mathlive";
import { Keyboard, Volume2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { plainLetters } from "../../math/mathlive-setup";
import { Button } from "../base";
import { FIELD_LOOK, FIELD_SIZE } from "../fields";
import { bigKeyboardChosen, showMathKeyboard } from "./keyboardPolicy";
import { sayWhereAmI } from "./whereAmI";

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "math-field": DetailedHTMLProps<HTMLAttributes<MathfieldElement>, MathfieldElement>;
    }
  }
}

export interface MathFieldProps {
  label: string;
  value: string;
  /** Every keystroke (for live previews). */
  onInput?(latex: string): void;
  /** When the student presses Enter or leaves the field: one undo step per edit. */
  onCommit?(latex: string): void;
  hint?: string;
  fieldRef?: (el: MathfieldElement | null) => void;
}

/**
 * A MathLive math field: type "x^2" or "sqrt", use the on-screen math keyboard,
 * and MathLive reads it aloud to screen readers. Wrapped with a visible label and
 * a large button that opens the math keyboard (for students who can't type well).
 */
export function MathField({ label, value, onInput, onCommit, hint, fieldRef }: MathFieldProps) {
  const ref = useRef<MathfieldElement | null>(null);
  const labelId = useId();
  const hintId = useId();
  const handlers = useRef({ onInput, onCommit });
  useEffect(() => {
    handlers.current = { onInput, onCommit };
  });

  // Keep the field showing the document's value unless the student is typing in it.
  useEffect(() => {
    const field = ref.current;
    if (field && field.value !== value && document.activeElement !== field) field.value = value;
  }, [value]);

  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.value = value;
    plainLetters(field);
    field.mathVirtualKeyboardPolicy = bigKeyboardChosen() ? "manual" : "auto";
    const onIn = () => handlers.current.onInput?.(field.value);
    const onChange = () => handlers.current.onCommit?.(field.value);
    // A modal dialog makes the rest of the page inert, so the math keyboard has
    // to live inside the dialog when the field does.
    const onFocus = () => {
      const keyboard = window.mathVirtualKeyboard;
      if (keyboard) keyboard.container = field.closest("dialog") ?? document.body;
    };
    field.addEventListener("input", onIn);
    field.addEventListener("change", onChange);
    field.addEventListener("focusin", onFocus);
    return () => {
      field.removeEventListener("input", onIn);
      field.removeEventListener("change", onChange);
      field.removeEventListener("focusin", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set up once; value syncs in the effect above
  }, []);

  const showKeyboard = () => {
    const field = ref.current;
    const keyboard = window.mathVirtualKeyboard;
    if (keyboard && field) keyboard.container = field.closest("dialog") ?? document.body;
    field?.focus();
    showMathKeyboard(bigKeyboardChosen());
  };

  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="font-semibold">
        {label}
      </span>
      <div className="flex items-stretch gap-2">
        <math-field
          ref={(el) => {
            ref.current = el;
            fieldRef?.(el);
          }}
          aria-labelledby={labelId}
          aria-describedby={hint ? hintId : undefined}
          // min-w-0: long math scrolls inside the field instead of widening the panel it's in.
          className={`mc-math-field ${FIELD_SIZE} min-w-0 flex-1 ${FIELD_LOOK}`}
        />
        <Button
          icon={<Keyboard size={20} />}
          iconOnly
          aria-label={`Math keyboard for ${label}`}
          tooltip="Show the math keyboard"
          onClick={showKeyboard}
        />
        <Button
          icon={<Volume2 size={20} />}
          iconOnly
          // A speaker, as the top bar's Read aloud has (the owner, 17 December 2026, T2): it reads the formula out.
          aria-label={`Read out where the cursor is in ${label}`}
          tooltip="Read the formula out, and say where the cursor is (Alt + W)"
          onClick={() => {
            const field = ref.current;
            if (!field) return;
            field.focus();
            sayWhereAmI(field);
          }}
        />
      </div>
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
