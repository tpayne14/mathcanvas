import { deepEqual } from "./equality";
import type { DocObject, ObjectId, ObjectPatch, WorkspaceDocument } from "./types";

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
  | { readonly type: "update"; readonly id: ObjectId; readonly patch: ObjectPatch }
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
  text: new Set(["position", "rotation", "label", "style", "text", "fontSize"]),
  shape: new Set(["position", "rotation", "label", "style", "kind", "size", "points", "text"]),
  freehand: new Set(["position", "rotation", "label", "style", "size", "points"]),
  equation: new Set(["position", "rotation", "label", "style", "latex", "fontSize"]),
  graph: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "size",
    "functions",
    "plotPoints",
    "parameters",
    "viewport",
  ]),
};

function noChange(doc: WorkspaceDocument): ApplyResult {
  return { doc, inverse: { type: "batch", commands: [] }, changed: false };
}

function applyAdd(doc: WorkspaceDocument, cmd: Extract<Command, { type: "add" }>): ApplyResult {
  if (cmd.entries.length === 0) return noChange(doc);
  const objects = { ...doc.objects };
  const order = [...doc.order];
  for (const { object, index } of cmd.entries) {
    if (objects[object.id]) throw new CommandError(`An object with id "${object.id}" already exists.`);
    objects[object.id] = object;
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
  const targets = new Set(cmd.ids.filter((id) => doc.objects[id]));
  if (targets.size === 0) return noChange(doc);
  const objects = { ...doc.objects };
  // Record original positions so undo puts each object back at its old depth.
  const restored: { object: DocObject; index: number }[] = [];
  doc.order.forEach((id, index) => {
    if (targets.has(id)) restored.push({ object: doc.objects[id]!, index });
  });
  for (const id of targets) delete objects[id];
  return {
    doc: { ...doc, objects, order: doc.order.filter((id) => !targets.has(id)) },
    inverse: { type: "add", entries: restored },
    changed: true,
  };
}

function applyUpdate(doc: WorkspaceDocument, cmd: Extract<Command, { type: "update" }>): ApplyResult {
  const current = doc.objects[cmd.id];
  if (!current) throw new CommandError(`No object with id "${cmd.id}".`);
  const allowed = PATCHABLE[current.type];
  const previous: Record<string, unknown> = {};
  let differs = false;
  for (const [key, value] of Object.entries(cmd.patch)) {
    if (value === undefined) continue;
    if (!allowed.has(key)) throw new CommandError(`A ${current.type} object has no "${key}" to change.`);
    const before = (current as unknown as Record<string, unknown>)[key];
    previous[key] = before;
    if (!deepEqual(before, value)) differs = true;
  }
  if (!differs) return noChange(doc);
  const next = { ...current, ...cmd.patch } as DocObject;
  return {
    doc: { ...doc, objects: { ...doc.objects, [cmd.id]: next } },
    inverse: { type: "update", id: cmd.id, patch: previous as ObjectPatch },
    changed: true,
  };
}

function applySetOrder(doc: WorkspaceDocument, cmd: Extract<Command, { type: "setOrder" }>): ApplyResult {
  const unique = new Set(cmd.order);
  const isPermutation =
    unique.size === cmd.order.length &&
    cmd.order.length === doc.order.length &&
    cmd.order.every((id) => doc.objects[id]);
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
