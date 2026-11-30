import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button, type ButtonProps, type ButtonVariant } from "./Button";
import { isUnavailable, setRef, stepIndex, type Labelled } from "./behaviour";
import { FOCUS_RING, ICON, TARGET, TRANSITION, UNAVAILABLE } from "./styles";

export type MenuItem = {
  /** The words on the item, and its name ("Delete the graph"). Always given: never an icon alone. */
  label: string;
  /** An icon beside the words, if it helps. Hidden from screen readers. */
  icon?: ReactNode;
  /** Called when the item is chosen (click, Enter or Space), after the menu has closed. */
  onSelect: () => void;
  /** Can't be chosen now: shown at 50% opacity with aria-disabled, and arrow keys pass over it. */
  disabled?: boolean;
  /** Its keyboard shortcut, shown at the end in words ("Ctrl + D") and given as aria-keyshortcuts. */
  shortcut?: { label: string; keys: string };
  /** Starts a new group: a line above it (ContextMenu only). */
  groupStart?: boolean;
};

export type MenuProps = Omit<
  ComponentPropsWithRef<"button">,
  "children" | "aria-haspopup" | "aria-expanded" | "aria-controls" | "aria-pressed"
> &
  Labelled & {
    /** The actions, in order. */
    items: readonly MenuItem[];
    /** The trigger's look, as Button's. */
    variant?: ButtonVariant;
    /** Which edge of the trigger the menu lines up with: its start (default) or its end, as the More menu. */
    align?: "start" | "end";
    // The menu sets these itself. Hyphenated props escape the excess-property check, so refused by name.
    "aria-haspopup"?: never;
    "aria-expanded"?: never;
    "aria-controls"?: never;
    "aria-pressed"?: never;
  };

type Opening = "first" | "last";

/**
 * A list of actions that opens from a button (docs/design-system.md, section 9), following the WAI-ARIA
 * menu button pattern. The trigger is a Button with aria-haspopup="menu", aria-expanded and, while open,
 * aria-controls; the popup is `role="menu"`, named by the trigger, holding `role="menuitem"` buttons.
 *
 * Only `menuitem`: section 9 calls a menu a list of actions. Settings that are on or off or one of several
 * (the prototype's Aa menu: switches and button sizes) aren't actions, and a `role="menu"` can't hold a
 * switch or a radio group; they belong in a popover of Switch and SegmentedControl, not here.
 *
 * Keyboard: Enter, Space or ArrowDown on the trigger opens it on the first item, ArrowUp on the last. In
 * the menu, ArrowDown and ArrowUp move (wrapping), Home and End go to the ends, and a letter goes to the
 * next item starting with it: one key at a time, never a timed run of keys (principle 1). Enter or Space
 * chooses, closes and returns focus to the trigger; Escape and Tab close and return focus to the trigger.
 * Unavailable items are skipped by every key, as in SegmentedControl, and do nothing when clicked.
 * A click outside, or focus leaving, closes it without moving focus.
 *
 * Looks: floats below the trigger with --mc-shadow, above the bars (--mc-z-drawer); moved sideways to stay
 * on screen, and above the trigger when there's no room below. Items are at least --mc-size-target tall
 * and --mc-size-gap apart (section 5: separate targets never touch).
 */
export function Menu(props: MenuProps) {
  const {
    items,
    align = "start",
    variant,
    id: givenId,
    ref,
    onClick,
    onKeyDown,
    disabled,
    "aria-disabled": ariaDisabled,
    ...rest
  } = props;
  const generatedId = useId();
  const triggerId = givenId ?? generatedId;
  const menuId = `${triggerId}-menu`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [placement, setPlacement] = useState<{ above: boolean; shift: number }>({ above: false, shift: 0 });
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const itemEls = useRef<(HTMLButtonElement | null)[]>([]);
  const unavailable = isUnavailable(disabled, ariaDisabled);

  const canUse = (index: number) => Boolean(items[index]) && !items[index]?.disabled;
  const first = () => stepIndex(items.length, -1, 1, canUse);
  const last = () => stepIndex(items.length, items.length, -1, canUse);

  const show = (opening: Opening) => {
    if (unavailable) return;
    const to = opening === "first" ? first() : last();
    setActive(canUse(to) ? to : -1);
    setPlacement({ above: false, shift: 0 });
    setOpen(true);
  };
  const close = (returnFocus: boolean) => {
    setOpen(false);
    setActive(-1);
    if (returnFocus) trigger.current?.focus();
  };

  // Focus follows the active item, or the menu itself when no item can be chosen.
  useEffect(() => {
    if (!open) return;
    (active >= 0 ? itemEls.current[active] : menu.current)?.focus();
  }, [open, active]);

  // A press outside closes it, and focus goes wherever the press put it.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapper.current?.contains(event.target as Node)) return;
      setOpen(false);
      setActive(-1);
    };
    // Focus moving out of the menu and trigger (a screen reader's cursor, Tab from elsewhere) closes it too.
    const onFocusOut = (event: FocusEvent) => {
      if (wrapper.current?.contains(event.relatedTarget as Node | null)) return;
      setOpen(false);
      setActive(-1);
    };
    const box = wrapper.current;
    document.addEventListener("pointerdown", onPointerDown);
    box?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      box?.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  // Keep it on screen: shift it sideways, and put it above the trigger if it doesn't fit below but does above.
  useLayoutEffect(() => {
    if (!open || !menu.current || !trigger.current) return;
    const edge = sizeGapPx();
    const box = menu.current.getBoundingClientRect();
    const from = trigger.current.getBoundingClientRect();
    let shift = 0;
    if (box.right > window.innerWidth - edge) shift = window.innerWidth - edge - box.right;
    if (box.left + shift < edge) shift = edge - box.left;
    const above = box.bottom > window.innerHeight - edge && from.top - box.height - edge >= 0;
    if (shift !== 0 || above) setPlacement({ above, shift });
  }, [open]);

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || unavailable) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      show(event.key === "ArrowDown" ? "first" : "last");
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let to: number | undefined;
    if (event.key === "ArrowDown") to = stepIndex(items.length, active, 1, canUse);
    else if (event.key === "ArrowUp") to = stepIndex(items.length, active < 0 ? items.length : active, -1, canUse);
    else if (event.key === "Home") to = first();
    else if (event.key === "End") to = last();
    else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      // So Escape doesn't also leave focus in place, or close a dialog the menu is in.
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
    if (canUse(to)) setActive(to);
  };

  const choose = (index: number) => {
    const item = items[index];
    if (!item || item.disabled) return;
    close(true);
    item.onSelect();
  };

  return (
    <div ref={wrapper} className="relative inline-block">
      <Button
        {...(rest as ButtonProps)}
        ref={(el: HTMLButtonElement | null) => {
          trigger.current = el;
          setRef(ref, el);
        }}
        id={triggerId}
        variant={variant}
        disabled={disabled}
        aria-disabled={ariaDisabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          if (open) close(false);
          else show("first");
        }}
        onKeyDown={handleTriggerKeyDown}
      />
      {open ? (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
          style={placement.shift ? { translate: `${placement.shift}px` } : undefined}
          className={[
            "absolute z-(--mc-z-drawer) flex w-max min-w-48 flex-col gap-(--mc-size-gap) p-1",
            placement.above ? "bottom-full mb-1" : "top-full mt-1",
            align === "end" ? "end-0" : "start-0",
            "rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg shadow-(--mc-shadow)",
            FOCUS_RING,
          ].join(" ")}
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
              onClick={() => choose(index)}
              className={[
                "flex w-full items-center gap-2 px-3 text-start",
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
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** --mc-size-gap in pixels: the least space kept between the menu and the edge of the screen. */
function sizeGapPx() {
  const root = getComputedStyle(document.documentElement);
  const value = root.getPropertyValue("--mc-size-gap").trim();
  const number = parseFloat(value);
  if (Number.isNaN(number)) return 0;
  return value.endsWith("rem") ? number * parseFloat(root.fontSize) : number;
}
