import { create } from "zustand";
import { readingOrder } from "../canvas/svg/readingOrder";
import { displayName } from "../doc/naming";
import type { ObjectId, WorkspaceDocument } from "../doc/types";

/**
 * Focus mode (roadmap 2.18, Track I step I2): a view that dims everything on the board but one problem, so a
 * student overwhelmed by a full board sees one thing at a time. It is only how this person sees the board: never
 * saved in it and never seen by anyone else. Problems are the board's objects in reading order, the order Tab walks.
 */

export interface FocusState {
  readonly on: boolean;
  /** The object in focus. */
  readonly id: ObjectId | null;
}

export const useFocusMode = create<FocusState>(() => ({ on: false, id: null }));

export type FocusOutcome = { readonly ok: boolean; readonly message: string; readonly id?: ObjectId };

const place = (doc: WorkspaceDocument, id: ObjectId) => {
  const order = readingOrder(doc);
  return { order, at: order.indexOf(id) };
};

/** What the banner and the announcements say: "Focus: Text 1, problem 2 of 5". */
export function describeFocus(doc: WorkspaceDocument, id: ObjectId): string {
  const { order, at } = place(doc, id);
  const obj = doc.objects[id];
  return `Focus: ${obj ? `${displayName(obj)}, ` : ""}problem ${at + 1} of ${order.length}`;
}

/** Turns focus on: on the selected object, or the first one in reading order. */
export function startFocus(doc: WorkspaceDocument, selection: readonly ObjectId[]): FocusOutcome {
  const order = readingOrder(doc);
  if (!order.length) return { ok: false, message: "There's nothing on the board to focus on." };
  const id = selection.find((s) => order.includes(s)) ?? order[0]!;
  useFocusMode.setState({ on: true, id });
  return { ok: true, message: describeFocus(doc, id), id };
}

/** Moves focus on or back by one problem. */
export function moveFocus(doc: WorkspaceDocument, by: 1 | -1): FocusOutcome {
  const { on, id } = useFocusMode.getState();
  if (!on || !id) return { ok: false, message: "Focus mode is off. Say “focus” to start." };
  const { order, at } = place(doc, id);
  const next = order[at + by];
  if (at === -1 || next === undefined) {
    return {
      ok: false,
      message:
        at === -1
          ? "That problem is gone. Say “exit focus”."
          : by === 1
            ? "That's the last problem."
            : "That's the first problem.",
    };
  }
  useFocusMode.setState({ id: next });
  return { ok: true, message: describeFocus(doc, next), id: next };
}

export function endFocus(): FocusOutcome {
  if (!useFocusMode.getState().on) return { ok: false, message: "Focus mode is already off." };
  useFocusMode.setState({ on: false, id: null });
  return { ok: true, message: "Focus mode off" };
}
