import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

/** A menu or field open in the top row (not the Board panel's button, which stays expanded while the panel is). */
const OPEN_POPUP = '[aria-expanded="true"]:not([aria-controls="board-panel"], [aria-controls="class-panel"])';

type Panel = "floating" | "drawer" | null;

function scrollTray(tray: Element, y: number) {
  tray.scrollTop = y;
}

/** The top of the lowest rows' style bar, if it lies across the floating Board panel's side of the window. */
function styleBarUnderPanel(foot: HTMLElement): number | null {
  // The class panel sits where the Board panel does.
  const panel = document.querySelector<HTMLElement>("#board-panel, #class-panel");
  if (!panel?.offsetWidth) return null;
  // Where the panel comes to rest, not where it is while it slides in: offsets leave transforms out.
  const left = (panel.offsetParent?.getBoundingClientRect().left ?? 0) + panel.offsetLeft;
  const sides = { left, right: left + panel.offsetWidth };
  const tops = [...foot.querySelectorAll("[data-floating-bar]")]
    .map((bar) => bar.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.right > sides.left && r.left < sides.right)
    .map((r) => r.top);
  return tops.length ? Math.min(...tops) : null;
}

/** Lays the shell out the ordinary way, sees whether it fits, and if not sets the trays up. */
function measure(shell: HTMLElement, head: HTMLElement, foot: HTMLElement, panel: Panel): boolean {
  const was = shell.hasAttribute("data-cramped");
  // While a menu or the command field is open the top row is taller than it is; leave things as they are.
  if (head.querySelector(OPEN_POPUP)) return was;
  const scrolled = [head.scrollTop, foot.scrollTop] as const;
  shell.removeAttribute("data-cramped");

  const height = shell.clientHeight;
  const width = shell.clientWidth;
  const root = getComputedStyle(document.documentElement);
  const rem = parseFloat(root.fontSize);
  const target = (parseFloat(root.getPropertyValue("--mc-size-target")) || 0) * rem;
  const boxes = (part: HTMLElement) =>
    [...part.querySelectorAll<HTMLElement>("button, [role=combobox]")]
      .map((b) => b.getBoundingClientRect())
      .filter((r) => r.width > 0);
  const headBoxes = boxes(head);
  const footBoxes = boxes(foot);
  const sideways = (r: DOMRect) => r.left < -1 || r.right > width + 1;
  const wide =
    headBoxes.some(sideways) ||
    // The dock scrolls sideways on a phone, so what is past its end there isn't a lack of room.
    (width >= 48 * 16 && footBoxes.some(sideways)) ||
    [...head.querySelectorAll<HTMLElement>("[data-hint-slot] button")].some(
      (b) => b.offsetWidth > b.closest<HTMLElement>("[data-hint-slot]")!.clientWidth,
    );
  const shellTop = shell.getBoundingClientRect().top;
  const headEnd = Math.max(0, ...headBoxes.map((r) => r.bottom - shellTop));
  const footStart = Math.min(height, ...footBoxes.map((r) => r.top - shellTop));
  const below = footBoxes.some((r) => r.bottom - shellTop > height + 1);
  // The Board panel needs its header and at least one row under it.
  const panelMin = 2 * target + 1.625 * rem;
  const island = foot.querySelector('[data-testid="history-island"]')?.getBoundingClientRect();
  // The floating panel also stops above a style bar that reaches under it (the pen's colors, with large text).
  const floor = panel === "floating" ? styleBarUnderPanel(foot) : null;
  if (floor === null) shell.style.removeProperty("--mc-panel-floor");
  else shell.style.setProperty("--mc-panel-floor", `${Math.floor(floor)}px`);
  const panelEnd = Math.min(island?.top ?? Infinity, floor ?? Infinity);
  const noPanel = panel === "floating" && panelEnd - shellTop - headEnd < panelMin;
  if (!(wide || below || headEnd > footStart || noPanel)) return false;

  shell.setAttribute("data-cramped", "");
  // The room is shared: the Board panel's least height first (or a strip of board), then the two trays. The top
  // one may take two rows' worth, so Board panel and Settings stay in sight when they wrap below the command field.
  const free = height - (panel ? panelMin : target) - 2 * rem;
  const row = target + 1.5 * rem;
  shell.style.setProperty("--mc-top-max", "none");
  const wanted = head.scrollHeight + 2;
  const share = panel === "drawer" ? free : Math.max(free / 2, Math.min(2 * row + 1.5 * rem, free - row));
  const topMax = Math.max(row, Math.min(wanted, share));
  shell.style.setProperty("--mc-top-max", `${Math.floor(topMax)}px`);
  shell.style.setProperty("--mc-bottom-max", `${Math.floor(Math.max(row, free - topMax))}px`);
  const headBottom = head.getBoundingClientRect().bottom - shellTop;
  const footTop = foot.offsetHeight ? foot.getBoundingClientRect().top - shellTop : height;
  shell.style.setProperty("--mc-panel-top", `${Math.ceil(headBottom + 0.25 * rem)}px`);
  shell.style.setProperty("--mc-panel-max", `${Math.floor(footTop - headBottom - 0.5 * rem)}px`);
  scrollTray(head, scrolled[0]);
  // In the bottom tray the dock's first row shows first; the zoom and undo corners are a scroll up.
  const dock = foot.querySelector("nav");
  if (was) scrollTray(foot, scrolled[1]);
  else if (dock)
    scrollTray(foot, foot.scrollTop + dock.getBoundingClientRect().top - foot.getBoundingClientRect().top - 4);
  return true;
}

/**
 * Whether the shell's floating rows have run out of room: at large text and button sizes the top row, the zoom and
 * undo corners and the dock no longer fit the window side by side or one above another (or leave the Board panel no
 * height). The shell then has `data-cramped`, and index.css turns the top row and the bottom controls into two
 * trays that wrap and scroll up and down, with the Board panel between them.
 *
 * It's always worked out from the ordinary layout (the attribute comes off while measuring, before anything is
 * painted), so it can't flip back and forth. It also writes the room left for each part on the shell, as CSS
 * variables: `--mc-top-max`, `--mc-bottom-max` (the trays), `--mc-panel-top` and `--mc-panel-max`; and, in the
 * ordinary layout, `--mc-panel-floor` when a tool's style bar reaches under the Board panel.
 */
export function useCramped(
  shell: RefObject<HTMLElement | null>,
  top: RefObject<HTMLElement | null>,
  bottom: RefObject<HTMLElement | null>,
  { panel, redo }: { panel: Panel; redo: string },
): boolean {
  const [cramped, setCramped] = useState(false);

  // Before painting, for what the app itself changes: settings, the tool in hand, the panel.
  useLayoutEffect(() => {
    if (!shell.current || !top.current || !bottom.current) return;
    // Measured from the page as laid out, so it can only be set after it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCramped(measure(shell.current, top.current, bottom.current, panel));
  }, [shell, top, bottom, panel, redo]);

  // And when the window or what is in the two rows changes size. Only the rows are watched, never the board.
  useEffect(() => {
    const el = shell.current;
    const head = top.current;
    const foot = bottom.current;
    if (!el || !head || !foot || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCramped(measure(el, head, foot, panel)));
    };
    const sizes = new ResizeObserver(later);
    const watch = () => {
      sizes.observe(el);
      for (const row of [head, foot])
        for (const part of row.querySelectorAll("[data-canvas-bar], nav, [role=group]")) sizes.observe(part);
    };
    watch();
    const added = new MutationObserver(() => {
      watch();
      later();
    });
    for (const row of [head, foot]) added.observe(row, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      added.disconnect();
    };
  }, [shell, top, bottom, panel]);

  return cramped;
}
