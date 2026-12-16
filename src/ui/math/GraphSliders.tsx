import { Tooltip } from "../base";
import { useEffect, useRef, useState } from "react";
import type { GraphParameter } from "../../doc/types";
import { formatNumber, parseTypedNumber } from "../../math/format";

export interface GraphSlidersProps {
  parameters: readonly GraphParameter[];
  /** A slider moved (a drag merges into one undo step). */
  onChange(name: string, value: number): void;
  /** A value typed exactly (one outside the range widens it). */
  onType(name: string, value: number): void;
  /** Keeps its room but can't be seen or used (the editor beside the graph has the same sliders). */
  idle?: boolean;
}

/**
 * The sliders along the bottom of a graph on the board: one per letter other
 * than x, usable straight away. One per row, each with a fixed layout (name,
 * value, track), so a track spans the graph's width less a fixed label: it
 * grows with the graph and never moves as the value shown changes length.
 * Clicking the value types an exact one.
 *
 * They're a pointer shortcut, hidden from screen readers and the tab order like
 * the plot itself: the details panel has the same sliders and exact-value fields.
 */
export function GraphSliders({ parameters, onChange, onType, idle }: GraphSlidersProps) {
  const strip = useRef<HTMLDivElement>(null);

  // Keys pressed in the strip belong to its sliders and fields, not the board
  // (where arrow keys would move the selected objects instead).
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const stop = (e: KeyboardEvent) => e.stopPropagation();
    el.addEventListener("keydown", stop);
    return () => el.removeEventListener("keydown", stop);
  }, []);

  return (
    <div
      ref={strip}
      aria-hidden="true"
      data-testid={idle ? undefined : "graph-sliders"}
      inert={idle}
      className={`${idle ? "invisible " : ""}mc-graph-sliders flex shrink-0 flex-col border-t border-[#ced4da] bg-white px-3 py-1 text-[#1e1e1e]`}
    >
      {parameters.map((p) => (
        <div
          key={p.name}
          className="grid min-h-8 grid-cols-[minmax(2.25em,auto)_4.5em_minmax(0,1fr)] items-center gap-1.5 text-sm"
        >
          <span className="whitespace-nowrap">
            <i className="font-serif text-base">{p.name}</i> =
          </span>
          <ValueField param={p} onType={onType} />
          <input
            type="range"
            tabIndex={-1}
            min={p.min}
            max={p.max}
            step={p.step}
            value={p.value}
            data-parameter={p.name}
            onChange={(e) => onChange(p.name, Number(e.target.value))}
            className="mc-range"
          />
        </div>
      ))}
    </div>
  );
}

/**
 * The value beside a slider, which reads as plain text until it's clicked.
 * Then it's a field: type a number (or a fraction like 1/2) and press Enter or
 * click away; Escape puts the old value back.
 */
function ValueField({ param, onType }: { param: GraphParameter; onType(name: string, value: number): void }) {
  const shown = formatNumber(param.value);
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const justFocused = useRef(false);
  const field = useRef<HTMLInputElement>(null);

  // Enter applies, Escape puts the old value back; either returns to the board so
  // its keys work again. A native listener: the strip keeps key presses from
  // bubbling to the board, and React's own handlers sit above it.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      if (e.key === "Escape") cancelled.current = true;
      const board = el.closest<HTMLElement>(".mc-board");
      el.blur();
      board?.focus();
    };
    el.addEventListener("keydown", onKeyDown);
    return () => el.removeEventListener("keydown", onKeyDown);
  }, []);

  const finish = (text: string) => {
    setDraft(null);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const value = parseTypedNumber(text);
    if (value !== null && value !== param.value) onType(param.name, value);
  };

  return (
    <Tooltip label={"Type an exact value"}>
      <input
        ref={field}
        type="text"
        inputMode="decimal"
        tabIndex={-1}
        spellCheck={false}
        autoComplete="off"
        data-parameter-value={param.name}
        value={draft ?? shown}
        onFocus={(e) => {
          setDraft(shown);
          justFocused.current = true;
          e.currentTarget.select();
        }}
        // Keep the whole value selected after the click that focused it, so typing replaces it.
        onMouseUp={(e) => {
          if (justFocused.current) e.preventDefault();
          justFocused.current = false;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => finish(e.currentTarget.value)}
        className="w-full min-w-0 cursor-text tabular-nums"
      />
    </Tooltip>
  );
}
