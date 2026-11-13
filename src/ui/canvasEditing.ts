import { create } from "zustand";
import type { GraphFunction, ObjectId } from "../doc/types";

/**
 * Which equation or graph is being edited on the board, shared between the
 * editor (drawn over the canvas) and the object itself (drawn by the canvas).
 * A graph being edited takes the pointer, so its points can be dragged, and
 * plots the functions as they're typed, before they're saved.
 */
export interface CanvasEditing {
  readonly id: ObjectId | null;
  /** A graph's functions as typed so far; null when not editing a graph. */
  readonly draft: readonly GraphFunction[] | null;
}

export const useCanvasEditing = create<CanvasEditing>(() => ({ id: null, draft: null }));

export function startEditing(id: ObjectId, draft: readonly GraphFunction[] | null = null) {
  useCanvasEditing.setState({ id, draft });
}

export function stopEditing() {
  useCanvasEditing.setState({ id: null, draft: null });
}
