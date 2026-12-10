import { graphLinkOf, type Command } from "./commands";
import { linkedFunctions } from "./linkedFunctions";
import { readTableRows, viewportAround } from "./tablePoints";
import { deepEqual } from "./equality";
import { createEquation, createGeometry, createGraph, createPicture, createShape, createText } from "./factories";
import { createGeometryActions, type GeometryActions } from "./geometryActions";
import {
  capitalized,
  createFrameActions,
  frameChangeLabel,
  theObjectsInIt,
  withFrameContents,
  withoutCopiedFrameNames,
  type FrameActions,
} from "./frameActions";
import { frameContents } from "./frames";
import { canLink, linkName, webLink } from "./links";
import { withBindings } from "./bindings";
import { formatPoint, roundForDisplay, scalePoints } from "./geometry";
import { createMathActions, type MathActions } from "./mathActions";
import { displayName, nextAutoLabel } from "./naming";
import { colorName, widthName } from "./palette";
import { styleParts } from "./style";
import type { WorkspaceStore } from "./store";
import {
  type DocObject,
  type GraphDisplay,
  isLineKind,
  type ObjectId,
  objectOf,
  type ObjectPatch,
  type ObjectStyle,
  type Point,
  type ShapeKind,
  type Size,
  type WorkspaceDocument,
} from "./types";

/**
 * A change reported by a view (the canvas) in document terms. The view does not
 * know about commands or history; `applyChanges` turns these into one undoable step.
 */
export type ObjectChange =
  | { readonly kind: "add"; readonly object: DocObject }
  | { readonly kind: "update"; readonly id: ObjectId; readonly patch: ObjectPatch }
  | { readonly kind: "delete"; readonly id: ObjectId }
  | { readonly kind: "reorder"; readonly order: readonly ObjectId[] };

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Said when a picture is added: its name, and a nudge to describe it if it isn't. */
function pictureAdded(obj: DocObject): string {
  const alt = obj.type === "image" ? obj.alt.trim() : "";
  return alt
    ? `Added ${displayName(obj)}, showing “${alt}”`
    : `Added ${displayName(obj)}. Describe it in the details panel so it can be read aloud`;
}

function verbForPatch(patch: ObjectPatch): string {
  // Going into or out of a frame is said separately (see frameChangeLabel).
  const keys = Object.keys(patch).filter((k) => k !== "label" && k !== "frameId");
  if (keys.length === 0) return "Renamed";
  if (keys.every((k) => k === "position")) return "Moved";
  if (keys.every((k) => k === "rotation")) return "Rotated";
  if (keys.every((k) => k === "locked")) return patch.locked ? "Locked" : "Unlocked";
  if (keys.every((k) => k === "bold" || k === "italic" || k === "underline")) return "Restyled";
  if (keys.every((k) => k === "style")) return "Restyled";
  if (keys.every((k) => k === "text")) return "Edited";
  if (keys.every((k) => k === "kind")) return "Changed shape of";
  if (keys.every((k) => k === "latex")) return "Edited";
  if (keys.every((k) => k === "plotPoints")) return "Moved points on";
  if (keys.every((k) => k === "viewport")) return "Changed the view of";
  if (keys.every((k) => k === "center" || k === "unit")) return "Changed the view of";
  if (keys.some((k) => k === "functions" || k === "parameters")) return "Changed";
  if (keys.some((k) => k === "size" || k === "points" || k === "fontSize")) {
    return keys.includes("text") ? "Edited" : "Resized";
  }
  return "Changed";
}

/** Assigns automatic labels ("Rectangle 2") to new objects that have none. */
function withAutoLabels(doc: WorkspaceDocument, objects: readonly DocObject[]): DocObject[] {
  let scratch = doc;
  return objects.map((obj) => {
    const labeled = obj.label ? obj : { ...obj, label: nextAutoLabel(scratch, obj) };
    scratch = {
      ...scratch,
      objects: { ...scratch.objects, [labeled.id]: labeled },
      order: [...scratch.order, labeled.id],
    };
    return labeled;
  });
}

export interface WorkspaceActions extends MathActions, FrameActions, GeometryActions {
  addText(input: { text: string; position: Point; fontSize?: number; label?: string }): DocObject;
  addShape(input: { kind: ShapeKind; position: Point; size?: Size; text?: string; label?: string }): DocObject;
  addEquation(input: { latex: string; position: Point; fontSize?: number; label?: string }): DocObject;
  addGraph(input: {
    position: Point;
    functions?: readonly string[];
    size?: Size;
    label?: string;
    /** A number line, or a graph on the plane; missing, decided by its first function. */
    display?: GraphDisplay;
    /** How big its numbers are, in board units; missing: the default. */
    textSize?: number;
  }): DocObject;
  /** Links a table to a graph: its rows plot there. One undo step. False if it changed nothing. */
  linkGraph(source: ObjectId, graph: ObjectId, fill?: boolean): boolean;
  /** Takes a table's or equation's link to its graph away. One undo step. */
  unlinkGraph(source: ObjectId): boolean;
  /**
   * Makes a new graph beside a table, showing its points, and links the table to it, in one undo step.
   * Returns the new graph, or null if there's no such table.
   */
  linkToNewGraph(table: ObjectId, fill?: boolean): DocObject | null;
  /** A new, empty geometry object, to add shapes to in Geometry mode. */
  addGeometry(input: { position: Point; size?: Size; textSize?: number; label?: string }): DocObject;
  /**
   * Takes a geometry with no shapes off the board (Geometry mode was left
   * without adding any). Added just before (its adding is the last change), it's
   * as if it was never added; otherwise removing it is an undo step of its own.
   * False if it has shapes, or isn't there.
   */
  dropEmptyGeometry(id: ObjectId): boolean;
  addPicture(input: { position: Point; src: string; size: Size; alt?: string; label?: string }): DocObject;
  /** A picture's description (its alt text), read by screen readers and read-aloud. */
  describePicture(id: ObjectId, alt: string): boolean;
  /**
   * Links objects to a web or email address (as typed: "example.com" works), or
   * takes their links away (null or ""). Only text, shapes, drawings and
   * pictures take one. False if nothing changed or the address isn't one.
   */
  setLink(ids: readonly ObjectId[], link: string | null): boolean;
  addObjects(objects: readonly DocObject[], label?: string): DocObject[];
  update(id: ObjectId, patch: ObjectPatch, label?: string): boolean;
  setText(id: ObjectId, text: string): boolean;
  rename(id: ObjectId, label: string): boolean;
  moveTo(id: ObjectId, position: Point): boolean;
  moveBy(ids: readonly ObjectId[], dx: number, dy: number): boolean;
  resize(id: ObjectId, size: Size): boolean;
  rotate(id: ObjectId, degrees: number): boolean;
  setStyle(id: ObjectId, style: Partial<ObjectStyle>): boolean;
  /** Colors, fills or widens several objects in one step; each only takes the parts it has. */
  restyle(ids: readonly ObjectId[], style: Partial<ObjectStyle>): boolean;
  setFontSize(id: ObjectId, fontSize: number): boolean;
  remove(ids: readonly ObjectId[]): boolean;
  /** Edits reported by the canvas, as one step; `coalesce` merges a run of them (arrow-key moves) into one. */
  applyChanges(changes: readonly ObjectChange[], options?: { coalesce?: string }): boolean;
  replaceDocument(doc: WorkspaceDocument, label: string): boolean;
  clear(): boolean;
  undo(): boolean;
  redo(): boolean;
  select(ids: readonly ObjectId[]): void;
}

/** How far a graph made for a table sits from its right edge, in board units. */
const NEW_GRAPH_GAP = 40;

export function createActions(store: WorkspaceStore): WorkspaceActions {
  const doc = () => store.getState().doc;
  const get = (id: ObjectId) => objectOf(doc(), id);
  // Every change carries what joined arrows and lines need to follow it (bindings.ts), in the same undo step.
  const execute = (command: Command, label: string, select?: readonly ObjectId[]) =>
    store.getState().execute(withBindings(doc(), command), label, select ? { select } : undefined);

  const actions: WorkspaceActions = {
    ...createMathActions({
      get,
      execute: (command, label, coalesce) =>
        store.getState().execute(command, label, coalesce ? { coalesce } : undefined),
      autoLabel: (obj) => nextAutoLabel(doc(), obj),
      linked: (graph) => linkedFunctions(doc(), graph),
    }),
    ...createFrameActions({ doc, execute }),
    ...createGeometryActions({
      get,
      execute: (command, label, coalesce) =>
        store.getState().execute(withBindings(doc(), command), label, coalesce ? { coalesce } : undefined),
    }),

    addText(input) {
      const obj = createText(input);
      actions.addObjects([obj], `Added text ${obj.text.trim() ? `“${displayName(obj)}”` : ""}`.trim());
      return get(obj.id) ?? obj;
    },

    addShape(input) {
      const obj = createShape(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    addEquation(input) {
      const obj = createEquation(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    addPicture(input) {
      const obj = createPicture(input);
      const [added] = actions.addObjects([obj], pictureAdded(withAutoLabels(doc(), [obj])[0]!));
      return added ?? obj;
    },

    describePicture(id, alt) {
      const obj = get(id);
      if (obj?.type !== "image" || obj.alt === alt) return false;
      const said = alt.trim()
        ? `Described ${displayName(obj)} as “${alt.trim()}”`
        : `Removed the description of ${displayName(obj)}`;
      return execute({ type: "update", id, patch: { alt } }, said);
    },

    setLink(ids, typed) {
      const targets = ids.map(get).filter((o): o is DocObject => Boolean(o && canLink(o)));
      const link = typed?.trim() ? webLink(typed) : null;
      if (!targets.length || (typed?.trim() && !link)) return false;
      const changing = targets.filter((o) => (o.link ?? null) !== link);
      if (!changing.length) return false;
      const commands: Command[] = changing.map((o) => ({ type: "update", id: o.id, patch: { link } }));
      const named = changing.length === 1 ? displayName(changing[0]!) : `${changing.length} objects`;
      const said = link ? `Linked ${named} to ${linkName(link)}` : `Removed the link from ${named}`;
      return execute(commands.length === 1 ? commands[0]! : { type: "batch", commands }, said);
    },

    addGraph(input) {
      const obj = createGraph(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    linkGraph(source, graph, fill = false) {
      const obj = get(source);
      const target = get(graph);
      if (!obj || target?.type !== "graph") return false;
      const filled = fill && obj.type === "table";
      return execute(
        { type: "linkGraph", source, graph, ...(filled ? { fill: true } : {}) },
        `Linked ${displayName(obj)} to ${displayName(target)}${filled ? ", its y column filled from the graph" : ""}`,
        [source],
      );
    },

    unlinkGraph(source) {
      const obj = get(source);
      const graph = obj && graphLinkOf(obj);
      if (!obj || graph === undefined) return false;
      const target = get(graph);
      return execute(
        { type: "unlinkGraph", source },
        `Unlinked ${displayName(obj)}${target ? ` from ${displayName(target)}` : ""}`,
        [source],
      );
    },

    linkToNewGraph(tableId, fill = false) {
      const table = get(tableId);
      if (table?.type !== "table") return null;
      const viewport = viewportAround(readTableRows(table.cells).points);
      const [graph] = withAutoLabels(doc(), [
        createGraph({
          position: { x: table.position.x + table.size.width + NEW_GRAPH_GAP, y: table.position.y },
          display: "plane",
          ...(viewport ? { viewport } : {}),
        }),
      ]);
      execute(
        {
          type: "batch",
          commands: [
            { type: "add", entries: [{ object: graph! }] },
            { type: "linkGraph", source: tableId, graph: graph!.id, ...(fill ? { fill: true } : {}) },
          ],
        },
        `Made ${displayName(graph!)} for ${displayName(table)}`,
        [tableId],
      );
      return get(graph!.id) ?? graph!;
    },

    addGeometry(input) {
      const obj = createGeometry(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    dropEmptyGeometry(id) {
      const geo = get(id);
      if (geo?.type !== "geometry" || geo.figures.length) return false;
      const label = `Removed ${displayName(geo)}: it had no shapes`;
      const last = store.getState().past.at(-1)?.command;
      if (last?.type === "add" && last.entries.length === 1 && last.entries[0]!.object.id === id)
        return store.getState().discard(label);
      return execute({ type: "delete", ids: [id] }, label);
    },

    addObjects(objects, label) {
      if (objects.length === 0) return [];
      const labeled = withAutoLabels(doc(), objects);
      const only = labeled[0]!;
      const text =
        label ??
        (labeled.length === 1
          ? `Added ${only.type === "text" ? "text" : only.type === "equation" ? "equation" : ""} ${displayName(only)}`.replace(
              /\s+/g,
              " ",
            )
          : `Added ${plural(labeled.length, "object")}`);
      execute(
        { type: "add", entries: labeled.map((object) => ({ object })) },
        text,
        labeled.map((o) => o.id),
      );
      return labeled;
    },

    update(id, patch, label) {
      const obj = get(id);
      if (!obj) return false;
      return execute({ type: "update", id, patch }, label ?? `${verbForPatch(patch)} ${displayName(obj)}`);
    },

    setText(id, text) {
      const obj = get(id);
      if (!obj || (obj.type !== "text" && obj.type !== "shape")) return false;
      return execute({ type: "update", id, patch: { text } }, `Changed text of ${displayName(obj)}`);
    },

    rename(id, label) {
      const obj = get(id);
      if (!obj) return false;
      const clean = label.trim();
      const said = clean ? `Renamed to ${clean}` : `Removed the name of ${displayName(obj)}`;
      return execute({ type: "update", id, patch: { label: clean } }, said);
    },

    moveTo(id, position) {
      const obj = get(id);
      if (!obj) return false;
      // A frame takes what's in it along, as it does on the canvas.
      if (obj.type === "frame") return actions.moveBy([id], position.x - obj.position.x, position.y - obj.position.y);
      return execute(
        { type: "update", id, patch: { position } },
        `Moved ${displayName(obj)} to ${formatPoint(position)}`,
      );
    },

    moveBy(ids, dx, dy) {
      // A frame takes what's in it along, as it does on the canvas.
      const targets = withFrameContents(doc(), ids)
        .map(get)
        .filter((o): o is DocObject => Boolean(o));
      if (targets.length === 0) return false;
      const asked = ids.map(get).filter((o): o is DocObject => Boolean(o));
      const frame = asked.length === 1 && asked[0]!.type === "frame" ? asked[0]! : undefined;
      const commands: Command[] = targets.map((o) => ({
        type: "update",
        id: o.id,
        patch: { position: { x: o.position.x + dx, y: o.position.y + dy } },
      }));
      const only = frame ?? targets[0]!;
      const to = `Moved ${displayName(only)} to ${formatPoint({ x: only.position.x + dx, y: only.position.y + dy })}`;
      const label =
        targets.length === 1
          ? to
          : frame
            ? `${to}, with ${theObjectsInIt(targets.length - 1)}`
            : `Moved ${plural(targets.length, "object")}`;
      return execute({ type: "batch", commands }, label);
    },

    resize(id, size) {
      const obj = get(id);
      if (!obj || obj.type === "text" || obj.type === "equation") return false;
      const clean = { width: Math.max(0, size.width), height: Math.max(0, size.height) };
      const usesPoints = obj.type === "freehand" || (obj.type === "shape" && isLineKind(obj.kind));
      const patch: ObjectPatch = usesPoints ? { size: clean, points: scalePoints(obj.points, clean) } : { size: clean };
      return execute(
        { type: "update", id, patch },
        `Resized ${displayName(obj)} to ${roundForDisplay(clean.width)} by ${roundForDisplay(clean.height)}`,
      );
    },

    rotate(id, degrees) {
      const obj = get(id);
      // Frames can't be turned, on the canvas or here.
      if (!obj || obj.type === "frame") return false;
      const rotation = ((degrees % 360) + 360) % 360;
      return execute(
        { type: "update", id, patch: { rotation } },
        `Rotated ${displayName(obj)} to ${Math.round(rotation)} degrees`,
      );
    },

    setStyle(id, style) {
      const obj = get(id);
      if (!obj || obj.type === "frame") return false;
      return execute(
        { type: "update", id, patch: { style: { ...obj.style, ...style } } },
        `Restyled ${displayName(obj)}`,
      );
    },

    restyle(ids, style) {
      const commands: Command[] = [];
      const changed: DocObject[] = [];
      for (const id of ids) {
        const obj = get(id);
        if (!obj) continue;
        const parts = styleParts(obj);
        const next: ObjectStyle = {
          stroke: parts.stroke && style.stroke !== undefined ? style.stroke : obj.style.stroke,
          fill: parts.fill && style.fill !== undefined ? style.fill : obj.style.fill,
          strokeWidth: parts.width && style.strokeWidth !== undefined ? style.strokeWidth : obj.style.strokeWidth,
        };
        if (deepEqual(next, obj.style)) continue;
        commands.push({ type: "update", id, patch: { style: next } });
        changed.push(obj);
      }
      if (commands.length === 0) return false;
      const target = changed.length === 1 ? displayName(changed[0]!) : plural(changed.length, "object");
      const keys = Object.keys(style);
      const label =
        keys.length !== 1
          ? `Restyled ${target}`
          : style.stroke !== undefined
            ? `Colored ${target} ${colorName(style.stroke)}`
            : style.fill !== undefined
              ? style.fill === null
                ? `Removed the fill from ${target}`
                : `Filled ${target} ${colorName(style.fill)}`
              : `Made the lines of ${target} ${widthName(style.strokeWidth!)}`;
      return execute(commands.length === 1 ? commands[0]! : { type: "batch", commands }, label);
    },

    setFontSize(id, fontSize) {
      const obj = get(id);
      if (!obj || (obj.type !== "text" && obj.type !== "equation")) return false;
      return execute(
        { type: "update", id, patch: { fontSize } },
        `Set text size of ${displayName(obj)} to ${fontSize}`,
      );
    },

    remove(ids) {
      const targets = ids.map(get).filter((o): o is DocObject => Boolean(o));
      if (targets.length === 0) return false;
      let label =
        targets.length === 1 ? `Deleted ${displayName(targets[0]!)}` : `Deleted ${plural(targets.length, "object")}`;
      // What was in a deleted frame stays on the board (see applyDelete); say so.
      const doomed = new Set(targets.map((o) => o.id));
      const kept = targets
        .filter((o) => o.type === "frame")
        .flatMap((f) => frameContents(doc(), f.id))
        .filter((o) => !doomed.has(o.id));
      if (kept.length) label += `. ${capitalized(theObjectsInIt(kept.length))} stayed on the board`;
      return execute({ type: "delete", ids: targets.map((o) => o.id) }, label);
    },

    applyChanges(changes, options) {
      const current = doc();
      // Views may report against a slightly older document; drop what no longer applies.
      const adds = withAutoLabels(
        current,
        withoutCopiedFrameNames(
          current,
          changes.flatMap((c) => (c.kind === "add" && !objectOf(current, c.object.id) ? [c.object] : [])),
        ),
      );
      const updates = changes.filter(
        (c): c is Extract<ObjectChange, { kind: "update" }> => c.kind === "update" && Boolean(objectOf(current, c.id)),
      );
      const deletes = changes.filter(
        (c): c is Extract<ObjectChange, { kind: "delete" }> => c.kind === "delete" && Boolean(objectOf(current, c.id)),
      );
      const reorder = [...changes].reverse().find((c) => c.kind === "reorder");

      const commands: Command[] = [];
      if (adds.length) commands.push({ type: "add", entries: adds.map((object) => ({ object })) });
      for (const u of updates) commands.push({ type: "update", id: u.id, patch: u.patch });
      if (deletes.length) commands.push({ type: "delete", ids: deletes.map((d) => d.id) });
      if (reorder) {
        const deleted = new Set(deletes.map((d) => d.id));
        const finalIds = [...current.order.filter((id) => !deleted.has(id)), ...adds.map((a) => a.id)];
        const finalSet = new Set(finalIds);
        const wanted = reorder.order.filter((id) => finalSet.has(id));
        const wantedSet = new Set(wanted);
        const order = [...wanted, ...finalIds.filter((id) => !wantedSet.has(id))];
        commands.push({ type: "setOrder", order });
      }
      if (commands.length === 0) return false;

      let label: string;
      const total = adds.length + updates.length + deletes.length;
      const framed = frameChangeLabel(current, { adds, updates, deletes: deletes.map((d) => d.id) }, verbForPatch);
      if (framed) {
        label = framed;
      } else if (total === 0) {
        label = "Changed the stacking order";
      } else if (adds.length === 1 && total === 1) {
        const added = adds[0]!;
        label =
          added.type === "text"
            ? `Added text ${displayName(added)}`
            : added.type === "image"
              ? pictureAdded(added)
              : `Drew ${displayName(added)}`;
      } else if (deletes.length === 1 && total === 1) {
        label = `Deleted ${displayName(objectOf(current, deletes[0]!.id)!)}`;
      } else if (updates.length === 1 && total === 1) {
        const u = updates[0]!;
        label = `${verbForPatch(u.patch)} ${displayName(objectOf(current, u.id)!)}`;
      } else if (updates.length === total && updates.every((u) => verbForPatch(u.patch) === "Moved")) {
        label = `Moved ${plural(total, "object")}`;
      } else if (adds.length === total) {
        label = `Added ${plural(total, "object")}`;
      } else if (deletes.length === total) {
        label = `Deleted ${plural(total, "object")}`;
      } else {
        label = `Changed ${plural(total, "object")}`;
      }
      if (options?.coalesce) {
        return store.getState().execute(withBindings(current, { type: "batch", commands }), label, options);
      }
      return execute({ type: "batch", commands }, label);
    },

    replaceDocument(next, label) {
      return execute({ type: "replace", doc: next }, label, []);
    },

    clear() {
      const current = doc();
      if (current.order.length === 0) return false;
      return execute({ type: "replace", doc: { ...current, objects: {}, order: [] } }, "Cleared the board", []);
    },

    undo: () => store.getState().undo(),
    redo: () => store.getState().redo(),
    select: (ids) => store.getState().select(ids),
  };

  return actions;
}
