import { checkLink, dropBrokenLinks, linkKey, withLink } from "./connections";
import { deepEqual } from "./equality";
import { balanceFollowUps, followTileLinks } from "./tileLink";
import {
  objectOf,
  pageOf,
  pagesOf,
  PAGE_NAME_MAX,
  PAGES_MAX,
  setObject,
  withoutGraphLink,
  withPages,
  type DocObject,
  type Link,
  type ObjectId,
  type ObjectPatch,
  type Page,
  type WorkspaceDocument,
} from "./types";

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
  /** Links a table or an equation to a graph (replacing any link it has). The only way a link is made. */
  | {
      readonly type: "linkGraph";
      readonly source: ObjectId;
      readonly graph: ObjectId;
      /** A table's y column is filled from the graph's function (G3). Missing: it's typed. */
      readonly fill?: boolean;
    }
  /** Takes a table's or equation's link to its graph away. The only way a link is removed besides deleting an end. */
  | { readonly type: "unlinkGraph"; readonly source: ObjectId }
  /** Joins two ports with a link of one of the three kinds (`connections.ts`), taking the place of the ones it replaces. */
  | { readonly type: "connect"; readonly link: Link }
  | { readonly type: "disconnect"; readonly link: Link }
  /** Adds a page (Track D): at `index` among the pages, or last. The only way a page is made. */
  | { readonly type: "addPage"; readonly page: Page; readonly index?: number }
  /**
   * Takes a page and everything on it away. The last page can't go. Undo brings the page and its objects back.
   * `only` takes just the page, leaving what names it where it is (the undo of adding a page that objects of a
   * page that was gone already name).
   */
  | { readonly type: "deletePage"; readonly id: ObjectId; readonly only?: true }
  | { readonly type: "renamePage"; readonly id: ObjectId; readonly name: string }
  /** Puts a page at `index` among the pages. */
  | { readonly type: "movePage"; readonly id: ObjectId; readonly index: number }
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
  note: new Set(["position", "rotation", "label", "style", "text", "fontSize", "size", "color"]),
  glossaryCard: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "term",
    "width",
    "fontSize",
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
    "fontSize",
    "link",
    "from",
    "to",
    "fromAnchor",
    "toAnchor",
  ]),
  freehand: new Set(["position", "rotation", "label", "style", "size", "points", "link"]),
  equation: new Set(["position", "rotation", "label", "style", "latex", "fontSize", "solving"]),
  system: new Set(["position", "rotation", "label", "style", "rows", "fontSize", "solving"]),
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
    "labelPlaces",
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
  table: new Set(["position", "rotation", "label", "style", "size", "cells", "fontSize", "layout"]),
  tiles: new Set([
    "position",
    "rotation",
    "label",
    "style",
    "pieces",
    "size",
    "matLayout",
    "variable",
    "equalsX",
    "frameAt",
    "balancedFrom",
    "unit",
    "equation",
  ]),
  xbox: new Set(["position", "rotation", "label", "style", "a", "b", "c", "entries", "unit", "equation"]),
  calculator: new Set(["position", "rotation", "label", "style", "angle", "lines", "input", "unit"]),
  // Grid math cannot be turned (its boxes sit on the board's grid); its rows are its whole content.
  gridMath: new Set(["position", "label", "style", "gridRows", "box"]),
  // A question box is moved and resized, and nothing more: it has no words of its own and isn't turned or renamed.
  // Its question and name change together when two boxes change places (an assignment's form).
  question: new Set(["position", "size", "questionId", "label"]),
  // A sticker is moved and resized: what it says is chosen when it is added.
  sticker: new Set(["position", "size"]),
  // A frame is a plain box with a name: it can't be turned or colored, as on Excalidraw's canvas.
  frame: new Set(["position", "label", "size"]),
};

/** Whether a field can be changed on this kind of object. Anything but a frame can be put in a frame. */
export function patchable(type: DocObject["type"], key: string): boolean {
  return (
    PATCHABLE[type].has(key) ||
    (key === "frameId" && type !== "frame") ||
    key === "locked" ||
    key === "onBackground" ||
    // An assignment's board: marks taken off, and what a teacher leaves for students to change.
    key === "byStudent" ||
    (key === "studentsMayChange" && type !== "question" && type !== "sticker")
  );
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
  // A link is made only by linkGraph, to a graph that's there once the whole command is applied.
  for (const { object } of cmd.entries) {
    const target = graphLinkOf(object);
    if (target !== undefined && objectOf({ objects }, target)?.type !== "graph")
      throw new CommandError(`"${object.id}" is linked to "${target}", which is not a graph on the board.`);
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
  // A table or equation linked to a deleted graph is no longer linked; undo links it again.
  const unlinked: Command[] = [];
  for (const id of doc.order) {
    const obj = objectOf({ objects }, id);
    const graph = obj ? graphLinkOf(obj) : undefined;
    if (!obj || graph === undefined || !targets.has(graph)) continue;
    setObject(objects, id, withoutGraphLink(obj));
    unlinked.push({ type: "linkGraph", source: id, graph, ...(fills(obj) ? { fill: true } : {}) });
  }
  const readd: Command = { type: "add", entries: restored };
  const after = [...released, ...unlinked];
  return {
    doc: { ...doc, objects, order: doc.order.filter((id) => !targets.has(id)) },
    inverse: after.length ? { type: "batch", commands: [readd, ...after] } : readd,
    changed: true,
  };
}

function applyUpdate(doc: WorkspaceDocument, cmd: Extract<Command, { type: "update" }>): ApplyResult {
  const current = objectOf(doc, cmd.id);
  if (!current) throw new CommandError(`No object with id "${cmd.id}".`);
  // `frameId: null` takes the object out of its frame: the field goes, as missing means "in no frame".
  // `link: null` likewise takes its link away, and `locked: null` unlocks it, and `onBackground: null` takes it off the background.
  const { frameId, link, locked, onBackground, ...rest } = cmd.patch;
  const patch: ObjectPatch = {
    ...rest,
    ...(frameId === null || frameId === undefined ? {} : { frameId }),
    ...(link === null || link === undefined ? {} : { link }),
    ...(locked === true ? { locked } : {}),
    ...(onBackground === true ? { onBackground } : {}),
  };
  const nulled = [
    ...(frameId === null ? ["frameId"] : []),
    ...(link === null ? ["link"] : []),
    ...(locked === null ? ["locked"] : []),
    ...(onBackground === null ? ["onBackground"] : []),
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

/** The graph a table or equation is linked to, if it is one and has a link. */
export function graphLinkOf(obj: DocObject): ObjectId | undefined {
  return obj.type === "table" || obj.type === "equation" || obj.type === "system" ? obj.graphLink : undefined;
}

/** Whether a table's y column is filled from its graph. */
const fills = (obj: DocObject) => obj.type === "table" && obj.fillY === true;

function applyLinkGraph(doc: WorkspaceDocument, cmd: Extract<Command, { type: "linkGraph" }>): ApplyResult {
  const source = objectOf(doc, cmd.source);
  if (!source) throw new CommandError(`No object with id "${cmd.source}".`);
  if (source.type !== "table" && source.type !== "equation" && source.type !== "system")
    throw new CommandError("Only a table, an equation or a system can be linked to a graph.");
  if (objectOf(doc, cmd.graph)?.type !== "graph") throw new CommandError(`"${cmd.graph}" is not a graph on the board.`);
  if (cmd.fill && source.type !== "table")
    throw new CommandError("Only a table's y column can be filled from a graph.");
  const fill = Boolean(cmd.fill);
  if (source.graphLink === cmd.graph && fills(source) === fill) return noChange(doc);
  const objects = { ...doc.objects };
  const { fillY: _was, ...bare } = source as DocObject & { fillY?: true };
  setObject(objects, cmd.source, { ...bare, graphLink: cmd.graph, ...(fill ? { fillY: true } : {}) } as DocObject);
  return {
    doc: { ...doc, objects },
    inverse:
      source.graphLink === undefined
        ? { type: "unlinkGraph", source: cmd.source }
        : { type: "linkGraph", source: cmd.source, graph: source.graphLink, ...(fills(source) ? { fill: true } : {}) },
    changed: true,
  };
}

function applyUnlinkGraph(doc: WorkspaceDocument, cmd: Extract<Command, { type: "unlinkGraph" }>): ApplyResult {
  const source = objectOf(doc, cmd.source);
  if (!source) throw new CommandError(`No object with id "${cmd.source}".`);
  const graph = graphLinkOf(source);
  if (graph === undefined) return noChange(doc);
  const objects = { ...doc.objects };
  setObject(objects, cmd.source, withoutGraphLink(source));
  return {
    doc: { ...doc, objects },
    inverse: { type: "linkGraph", source: cmd.source, graph, ...(fills(source) ? { fill: true } : {}) },
    changed: true,
  };
}

/** Whether the board has this page (the default one counts on a board with no `pages`). */
function hasPage(doc: WorkspaceDocument, id: ObjectId): boolean {
  return pagesOf(doc).some((p) => p.id === id);
}

function applyAddPage(doc: WorkspaceDocument, cmd: Extract<Command, { type: "addPage" }>): ApplyResult {
  const { page } = cmd;
  const pages = pagesOf(doc);
  if (typeof page.id !== "string" || page.id === "") throw new CommandError("A page needs an id.");
  if (hasPage(doc, page.id)) throw new CommandError(`A page with id "${page.id}" already exists.`);
  if (typeof page.name !== "string" || page.name.length > PAGE_NAME_MAX)
    throw new CommandError(`A page's name is at most ${PAGE_NAME_MAX} characters.`);
  if (pages.length >= PAGES_MAX) throw new CommandError(`A board has at most ${PAGES_MAX} pages.`);
  const at = cmd.index === undefined ? pages.length : Math.max(0, Math.min(Math.trunc(cmd.index), pages.length));
  const next = [...pages.slice(0, at), page, ...pages.slice(at)];
  return { doc: withPages(doc, next), inverse: { type: "deletePage", id: page.id, only: true }, changed: true };
}

function applyDeletePage(doc: WorkspaceDocument, cmd: Extract<Command, { type: "deletePage" }>): ApplyResult {
  const pages = pagesOf(doc);
  const at = pages.findIndex((p) => p.id === cmd.id);
  if (at < 0) throw new CommandError(`No page with id "${cmd.id}".`);
  if (pages.length === 1) throw new CommandError("The last page of a board can't be deleted.");
  const page = pages[at]!;
  const ids = cmd.only ? [] : doc.order.filter((id) => pageOf(doc, objectOf(doc, id)!) === cmd.id);
  // Its objects go first (so a frame's contents and a graph's links are let go as a delete does), then the page.
  const removed = ids.length ? applyDelete(doc, { type: "delete", ids }) : undefined;
  const base = removed ? removed.doc : doc;
  const next = pages.filter((p) => p.id !== cmd.id);
  const restore: Command = { type: "addPage", page, index: at };
  return {
    doc: withPages(base, next),
    inverse: removed ? { type: "batch", commands: [restore, removed.inverse] } : restore,
    changed: true,
  };
}

function applyRenamePage(doc: WorkspaceDocument, cmd: Extract<Command, { type: "renamePage" }>): ApplyResult {
  const pages = pagesOf(doc);
  const page = pages.find((p) => p.id === cmd.id);
  if (!page) throw new CommandError(`No page with id "${cmd.id}".`);
  if (typeof cmd.name !== "string" || cmd.name.length > PAGE_NAME_MAX)
    throw new CommandError(`A page's name is at most ${PAGE_NAME_MAX} characters.`);
  if (page.name === cmd.name) return noChange(doc);
  return {
    doc: withPages(
      doc,
      pages.map((p) => (p.id === cmd.id ? { ...p, name: cmd.name } : p)),
    ),
    inverse: { type: "renamePage", id: cmd.id, name: page.name },
    changed: true,
  };
}

function applyMovePage(doc: WorkspaceDocument, cmd: Extract<Command, { type: "movePage" }>): ApplyResult {
  const pages = pagesOf(doc);
  const from = pages.findIndex((p) => p.id === cmd.id);
  if (from < 0) throw new CommandError(`No page with id "${cmd.id}".`);
  const to = Math.max(0, Math.min(Math.trunc(cmd.index), pages.length - 1));
  if (to === from) return noChange(doc);
  const rest = pages.filter((p) => p.id !== cmd.id);
  const next = [...rest.slice(0, to), pages[from]!, ...rest.slice(to)];
  return { doc: withPages(doc, next), inverse: { type: "movePage", id: cmd.id, index: from }, changed: true };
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

function applyConnect(doc: WorkspaceDocument, cmd: Extract<Command, { type: "connect" }>): ApplyResult {
  const checked = checkLink(doc, cmd.link);
  if (!checked.ok) throw new CommandError(checked.reason);
  if (doc.links && Object.hasOwn(doc.links, linkKey(cmd.link))) return noChange(doc);
  let next = doc;
  for (const old of checked.replaces) next = withLink(next, old, false);
  next = withLink(next, cmd.link, true);
  return {
    doc: next,
    inverse: {
      type: "batch",
      commands: [
        { type: "disconnect", link: cmd.link },
        ...checked.replaces.map((link) => ({ type: "connect" as const, link })),
      ],
    },
    changed: true,
  };
}

function applyDisconnect(doc: WorkspaceDocument, cmd: Extract<Command, { type: "disconnect" }>): ApplyResult {
  const key = linkKey(cmd.link);
  // A mat saved before Track O names its equation in a field of its own: that is the link, and it goes with it.
  const mat = objectOf(doc, cmd.link.to.object);
  if (
    (!doc.links || !Object.hasOwn(doc.links, key)) &&
    mat?.type === "tiles" &&
    mat.equation !== undefined &&
    mat.equation === cmd.link.from.object
  ) {
    return applyUpdate(doc, { type: "update", id: mat.id, patch: {}, clear: ["equation"] });
  }
  if (!doc.links || !Object.hasOwn(doc.links, key)) return noChange(doc);
  return {
    doc: withLink(doc, doc.links[key]!, false),
    inverse: { type: "connect", link: doc.links[key]! },
    changed: true,
  };
}

/**
 * Pure: returns the new document and the command that undoes the change. A link one of whose ends the change took
 * away (an object deleted, a function removed, a column dropped) goes with it, and undoing connects it again.
 */
export function applyCommand(doc: WorkspaceDocument, cmd: Command): ApplyResult {
  const result = applyCommandOnly(doc, cmd);
  if (!result.changed) return result;
  let current = result;
  if (result.doc.links) {
    const { doc: kept, dropped } = dropBrokenLinks(result.doc);
    if (dropped.length > 0)
      current = {
        doc: kept,
        inverse: {
          type: "batch",
          commands: [result.inverse, ...dropped.map((link) => ({ type: "connect" as const, link }))],
        },
        changed: true,
      };
  }
  return withTileFollowing(doc, current);
}

/**
 * A mat of tiles and its equation follow each other (Track O, step O4): when the change touched one end of such a
 * link, the other end is updated in the same step, so one undo takes both back. The follow-ups are made here
 * directly (not through `applyCommand`), so they can't follow each other round again.
 */
function withTileFollowing(before: WorkspaceDocument, result: ApplyResult): ApplyResult {
  const { updates, fromEquation } = followTileLinks(before, result.doc);
  let current = result.doc;
  const inverses: Command[] = [];
  const make = (follow: readonly { id: string; patch: ObjectPatch; clear?: readonly string[] }[]) => {
    for (const f of follow) {
      const applied = applyUpdate(current, {
        type: "update",
        id: f.id,
        patch: f.patch,
        ...(f.clear ? { clear: f.clear } : {}),
      });
      if (!applied.changed) continue;
      current = applied.doc;
      inverses.unshift(applied.inverse);
    }
  };
  make(updates);
  // An equation mat's baseline moves with each balanced step, once the mat's tiles are settled.
  make(balanceFollowUps(before, current, fromEquation));
  if (inverses.length === 0) return result;
  return { doc: current, inverse: { type: "batch", commands: [...inverses, result.inverse] }, changed: true };
}

function applyCommandOnly(doc: WorkspaceDocument, cmd: Command): ApplyResult {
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
    case "linkGraph":
      return applyLinkGraph(doc, cmd);
    case "unlinkGraph":
      return applyUnlinkGraph(doc, cmd);
    case "connect":
      return applyConnect(doc, cmd);
    case "disconnect":
      return applyDisconnect(doc, cmd);
    case "addPage":
      return applyAddPage(doc, cmd);
    case "deletePage":
      return applyDeletePage(doc, cmd);
    case "renamePage":
      return applyRenamePage(doc, cmd);
    case "movePage":
      return applyMovePage(doc, cmd);
    case "batch":
      return applyBatch(doc, cmd);
  }
}
