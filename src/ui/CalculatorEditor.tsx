import type { MathfieldElement } from "mathlive";
import { useEffect, useRef, useState } from "react";
import { calculatorSize, previewOf, stepHistory } from "../doc/calculator";
import { calculatorTextToLatex, latexToCalculatorText } from "../doc/calculatorLatex";
import type { Calculator } from "../doc/types";
import { CALCULATOR_MAX_INPUT } from "../math/calculate";
import { plainLetters } from "../math/mathlive-setup";
import { focusField } from "./focusField";
import { bigKeyboardChosen } from "./math/keyboardPolicy";
import { onVirtualReturn } from "./math/virtualReturn";

/** A press this soon after the field opens is the second click of a double-click, not clicking away. */
const DOUBLE_CLICK_MS = 500;

/**
 * Typing into the calculator on the board (the owner's item 52): a math field laid over the calculator's input line,
 * like the field an equation is edited in, with the answer shown under it as it is typed. Enter works the sum out
 * and the field stays open for the next one; Escape, or clicking away, keeps what was typed and closes. The
 * calculator's line is saved as plain text (`calculatorLatex.ts`), the same text its keys and voice write.
 */
export function CalculatorEditor(props: {
  calc: Calculator;
  /** Where the calculator's top-left corner is on screen, and the canvas zoom. */
  at: { x: number; y: number };
  zoom: number;
  /** Enter: works the text out. `ok` false leaves the text in the field, with `message` said. */
  onCalculate(text: string): { ok: boolean; message: string };
  /** Done typing: the text is kept. `byKeyboard`: focus should go back to the board. */
  onDone(text: string, byKeyboard: boolean): void;
}) {
  const { calc, at, zoom } = props;
  const field = useRef<MathfieldElement | null>(null);
  const finished = useRef(false);
  const finishRef = useRef<(byKeyboard: boolean) => void>(() => {});
  const [openedAt] = useState(() => performance.now());
  const [preview, setPreview] = useState(() => previewOf(calc, calc.input));
  const [problem, setProblem] = useState("");
  const handlers = useRef(props);
  useEffect(() => {
    handlers.current = props;
  });

  const u = calc.unit;
  const { width } = calculatorSize(u);
  const left = at.x;
  const top = at.y + u * 4.15 * zoom;

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.value = calculatorTextToLatex(calc.input);
    plainLetters(el);
    el.mathVirtualKeyboardPolicy = bigKeyboardChosen() ? "manual" : "auto";
    const text = () => latexToCalculatorText(el.value).slice(0, CALCULATOR_MAX_INPUT);
    let lastText = text();
    // The sum that could not be worked out: its problem stays until the text changes from it.
    let failedText: string | null = null;
    const finish = (byKeyboard: boolean) => {
      if (finished.current) return;
      finished.current = true;
      handlers.current.onDone(text(), byKeyboard);
    };
    let shown: number | null = null;
    const calculateNow = () => {
      shown = null;
      const typed = text();
      const r = handlers.current.onCalculate(typed);
      failedText = r.ok ? null : typed;
      setProblem(r.ok ? "" : r.message);
      if (r.ok) {
        el.value = "";
        lastText = "";
        setPreview("");
      }
      return r.ok;
    };
    const onInput = () => {
      // MathLive also sends an input event for keys that change nothing (Enter): the problem stays then.
      const now = text();
      if (now === lastText || now === failedText) return;
      // Typing over an earlier sum makes it the one being typed.
      shown = null;
      lastText = now;
      setProblem("");
      setPreview(previewOf(handlers.current.calc, now));
    };
    // Up and down go through earlier sums (T45): the one showing (null: the field being typed in) and what was
    // typed there before going back, which down brings back.
    let draft = "";
    const show = (latex: string) => {
      el.value = latex;
      lastText = text();
      failedText = null;
      setProblem("");
      setPreview(previewOf(handlers.current.calc, lastText));
      el.executeCommand("moveToMathfieldEnd");
    };
    const stepThrough = (direction: "up" | "down") => {
      const lines = handlers.current.calc.lines;
      const next = stepHistory(lines.length, shown, direction);
      if (next === shown) return;
      if (shown === null) draft = el.value;
      shown = next;
      show(next === null ? draft : calculatorTextToLatex(lines[next]!.expr));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        // Inside a fraction or a power the arrows still move between its parts: only when the caret could not
        // move, and the field did not change, is it the history's turn.
        const position = el.position;
        const value = el.value;
        const direction = e.key === "ArrowUp" ? "up" : "down";
        requestAnimationFrame(() => {
          if (el.position === position && el.value === value) stepThrough(direction);
        });
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        // A frame later, once the field has taken in every key typed before this one.
        requestAnimationFrame(calculateNow);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        requestAnimationFrame(() => finish(true));
      }
    };
    const onFocusOut = () => {
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if (now !== el && !now?.closest("[data-big-keyboard], .ML__keyboard")) finish(false);
      });
    };
    const stopReturn = onVirtualReturn(el, () => {
      calculateNow();
      finish(true);
    });
    el.addEventListener("input", onInput);
    el.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("focusout", onFocusOut);
    finishRef.current = finish;
    const stopFocusing = focusField(el, () => finished.current);
    return () => {
      stopFocusing();
      stopReturn();
      el.removeEventListener("input", onInput);
      el.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("focusout", onFocusOut);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one editor per edit
  }, []);

  return (
    <>
      {/* Covers the board while typing: pressing it is clicking away, except the second press of a double-click. */}
      <div
        aria-hidden="true"
        data-testid="inline-math-shield"
        className="absolute inset-0 z-[5] touch-none"
        onPointerDown={(e) => {
          e.preventDefault();
          const doubleClick =
            performance.now() - openedAt < DOUBLE_CLICK_MS && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 16;
          if (!doubleClick) finishRef.current(true);
        }}
        onMouseDown={(e) => e.preventDefault()}
      />
      <div className="fixed z-[7] flex flex-col items-end gap-1" style={{ left, top, width: width * zoom }}>
        <math-field
          ref={field}
          aria-label="Sum to work out. Enter to calculate, Escape to finish."
          data-testid="calculator-math"
          className="w-full rounded-(--mc-radius) border-0 bg-bg px-2 py-0.5 text-fg shadow-[0_0_0_2px_var(--mc-accent),var(--mc-shadow)]"
          style={{ fontSize: Math.max(16, u * 0.62 * zoom) }}
        />
        <p
          role="status"
          data-testid="calculator-preview"
          className="m-0 min-h-7 rounded-(--mc-radius) bg-bg px-2 py-0.5 text-base font-bold text-fg shadow-(--mc-shadow)"
          hidden={!preview && !problem}
        >
          {problem || preview}
        </p>
      </div>
    </>
  );
}
