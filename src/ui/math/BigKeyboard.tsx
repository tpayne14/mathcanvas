import type { MathfieldElement } from "mathlive";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { announce } from "../../a11y/announcer";
import { useSettings } from "../../settings/settings";
import { Button } from "../base";
import { ISLAND } from "../base/styles";
import {
  hideBigKeyboard,
  HIDE,
  keyboardTabs,
  keyboardTarget,
  pressMathKey,
  pressTextKey,
  ROW_UNITS,
  showKeyboardTab,
  SOLVING_ROW,
  TAB_BAR_KEYS,
  useBigKeyboard,
  type BigKey,
  type KeyRow as KeyRowData,
} from "./bigKeyboard";
import { rememberMathField, suggestionName, suggestionsFor, type Suggestion } from "./prediction";

const insideKeyboard = (el: Element | null) => Boolean(el?.closest("[data-big-keyboard]"));

/** The box typed in last, while it has the focus (and a little after it, so a press on a key can still reach it). */
function useTarget() {
  const [target, setTarget] = useState(() => keyboardTarget(document.activeElement));
  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (insideKeyboard(el)) return;
      const next = keyboardTarget(el);
      if (next) setTarget(next);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onOut = (e: FocusEvent) => {
      if (insideKeyboard(e.relatedTarget instanceof Element ? e.relatedTarget : null)) return;
      clearTimeout(timer);
      // Between two boxes the focus is nowhere for a moment: look again once it has settled.
      timer = setTimeout(() => {
        const now = document.activeElement;
        if (!keyboardTarget(now) && !insideKeyboard(now)) setTarget(null);
      }, 60);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      clearTimeout(timer);
    };
  }, []);
  return target;
}

/**
 * The width of the page the big keyboard may use: the board, up to the left edge of an open List or Details drawer
 * (the keyboard sits beside a drawer, never over it; owner list 17 December 2026, T48). Measured again while the
 * keyboard is up, since a drawer opens and closes and the window resizes.
 */
function useBoardSpan(on: boolean) {
  const [span, setSpan] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    if (!on) return;
    const read = () => {
      const board = document.getElementById("canvas-region")?.getBoundingClientRect();
      const left = board && board.width > 0 ? board.left : 0;
      let right = board && board.width > 0 ? board.right : window.innerWidth;
      for (const drawer of document.querySelectorAll<HTMLElement>("aside[id$=-drawer]")) {
        const box = drawer.getBoundingClientRect();
        if (box.width > 0 && box.left < right && box.right > left) right = Math.max(left, box.left);
      }
      const next = { left: Math.round(left), width: Math.round(right - left) };
      setSpan((was) => (was && was.left === next.left && was.width === next.width ? was : next));
    };
    read();
    const timer = setInterval(read, 250);
    window.addEventListener("resize", read);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", read);
    };
  }, [on]);
  return on ? span : null;
}

/**
 * What is suggested for a math box, worked out again whenever its math or its caret changes, or the solving screen
 * around it has a new next step. Nothing for a text box, or with the setting off.
 */
function useSuggestions(target: { kind: "math" | "text"; el: HTMLElement } | null, on: boolean): Suggestion[] {
  const [list, setList] = useState<Suggestion[]>([]);
  useEffect(() => {
    if (!on || target?.kind !== "math") return;
    const field = target.el as MathfieldElement;
    rememberMathField(field);
    const refresh = () => {
      const next = suggestionsFor(field);
      // The same names in the same order: leave the row alone, so a scan or a dwell is not disturbed.
      setList((old) =>
        old.length === next.length && old.every((s, i) => s.key.name === next[i]!.key.name) ? old : next,
      );
    };
    refresh();
    const events = ["input", "selection-change", "keyup", "focusin"];
    events.forEach((e) => field.addEventListener(e, refresh));
    const solve = field.closest("[data-solve-steps]");
    const watch = solve ? new MutationObserver(refresh) : null;
    if (solve) watch?.observe(solve, { attributes: true, attributeFilter: ["data-solve-suggest"] });
    return () => {
      events.forEach((e) => field.removeEventListener(e, refresh));
      watch?.disconnect();
    };
  }, [target, on]);
  return on && target?.kind === "math" ? list : [];
}

/** A press on a key leaves the focus in the box being typed in. */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

/** One key: the same look everywhere, its width in units of the grid (see `ROW_UNITS`). */
function KeyButton({
  keyDef,
  width = 1,
  pressed,
  variant = "default",
  onKey,
  style,
}: {
  keyDef: BigKey;
  width?: number;
  pressed?: boolean;
  variant?: "default" | "primary";
  onKey(key: BigKey): void;
  style?: CSSProperties;
}) {
  return (
    <Button
      size="key"
      variant={variant}
      aria-label={keyDef.speak ?? keyDef.name}
      data-big-key={keyDef.name}
      aria-pressed={pressed}
      style={{ gridColumn: `span ${width}`, ...style }}
      className="h-full min-w-0 px-1! font-sans leading-tight text-(length:--mc-text-lg) whitespace-normal"
      onMouseDown={keepFocus}
      // Enter on a key presses it here: left to the button it would go on to the box, which takes Enter as "done".
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.stopPropagation();
        onKey(keyDef);
      }}
      onClick={() => onKey(keyDef)}
    >
      <span aria-hidden="true">{keyDef.label}</span>
    </Button>
  );
}

/** Every row is a grid of ROW_UNITS equal columns, so the keys of one row sit exactly under those of the next. */
const GRID_STYLE = {
  gridTemplateColumns: `repeat(${ROW_UNITS}, minmax(var(--mc-size-target-key), 1fr))`,
} as const;

function KeyRow({ row, capitals, onKey }: { row: KeyRowData; capitals: boolean; onKey(key: BigKey): void }) {
  return (
    <div role="group" aria-label={row.name} className="flex flex-col gap-1">
      {row.heading ? (
        <div aria-hidden="true" className="text-(length:--mc-text-sm) font-semibold text-(--mc-muted)">
          {row.heading}
        </div>
      ) : null}
      <div className="grid gap-(--mc-size-gap)" style={GRID_STYLE}>
        {row.cells.map((c) => (
          <KeyButton
            key={c.key.name}
            keyDef={c.key}
            width={c.width}
            pressed={"self" in c.key.action && c.key.action.self === "capitals" ? capitals : undefined}
            onKey={onKey}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The big-key math keyboard (roadmap 2.4, Step M6): large keys sized by `--mc-size-target-key`, in groups so a switch
 * scans a few groups and then a few keys. It is on screen while it has been asked for (the typing panel's Keyboard,
 * or the keyboard button of a math box) and a math box or a text box has the focus. In a math box the keys insert
 * with MathLive's `executeCommand`; in a text box it is a letters keyboard. While solving, the step keys do a step
 * to both sides with the number typed in the box. Pressing a key never moves the focus off the box.
 */
export function BigKeyboard() {
  const open = useBigKeyboard((s) => s.open);
  const capitals = useBigKeyboard((s) => s.capitals);
  const openTabs = useBigKeyboard((s) => s.tabs);
  const target = useTarget();
  const root = useRef<HTMLDivElement>(null);
  const shown = open && target !== null;
  const suggest = useSettings((s) => s.mathSuggestions);
  const suggestions = useSuggestions(shown ? target : null, suggest);
  const inDialog = shown && Boolean(target.el.closest("dialog"));
  const span = useBoardSpan(shown && !inDialog);

  // How tall it is, so what is typed in can be kept above it.
  useEffect(() => {
    const el = root.current;
    if (!shown || !el) {
      useBigKeyboard.setState({ height: 0 });
      return;
    }
    const measure = () => useBigKeyboard.setState({ height: Math.round(el.getBoundingClientRect().height) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      useBigKeyboard.setState({ height: 0 });
    };
  }, [shown]);

  // In a dialog the keyboard would cover the box being typed in and the dialog's own buttons: the dialog keeps above it.
  const height = useBigKeyboard((s) => s.height);
  const dialog = shown ? target.el.closest("dialog") : null;
  useEffect(() => {
    if (!dialog || !height) return;
    dialog.style.setProperty("inset-block-end", `${height + 12}px`);
    dialog.style.setProperty("max-height", `calc(100dvh - ${height + 24}px)`);
    return () => {
      dialog.style.removeProperty("inset-block-end");
      dialog.style.removeProperty("max-height");
    };
  }, [dialog, height]);

  if (!shown) return null;
  const solving = target.kind === "math" && Boolean(target.el.closest("[data-solve-steps]"));
  const tabs = keyboardTabs(target.kind, capitals);
  const tab = tabs.find((t) => t.id === openTabs[target.kind]) ?? tabs[0]!;

  const onKey = (key: BigKey) => {
    const action = key.action;
    if ("tab" in action) {
      showKeyboardTab(target.kind, action.tab);
      announce(`${TAB_BAR_KEYS[action.tab].name.replace(" tab", "")} keys shown`, "polite");
      return;
    }
    if ("self" in action) {
      if (action.self === "hide") {
        hideBigKeyboard();
        announce("Keyboard hidden", "polite");
      } else useBigKeyboard.setState((s) => ({ capitals: !s.capitals }));
      return;
    }
    const el = target.el;
    // Reached with Tab, the keys are focused: the box gets its focus back first.
    if (!el.contains(document.activeElement))
      (el.querySelector<HTMLElement>("[contenteditable],textarea") ?? el).focus();
    if (target.kind === "math") pressMathKey(key, el as MathfieldElement);
    else
      pressTextKey(
        key,
        ((el.matches("textarea,[contenteditable]") ? el : el.querySelector("[contenteditable]")) as HTMLElement) ?? el,
      );
  };

  // In a dialog (the page behind it is inert) the keyboard has to be inside it.
  const host: Element = target.el.closest("dialog") ?? document.body;
  // Centred on the board beside an open drawer; on the whole page in a dialog (or before it has been measured).
  // A board too narrow to hold the keys (a phone, or a tablet with a drawer open) uses the whole page, as it did.
  const beside = span !== null && span.width - 16 >= 900 ? span : null;
  const width = beside ? Math.min(960, beside.width - 16) : null;
  const board: ReactNode = (
    <div
      ref={root}
      role="group"
      aria-label={target.kind === "math" ? "Math keyboard" : "Letters keyboard"}
      data-big-keyboard=""
      data-keeps-editing=""
      data-testid="big-keyboard"
      data-scan-keyboard=""
      className={`${ISLAND} fixed bottom-2 z-(--mc-z-top) max-h-[45dvh] flex-col items-stretch gap-(--mc-size-gap) overflow-auto ${
        beside ? "" : "left-1/2 w-[min(60rem,calc(100vw-1rem))] -translate-x-1/2"
      }`}
      style={
        span && width !== null
          ? {
              left: span.left + (span.width - width) / 2,
              width,
              minWidth: "min-content",
              maxWidth: "calc(100vw - 1rem)",
            }
          : undefined
      }
    >
      {suggestions.length ? (
        <div
          role="group"
          aria-label="Suggestions"
          data-testid="big-suggestions"
          className="flex flex-wrap gap-(--mc-size-gap)"
        >
          {suggestions.map((s, i) => (
            <Button
              key={s.key.name}
              size="key"
              variant="primary"
              aria-label={suggestionName(i + 1, s)}
              data-big-suggestion={i + 1}
              className="px-3! font-sans text-(length:--mc-text-base)"
              onMouseDown={keepFocus}
              onClick={() => onKey(s.key)}
            >
              <span aria-hidden="true">
                {i + 1} {s.key.label}
              </span>
            </Button>
          ))}
        </div>
      ) : null}
      <div role="group" aria-label="Keyboard tabs" className="grid gap-(--mc-size-gap)" style={GRID_STYLE}>
        {tabs.map((t) => (
          <KeyButton
            key={t.id}
            keyDef={TAB_BAR_KEYS[t.id]}
            width={2}
            pressed={t.id === tab.id}
            variant={t.id === tab.id ? "primary" : "default"}
            onKey={onKey}
          />
        ))}
        <KeyButton keyDef={HIDE} width={2} onKey={onKey} style={{ gridColumn: "9 / span 2" }} />
      </div>
      {solving ? <KeyRow row={SOLVING_ROW} capitals={capitals} onKey={onKey} /> : null}
      {tab.rows.map((row) => (
        <KeyRow key={`${tab.id}-${row.name}`} row={row} capitals={capitals} onKey={onKey} />
      ))}
    </div>
  );
  return createPortal(board, host);
}
