import { useEffect, useRef } from "react";
import type { GraphParameter } from "../../doc/types";
import { formatNumber } from "../../math/format";

export interface GraphSlidersProps {
  parameters: readonly GraphParameter[];
  onChange(name: string, value: number): void;
}

/**
 * The sliders along the bottom of a graph on the board: one per letter other
 * than x, draggable straight away. They're a pointer shortcut, hidden from
 * screen readers and the tab order like the plot itself: the details panel has
 * the same sliders with exact-value fields.
 */
export function GraphSliders({ parameters, onChange }: GraphSlidersProps) {
  const strip = useRef<HTMLDivElement>(null);

  // Keys pressed on a slider after clicking it belong to the slider, not the
  // board (where arrow keys would move the selected objects instead).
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
      data-testid="graph-sliders"
      className="mc-graph-sliders grid shrink-0 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 border-t border-[#ced4da] bg-white px-3 py-1 text-[#1e1e1e]"
    >
      {parameters.map((p) => (
        <label key={p.name} className="flex min-h-7 items-center gap-2 text-sm">
          <span className="shrink-0 whitespace-nowrap tabular-nums">
            <i className="font-serif text-base">{p.name}</i> = {formatNumber(p.value)}
          </span>
          <input
            type="range"
            tabIndex={-1}
            min={p.min}
            max={p.max}
            step={p.step}
            value={p.value}
            data-parameter={p.name}
            onChange={(e) => onChange(p.name, Number(e.target.value))}
            className="min-w-0 flex-1 accent-[#1971c2]"
          />
        </label>
      ))}
    </div>
  );
}
