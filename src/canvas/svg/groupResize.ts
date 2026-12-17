import type { ObjectChange } from "../../doc/actions";
import { objectOf, type DocObject, type ObjectId, type Point, type WorkspaceDocument } from "../../doc/types";
import { boundsOfObjects, drawnBounds } from "./drawing";
import { cornerPoint, MIN_SIZE, resizeBy, resizeChange, type Corner } from "./resizing";

/**
 * Resizing a selection of several objects together (owner list item 33): the pure parts. The selection has one
 * box with the four corner handles; dragging one scales every object's size and distance from the opposite
 * corner by the same factors, each object by its own type's resize (resizing.ts), so text, equations and
 * graphs resize as they do alone. Everything here is a pure function of the objects, so snapping to the grid
 * (a later step) can reuse it: it snaps the pointer before `groupScale`, or the result's box.
 */

/** A box on the board. */
export interface Box {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** The objects of a selection that can be resized: locked ones and ones on the locked background stay as they are. */
export function resizableObjects(doc: WorkspaceDocument, ids: readonly ObjectId[]): DocObject[] {
  const seen = new Set<ObjectId>();
  const out: DocObject[] = [];
  for (const id of ids) {
    const o = objectOf(doc, id);
    if (!o || seen.has(id)) continue;
    seen.add(id);
    if (!o.locked && !o.onBackground) out.push(o);
  }
  return out;
}

/** Whether a selection gets the one box with resize handles: two or more of its objects can be resized. */
export function resizesTogether(doc: WorkspaceDocument, ids: readonly ObjectId[]): boolean {
  return resizableObjects(doc, ids).length >= 2;
}

/** The box round these objects as drawn; null for none. */
export function groupBox(objects: readonly DocObject[]): Box | null {
  return boundsOfObjects(objects);
}

/** The corners of a box in the order of `Corner`: top left, top right, bottom right, bottom left. */
export function boxCorners(b: Box): [Point, Point, Point, Point] {
  return [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY },
  ];
}

/** How a drag of corner `corner` of `box` to `pointer` stretches the selection, and what stays put. */
export interface GroupScale {
  readonly sx: number;
  readonly sy: number;
  /** The opposite corner, which stays where it is. */
  readonly anchor: Point;
}

/**
 * The stretch a drag of `corner` to `pointer` gives: about the opposite corner, never below MIN_SIZE across
 * (so dragging past it keeps the smallest), and `keepShape` (Shift) takes the larger stretch both ways.
 */
export function groupScale(box: Box, corner: Corner, pointer: Point, keepShape: boolean): GroupScale {
  const corners = boxCorners(box);
  const anchor = corners[((corner + 2) % 4) as Corner];
  const dragged = corners[corner];
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const dirX = Math.sign(dragged.x - anchor.x) || 1;
  const dirY = Math.sign(dragged.y - anchor.y) || 1;
  let sx = w ? Math.max(MIN_SIZE, (pointer.x - anchor.x) * dirX) / w : 1;
  let sy = h ? Math.max(MIN_SIZE, (pointer.y - anchor.y) * dirY) / h : 1;
  if (keepShape && w && h) sx = sy = Math.max(sx, sy);
  return { sx, sy, anchor };
}

const tidy = (n: number) => Math.round(n * 100) / 100;

/**
 * The change that scales one object by (sx, sy) about `anchor`: it is resized by its own type's resize (its
 * top left corner dragged along the diagonal), then its middle goes to where the stretch puts the old middle.
 * A turned object takes the average stretch (its box is not the box on the board); text, equations and
 * geometry keep their proportions as they do alone.
 */
export function scaleObject(obj: DocObject, anchor: Point, sx: number, sy: number): ObjectChange | null {
  const before = drawnBounds(obj);
  const middle = { x: (before.minX + before.maxX) / 2, y: (before.minY + before.maxY) / 2 };
  const target = { x: anchor.x + (middle.x - anchor.x) * sx, y: anchor.y + (middle.y - anchor.y) * sy };
  const turned = obj.rotation % 360 !== 0;
  const fx = turned ? (sx + sy) / 2 : sx;
  const fy = turned ? (sx + sy) / 2 : sy;
  const from = cornerPoint(obj, 0);
  const to = cornerPoint(obj, 2);
  const pointer = { x: from.x + (to.x - from.x) * fx, y: from.y + (to.y - from.y) * fy };
  const resized = resizeChange(obj, resizeBy(obj, 2, pointer, false));
  const patch = resized?.kind === "update" ? resized.patch : {};
  const next = { ...obj, ...patch } as DocObject;
  const after = drawnBounds(next);
  const dx = target.x - (after.minX + after.maxX) / 2;
  const dy = target.y - (after.minY + after.maxY) / 2;
  const position = (patch as { position?: Point }).position ?? obj.position;
  const moved = { x: tidy(position.x + dx), y: tidy(position.y + dy) };
  if (!resized && moved.x === obj.position.x && moved.y === obj.position.y) return null;
  return { kind: "update", id: obj.id, patch: { ...patch, position: moved } };
}

/** The changes that scale all of these objects by (sx, sy) about `anchor`: one batch, one undo step. */
export function scaleTogether(objects: readonly DocObject[], anchor: Point, sx: number, sy: number): ObjectChange[] {
  return objects.flatMap((o) => scaleObject(o, anchor, sx, sy) ?? []);
}

/** The objects as `changes` would leave them (for the live drawing). */
export function applyUpdates(objects: readonly DocObject[], changes: readonly ObjectChange[]): DocObject[] {
  const byId = new Map(changes.flatMap((c) => (c.kind === "update" ? [[c.id, c.patch] as const] : [])));
  return objects.map((o) => ({ ...o, ...(byId.get(o.id) ?? {}) }) as DocObject);
}

/** A keyboard step (Make bigger / smaller): the selection scaled by `factor` about the top left of its box. */
export function stepTogether(objects: readonly DocObject[], factor: number): ObjectChange[] {
  const box = groupBox(objects);
  if (!box) return [];
  return scaleTogether(objects, { x: box.minX, y: box.minY }, factor, factor);
}
