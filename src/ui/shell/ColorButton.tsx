import { Palette } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CloseFlyout, useCloseColorFlyout } from "./colorFlyout";
import { NOTE_COLOR_INFO } from "../../doc/palette";
import type { NoteColor } from "../../doc/types";
import { useSettings } from "../../settings/settings";
import { Button } from "../base";
import { capital } from "./styleHelpers";
import { FOCUS_RING, TRANSITION } from "../base/styles";
import { Tooltip } from "../base";

/**
 * One color button for every context bar that has colors (the owner's list of 17 December 2026, T42): its icon shows
 * the current color as a bar, its name says it ("Color: blue"), and it opens a flyout with the color slots. Choosing a
 * color closes the flyout and the focus comes back to the button; Escape and a press outside close it too.
 *
 * Three looks, so two color buttons on one bar never look alike (T37): the palette ("Color"), a letter A over a
 * bar ("Text color") and a note-shaped swatch ("Note color").
 */
export type ColorButtonKind = "palette" | "text" | "note";

export interface ColorButtonProps {
  kind?: ColorButtonKind;
  /** What the color is for, said first: "Color", "Text color" or "Note color". */
  name?: string;
  /** The current color's CSS value (a note's color: its `var(--mc-note-…)`), or null when the selection is mixed. */
  swatch: string | null;
  /** The current color said in words: "blue", "mixed". */
  valueName: string;
  /** The flyout's content; it calls `useCloseColorFlyout()` once a color is chosen. */
  children: ReactNode;
}

const KIND_NAME: Record<ColorButtonKind, string> = { palette: "Color", text: "Text color", note: "Note color" };

/** The icon: its shape says what is colored, the bar (or fill) under or in it says the color. */
function ColorIcon({ kind, swatch }: { kind: ColorButtonKind; swatch: string | null }) {
  const bar = (
    <span
      aria-hidden="true"
      data-testid="color-bar"
      className="block h-1 w-5 rounded-full border border-solid border-black/25"
      style={
        swatch
          ? { background: swatch }
          : { background: "repeating-linear-gradient(135deg, var(--mc-muted) 0 3px, var(--mc-bg) 3px 6px)" }
      }
    />
  );
  if (kind === "note")
    return (
      <span aria-hidden="true" className="flex items-center justify-center">
        <svg viewBox="0 0 24 24" className="size-6">
          <path
            d="M4 3h16v11l-6 7H4z"
            fill={swatch ?? "var(--mc-bg)"}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M20 14h-6v7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      </span>
    );
  return (
    <span aria-hidden="true" className="flex flex-col items-center gap-0.5">
      {kind === "text" ? (
        <span className="text-(length:--mc-text-base) leading-none font-bold">A</span>
      ) : (
        <Palette size={18} />
      )}
      {bar}
    </span>
  );
}

export function ColorButton({ kind = "palette", name, swatch, valueName, children }: ColorButtonProps) {
  const label = name ?? KIND_NAME[kind];
  const full = `${label}: ${valueName}`;
  const names = useSettings((s) => s.buttonSize) !== "compact";
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const flyout = useRef<HTMLDivElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const flyoutId = useId();
  const chosen = useCallback(() => {
    setOpen(false);
    trigger.current?.focus();
  }, []);

  // Fixed to the screen, so a bar that scrolls or clips can't cut it off: under the button, above it where there is no
  // room below, kept on screen.
  useLayoutEffect(() => {
    if (!open || !flyout.current || !trigger.current) return;
    const edge = 8;
    const box = flyout.current.getBoundingClientRect();
    const from = trigger.current.getBoundingClientRect();
    const left = Math.max(edge, Math.min(from.left, window.innerWidth - edge - box.width));
    let top = from.bottom + 4;
    if (top + box.height > window.innerHeight - edge && from.top - box.height - 4 >= edge)
      top = from.top - box.height - 4;
    top = Math.max(edge, Math.min(top, window.innerHeight - edge - box.height));
    setAt({ left, top });
  }, [open]);

  // Once placed: the focus goes to the chosen color (or the first), so a keyboard, switch or dwell user is in it.
  useEffect(() => {
    if (!open || !at) return;
    const f = flyout.current;
    (f?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? f?.querySelector<HTMLElement>("button"))?.focus();
    // Only when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, at === null]);

  // A press outside, or focus moving out, closes it (a press on the board too: capture phase).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && !wrapper.current?.contains(next)) setOpen(false);
    };
    const box = wrapper.current;
    document.addEventListener("pointerdown", onPointerDown, true);
    box?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      box?.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  // Escape closes it. (The slot editor inside has its own Escape, which stops it before it gets here.)
  useEffect(() => {
    const box = flyout.current;
    if (!open || !box) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      chosen();
    };
    box.addEventListener("keydown", onKeyDown);
    return () => box.removeEventListener("keydown", onKeyDown);
  }, [open, chosen]);

  return (
    <div ref={wrapper} className="relative inline-block">
      <Button
        ref={trigger}
        data-bar-item=""
        data-color-button={kind}
        variant="quiet"
        aria-label={full}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? flyoutId : undefined}
        tooltip={full}
        className={names ? "flex-col gap-0.5 px-2" : "px-2"}
        onClick={() => {
          setAt(null);
          setOpen((o) => !o);
        }}
      >
        <ColorIcon kind={kind} swatch={swatch} />
        {names ? <span className="text-(length:--mc-text-sm)">{label}</span> : null}
      </Button>
      {open ? (
        <div
          ref={flyout}
          id={flyoutId}
          role="group"
          aria-label={`${label} choices`}
          data-testid="color-flyout"
          className="fixed z-(--mc-z-drawer) flex max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-1rem)] w-max flex-wrap items-center gap-(--mc-size-gap) overflow-y-auto overscroll-contain rounded-(--mc-radius-lg) border border-solid border-line bg-bg p-2 shadow-(--mc-shadow)"
          style={at ? { left: at.left, top: at.top } : { left: 0, top: 0, visibility: "hidden" }}
        >
          <CloseFlyout.Provider value={chosen}>{children}</CloseFlyout.Provider>
        </div>
      ) : null}
    </div>
  );
}

/** The six note colors as note-shaped swatches, each named; the note's own is pressed and has a check. */
export function NoteColorChoices({ value, onPick }: { value: NoteColor | null; onPick(color: NoteColor): void }) {
  const close = useCloseColorFlyout();
  return (
    <div role="group" aria-label="Note colors" className="flex items-center gap-(--mc-size-gap)">
      {NOTE_COLOR_INFO.map((c) => {
        const chosen = c.id === value;
        return (
          <Tooltip key={c.id} label={capital(c.name)}>
            <button
              type="button"
              data-swatch=""
              aria-pressed={chosen}
              aria-label={chosen ? `${capital(c.name)}, chosen` : capital(c.name)}
              onClick={() => {
                onPick(c.id);
                close();
              }}
              className={`relative inline-flex size-(--mc-size-target) shrink-0 items-center justify-center rounded-(--mc-radius) border-0 bg-transparent p-0 hover:bg-surface-2 aria-pressed:bg-selected ${TRANSITION} ${FOCUS_RING}`}
            >
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-sm border border-solid border-black/25 text-(--mc-note-fg)"
                style={{ background: `var(--mc-note-${c.id})` }}
              >
                {chosen ? (
                  <svg viewBox="0 0 24 24" className="size-4 fill-none">
                    <path
                      d="M6 12.5l4 4L18 8"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : null}
              </span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
