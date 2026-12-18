/**
 * The bridge between the plain document and its Yjs form (docs/yjs-plan.md,
 * section 2). The store (`store.ts`) keeps its document in a Y.Doc of this shape.
 *
 * The shape of a board's Y.Doc:
 * - `meta`, a Y.Map: `schemaVersion: 1`.
 * - `objects`, a Y.Map holding one Y.Map per object, keyed by its id. Each
 *   top-level field is one key holding plain JSON, replaced whole. A geometry's
 *   `geoPoints` and `figures` are kept together under one key, `geoContent`, so
 *   a figure never names a point that isn't there. A shape's `kind` and `points`
 *   are kept together the same way, under `shapeContent`, so two people's edits
 *   never merge into a line or arrow without its points. Boards saved before
 *   that have `kind` and `points` as keys of their own; they're still read, and
 *   the next change to either moves them under `shapeContent`.
 * - `pages`, a Y.Map beside it with one small Y.Map per page, keyed by its id: its `name` and its `z`, a
 *   fractional index, as objects have. Empty for a board with one unnamed default page (every board saved
 *   before pages), so those boards are written and read as they always were. An object's `page` is one of its
 *   own keys, like any other.
 * - Each object's `z` key: its place in the stacking order, a fractional index
 *   (`fractional-indexing`). It isn't a field of DocObject; `order` is the ids
 *   sorted by `z`, then by id.
 *
 * Every object read back goes through validateObject, so nothing unchecked
 * reaches the views.
 */
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import * as Y from "yjs";
import {
  type DocObject,
  type ObjectId,
  objectOf,
  type Page,
  PAGE_NAME_MAX,
  PAGES_MAX,
  type WorkspaceDocument,
  withPages,
} from "./types";
import { withValidLinks } from "./connections";
import {
  DocumentFormatError,
  keepFramesThatExist,
  keepBindingsThatExist,
  keepGraphLinksThatExist,
  validateObject,
} from "./validate";

/** The transaction origin of a whole document written by toYDoc (not something to undo). */
export const LOAD_ORIGIN = Symbol("mathcanvas load");

/** Keys in an object's Y.Map that aren't fields of DocObject. */
export const Z_KEY = "z";
export const GEO_CONTENT_KEY = "geoContent";
export const SHAPE_CONTENT_KEY = "shapeContent";
/** A shape's fields stored together under SHAPE_CONTENT_KEY (before it, keys of their own). */
export const SHAPE_CONTENT_FIELDS = ["kind", "points"] as const;
/**
 * A mat of tiles stores each tile under a key of its own, `piece:<id>`, holding that tile as plain JSON (replaced whole),
 * so two people moving, adding or taking away different tiles at once both keep their change. They are read back
 * into the object's `pieces`.
 */
export const PIECE_KEY_PREFIX = "piece:";
/**
 * A grid math block stores each row under a key of its own, `row:<id>`, holding `{ key, cells }` as plain JSON (replaced
 * whole), `key` being the row's fractional index, so two people writing in different rows, or adding rows, at once both
 * keep their work. They are read back into the object's `gridRows`, sorted by that key.
 */
export const ROW_KEY_PREFIX = "row:";

export function metaOf(ydoc: Y.Doc): Y.Map<unknown> {
  return ydoc.getMap("meta");
}

export function objectsOf(ydoc: Y.Doc): Y.Map<unknown> {
  return ydoc.getMap("objects");
}

export function pagesMapOf(ydoc: Y.Doc): Y.Map<unknown> {
  return ydoc.getMap("pages");
}

/**
 * `links`, a Y.Map beside `objects` and `pages`: one entry per link, keyed by `linkKey` (so two devices making the
 * same link make one), holding `{ from, to }` as plain JSON, replaced whole. Empty for a board with no links.
 */
export function linksMapOf(ydoc: Y.Doc): Y.Map<unknown> {
  return ydoc.getMap("links");
}

/** A page's Y.Map as it is stored. */
export function pageEntries(page: Page, z: string): [string, unknown][] {
  return [
    ["name", wellFormedText(page.name)],
    [Z_KEY, z],
  ];
}

/**
 * The pages in `ydoc` (or `pages`, a Y.Map of them), in order: by `z` (a missing or malformed one last), then
 * by id. An entry that isn't a page, or has no text for a name, is read as an unnamed page or left out; a name
 * too long is cut. Empty when the board has only the default page.
 */
export function readPages(pages: Y.Map<unknown>): Page[] {
  const read: { id: string; z: string | null; name: string }[] = [];
  for (const [id, value] of pages.entries()) {
    if (!(value instanceof Y.Map)) continue;
    const name: unknown = value.get("name");
    const z: unknown = value.get(Z_KEY);
    read.push({
      id,
      z: isOrderKey(z) ? z : null,
      name: typeof name === "string" ? name.slice(0, PAGE_NAME_MAX) : "",
    });
  }
  read.sort(compareOrder);
  return read.slice(0, PAGES_MAX).map(({ id, name }) => ({ id, name }));
}

/** Whether `key` is a fractional index that `fractional-indexing` accepts. */
export function isOrderKey(key: unknown): key is string {
  if (typeof key !== "string") return false;
  try {
    generateKeyBetween(key, null);
    return true;
  } catch {
    return false;
  }
}

/** A lone half of a UTF-16 surrogate pair. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Text as Yjs can encode it. Yjs writes strings as UTF-8, which turns a lone
 * surrogate into U+FFFD in the update but not in the Y.Doc that wrote it, so
 * the two would differ. Replacing it before writing keeps every copy the same.
 */
export function wellFormedText(text: string): string {
  return text.replace(LONE_SURROGATE, "\uFFFD");
}

/** A JSON value with every string (keys too) well formed; the same reference if nothing changes. */
export function wellFormed(value: unknown): unknown {
  if (typeof value === "string") return wellFormedText(value);
  if (Array.isArray(value)) {
    const items = value.map(wellFormed);
    return items.some((item, i) => item !== value[i]) ? items : value;
  }
  if (typeof value === "object" && value !== null) {
    let changed = false;
    const entries = Object.entries(value).map(([k, v]) => {
      const entry = [wellFormedText(k), wellFormed(v)] as const;
      if (entry[0] !== k || entry[1] !== v) changed = true;
      return entry;
    });
    return changed ? Object.fromEntries(entries) : value;
  }
  return value;
}

/**
 * An object's fields as its Y.Map stores them: `undefined` fields are left out
 * (Yjs would keep them as keys), a geometry's `geoPoints` and `figures` become
 * one `geoContent` value, a shape's `kind` and `points` one `shapeContent` value, and text is made well formed (wellFormedText).
 * Everything else is stored as it is: Yjs keeps nested arrays, `-0` and nested
 * `undefined` as they were, in memory and through an encoded update.
 */
export function objectEntries(obj: DocObject): [string, unknown][] {
  const entries: [string, unknown][] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    if (obj.type === "geometry" && (key === "geoPoints" || key === "figures")) continue;
    if (obj.type === "shape" && (key === "kind" || key === "points")) continue;
    if (obj.type === "tiles" && key === "pieces") continue;
    if (obj.type === "gridMath" && key === "gridRows") continue;
    entries.push([key, wellFormed(value)]);
  }
  if (obj.type === "gridMath")
    for (const row of obj.gridRows)
      entries.push([ROW_KEY_PREFIX + wellFormedText(row.id), wellFormed({ key: row.key, cells: row.cells })]);
  if (obj.type === "tiles")
    for (const [id, piece] of Object.entries(obj.pieces)) entries.push([PIECE_KEY_PREFIX + wellFormedText(id), piece]);
  if (obj.type === "geometry")
    entries.push([GEO_CONTENT_KEY, wellFormed({ geoPoints: obj.geoPoints, figures: obj.figures })]);
  if (obj.type === "shape") entries.push([SHAPE_CONTENT_KEY, wellFormed({ kind: obj.kind, points: obj.points })]);
  return entries;
}

/**
 * Writes the whole document into `ydoc` in one transaction (origin
 * LOAD_ORIGIN), replacing any objects it held. Stacking order becomes evenly
 * spread `z` keys in document order.
 */
export function toYDoc(doc: WorkspaceDocument, ydoc: Y.Doc = new Y.Doc()): Y.Doc {
  const keys = generateNKeysBetween(null, null, doc.order.length);
  ydoc.transact(() => {
    metaOf(ydoc).set("schemaVersion", doc.schemaVersion);
    const objects = objectsOf(ydoc);
    objects.clear();
    const pages = pagesMapOf(ydoc);
    pages.clear();
    const links = linksMapOf(ydoc);
    links.clear();
    for (const [key, link] of Object.entries(doc.links ?? {})) links.set(wellFormedText(key), wellFormed(link));
    const pageKeys = generateNKeysBetween(null, null, doc.pages?.length ?? 0);
    doc.pages?.forEach((page, i) =>
      pages.set(wellFormedText(page.id), new Y.Map<unknown>(pageEntries(page, pageKeys[i]!))),
    );
    doc.order.forEach((id, i) => {
      const obj = objectOf(doc, id);
      if (!obj) throw new Error(`The document's order lists "${id}", but there is no such object.`);
      objects.set(wellFormedText(id), new Y.Map<unknown>([...objectEntries(obj), [Z_KEY, keys[i]!]]));
    });
  }, LOAD_ORIGIN);
  return ydoc;
}

/**
 * An object's Y.Map read into a plain record for validateObject: `z` dropped,
 * `geoContent` spread back into `geoPoints` and `figures` (and only from there),
 * and `shapeContent` into `kind` and `points` (from their own keys on a board saved before it).
 * A null-prototype record, so a key like "__proto__" is only ever a key.
 */
function plainFields(ymap: Y.Map<unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, value] of ymap.entries()) {
    if (
      key === Z_KEY ||
      key === GEO_CONTENT_KEY ||
      key === SHAPE_CONTENT_KEY ||
      key.startsWith(PIECE_KEY_PREFIX) ||
      key.startsWith(ROW_KEY_PREFIX) ||
      key === "geoPoints" ||
      key === "figures"
    )
      continue;
    fields[key] = value;
  }
  // Only a shape reads it: an object another change made something else keeps its own `points`.
  const shape = ymap.get(SHAPE_CONTENT_KEY);
  if (fields.type === "shape" && ymap.has(SHAPE_CONTENT_KEY)) {
    delete fields.kind;
    delete fields.points;
    if (typeof shape === "object" && shape !== null && !Array.isArray(shape)) {
      const { kind, points } = shape as Record<string, unknown>;
      fields.kind = kind;
      fields.points = points;
    }
  }
  if (fields.type === "tiles") {
    // One key for each tile; a board saved with `pieces` whole under one key (none was) would still be read.
    const pieces: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    let any = false;
    for (const [key, value] of ymap.entries())
      if (key.startsWith(PIECE_KEY_PREFIX)) {
        pieces[key.slice(PIECE_KEY_PREFIX.length)] = value;
        any = true;
      }
    if (any) fields.pieces = Object.fromEntries(Object.entries(pieces));
  }
  if (fields.type === "gridMath") {
    const rows: unknown[] = [];
    for (const [key, value] of ymap.entries())
      if (key.startsWith(ROW_KEY_PREFIX) && typeof value === "object" && value !== null && !Array.isArray(value))
        rows.push({ ...(value as Record<string, unknown>), id: key.slice(ROW_KEY_PREFIX.length) });
    fields.gridRows = rows;
  }
  const geo = ymap.get(GEO_CONTENT_KEY);
  if (typeof geo === "object" && geo !== null && !Array.isArray(geo)) {
    const { geoPoints, figures } = geo as Record<string, unknown>;
    fields.geoPoints = geoPoints;
    fields.figures = figures;
  }
  return fields;
}

/**
 * One entry of `objects` read and validated: the object (before frames are
 * resolved: its `frameId` may name a frame that isn't there) and its `z` (null
 * if missing or malformed). Throws DocumentFormatError if it isn't a valid object.
 */
export function readObject(value: unknown, id: ObjectId): { obj: DocObject; z: string | null } {
  if (!(value instanceof Y.Map)) throw new DocumentFormatError(`objects["${id}"] should be an object.`);
  const z: unknown = value.get(Z_KEY);
  return { obj: validateObject(plainFields(value as Y.Map<unknown>), id), z: isOrderKey(z) ? z : null };
}

/** Stacking order: by `z` (a missing or malformed one last), then by id. Plain code-unit order, as fractional indexes need. */
export function compareOrder(a: { id: string; z: string | null }, b: { id: string; z: string | null }): number {
  if (a.z !== b.z) {
    if (a.z === null) return 1;
    if (b.z === null) return -1;
    return a.z < b.z ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Reads the document back out of `ydoc`. Each object is validated on its own;
 * one that fails is left out and passed to `onInvalid`, so one bad object can't
 * stop a board opening. Frames are then resolved as validateDocument does: an
 * object whose frame is missing is in no frame. Throws DocumentFormatError only
 * if the Y.Doc isn't a version 1 board at all.
 */
export function fromYDoc(
  ydoc: Y.Doc,
  onInvalid?: (id: ObjectId, error: DocumentFormatError) => void,
): WorkspaceDocument {
  const version = metaOf(ydoc).get("schemaVersion");
  if (version !== 1) {
    throw new DocumentFormatError(
      `The board uses format version ${JSON.stringify(version) ?? "(none)"}, but this app reads version 1.`,
    );
  }
  const read: { id: string; z: string | null; obj: DocObject }[] = [];
  for (const [id, value] of objectsOf(ydoc).entries()) {
    try {
      read.push({ id, ...readObject(value, id) });
    } catch (error) {
      if (!(error instanceof DocumentFormatError)) throw error;
      onInvalid?.(id, error);
    }
  }
  read.sort(compareOrder);
  // A Map, then Object.fromEntries, so ids like "__proto__" are only ever ids.
  const objects = new Map(read.map(({ id, obj }) => [id, obj]));
  keepFramesThatExist(objects);
  keepBindingsThatExist(objects);
  keepGraphLinksThatExist(objects);
  const board = withPages(
    { schemaVersion: 1, objects: Object.fromEntries(objects), order: read.map(({ id }) => id) },
    readPages(pagesMapOf(ydoc)),
  );
  return linksMapOf(ydoc).size ? withValidLinks(board, linksMapOf(ydoc).values()) : board;
}
