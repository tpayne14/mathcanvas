import { useEffect, useState, type RefObject } from "react";

/** Where the dock goes on a wide screen: the zoom bar's column and the page bar's beside it, if it fits in one row. */
export type DockFit = { beside: false } | { beside: true; marginLeft: number; marginRight: number };

/** The room free beside the dock's place up to each corner, which a bar above it wider than it may use. */
export interface DockRoom {
  spareLeft: number;
  spareRight: number;
}

/** The space kept between the dock and a corner, and around the window's edges (the bottom bar's `gap-2`). */
const GAP = 8;

/**
 * Where the dock fits, from the widths it and the two corners want: centered if there is the same room on both sides,
 * else moved over just far enough to clear the wider corner, else not beside them at all (the corners then go in a row
 * above it, and it has the whole width). Widths in pixels; `dock` is its width in one row.
 */
export function dockFit(width: number, left: number, dock: number, right: number): DockFit {
  if (!dock) return { beside: true, marginLeft: 0, marginRight: 0 };
  const start = left + GAP;
  const end = right + GAP;
  if (dock > width - start - end) return { beside: false };
  const even = Math.max(start, end);
  if (dock <= width - 2 * even) return { beside: true, marginLeft: even, marginRight: even };
  return start > end
    ? { beside: true, marginLeft: start, marginRight: width - start - dock }
    : { beside: true, marginLeft: width - end - dock, marginRight: end };
}

/** What an element's children take side by side, whatever room they have now (the gaps between them too). */
function rowWidth(row: Element | null | undefined): number {
  if (!(row instanceof HTMLElement)) return 0;
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  let total = 0;
  for (const child of row.children) {
    if (!(child instanceof HTMLElement) || !child.offsetWidth) continue;
    const style = getComputedStyle(child);
    if (style.position === "absolute" || style.position === "fixed") continue;
    const margins = parseFloat(style.marginLeft) + parseFloat(style.marginRight);
    total += child.offsetWidth + (margins || 0) + (total ? gap : 0);
  }
  return Math.ceil(total);
}

/**
 * Measures the bottom bar (`[data-corners]` with its two sides, and in `[data-dock-column]` the dock, or a replay's
 * controls in its place, `[data-dock-controls]`, whose width doesn't depend on where they go) and says where the
 * dock goes. None of what is measured depends on the answer, so it cannot go back and forth.
 */
export function useDockFit(bar: RefObject<HTMLElement | null>, redo: string): DockFit & DockRoom {
  const [fit, setFit] = useState<DockFit & DockRoom>({
    beside: true,
    marginLeft: 0,
    marginRight: 0,
    spareLeft: 0,
    spareRight: 0,
  });
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const measure = () => {
      const [left, right] = el.querySelector("[data-corners]")?.children ?? [];
      const nav = el.querySelector<HTMLElement>("[data-dock-column] nav");
      const tools = nav?.querySelector<HTMLElement>('[role="group"]');
      const own = el.querySelector<HTMLElement>("[data-dock-controls] > *");
      const dock =
        own?.offsetWidth || (nav?.offsetWidth && tools ? rowWidth(tools) + nav.offsetWidth - tools.offsetWidth : 0);
      const sides = [rowWidth(left), rowWidth(right)] as const;
      const place = dockFit(el.clientWidth, sides[0], dock, sides[1]);
      const spare = (margin: number, side: number) => Math.max(0, margin - side - GAP);
      const next = {
        ...place,
        spareLeft: place.beside ? spare(place.marginLeft, sides[0]) : 0,
        spareRight: place.beside ? spare(place.marginRight, sides[1]) : 0,
      };
      setFit((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const sizes = new ResizeObserver(later);
    for (const part of [
      el,
      ...el.querySelectorAll("[data-corners] > *, [data-corners] > * > *, [data-dock-controls] > *, nav, nav button"),
    ])
      sizes.observe(part);
    later();
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
    };
  }, [bar, redo]);
  return fit;
}
