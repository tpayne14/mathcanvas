import { Check, Plus } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { BLACK, colorName, HUES, STROKE_WIDTHS, WHITE, type NamedColor } from "../../doc/palette";
import { useMediaQuery } from "../../settings/settings";
import { ToggleButton, Tooltip } from "../base";
import { FOCUS_RING, TRANSITION } from "../base/styles";
import { capital, fillFor, same, TEXT_SIZE_CHOICES } from "./styleHelpers";

/**
 * The style controls the tool style bar (above the dock) and the contextual bar (under a selection) share
 * (Compact UI, Steps 4 and 5): color swatches, widths drawn as line samples, a Fill choice and the text
 * size. Each has a spoken name, and the chosen one has a ring and a check mark, so never color alone.
 */

/** A color group's divider. */
export function Divider() {
  return <span aria-hidden="true" className="mx-1 my-1.5 w-px shrink-0 self-stretch bg-line" />;
}

/** A named set of controls ("Color", "Line width"): a group for screen readers, laid out in a row. */
export function ControlGroup({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="group" aria-label={title} className={`flex items-center gap-(--mc-size-gap) ${className}`}>
      {children}
    </div>
  );
}

/** One round swatch: its color, a ring and a check mark when chosen (a white check with a dark edge shows on any color). */
export function Swatch({
  color,
  name,
  chosen,
  dark,
  onPick,
  ...rest
}: {
  /** A color, or null for "No fill" (an empty circle with a line through it). */
  color: string | null;
  name: string;
  chosen: boolean;
  dark: boolean;
  onPick(): void;
} & Omit<React.ComponentProps<"button">, "onClick" | "aria-pressed" | "aria-label">) {
  return (
    <Tooltip label={name}>
      <button
        type="button"
        aria-pressed={chosen}
        aria-label={chosen ? `${capital(name)}, chosen` : capital(name)}
        data-swatch=""
        onClick={onPick}
        className={`relative inline-flex size-(--mc-size-swatch) shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 ${TRANSITION} ${FOCUS_RING}`}
        style={chosen ? { boxShadow: "0 0 0 2px var(--mc-bg), 0 0 0 4px var(--mc-accent)" } : undefined}
        {...rest}
      >
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full border border-solid border-black/15 ${color !== null && dark ? "mc-embed-dark" : ""}`}
          style={
            color === null
              ? {
                  background:
                    "linear-gradient(to top right, var(--mc-bg) calc(50% - 1px), var(--mc-danger) calc(50% - 1px), var(--mc-danger) calc(50% + 1px), var(--mc-bg) calc(50% + 1px))",
                  borderColor: "var(--mc-muted)",
                }
              : { background: color }
          }
        />
        {chosen ? (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="relative size-4 fill-none">
            <path
              d="M6 12.5l4 4L18 8"
              stroke="#000"
              strokeOpacity="0.55"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M6 12.5l4 4L18 8" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </button>
    </Tooltip>
  );
}

/** The quick-pick colors as swatches, then "More colors". */
export function ColorSwatches(props: {
  title?: string;
  picks: readonly NamedColor[];
  value: string | null | undefined;
  dark: boolean;
  onPick(color: string): void;
}) {
  const { title = "Color", picks, value, dark, onPick } = props;
  return (
    <ControlGroup title={title}>
      {picks.map((c) => (
        <Swatch
          key={c.value}
          color={c.value}
          name={c.name}
          chosen={same(value, c.value)}
          dark={dark}
          onPick={() => onPick(c.value)}
        />
      ))}
      <MoreColors title={title} picks={picks} value={value} dark={dark} onPick={onPick} />
    </ControlGroup>
  );
}

/** Thin, Medium and Thick, drawn as line samples; their names show under them with Accessible sizes. */
export function WidthChoices({ value, onPick }: { value: number | null | undefined; onPick(width: number): void }) {
  return (
    <ControlGroup title="Line width">
      {STROKE_WIDTHS.map((w) => {
        const name = capital(w.name);
        const chosen = value === w.value;
        return (
          <Tooltip key={w.value} label={name}>
            <ToggleButton
              variant="quiet"
              pressed={chosen}
              aria-label={name}
              onPressedChange={() => onPick(w.value)}
              className="flex-col gap-1 px-1"
            >
              <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
                <line
                  x1="3"
                  y1="7"
                  x2="19"
                  y2="7"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth={w.value === 1 ? 1.5 : w.value === 2 ? 3 : 5.5}
                />
              </svg>
              <span className="hidden text-(length:--mc-text-sm) names:block">{name}</span>
            </ToggleButton>
          </Tooltip>
        );
      })}
    </ControlGroup>
  );
}

/** Fill, one toggle like the line widths: pressed fills with a pale tint of the line's color, off leaves it empty. */
export function FillChoice({
  fill,
  stroke,
  onPick,
}: {
  fill: string | null | undefined;
  stroke: string | null;
  onPick(fill: string | null): void;
}) {
  const on = Boolean(fill);
  // The selected objects differ (some filled, some not): neither on nor off.
  const mixed = fill === undefined;
  return (
    <ControlGroup title="Fill">
      <Tooltip label={mixed ? "Fill, mixed" : on ? "Fill, on" : "Fill, off"}>
        <ToggleButton
          variant="quiet"
          pressed={on}
          mixed={mixed}
          aria-label="Fill"
          onPressedChange={(pressed) => onPick(pressed ? fillFor(stroke ?? BLACK.value) : null)}
          className="flex-col gap-1 px-1"
        >
          <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
            <rect
              x="3"
              y="2"
              width="16"
              height="10"
              rx="2.5"
              fill={on ? "currentColor" : "none"}
              fillOpacity={on ? 0.28 : 0}
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
          <span className="hidden text-(length:--mc-text-sm) names:block">Fill</span>
        </ToggleButton>
      </Tooltip>
    </ControlGroup>
  );
}

export function TextSizeChoice({ size, onPick }: { size: number | null | undefined; onPick(size: number): void }) {
  const chosen = TEXT_SIZE_CHOICES.find((c) => c.size === size)?.size ?? null;
  return (
    <ControlGroup title="Text size">
      {TEXT_SIZE_CHOICES.map((c) => (
        <Tooltip key={c.size} label={c.name}>
          <ToggleButton
            variant="quiet"
            pressed={chosen === c.size}
            aria-label={`${c.label}, ${c.name.toLowerCase()}`}
            onPressedChange={() => onPick(c.size)}
            className="px-2"
          >
            {c.label}
          </ToggleButton>
        </Tooltip>
      ))}
    </ControlGroup>
  );
}

/**
 * Excalidraw's full palette in a popover: black and white, then twelve hues in five shades. Arrow keys move
 * around it; Escape or a click outside closes it.
 */
export function MoreColors(props: {
  title: string;
  picks: readonly NamedColor[];
  value: string | null | undefined;
  dark: boolean;
  onPick(color: string): void;
}) {
  const { title, picks, value, dark, onPick } = props;
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  // The one swatch Tab reaches (roving focus): the last one focused, else the chosen color.
  const [cursor, setCursor] = useState<string | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Hues as columns where there's room; as rows on a narrow screen.
  const narrow = useMediaQuery("(width < 36rem)");

  const shades = HUES.map((h) => h.shades);
  const body = narrow ? shades : shades[0]!.map((_, s) => shades.map((hue) => hue[s]!));
  const rows: (readonly NamedColor[])[] = [[BLACK, WHITE], ...body];

  const custom = value && !picks.some((c) => same(c.value, value)) ? value : null;
  const current = rows.flat().find((c) => same(c.value, value));
  const tabStop = cursor ?? (current ?? rows[0]![0]!).value;

  // Place the popover above its button (the bars float near the bottom), kept on screen; below if no room above.
  useLayoutEffect(() => {
    if (!open) return;
    const b = button.current?.getBoundingClientRect();
    const p = panel.current;
    if (!b || !p) return;
    const width = p.offsetWidth;
    setAt({
      left: Math.max(8, Math.min(b.left, window.innerWidth - width - 8)),
      bottom: window.innerHeight - b.top + 8,
    });
  }, [open, narrow]);

  useEffect(() => {
    if (!open) return;
    // Start on the chosen color, or black.
    const p = panel.current;
    (
      p?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? p?.querySelector<HTMLElement>('[data-cell="0-0"]')
    )?.focus();
    const close = (refocus: boolean) => {
      setOpen(false);
      if (refocus) button.current?.focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) close(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close(true);
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && !wrapper.current?.contains(next)) close(false);
    };
    const el = wrapper.current;
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    el?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      el?.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  const onGridKey = (e: ReactKeyboardEvent, row: number, col: number) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
    };
    let r = row;
    let c = col;
    if (moves[e.key]) {
      r = Math.max(0, Math.min(rows.length - 1, row + moves[e.key]![0]));
      c = Math.max(0, Math.min(rows[r]!.length - 1, col + moves[e.key]![1]));
    } else if (e.key === "Home") c = 0;
    else if (e.key === "End") c = rows[r]!.length - 1;
    else return;
    e.preventDefault();
    panel.current?.querySelector<HTMLElement>(`[data-cell="${r}-${c}"]`)?.focus();
  };

  const label = `More ${title === "Fill" ? "fill colors" : "colors"}${custom ? `, ${colorName(custom)} chosen` : ""}`;
  return (
    <div ref={wrapper} className="relative">
      <Tooltip label={label}>
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={label}
          data-swatch=""
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex size-(--mc-size-swatch) shrink-0 items-center justify-center rounded-full border border-solid border-muted bg-bg p-0 text-fg ${TRANSITION} ${FOCUS_RING}`}
          style={custom ? { background: custom } : undefined}
        >
          {custom ? <Check size={14} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        </button>
      </Tooltip>
      <div
        ref={panel}
        id={panelId}
        role="group"
        aria-label={title === "Fill" ? "Fill colors" : "Colors"}
        hidden={!open}
        data-testid="more-colors"
        className="fixed z-(--mc-z-bar) rounded-(--mc-radius-lg) border border-line bg-bg p-2 shadow-(--mc-shadow)"
        style={at ? { left: at.left, bottom: at.bottom } : undefined}
      >
        <div
          className="grid gap-(--mc-size-gap)"
          style={{ gridTemplateColumns: `repeat(${rows[1]!.length}, var(--mc-size-target))` }}
        >
          {rows.map((row, r) =>
            row.map((c, col) => (
              <Tooltip label={capital(c.name)}>
                <button
                  key={c.value}
                  type="button"
                  data-cell={`${r}-${col}`}
                  tabIndex={c.value === tabStop ? 0 : -1}
                  onFocus={() => setCursor(c.value)}
                  aria-pressed={same(value, c.value)}
                  aria-label={capital(c.name)}
                  className={`inline-flex min-h-(--mc-size-target) min-w-(--mc-size-target) items-center justify-center rounded-(--mc-radius) border-0 bg-transparent p-0 hover:bg-surface-2 aria-pressed:bg-selected ${FOCUS_RING}`}
                  // Each row starts a new line of the grid (the first row is shorter).
                  style={col === 0 ? { gridColumnStart: 1 } : undefined}
                  onKeyDown={(e) => onGridKey(e, r, col)}
                  onClick={() => {
                    setOpen(false);
                    button.current?.focus();
                    onPick(c.value);
                  }}
                >
                  <span
                    aria-hidden="true"
                    className={`block size-6 rounded-full border border-solid border-muted ${dark ? "mc-embed-dark" : ""}`}
                    style={{ background: c.value }}
                  />
                </button>
              </Tooltip>
            )),
          )}
        </div>
      </div>
    </div>
  );
}
