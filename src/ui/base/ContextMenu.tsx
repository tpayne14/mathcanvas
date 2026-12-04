import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { MenuItem } from "./Menu";
import { stepIndex } from "./behaviour";
import { FOCUS_RING, ICON, TARGET, TRANSITION, UNAVAILABLE } from "./styles";

export interface ContextMenuProps {
  /** Where it opens, in page (client) pixels: its top-left corner, moved to stay on screen. */
  at: { x: number; y: number };
  /** What a screen reader calls it ("Board"). */
  label: string;
  /** The actions, in order. */
  items: readonly MenuItem[];
  /**
   * Called when it closes: `returnFocus` is true when the keyboard closed it (Escape, Tab, or an item
   * chosen), so the caller puts the focus back where the menu was opened from.
   */
  onClose(returnFocus: boolean): void;
  /**
   * Where it goes in the page: outside what it was opened from, so that one's own pointer handling never
   * takes a press meant for an item, but inside the same landmark (the board's region). The page by default.
   */
  container?: Element | null;
}

/**
 * A menu of actions that opens where the board was right-clicked, or from the keyboard with Shift + F10 or
 * the Menu key (docs/design-system.md, section 9). It behaves as Menu's popup does: it opens on its first
 * item; ArrowDown and ArrowUp move (wrapping), Home and End go to the ends, and a letter goes to the next
 * item starting with it, one key at a time; Enter or Space chooses and closes; Escape and Tab close. A click
 * outside, or focus leaving, closes it. Items are at least --mc-size-target tall and --mc-size-gap apart.
 */
export function ContextMenu({ at, label, items, onClose, container }: ContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const itemEls = useRef<(HTMLButtonElement | null)[]>([]);
  const canUse = (index: number) => Boolean(items[index]) && !items[index]?.disabled;
  const [active, setActive] = useState(() => stepIndex(items.length, -1, 1, canUse));
  const [place, setPlace] = useState(at);
  const closing = useRef(false);
  const close = (returnFocus: boolean) => {
    if (closing.current) return;
    closing.current = true;
    onClose(returnFocus);
  };

  useEffect(() => {
    (canUse(active) ? itemEls.current[active] : menu.current)?.focus();
    // canUse reads items, which the active index already follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Kept on screen, --mc-size-gap from each edge.
  useLayoutEffect(() => {
    if (!menu.current) return;
    const edge = sizeGapPx();
    const box = menu.current.getBoundingClientRect();
    const x = Math.max(edge, Math.min(at.x, window.innerWidth - edge - box.width));
    const y = Math.max(edge, Math.min(at.y, window.innerHeight - edge - box.height));
    if (x !== at.x || y !== at.y) setPlace({ x, y });
  }, [at]);

  // A press outside closes it, and focus goes wherever the press put it; so does focus leaving it.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) close(false);
    };
    const box = menu.current;
    const onFocusOut = (event: FocusEvent) => {
      if (!box?.contains(event.relatedTarget as Node | null)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    box?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      box?.removeEventListener("focusout", onFocusOut);
    };
    // close only calls onClose once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let to: number | undefined;
    if (event.key === "ArrowDown") to = stepIndex(items.length, active, 1, canUse);
    else if (event.key === "ArrowUp") to = stepIndex(items.length, active < 0 ? items.length : active, -1, canUse);
    else if (event.key === "Home") to = stepIndex(items.length, -1, 1, canUse);
    else if (event.key === "End") to = stepIndex(items.length, items.length, -1, canUse);
    else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    } else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const letter = event.key.toLocaleLowerCase();
      to = stepIndex(
        items.length,
        active,
        1,
        (i) => canUse(i) && (items[i]?.label.trim().toLocaleLowerCase().startsWith(letter) ?? false),
      );
    } else return;
    event.preventDefault();
    event.stopPropagation();
    if (canUse(to)) setActive(to);
  };

  const choose = (index: number) => {
    const item = items[index];
    if (!item || item.disabled) return;
    close(true);
    item.onSelect();
  };

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{ left: place.x, top: place.y }}
      className={[
        "fixed z-(--mc-z-dialog) flex max-h-[calc(100dvh-16px)] w-max min-w-48 flex-col gap-(--mc-size-gap) overflow-y-auto p-1",
        "rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg shadow-(--mc-shadow)",
        FOCUS_RING,
      ].join(" ")}
      data-testid="context-menu"
    >
      {items.map((item, index) => (
        <button
          key={index}
          ref={(el) => {
            itemEls.current[index] = el;
          }}
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-disabled={item.disabled || undefined}
          aria-keyshortcuts={item.shortcut?.keys}
          onClick={() => choose(index)}
          className={[
            "flex w-full shrink-0 items-center gap-2 px-3 text-start",
            item.groupStart && index > 0 ? "mt-1 border-t-(length:--mc-border-width) border-solid border-border" : "",
            "rounded-(--mc-radius) border-0 bg-transparent font-sans leading-tight text-(length:--mc-text-base) text-fg",
            TARGET,
            TRANSITION,
            FOCUS_RING,
            UNAVAILABLE,
            "not-aria-disabled:hover:bg-surface-2 focus-visible:bg-surface-2",
          ].join(" ")}
        >
          {item.icon ? (
            <span aria-hidden="true" className={ICON}>
              {item.icon}
            </span>
          ) : null}
          {item.label}
          {item.shortcut ? (
            <span aria-hidden="true" className="ms-auto ps-6 text-(length:--mc-text-base) text-muted">
              {item.shortcut.label}
            </span>
          ) : null}
        </button>
      ))}
    </div>,
    container ?? document.body,
  );
}

/** --mc-size-gap in pixels. */
function sizeGapPx() {
  const root = getComputedStyle(document.documentElement);
  const value = root.getPropertyValue("--mc-size-gap").trim();
  const number = parseFloat(value);
  if (Number.isNaN(number)) return 0;
  return value.endsWith("rem") ? number * parseFloat(root.fontSize) : number;
}
