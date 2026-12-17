import type { PixelRect } from "../canvas";
import { useBigKeyboard } from "./math/bigKeyboard";

/**
 * The part of the board a person can actually see right now, in client pixels: the board's box, less the top bar,
 * the List and Details drawers when they are open over its right edge, the dock along its bottom, and the math
 * keyboard (MathLive's or the big-key one) when it is up. Context bars float and move out of the way of what they
 * are for, so they are not taken off. Used by `CanvasController.bringIntoView`, the one way a feature moves the view
 * to show something (owner list 17 December 2026, T11).
 */
export function visibleBoardArea(): PixelRect | null {
  const board = document.getElementById("canvas-region")?.getBoundingClientRect();
  if (!board || !board.width || !board.height) return null;
  let { left, top, right, bottom } = board;
  const GAP = 8;
  for (const bar of document.querySelectorAll<HTMLElement>('[data-canvas-bar="top"]')) {
    const box = bar.getBoundingClientRect();
    if (box.height > 0 && box.bottom > top && box.top < top + board.height / 2) top = Math.max(top, box.bottom + GAP);
  }
  for (const drawer of document.querySelectorAll<HTMLElement>("aside[id$=-drawer]")) {
    const box = drawer.getBoundingClientRect();
    if (box.width > 0 && box.left < right && box.right > left) right = Math.max(left, box.left);
  }
  // The controls along the bottom, each a pressable island: the dock in the middle takes room off the bottom, and the
  // zoom bar and the undo bar at the left and right edges take it off that side (so the area does not depend on
  // where the thing to be shown is, and the view cannot go back and forth).
  const third = board.width / 3;
  for (const bar of document.querySelectorAll<HTMLElement>("[data-canvas-bar=bottom]"))
    for (const control of bar.querySelectorAll<HTMLElement>("*")) {
      if (getComputedStyle(control).pointerEvents !== "auto") continue;
      // Only the island itself, not each button in it.
      if (
        control.parentElement &&
        control.parentElement !== bar &&
        getComputedStyle(control.parentElement).pointerEvents === "auto"
      )
        continue;
      const box = control.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0 || box.top <= top) continue;
      if (box.right <= board.left + third) left = Math.max(left, box.right + GAP);
      else if (box.left >= board.right - third) right = Math.min(right, box.left - GAP);
      else bottom = Math.min(bottom, box.top - GAP);
    }
  // The math keyboard covers the bottom of the page.
  const big = useBigKeyboard.getState().height;
  const mathlive = window.mathVirtualKeyboard?.visible ? Math.round(window.mathVirtualKeyboard.boundingRect.height) : 0;
  const keyboard = Math.max(big, mathlive);
  if (keyboard) bottom = Math.min(bottom, window.innerHeight - keyboard - GAP);
  const viewport = window.visualViewport;
  if (viewport && viewport.scale <= 1.01) bottom = Math.min(bottom, viewport.offsetTop + viewport.height - GAP);
  return { left, top, right, bottom: Math.max(top, bottom) };
}
