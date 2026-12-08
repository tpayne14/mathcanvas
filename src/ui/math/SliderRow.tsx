import { useState } from "react";
import type { GraphParameter } from "../../doc/types";
import { formatNumber, parseTypedNumber } from "../../math/format";

/** One slider: the letter, the track and a typed value (a value past the end widens the track). */
export function SliderRow({
  param,
  onChange,
  onType,
}: {
  param: GraphParameter;
  onChange(value: number): void;
  onType(value: number): void;
}) {
  const shown = formatNumber(param.value);
  const [draft, setDraft] = useState<string | null>(null);
  const finish = (text: string) => {
    setDraft(null);
    const value = parseTypedNumber(text);
    if (value !== null && value !== param.value) onType(value);
  };
  return (
    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_3.25rem] items-center gap-2">
      <span className="font-bold">{param.name}</span>
      <input
        type="range"
        aria-label={`${param.name}`}
        min={param.min}
        max={param.max}
        step={param.step}
        value={param.value}
        data-parameter={param.name}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full min-w-0 accent-accent"
      />
      <input
        type="text"
        inputMode="decimal"
        spellCheck={false}
        autoComplete="off"
        aria-label={`${param.name} value`}
        data-parameter-value={param.name}
        value={draft ?? shown}
        onFocus={(e) => {
          setDraft(shown);
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => finish(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            finish(e.currentTarget.value);
          }
        }}
        className="min-h-(--mc-size-target) w-full min-w-0 rounded-(--mc-radius-sm) border border-border bg-bg px-1 text-center text-fg tabular-nums"
      />
    </div>
  );
}
