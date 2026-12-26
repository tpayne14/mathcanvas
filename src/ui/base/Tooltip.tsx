import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";

export type TooltipProps = {
  /** The control's name, as in its aria-label ("Pen"). */
  label: string | undefined;
  /** Its key, if it has one ("P", "Ctrl + Z"), shown after the name. */
  shortcut?: string;
  /** Where it appears: above (for the dock at the bottom) or below the control. */
  placement?: "top" | "bottom";
  /** The one control it names. It gets `aria-describedby` while the tooltip shows. */
  children: ReactElement<Record<string, unknown>>;
};

/** How long the pointer rests on a control before its tooltip shows. Keyboard focus shows it at once. */
export const TOOLTIP_DELAY_MS = 400;

const GAP = 8;
const EDGE = 8;

/**
 * The name and key of an icon-only control (docs/design-system.md, section 9), shown on hover after
 * 400 ms and at once on keyboard focus (`:focus-visible`), so compact buttons stay named for everyone.
 * Escape hides it (WCAG 1.4.13), it never takes the pointer, and it stays while the control is hovered
 * or focused. `role="tooltip"` and `aria-describedby` link it to its control. It floats on `--mc-z-toast`,
 * in the page's body so a scrolling dock doesn't clip it, and its fade stops with Reduce motion.
 */
export function Tooltip(props: TooltipProps) {
  // No words, no tooltip: a control whose hint is sometimes empty (a menu item that is only sometimes unavailable).
  return props.label ? <TooltipWithWords {...props} label={props.label} /> : props.children;
}

function TooltipWithWords({ label, shortcut, placement = "top", children }: TooltipProps & { label: string }) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const hovered = useRef(false);
  const focused = useRef(false);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor(null);
    setSpot(null);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // A control whose menu is open (aria-expanded) has no tooltip: it would cover the menu's items.
  const expanded = children.props["aria-expanded"] === true || children.props["aria-expanded"] === "true";

  // Escape hides it, wherever the focus is (without stopping what Escape does elsewhere).
  useEffect(() => {
    if (!anchor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [anchor, hide]);

  // Shown in the browser's top layer, so a tooltip for a control in a modal dialog isn't hidden behind it.
  useLayoutEffect(() => {
    const el = tip.current;
    if (!anchor || !el || typeof el.showPopover !== "function") return;
    try {
      el.popover = "manual";
      el.showPopover();
    } catch {
      // A browser without the Popover API: it stays a plain fixed layer.
    }
  }, [anchor]);

  // Placed centered on its control, flipped to the other side when there's no room, and kept on the screen. It
  // follows its control while shown: a focused one can move (the window turned, the text size changed).
  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    let frame = 0;
    const place = () => {
      if (!tip.current) return;
      const a = anchor.getBoundingClientRect();
      const t = tip.current.getBoundingClientRect();
      const fitsAbove = a.top - GAP - t.height >= EDGE;
      const fitsBelow = a.bottom + GAP + t.height <= window.innerHeight - EDGE;
      const above = placement === "top" ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
      const left = Math.min(Math.max(a.left + a.width / 2 - t.width / 2, EDGE), window.innerWidth - t.width - EDGE);
      const top = above ? a.top - GAP - t.height : a.bottom + GAP;
      setSpot((was) => (was && was.left === left && was.top === top ? was : { left, top }));
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [anchor, placement, label, shortcut]);

  const child = children.props;
  const call = <E,>(handler: unknown, e: E) => {
    if (typeof handler === "function") (handler as (e: E) => void)(e);
  };

  const show = (el: HTMLElement, delay: number) => {
    window.clearTimeout(timer.current);
    if (expanded) return;
    if (delay <= 0) setAnchor(el);
    else timer.current = window.setTimeout(() => setAnchor(el), delay);
  };

  const leave = () => {
    if (!hovered.current && !focused.current) hide();
  };

  // The handlers read the refs only when an event fires, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const trigger = cloneElement(children, {
    "aria-describedby": [child["aria-describedby"], anchor ? id : ""].filter(Boolean).join(" ") || undefined,
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      call(child.onPointerEnter, e);
      // A finger's touch isn't a hover: the name is shown by the button's own label there.
      if (e.pointerType === "touch") return;
      hovered.current = true;
      show(e.currentTarget, TOOLTIP_DELAY_MS);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      call(child.onPointerLeave, e);
      hovered.current = false;
      leave();
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      call(child.onPointerDown, e);
      hide();
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      call(child.onFocus, e);
      let visible = true;
      try {
        visible = e.currentTarget.matches(":focus-visible");
      } catch {
        // A browser without :focus-visible: show it on every focus.
      }
      if (!visible) return;
      focused.current = true;
      show(e.currentTarget, 0);
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      call(child.onBlur, e);
      focused.current = false;
      leave();
    },
  });

  return (
    <>
      {trigger}
      {anchor && !expanded
        ? createPortal(
            <div
              ref={tip}
              id={id}
              role="tooltip"
              style={{ left: spot?.left ?? 0, top: spot?.top ?? 0, opacity: spot ? 1 : 0 }}
              className="pointer-events-none fixed inset-auto z-(--mc-z-toast) m-0 flex overflow-visible border-0 max-w-[min(24rem,calc(100vw-1rem))] items-center gap-2 rounded-(--mc-radius) bg-toast-bg px-3 py-1.5 font-sans text-(length:--mc-text-sm) leading-tight text-toast-fg shadow-(--mc-shadow) transition-opacity duration-(--mc-duration-fast) ease-(--mc-ease)"
            >
              <span>{label}</span>
              {shortcut ? (
                <kbd className="rounded-sm border border-current px-1.5 font-sans text-(length:--mc-text-sm)">
                  {shortcut}
                </kbd>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
