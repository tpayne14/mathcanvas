import type { MathfieldElement } from "mathlive";
import { Keyboard, Minus, MoreHorizontal, Trash } from "lucide-react";
import { useCallback, useEffect, useId, useRef, type MouseEventHandler } from "react";
import { FUNCTION_COLORS } from "../../doc/factories";
import { plainLetters } from "../../math/mathlive-setup";
import { Button, Menu, type MenuItem } from "../base";
import { focusField } from "../focusField";
import { ColorMenu, Swatch } from "../shell/ColorMenu";
import { bigKeyboardChosen, manageKeyboard, showMathKeyboard } from "./keyboardPolicy";
import { onVirtualReturn } from "./virtualReturn";
import { sayWhereAmI } from "./whereAmI";

export interface FunctionRowProps {
  /** Its place in the list, from 0: named "Function 1" and so on. */
  index: number;
  latex: string;
  color: string;
  dash?: boolean;
  /** The empty row at the end of the list: its field says "Type a function" and it has no delete. */
  isNew?: boolean;
  /** A short description ("Line, slope 2, crosses the y-axis at 1"), or what is wrong with it, under the field. */
  summary?: string;
  /** The summary says what's wrong. */
  error?: boolean;
  /** Shown in the field while it's empty. */
  placeholder?: string;
  /** Focus the field now (once): the parent says `onFocused` was done. */
  focusNow?: boolean;
  onFocused?(): void;
  /** Every key typed (for a live plot). */
  onInput?(latex: string): void;
  /** Enter or leaving the field: one undo step per edit. */
  onCommit?(latex: string): void;
  /** Enter, when the list finishes with it (the floating panel). */
  onEnter?(): void;
  /** The field itself, so the parent can read what it holds before a redraw. */
  register?(el: MathfieldElement | null): void;
  /** Without it the swatch is only shown, not a button (a row that isn't in the document yet). */
  onColor?(color: string): void;
  onDash?(dash: boolean): void;
  /** Without it the row has no trash button (the only function, or the empty row). */
  onDelete?(): void;
  /** Pressing a button keeps focus where it is until the click lands (the floating panel's fields). */
  keepFocus?: boolean;
}

const hold: MouseEventHandler = (e) => e.preventDefault();

/**
 * One function of a graph, the same in the floating Functions panel and in Details (docs/design-system.md, section
 * 9): a swatch button (the color, opening a menu of colors), the math field with its keyboard button, a ··· menu
 * (solid or dashed, read it out) and a quiet trash button, with the short description under the field.
 */
export function FunctionRow(props: FunctionRowProps) {
  const { index, latex, color, dash = false, isNew = false, summary, error = false, keepFocus = false } = props;
  const field = useRef<MathfieldElement | null>(null);
  const summaryId = useId();
  const handlers = useRef(props);
  useEffect(() => {
    handlers.current = props;
  });
  const n = index + 1;
  const press = keepFocus ? { onMouseDown: hold } : {};

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.value = handlers.current.latex;
    handlers.current.register?.(el);
    plainLetters(el);
    const stopKeyboard = manageKeyboard(el);
    const onInput = () => handlers.current.onInput?.(el.value);
    const onChange = () => handlers.current.onCommit?.(el.value);
    // A modal dialog makes the rest of the page inert, so the math keyboard lives inside it when the field does.
    const onFocusIn = () => {
      const keyboard = window.mathVirtualKeyboard;
      if (keyboard) keyboard.container = el.closest("dialog") ?? document.body;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || !handlers.current.onEnter) return;
      e.preventDefault();
      e.stopPropagation();
      // A frame later, once the math field has taken in every key typed before Enter.
      requestAnimationFrame(() => handlers.current.onEnter?.());
    };
    el.addEventListener("input", onInput);
    el.addEventListener("change", onChange);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("keydown", onKeyDown, true);
    const stopReturn = onVirtualReturn(el, () => handlers.current.onEnter?.());
    return () => {
      stopReturn();
      stopKeyboard();
      el.removeEventListener("input", onInput);
      el.removeEventListener("change", onChange);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("keydown", onKeyDown, true);
      handlers.current.register?.(null);
    };
  }, []);

  // The field shows the document's value unless it's being typed in.
  useEffect(() => {
    const el = field.current;
    if (el && el.value !== latex && document.activeElement !== el) el.value = latex;
  }, [latex]);

  useEffect(() => {
    if (field.current) field.current.placeholder = props.placeholder ?? "";
  }, [props.placeholder]);

  useEffect(() => {
    const el = field.current;
    if (!props.focusNow || !el) return;
    // Keeps asking until it has focus (not cancelled here: it stops itself, or when the row goes).
    focusField(el, () => !el.isConnected);
    handlers.current.onFocused?.();
  }, [props.focusNow]);

  const readOut = useCallback(() => {
    const el = field.current;
    if (!el) return;
    el.focus();
    sayWhereAmI(el);
  }, []);
  const { onDash } = props;
  const options: MenuItem[] = [
    ...(onDash
      ? [
          {
            label: "Solid line",
            icon: <Minus size={20} />,
            check: { on: !dash, kind: "radio" as const },
            onSelect: () => onDash(false),
            data: { "data-dash": "solid" },
          },
          {
            label: "Dashed line",
            icon: <DashedLine />,
            check: { on: dash, kind: "radio" as const },
            onSelect: () => onDash(true),
            data: { "data-dash": "dashed" },
          },
        ]
      : []),
    { label: "Read the formula out", groupStart: Boolean(onDash), onSelect: readOut },
  ];

  return (
    <div className="flex flex-col gap-1" data-function-row="">
      <div className="flex items-center gap-2">
        {props.onColor ? (
          <ColorMenu
            label={`Color of function ${n}`}
            colors={FUNCTION_COLORS}
            color={color}
            onPick={props.onColor}
            {...press}
          />
        ) : (
          <span className="grid size-(--mc-size-target) shrink-0 place-items-center">
            <Swatch color={color} />
          </span>
        )}
        <math-field
          ref={field}
          aria-label={isNew ? "New function" : `Function ${n}`}
          aria-describedby={summary ? summaryId : undefined}
          data-testid="graph-function"
          data-new={isNew ? "" : undefined}
          className="mc-inline-math min-h-(--mc-size-target) min-w-0 flex-1 rounded-(--mc-radius) border border-border bg-bg px-2 text-[1.0625rem] text-fg focus-within:border-accent focus-within:outline-2 focus-within:outline-accent"
        />
        <Button
          variant="quiet"
          iconOnly
          icon={<Keyboard size={20} />}
          aria-label={`Math keyboard for function ${n}`}
          tooltip="Show the math keyboard"
          {...press}
          onClick={() => {
            const el = field.current;
            const keyboard = window.mathVirtualKeyboard;
            if (keyboard && el) keyboard.container = el.closest("dialog") ?? document.body;
            el?.focus();
            showMathKeyboard(bigKeyboardChosen());
          }}
        />
        <Menu
          variant="quiet"
          iconOnly
          icon={<MoreHorizontal size={20} />}
          aria-label={`Options for function ${n}`}
          items={options}
          align="end"
          {...press}
        />
        {props.onDelete ? (
          <Button
            variant="quiet"
            iconOnly
            icon={<Trash size={20} />}
            aria-label={`Delete function ${n}`}
            {...press}
            onClick={props.onDelete}
          />
        ) : null}
      </div>
      {summary ? (
        <p
          id={summaryId}
          className={`ps-[calc(var(--mc-size-target)+0.5rem)] text-(length:--mc-text-sm) ${error ? "text-danger" : "text-muted"}`}
        >
          {summary}
        </p>
      ) : null}
    </div>
  );
}

/** Three dashes: the dashed line style's icon. */
function DashedLine() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M1 10h4M8 10h4M15 10h4" strokeLinecap="round" />
    </svg>
  );
}
