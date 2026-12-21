import {
  Fragment,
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
import { ICON } from "./styles";
import { Check } from "lucide-react";
import { dangerous, MENU_ITEM, MENU_KEY, MENU_PANEL, MENU_SEPARATOR, MENU_TITLE } from "./menuStyles";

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
  /** A group label above this item (muted, bold). */
  heading?: string;
  /** Makes it a checkable item (`menuitemcheckbox`) or a one-of choice (`menuitemradio`), with a check mark when on. */
  check?: { on: boolean; kind?: "checkbox" | "radio" };
  /** Choosing it applies it and leaves the menu open, so several can be changed in a row. */
  keepOpen?: boolean;
  /** `data-*` attributes for the item (a hook for specs, such as `data-solve-take-back`). */
  data?: Record<`data-${string}`, string>;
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
    /** What an icon-only trigger's tooltip says when that is more than its aria-label, as Button's. */
    tooltip?: string;
    /** Which edge of the trigger the menu lines up with: its start (default) or its end, as the More menu. */
    align?: "start" | "end";
    /** Opens above the trigger when there's room, not below it (a bar under a shape opens away from the shape). */
    preferAbove?: boolean;
    /**
     * Never covers its trigger (a bar that stays in view while its menu is used): when the menu is taller than the room
     * on either side, it takes the larger side and scrolls inside it.
     */
    beside?: boolean;
    /** With `beside`: a band of the screen the menu never covers (the shape the bar acts on), top and bottom in pixels. */
    avoid?: { top: number; bottom: number };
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
 * aria-controls; the popup is `role="menu"`, named by the trigger, holding `role="menuitem"` buttons (or
 * `menuitemradio`, with `check`, for one choice of several such as a sort order).
 *
 * Mostly `menuitem`: section 9 calls a menu a list of actions. Settings that are on or off or one of several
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
    preferAbove = false,
    beside = false,
    avoid,
    variant,
    id: givenId,
    ref,
    onClick,
    onKeyDown,
    disabled,
    "aria-disabled": ariaDisabled,
    ...rest
  } = props;
  const avoidTop = avoid?.top;
  const avoidBottom = avoid?.bottom;
  const generatedId = useId();
  const triggerId = givenId ?? generatedId;
  const menuId = `${triggerId}-menu`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [placement, setPlacement] = useState<{ left: number; top: number; maxHeight?: number } | null>(null);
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
    setPlacement(null);
    setOpen(true);
  };
  const close = (returnFocus: boolean) => {
    setOpen(false);
    setActive(-1);
    if (returnFocus) trigger.current?.focus();
  };

  // Focus follows the active item, or the menu itself when no item can be chosen.
  // Not before it is placed: until then it is `visibility: hidden`, which a browser won't focus into (so a menu opened
  // by a click or Enter kept the focus on its button, and its arrow keys closed it).
  useEffect(() => {
    if (!open || !placement) return;
    (active >= 0 ? itemEls.current[active] : menu.current)?.focus();
  }, [open, active, placement]);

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
    // In the capture phase, so a press on the board (which stops the event as it bubbles) closes it too.
    document.addEventListener("pointerdown", onPointerDown, true);
    box?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      box?.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  // Fixed to the screen (so a row that scrolls or clips can't cut it off), under the trigger or above it
  // when there's no room below, and moved sideways to stay on screen.
  // Shown in the browser's top layer, so a menu opened from a context bar is always above the undo, redo and zoom bars
  // and every other bar, whatever stacking context its trigger is in (the owner's rule that floating menus sit above bars).
  useLayoutEffect(() => {
    const el = menu.current;
    if (!open || !el || typeof el.showPopover !== "function") return;
    try {
      el.popover = "manual";
      el.showPopover();
    } catch {
      // A browser without the Popover API: it stays a plain fixed layer.
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !menu.current || !trigger.current) return;
    const edge = sizeGapPx();
    const box = menu.current.getBoundingClientRect();
    const from = trigger.current.getBoundingClientRect();
    let left = align === "end" ? from.right - box.width : from.left;
    left = Math.min(left, window.innerWidth - edge - box.width);
    left = Math.max(left, edge);
    // A trigger in a bar (`beside`): clear of the bar's own edge, not only of the button.
    const gap = beside ? 10 : 4;
    let top = from.bottom + gap;
    const above = from.top - box.height - gap;
    let maxHeight: number | undefined;
    if (beside) {
      const roomBelow = window.innerHeight - edge - top;
      const roomAbove = from.top - gap - edge;
      const sides = (preferAbove ? ["above", "below"] : ["below", "above"]) as ("above" | "below")[];
      const room = (side: "above" | "below") => (side === "above" ? roomAbove : roomBelow);
      // The menu's span on a side, once it is as tall as the room lets it be.
      const clear = (side: "above" | "below") => {
        if (avoidTop === undefined || avoidBottom === undefined) return true;
        const h = Math.min(box.height, room(side));
        const [a, z] = side === "above" ? [from.top - gap - h, from.top - gap] : [top, top + h];
        return z <= avoidTop || a >= avoidBottom;
      };
      const side =
        sides.find((x) => room(x) >= box.height && clear(x)) ??
        sides.filter(clear).sort((x, y) => room(y) - room(x))[0] ??
        (roomAbove > roomBelow ? "above" : "below");
      if (room(side) < box.height) maxHeight = Math.max(room(side), 2 * edge);
      const height = Math.min(box.height, room(side));
      top = side === "above" ? from.top - gap - height : top;
    } else {
      if (preferAbove ? above >= edge : top + box.height > window.innerHeight - edge && above >= 0) top = above;
      // Kept on screen whole; a menu taller than the screen is as tall as it (MENU_PANEL's max-height) and scrolls.
      top = Math.max(edge, Math.min(top, window.innerHeight - edge - box.height));
    }
    setPlacement({ left, top, maxHeight });
  }, [open, align, preferAbove, beside, avoidTop, avoidBottom]);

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
    if (!item.keepOpen) close(true);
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
          style={
            placement
              ? { left: placement.left, top: placement.top, maxHeight: placement.maxHeight }
              : { left: 0, top: 0, visibility: "hidden" }
          }
          className={`fixed inset-auto z-(--mc-z-drawer) m-0 text-fg ${MENU_PANEL}`}
        >
          {items.map((item, index) => (
            <Fragment key={index}>
              {item.groupStart && index > 0 ? <div role="separator" className={MENU_SEPARATOR} /> : null}
              {item.heading ? (
                <div role="presentation" className={`${MENU_TITLE} font-bold`}>
                  {item.heading}
                </div>
              ) : null}
              <button
                ref={(el) => {
                  itemEls.current[index] = el;
                }}
                type="button"
                role={item.check ? (item.check.kind === "radio" ? "menuitemradio" : "menuitemcheckbox") : "menuitem"}
                aria-checked={item.check ? item.check.on : undefined}
                tabIndex={-1}
                aria-disabled={item.disabled || undefined}
                aria-keyshortcuts={item.shortcut?.keys}
                {...item.data}
                onClick={() => choose(index)}
                className={`${MENU_ITEM} ${dangerous(item.label) ? "text-danger!" : ""}`}
              >
                {item.check ? (
                  <span aria-hidden="true" className={`${ICON} size-5`}>
                    {item.check.on ? <Check size={18} strokeWidth={3} /> : null}
                  </span>
                ) : null}
                {item.icon ? (
                  <span aria-hidden="true" className={ICON}>
                    {item.icon}
                  </span>
                ) : null}
                {item.label}
                {item.shortcut ? (
                  <span aria-hidden="true" className={MENU_KEY}>
                    {item.shortcut.label}
                  </span>
                ) : null}
              </button>
            </Fragment>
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
