import { isTeachersLocked } from "../../doc/teacherLock";
import type { ObjectChange } from "../../doc/actions";
import {
  isLineKind,
  objectOf,
  type DocObject,
  type ObjectId,
  type ObjectStyle,
  type WorkspaceDocument,
} from "../../doc/types";
import { boundsOfObjects, localBox, placedBox } from "./drawing";
import { ARROW_STEP, movingIds } from "./moving";
import { nudgeChanges } from "./snapping";
import { resizableObjects, stepTogether } from "./groupResize";
import { cornerPoint, resizeBy, resizeChange } from "./resizing";

/**
 * The right-click menu's object actions on MathCanvas's own board, as Excalidraw's menu has them (the owner's
 * request, 30 November 2026): the pure parts. Each gives the changes to make, as one undo step.
 */

const tidy = (n: number) => Math.round(n * 100) / 100;

/** The objects these ids name, in the board's order, leaving out any that are gone. */
function chosen(doc: WorkspaceDocument, ids: readonly ObjectId[]): DocObject[] {
  const wanted = new Set(ids);
  return doc.order.filter((id) => wanted.has(id)).flatMap((id) => objectOf(doc, id) ?? []);
}

/** The ids that can be changed, in the order given: locked objects stay as they are until unlocked. */
export function unlockedIds(doc: WorkspaceDocument, ids: readonly ObjectId[]): ObjectId[] {
  return ids.filter((id, i) => ids.indexOf(id) === i && objectOf(doc, id) && !objectOf(doc, id)!.locked);
}

/** Whether every one of these objects is locked (so the menu offers Unlock). */
export function allLocked(doc: WorkspaceDocument, ids: readonly ObjectId[]): boolean {
  const objects = chosen(doc, ids);
  return objects.length > 0 && objects.every((o) => o.locked);
}

/** Locks them all, or, when they're all locked already, unlocks them (Ctrl + Shift + L, as in Excalidraw). */
export function lockChanges(doc: WorkspaceDocument, ids: readonly ObjectId[]): ObjectChange[] {
  const objects = chosen(doc, ids);
  // The teacher's stay locked on a student's board.
  if (allLocked(doc, ids))
    return objects
      .filter((o) => !isTeachersLocked(o))
      .map((o) => ({ kind: "update", id: o.id, patch: { locked: null } }));
  return objects.filter((o) => !o.locked).map((o) => ({ kind: "update", id: o.id, patch: { locked: true } }));
}

/** Unlocks every locked object on the board (the empty board's menu). */
export function unlockAllChanges(doc: WorkspaceDocument): ObjectChange[] {
  return chosen(doc, doc.order)
    .filter((o) => o.locked && !isTeachersLocked(o))
    .map((o) => ({ kind: "update", id: o.id, patch: { locked: null } }));
}

export type Layer = "forward" | "backward" | "front" | "back";

/**
 * The board's order with these objects brought forward or sent backward one place (past the next object
 * that isn't moving), or all the way to the front or back, keeping their order among themselves. Null when
 * nothing would move.
 */
export function reorderChange(doc: WorkspaceDocument, ids: readonly ObjectId[], layer: Layer): ObjectChange | null {
  const moving = new Set(unlockedIds(doc, ids));
  if (!moving.size) return null;
  let order = [...doc.order];
  if (layer === "front") order = [...order.filter((id) => !moving.has(id)), ...order.filter((id) => moving.has(id))];
  else if (layer === "back")
    order = [...order.filter((id) => moving.has(id)), ...order.filter((id) => !moving.has(id))];
  else {
    // One place each, from the end it's going toward, so a run of selected objects moves together.
    const step = layer === "forward" ? 1 : -1;
    const indexes = order.map((_, i) => i);
    if (step > 0) indexes.reverse();
    for (const i of indexes) {
      const j = i + step;
      if (!moving.has(order[i]!) || j < 0 || j >= order.length || moving.has(order[j]!)) continue;
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
  }
  return order.join() === doc.order.join() ? null : { kind: "reorder", order };
}

export type FlipAxis = "horizontal" | "vertical";

/**
 * Flips the objects left to right (horizontal) or top to bottom (vertical) across the middle of the box they
 * take up together, as Excalidraw's Flip does: each lands mirrored across it and turned the other way;
 * lines, arrows, pen strokes and a geometry's shapes are mirrored too. Text, equations, graphs and pictures
 * move and turn but aren't drawn mirror-wise (their words and numbers stay readable).
 */
export function flipChanges(doc: WorkspaceDocument, ids: readonly ObjectId[], axis: FlipAxis): ObjectChange[] {
  const objects = chosen(doc, unlockedIds(doc, ids));
  const all = boundsOfObjects(objects);
  if (!all) return [];
  const across = axis === "horizontal";
  const middle = across ? (all.minX + all.maxX) / 2 : (all.minY + all.maxY) / 2;
  const changes: ObjectChange[] = [];
  for (const obj of objects) {
    const box = placedBox(obj);
    const own = across ? (box.minX + box.maxX) / 2 : (box.minY + box.maxY) / 2;
    const shift = 2 * (middle - own);
    let position = across
      ? { x: obj.position.x + shift, y: obj.position.y }
      : { x: obj.position.x, y: obj.position.y + shift };
    const patch: Record<string, unknown> = {};
    if (obj.rotation) patch.rotation = tidy((360 - obj.rotation) % 360);
    if (obj.type === "freehand" || (obj.type === "shape" && isLineKind(obj.kind))) {
      // Mirrored inside its own box, then measured from its (new) first point, as positions are.
      const b = localBox(obj);
      const mirrored = obj.points.map((p) =>
        across ? { x: b.minX + b.maxX - p.x, y: p.y } : { x: p.x, y: b.minY + b.maxY - p.y },
      );
      const first = mirrored[0] ?? { x: 0, y: 0 };
      patch.points = mirrored.map((p) => ({ x: tidy(p.x - first.x), y: tidy(p.y - first.y) }));
      position = { x: position.x + first.x, y: position.y + first.y };
    } else if (obj.type === "geometry") {
      // Its corners mirrored across the middle of its view, so its shapes stay where its box shows them.
      patch.geoPoints = obj.geoPoints.map((p) =>
        across ? { ...p, x: tidy(2 * obj.center.x - p.x) } : { ...p, y: tidy(2 * obj.center.y - p.y) },
      );
    }
    if (obj.type !== "frame" || shift) patch.position = { x: tidy(position.x), y: tidy(position.y) };
    if (Object.keys(patch).length) changes.push({ kind: "update", id: obj.id, patch });
  }
  return changes;
}

/**
 * Shows a geometry's background on the board, or hides it (only in Geometry mode then); shown on a blank
 * one, it gets a grid.
 */
export function geometryGridChange(doc: WorkspaceDocument, id: ObjectId): ObjectChange | null {
  const geo = objectOf(doc, id);
  if (geo?.type !== "geometry" || geo.locked) return null;
  const on = !geo.backgroundOnBoard;
  return {
    kind: "update",
    id,
    patch:
      on && geo.background === "blank" ? { backgroundOnBoard: true, background: "grid" } : { backgroundOnBoard: on },
  };
}

/** Bold, italics or underline on the text selected: on for all, or off if they all have it already. */
export function textStyleChanges(
  doc: WorkspaceDocument,
  ids: readonly ObjectId[],
  key: "bold" | "italic" | "underline",
): ObjectChange[] {
  const texts = chosen(doc, unlockedIds(doc, ids)).filter((o) => o.type === "text");
  const on = !texts.every((o) => o.type === "text" && o[key]);
  return texts.map((o) => ({ kind: "update", id: o.id, patch: { [key]: on } }));
}

/** Pastes a copied style onto the objects (Paste styles). */
export function pasteStyleChanges(
  doc: WorkspaceDocument,
  ids: readonly ObjectId[],
  style: ObjectStyle,
): ObjectChange[] {
  return chosen(doc, unlockedIds(doc, ids)).map((o) => ({ kind: "update", id: o.id, patch: { style: { ...style } } }));
}

/** What the right-click menu and its shortcuts can do on the board. */
export type BoardAction =
  | "cut"
  | "copy"
  | "paste"
  | "png"
  | "copyStyles"
  | "pasteStyles"
  | "link"
  | "linkGraph"
  | "linkFunction"
  | "unlinkGraph"
  | "wrap"
  | "emptyFrame"
  | Layer
  | "flipHorizontal"
  | "flipVertical"
  | "duplicate"
  | "lock"
  | "delete"
  | "selectAll"
  | "unlockAll"
  | "grid"
  | "snapToGrid"
  | "geometryGrid"
  | "bold"
  | "italic"
  | "underline"
  | StepAction;

/**
 * Moving and resizing without a drag (roadmap 2.5, for a student who can't aim): a step of the arrow keys' size
 * in a direction, or a tenth bigger or smaller, from the bar's More menu.
 */
export type StepAction = "moveLeft" | "moveRight" | "moveUp" | "moveDown" | "bigger" | "smaller";

/** How much one Make bigger or Make smaller changes the size. */
export const RESIZE_STEP = 1.1;

/** The words for each, for the menu, and what is announced once done. */
export const STEP_LABELS: Record<StepAction, { menu: string; done: string }> = {
  moveLeft: { menu: "Move left", done: "Moved left" },
  moveRight: { menu: "Move right", done: "Moved right" },
  moveUp: { menu: "Move up", done: "Moved up" },
  moveDown: { menu: "Move down", done: "Moved down" },
  bigger: { menu: "Make bigger", done: "Made bigger" },
  smaller: { menu: "Make smaller", done: "Made smaller" },
};

/**
 * The changes one step makes to these objects (locked ones stay as they are): each moves by the arrow keys' step
 * (a frame takes its contents), or is scaled a tenth about its top left corner, keeping its shape (several together: about their box's).
 */
export function stepChanges(
  doc: WorkspaceDocument,
  ids: readonly ObjectId[],
  action: StepAction,
  onGrid = false,
): ObjectChange[] {
  switch (action) {
    case "moveLeft":
      return nudgeChanges(doc, movingIds(doc, ids), -ARROW_STEP, 0, onGrid);
    case "moveRight":
      return nudgeChanges(doc, movingIds(doc, ids), ARROW_STEP, 0, onGrid);
    case "moveUp":
      return nudgeChanges(doc, movingIds(doc, ids), 0, -ARROW_STEP, onGrid);
    case "moveDown":
      return nudgeChanges(doc, movingIds(doc, ids), 0, ARROW_STEP, onGrid);
    case "bigger":
    case "smaller": {
      const factor = action === "bigger" ? RESIZE_STEP : 1 / RESIZE_STEP;
      // Several together grow and shrink as one (about the top left of their box), as a corner drag does.
      const together = resizableObjects(doc, ids);
      if (together.length >= 2) return stepTogether(together, factor);
      return unlockedIds(doc, ids).flatMap((id) => {
        const obj = objectOf(doc, id);
        if (!obj) return [];
        // The bottom right corner is dragged along the diagonal, as a corner handle would be, the top left staying put.
        const from = cornerPoint(obj, 0);
        const to = cornerPoint(obj, 2);
        const pointer = { x: from.x + (to.x - from.x) * factor, y: from.y + (to.y - from.y) * factor };
        const change = resizeChange(obj, resizeBy(obj, 2, pointer, true));
        return change ? [change] : [];
      });
    }
  }
}

/** The shortcuts shown on the menu, in words and as aria-keyshortcuts, as Excalidraw has them. */
export const SHORTCUTS: Partial<Record<BoardAction, { label: string; keys: string }>> = {
  cut: { label: "Ctrl + X", keys: "Control+X" },
  copy: { label: "Ctrl + C", keys: "Control+C" },
  paste: { label: "Ctrl + V", keys: "Control+V" },
  png: { label: "Shift + Alt + C", keys: "Shift+Alt+C" },
  copyStyles: { label: "Ctrl + Alt + C", keys: "Control+Alt+C" },
  pasteStyles: { label: "Ctrl + Alt + V", keys: "Control+Alt+V" },
  link: { label: "Ctrl + K", keys: "Control+K" },
  backward: { label: "Ctrl + [", keys: "Control+[" },
  forward: { label: "Ctrl + ]", keys: "Control+]" },
  back: { label: "Ctrl + Shift + [", keys: "Control+Shift+[" },
  front: { label: "Ctrl + Shift + ]", keys: "Control+Shift+]" },
  duplicate: { label: "Ctrl + D", keys: "Control+D" },
  lock: { label: "Ctrl + Shift + L", keys: "Control+Shift+L" },
  delete: { label: "Delete", keys: "Delete" },
  selectAll: { label: "Ctrl + A", keys: "Control+A" },
  grid: { label: "Ctrl + '", keys: "Control+'" },
};

/**
 * The menu action a Ctrl (⌘) key press on the board asks for, by the key's place (so Shift + [ still counts
 * as [ on any layout). Cut, copy, paste, Select all and Delete keep their own handling.
 */
export function menuShortcut(e: Pick<KeyboardEvent, "code" | "shiftKey" | "altKey">): BoardAction | null {
  const { code, shiftKey: shift, altKey: alt } = e;
  if (alt && !shift && code === "KeyC") return "copyStyles";
  if (alt && !shift && code === "KeyV") return "pasteStyles";
  if (alt) return null;
  if (code === "BracketLeft") return shift ? "back" : "backward";
  if (code === "BracketRight") return shift ? "front" : "forward";
  if (shift && code === "KeyL") return "lock";
  if (!shift && code === "KeyD") return "duplicate";
  if (!shift && code === "Quote") return "grid";
  if (!shift && code === "KeyB") return "bold";
  if (!shift && code === "KeyI") return "italic";
  if (!shift && code === "KeyU") return "underline";
  // Ctrl + K (the link) is the app's own, for the outline too.
  return null;
}
