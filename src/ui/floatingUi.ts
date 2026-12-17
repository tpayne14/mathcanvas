import type { SyntheticEvent } from "react";

/**
 * Floating bars, menus and panels sit over the board, and nothing that happens over them may reach what is
 * under them (the owner, 17 December 2026: a double click on a context bar button began editing the object
 * beneath it). Two parts:
 *
 * - `consumePointer`: spread on a floating bar's root, it stops pointer down and up, click, double click and
 *   right click from bubbling to the board's handlers (the buttons inside have already run by then).
 * - `isOverFloatingUi`: for a handler that works from the pointer's position (`objectAt(x, y)`) and so would
 *   find the object under the bar: it says the event started inside a floating bar, panel or menu.
 */
const stop = (e: SyntheticEvent) => e.stopPropagation();

export const consumePointer = {
  onPointerDown: stop,
  onPointerUp: stop,
  onClick: stop,
  onDoubleClick: stop,
  onContextMenu: stop,
} as const;

/** What a floating thing carries or is: bars (`data-floating-bar`), open menus and dialogs. */
export const FLOATING_UI_SELECTOR = "[data-floating-bar], [role=menu], [role=dialog], dialog";

/** Whether this event's target is inside a floating bar, menu or panel. */
export function isOverFloatingUi(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(FLOATING_UI_SELECTOR) !== null;
}
