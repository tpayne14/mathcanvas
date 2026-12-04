import { Bold, Italic, Palette, Underline } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  BLACK,
  colorName,
  FILL_COLORS,
  HUES,
  STROKE_COLORS,
  STROKE_WIDTHS,
  WHITE,
  type NamedColor,
} from "../doc/palette";
import type { ShownStyle, StyleParts } from "../doc/style";
import type { ObjectStyle } from "../doc/types";
import { useMediaQuery } from "../settings/settings";
import { Button as PlainButton, type ButtonProps } from "./Button";
import { Island } from "./Island";

/** A style control: at least the Button size setting (44 px at Standard), as every control in the bar. */
function Button({ className = "", ...props }: ButtonProps) {
  return <PlainButton {...props} className={`${className} min-h-(--mc-size-target)! min-w-(--mc-size-target)!`} />;
}

export interface StyleBarProps {
  /** e.g. "Pen style" or "Style of Rectangle 1". */
  label: string;
  parts: StyleParts;
  value: ShownStyle;
  /** Show swatches as they look on a dark canvas (Excalidraw inverts its colors). */
  dark: boolean;
  onChange(style: Partial<ObjectStyle>): void;
  /** The colors offered first, in place of the pen's (the Highlighter's). */
  strokePicks?: readonly NamedColor[];
  /**
   * Bold, italics and underline, for text (the owner's request, 30 November 2026): each on, off, or mixed
   * (null) across the text selected. Missing: not shown.
   */
  textStyle?: Record<TextStyleKey, boolean | null>;
  onTextStyle?(key: TextStyleKey, on: boolean): void;
}

export type TextStyleKey = "bold" | "italic" | "underline";

const TEXT_STYLES: { key: TextStyleKey; name: string; shortcut: string; icon: ReactNode }[] = [
  { key: "bold", name: "Bold", shortcut: "Ctrl + B", icon: <Bold size={20} aria-hidden="true" /> },
  { key: "italic", name: "Italic", shortcut: "Ctrl + I", icon: <Italic size={20} aria-hidden="true" /> },
  { key: "underline", name: "Underline", shortcut: "Ctrl + U", icon: <Underline size={20} aria-hidden="true" /> },
];

const STROKE_PICKS = STROKE_COLORS.slice(0, 5);
const FILL_PICKS = FILL_COLORS.slice(0, 4);
const same = (a: string | null | undefined, b: string | null | undefined) => a?.toLowerCase() === b?.toLowerCase();
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

function Swatch({ color, dark }: { color: string | null; dark: boolean }) {
  if (color === null) {
    // "No fill": an empty circle crossed out.
    return (
      <span
        className="block size-5 rounded-full border border-fg"
        style={{
          background:
            "linear-gradient(to top right, transparent calc(50% - 1px), var(--mc-danger) calc(50% - 1px), var(--mc-danger) calc(50% + 1px), transparent calc(50% + 1px))",
        }}
      />
    );
  }
  return (
    <span
      className={`block size-5 rounded-full border border-muted ${dark ? "mc-embed-dark" : ""}`}
      style={{ background: color }}
    />
  );
}

/**
 * The style toolbar under the tools, like Excalidraw's properties: color,
 * fill and line width for the tool in hand or the selected objects. Every
 * swatch has a spoken name, and the chosen one is marked by more than color
 * (a pressed button's border and outline).
 */
export function StyleBar({
  label,
  parts,
  value,
  dark,
  onChange,
  strokePicks = STROKE_PICKS,
  textStyle,
  onTextStyle,
}: StyleBarProps) {
  return (
    <Island
      role="group"
      aria-label={label}
      data-testid="style-bar"
      className="max-w-full flex-wrap justify-center gap-2"
    >
      {parts.stroke ? (
        <ColorGroup
          title="Color"
          picks={strokePicks}
          value={value.stroke}
          dark={dark}
          onPick={(stroke) => onChange({ stroke: stroke! })}
        />
      ) : null}
      {parts.fill ? (
        <>
          <Divider />
          <ColorGroup
            title="Fill"
            picks={FILL_PICKS}
            noFill
            value={value.fill}
            dark={dark}
            onPick={(fill) => onChange({ fill })}
          />
        </>
      ) : null}
      {parts.width ? (
        <>
          <Divider />
          <Group title="Line width">
            {STROKE_WIDTHS.map((w) => (
              <Button
                key={w.value}
                variant="tool"
                iconOnly
                aria-pressed={value.strokeWidth === w.value}
                title={capital(w.name)}
                className="px-0!"
                icon={
                  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                    <line
                      x1="3"
                      y1="10"
                      x2="17"
                      y2="10"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth={w.value === 1 ? 1.5 : w.value === 2 ? 3 : 5.5}
                    />
                  </svg>
                }
                onClick={() => onChange({ strokeWidth: w.value })}
              >
                {capital(w.name)}
              </Button>
            ))}
          </Group>
        </>
      ) : null}
      {textStyle && onTextStyle ? (
        <>
          <Divider />
          <Group title="Text">
            {TEXT_STYLES.map((t) => (
              <Button
                key={t.key}
                variant="tool"
                iconOnly
                aria-pressed={textStyle[t.key] === null ? "mixed" : textStyle[t.key]!}
                aria-keyshortcuts={`Control+${t.shortcut.slice(-1)}`}
                title={`${t.name} (${t.shortcut})`}
                className="px-0!"
                icon={t.icon}
                onClick={() => onTextStyle(t.key, textStyle[t.key] !== true)}
              >
                {t.name}
              </Button>
            ))}
          </Group>
        </>
      ) : null}
    </Island>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-8 w-px self-center bg-border" />;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex items-center gap-2">
      <span id={id} className="px-1 text-xs text-muted">
        {title}
      </span>
      {children}
    </div>
  );
}

function ColorGroup(props: {
  title: string;
  picks: readonly NamedColor[];
  /** Offer "No fill" first. */
  noFill?: boolean;
  value: string | null | undefined;
  dark: boolean;
  onPick(color: string | null): void;
}) {
  const { title, picks, noFill, value, dark, onPick } = props;
  return (
    <Group title={title}>
      {noFill ? (
        <Button
          variant="tool"
          iconOnly
          aria-pressed={value === null}
          title="No fill"
          className="px-0!"
          icon={<Swatch color={null} dark={dark} />}
          onClick={() => onPick(null)}
        >
          No fill
        </Button>
      ) : null}
      {picks.map((c) => (
        <Button
          key={c.value}
          variant="tool"
          iconOnly
          aria-pressed={same(value, c.value)}
          title={capital(c.name)}
          className="px-0!"
          icon={<Swatch color={c.value} dark={dark} />}
          onClick={() => onPick(c.value)}
        >
          {capital(c.name)}
        </Button>
      ))}
      <MoreColors title={title} picks={picks} value={value} dark={dark} onPick={onPick} />
    </Group>
  );
}

/**
 * Excalidraw's full palette in a popover: black and white, then twelve hues in
 * five shades. Arrow keys move around it; Escape or a click outside closes it.
 */
function MoreColors(props: {
  title: string;
  picks: readonly NamedColor[];
  value: string | null | undefined;
  dark: boolean;
  onPick(color: string): void;
}) {
  const { title, picks, value, dark, onPick } = props;
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // The one swatch Tab reaches (roving focus): the last one focused, else the chosen color.
  const [cursor, setCursor] = useState<string | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Hues as columns where there's room; as rows on a narrow screen.
  const narrow = useMediaQuery("(width < 36rem)");

  // Rows of the grid, in reading order. The first row is black and white.
  const shades = HUES.map((h) => h.shades);
  const body = narrow ? shades : shades[0]!.map((_, s) => shades.map((hue) => hue[s]!));
  const rows: (readonly NamedColor[])[] = [[BLACK, WHITE], ...body];

  const custom = value && !picks.some((c) => same(c.value, value)) ? value : null;
  const current = rows.flat().find((c) => same(c.value, value));
  const tabStop = cursor ?? (current ?? rows[0]![0]!).value;

  // Place the popover under its button, kept on screen.
  useLayoutEffect(() => {
    if (!open) return;
    const b = button.current?.getBoundingClientRect();
    const p = panel.current;
    if (!b || !p) return;
    const width = p.offsetWidth;
    setAt({ left: Math.max(8, Math.min(b.left, window.innerWidth - width - 8)), top: b.bottom + 6 });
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

  return (
    <div ref={wrapper} className="relative">
      <Button
        ref={button}
        variant="tool"
        iconOnly
        aria-expanded={open}
        aria-controls={panelId}
        aria-pressed={custom ? true : undefined}
        title={custom ? `More colors (${colorName(custom)} chosen)` : "More colors"}
        className="px-0!"
        icon={custom ? <Swatch color={custom} dark={dark} /> : <Palette size={20} />}
        onClick={() => setOpen((o) => !o)}
      >
        More {title === "Fill" ? "fill colors" : "colors"}
        {custom ? `, ${colorName(custom)} chosen` : ""}
      </Button>
      <div
        ref={panel}
        id={panelId}
        role="group"
        aria-label={title === "Fill" ? "Fill colors" : "Colors"}
        hidden={!open}
        data-testid="more-colors"
        className="fixed z-20 rounded-lg border-2 border-border bg-bg p-2 shadow-lg"
        style={at ? { left: at.left, top: at.top } : undefined}
      >
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${rows[1]!.length}, var(--mc-size-target))` }}
        >
          {rows.map((row, r) =>
            row.map((c, col) => (
              <Button
                key={c.value}
                variant="tool"
                iconOnly
                data-cell={`${r}-${col}`}
                tabIndex={c.value === tabStop ? 0 : -1}
                onFocus={() => setCursor(c.value)}
                aria-pressed={same(value, c.value)}
                title={capital(c.name)}
                className="px-0!"
                // Each row starts a new line of the grid (the first row is shorter).
                style={col === 0 ? { gridColumnStart: 1 } : undefined}
                icon={<Swatch color={c.value} dark={dark} />}
                onKeyDown={(e) => onGridKey(e, r, col)}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  onPick(c.value);
                }}
              >
                {capital(c.name)}
              </Button>
            )),
          )}
        </div>
      </div>
    </div>
  );
}
