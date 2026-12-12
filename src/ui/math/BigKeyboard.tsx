import type { MathfieldElement } from "mathlive";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { announce } from "../../a11y/announcer";
import { useSettings } from "../../settings/settings";
import { Button } from "../base";
import { ISLAND } from "../base/styles";
import {
  hideBigKeyboard,
  keyboardTarget,
  mathGroups,
  pressMathKey,
  pressTextKey,
  textGroups,
  useBigKeyboard,
  type BigKey,
  type KeyGroup,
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

function KeyRow({ group, capitals, onKey }: { group: KeyGroup; capitals: boolean; onKey(key: BigKey): void }) {
  return (
    <div role="group" aria-label={group.name} className="flex flex-wrap gap-(--mc-size-gap)">
      {group.keys.map((key) => (
        <Button
          key={key.name}
          size="key"
          variant="default"
          aria-label={key.speak ?? key.name}
          data-big-key={key.name}
          aria-pressed={"self" in key.action && key.action.self === "capitals" ? capitals : undefined}
          className="px-2! font-sans text-(length:--mc-text-base)"
          onMouseDown={keepFocus}
          onClick={() => onKey(key)}
        >
          <span aria-hidden="true">{key.label}</span>
        </Button>
      ))}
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
  const target = useTarget();
  const root = useRef<HTMLDivElement>(null);
  const shown = open && target !== null;
  const suggest = useSettings((s) => s.mathSuggestions);
  const suggestions = useSuggestions(shown ? target : null, suggest);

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
  const groups = target.kind === "math" ? mathGroups(solving) : textGroups(capitals);

  const onKey = (key: BigKey) => {
    const action = key.action;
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
  const board: ReactNode = (
    <div
      ref={root}
      role="group"
      aria-label={target.kind === "math" ? "Math keyboard" : "Letters keyboard"}
      data-big-keyboard=""
      data-keeps-editing=""
      data-testid="big-keyboard"
      data-scan-keyboard=""
      className={`${ISLAND} fixed bottom-2 left-1/2 z-(--mc-z-top) max-h-[60vh] w-[min(64rem,calc(100vw-1rem))] -translate-x-1/2 flex-col items-stretch gap-(--mc-size-gap) overflow-y-auto`}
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
      <div className="flex flex-wrap gap-x-3 gap-y-(--mc-size-gap)">
        {groups.map((group) => (
          <KeyRow key={group.name} group={group} capitals={capitals} onKey={onKey} />
        ))}
      </div>
    </div>
  );
  return createPortal(board, host);
}
