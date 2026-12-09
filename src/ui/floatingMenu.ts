import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Where a selection is on screen, in pixels: a box (a single spot when it's a point that was tapped). */
export interface Spot {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A single place on screen, as a spot for options to open beside. */
export const spotAt = (p: { x: number; y: number }): Spot => ({ left: p.x, right: p.x, top: p.y, bottom: p.y });

/**
 * Where a menu goes beside `anchor`, kept on screen: to the right, or the left
 * if there's no room, or else under it or over it; over it only if there's no
 * room anywhere. Measured before it's painted. Gives the ref to put on the
 * menu, and where it goes.
 */
export function useBesideSpot(anchor: Spot) {
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: anchor.right + 24, top: anchor.top - 24 });
  const { left: aLeft, top: aTop, right: aRight, bottom: aBottom } = anchor;
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const { innerWidth: width, innerHeight: height } = window;
    // Further from a single spot (the pointer is there); a box already has room around it.
    const gap = aRight - aLeft < 1 ? 28 : 16;
    const clamp = (v: number, most: number) => Math.min(most, Math.max(8, v));
    const middle = { x: (aLeft + aRight) / 2, y: (aTop + aBottom) / 2 };
    if (aRight + gap + w <= width - 8) setAt({ left: aRight + gap, top: clamp(middle.y - h / 2, height - h - 8) });
    else if (aLeft - gap - w >= 8) setAt({ left: aLeft - gap - w, top: clamp(middle.y - h / 2, height - h - 8) });
    else if (aBottom + gap + h <= height - 8)
      setAt({ left: clamp(middle.x - w / 2, width - w - 8), top: aBottom + gap });
    else if (aTop - gap - h >= 8) setAt({ left: clamp(middle.x - w / 2, width - w - 8), top: aTop - gap - h });
    else setAt({ left: clamp(aRight + gap, width - w - 8), top: clamp(middle.y - h / 2, height - h - 8) });
  }, [aLeft, aTop, aRight, aBottom]);
  return { menu, at };
}

/**
 * Pressing anywhere outside `menu` closes it. Not with Shift held: that adds to
 * the selection, or takes from it; and not on something marked
 * `data-keeps-menu` (buttons elsewhere that act on what the menu is for).
 */
export function useCloseOnOutsidePress(menu: RefObject<HTMLElement | null>, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest("[data-keeps-menu]")) return;
      if (e.target instanceof Node && !menu.current?.contains(e.target)) onCloseRef.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [menu]);
}

/**
 * Where a bar or panel goes: centered under the pieces (over them if there's no room, and kept on screen
 * if there's room nowhere). Measured before it's painted, and again whenever its own size changes (a panel
 * opening under it).
 */
export function useUnderSpot(anchor: Spot) {
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: anchor.left, top: anchor.bottom + 12 });
  const { left: aLeft, top: aTop, right: aRight, bottom: aBottom } = anchor;
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    const place = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const { innerWidth: width, innerHeight: height } = window;
      const gap = aRight - aLeft < 1 ? 28 : 12;
      const left = Math.min(width - w - 8, Math.max(8, (aLeft + aRight) / 2 - w / 2));
      const below = aBottom + gap;
      const top = below + h <= height - 8 ? below : aTop - gap - h >= 8 ? aTop - gap - h : Math.max(8, height - h - 8);
      setAt((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [aLeft, aTop, aRight, aBottom]);
  return { menu, at };
}
