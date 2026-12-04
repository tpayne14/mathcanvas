import { deepEqual } from "./equality";
import { objectOf, setObject, type DocObject, type ObjectId, type ObjectPatch, type WorkspaceDocument } from "./types";

/**
 * Every change to the document is a Command: plain data that can be applied,
 * inverted (for undo), logged and, later, sent over the wire. Input methods
 * (canvas, outline, keyboard, voice) never touch the document directly.
 */
export type Command =
  | {
      readonly type: "add";
      /** `index` is the stacking position to insert at; omitted means on top. */
      readonly entries: readonly { readonly object: DocObject; readonly index?: number }[];
    }
  | { readonly type: "delete"; readonly ids: readonly ObjectId[] }
  | {
      readonly type: "update";
      readonly id: ObjectId;
      readonly patch: ObjectPatch;
      /** Fields to remove, so an object goes back to not having them (undoing their first setting). */
      readonly clear?: readonly string[];
    }
  | { readonly type: "setOrder"; readonly order: readonly ObjectId[] }
  | { readonly type: "replace"; readonly doc: WorkspaceDocument }
  | { readonly type: "batch"; readonly commands: readonly Command[] };

export interface ApplyResult {
  readonly doc: WorkspaceDocument;
  /** Applying this to `doc` restores the document the command was applied to. */
  readonly inverse: Command;
  /** False when the command was a no-op (nothing to undo). */
  readonly changed: boolean;
}

export class CommandError extends Error {
  override name = "CommandError";
}

const PATCHABLE: Record<DocObject["type"], ReadonlySet<string>> = {
  text: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "text",
    "fontSize",
    "link",
    "width",
    "bold",
    "italic",
    "underline",
  ]),
  shape: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "kind",
    "size",
    "points",
    "text",
    "link",
    "from",
    "to",
    "fromAnchor",
    "toAnchor",
  ]),
  freehand: new Set(["position", "rotation", "label", "style", "size", "points", "link"]),
  equation: new Set(["position", "rotation", "label", "style", "latex", "fontSize", "solving"]),
  graph: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "size",
    "functions",
    "plotPoints",
    "plotLines",
    "shadedRegions",
    "numberLinePieces",
    "parameters",
    "viewport",
    "display",
    "lineWidth",
    "textSize",
  ]),
  geometry: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "size",
    "unit",
    "center",
    "background",
    "geoPoints",
    "figures",
    "wholeSides",
    "wholeAngles",
    "gridSnap",
    "edgeSnap",
    "lengthUnit",
    "showCoordinates",
    "axesBold",
    "textSize",
    "backgroundOnBoard",
    "crossingMarks",
  ]),
  image: new Set(["position", "rotation", "label", "style", "size", "src", "alt", "link"]),
  table: new Set(["position", "rotation", "label", "style", "size", "cells", "fontSize"]),
  // A frame is a plain box with a name: it can't be turned or colored, as on Excalidraw's canvas.
  frame: new Set(["position", "label", "size"]),
};

/** Whether a field can be changed on this kind of object. Anything but a frame can be put in a frame. */
export function patchable(type: DocObject["type"], key: string): boolean {
  return PATCHABLE[type].has(key) || (key === "frameId" && type !== "frame") || key === "locked";
}

function noChange(doc: WorkspaceDocument): ApplyResult {
  return { doc, inverse: { type: "batch", commands: [] }, changed: false };
}

function applyAdd(doc: WorkspaceDocument, cmd: Extract<Command, { type: "add" }>): ApplyResult {
  if (cmd.entries.length === 0) return noChange(doc);
  const objects = { ...doc.objects };
  const order = [...doc.order];
  for (const { object, index } of cmd.entries) {
    if (objectOf({ objects }, object.id)) throw new CommandError(`An object with id "${object.id}" already exists.`);
    setObject(objects, object.id, object);
    const at = index === undefined ? order.length : Math.max(0, Math.min(index, order.length));
    order.splice(at, 0, object.id);
  }
  return {
    doc: { ...doc, objects, order },
    inverse: { type: "delete", ids: cmd.entries.map((e) => e.object.id) },
    changed: true,
  };
}

function applyDelete(doc: WorkspaceDocument, cmd: Extract<Command, { type: "delete" }>): ApplyResult {
  const targets = new Set(cmd.ids.filter((id) => objectOf(doc, id)));
  if (targets.size === 0) return noChange(doc);
  const objects = { ...doc.objects };
  // Record original positions so undo puts each object back at its old depth.
  const restored: { object: DocObject; index: number }[] = [];
  doc.order.forEach((id, index) => {
    if (targets.has(id)) restored.push({ object: objectOf(doc, id)!, index });
  });
  for (const id of targets) delete objects[id];
  // What was in a deleted frame stays on the board, in no frame (as Excalidraw does);
  // undo puts it back in the frame.
  const released: Command[] = [];
  for (const id of doc.order) {
    const obj = objectOf({ objects }, id);
    if (!obj?.frameId || !targets.has(obj.frameId)) continue;
    const { frameId, ...rest } = obj;
    setObject(objects, id, rest as DocObject);
    released.push({ type: "update", id, patch: { frameId } });
  }
  const readd: Command = { type: "add", entries: restored };
  return {
    doc: { ...doc, objects, order: doc.order.filter((id) => !targets.has(id)) },
    inverse: released.length ? { type: "batch", commands: [readd, ...released] } : readd,
    changed: true,
  };
}

function applyUpdate(doc: WorkspaceDocument, cmd: Extract<Command, { type: "update" }>): ApplyResult {
  const current = objectOf(doc, cmd.id);
  if (!current) throw new CommandError(`No object with id "${cmd.id}".`);
  // `frameId: null` takes the object out of its frame: the field goes, as missing means "in no frame".
  // `link: null` likewise takes its link away, and `locked: null` unlocks it.
  const { frameId, link, locked, ...rest } = cmd.patch;
  const patch: ObjectPatch = {
    ...rest,
    ...(frameId === null || frameId === undefined ? {} : { frameId }),
    ...(link === null || link === undefined ? {} : { link }),
    ...(locked === true ? { locked } : {}),
  };
  const nulled = [
    ...(frameId === null ? ["frameId"] : []),
    ...(link === null ? ["link"] : []),
    ...(locked === null ? ["locked"] : []),
  ];
  const clear = nulled.length ? [...(cmd.clear ?? []), ...nulled] : cmd.clear;
  const fields = current as unknown as Record<string, unknown>;
  const previous: Record<string, unknown> = {};
  // Fields the object didn't have before: undoing removes them again.
  const added: string[] = [];
  let differs = false;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (!patchable(current.type, key)) throw new CommandError(`A ${current.type} object has no "${key}" to change.`);
    const before = fields[key];
    if (before === undefined) added.push(key);
    else previous[key] = before;
    if (!deepEqual(before, value)) differs = true;
  }
  const next = { ...current, ...patch } as Record<string, unknown>;
  for (const key of clear ?? []) {
    if (!patchable(current.type, key)) throw new CommandError(`A ${current.type} object has no "${key}" to change.`);
    if (fields[key] === undefined) continue;
    previous[key] = fields[key];
    delete next[key];
    differs = true;
  }
  if (!differs) return noChange(doc);
  return {
    doc: { ...doc, objects: { ...doc.objects, [cmd.id]: next as unknown as DocObject } },
    inverse: { type: "update", id: cmd.id, patch: previous as ObjectPatch, ...(added.length ? { clear: added } : {}) },
    changed: true,
  };
}

function applySetOrder(doc: WorkspaceDocument, cmd: Extract<Command, { type: "setOrder" }>): ApplyResult {
  const unique = new Set(cmd.order);
  const isPermutation =
    unique.size === cmd.order.length &&
    cmd.order.length === doc.order.length &&
    cmd.order.every((id) => objectOf(doc, id));
  if (!isPermutation) throw new CommandError("The new order must list every object exactly once.");
  if (deepEqual(cmd.order, doc.order)) return noChange(doc);
  return {
    doc: { ...doc, order: [...cmd.order] },
    inverse: { type: "setOrder", order: doc.order },
    changed: true,
  };
}

function applyBatch(doc: WorkspaceDocument, cmd: Extract<Command, { type: "batch" }>): ApplyResult {
  let current = doc;
  const inverses: Command[] = [];
  for (const sub of cmd.commands) {
    const result = applyCommand(current, sub);
    if (result.changed) {
      current = result.doc;
      inverses.unshift(result.inverse);
    }
  }
  if (inverses.length === 0) return noChange(doc);
  return { doc: current, inverse: { type: "batch", commands: inverses }, changed: true };
}

/** Pure: returns the new document and the command that undoes the change. */
export function applyCommand(doc: WorkspaceDocument, cmd: Command): ApplyResult {
  switch (cmd.type) {
    case "add":
      return applyAdd(doc, cmd);
    case "delete":
      return applyDelete(doc, cmd);
    case "update":
      return applyUpdate(doc, cmd);
    case "setOrder":
      return applySetOrder(doc, cmd);
    case "replace":
      if (cmd.doc === doc) return noChange(doc);
      return { doc: cmd.doc, inverse: { type: "replace", doc }, changed: true };
    case "batch":
      return applyBatch(doc, cmd);
  }
}
