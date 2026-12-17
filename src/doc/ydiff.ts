/**
 * Writes a command's change into a board's Y.Doc (docs/yjs-plan.md, sections
 * 2 and 3). The store (`store.ts`) calls it after applyCommand, with its own
 * origin, so each command is one undo step.
 *
 * Only what changed is written, in one transaction, so one command is one Yjs
 * update and one undo step:
 * - an object whose reference is unchanged is skipped;
 * - a new object gets a new Y.Map, a deleted one's Y.Map is removed;
 * - a changed object gets only its changed top-level keys set or deleted
 *   (`geoPoints` and `figures` are one key, `geoContent`; a shape's `kind` and `points`, `shapeContent`);
 * - pages (`pages`, a Y.Map of small Y.Maps, one per page): a new page gets a Y.Map, a deleted one's goes, a
 *   renamed one's `name` is set, and a moved one gets a new `z` between its neighbours' (see orderKeys). The
 *   default page of a board with no `pages` has no Y.Map, so adding a second page writes both;
 * - stacking order: objects keep their `z` unless their place changed. The
 *   objects outside a longest run whose `z` keys are already in the new order
 *   get new keys between their neighbours' (see orderKeys), so moving one
 *   object writes one key.
 */
import { generateNKeysBetween } from "fractional-indexing";
import * as Y from "yjs";
import { deepEqual } from "./equality";
import { type DocObject, type ObjectId, objectOf, pagesOf, type WorkspaceDocument } from "./types";
import {
  isOrderKey,
  objectEntries,
  objectsOf,
  pageEntries,
  linksMapOf,
  pagesMapOf,
  SHAPE_CONTENT_FIELDS,
  wellFormed,
  wellFormedText,
  Z_KEY,
} from "./ydoc";

/** `objects[id]`, only if it's the record's own entry (so "constructor" is only ever an id). */
function own(objects: Readonly<Record<ObjectId, DocObject>>, id: ObjectId): DocObject | undefined {
  return Object.hasOwn(objects, id) ? objects[id] : undefined;
}

/**
 * Indexes of a longest strictly increasing run of the keys that aren't null
 * (patience sorting, O(n log n)). Keys compare as code units, as fractional
 * indexes do.
 */
export function longestIncreasing(keys: readonly (string | null)[]): Set<number> {
  // tails[k]: the index whose key ends the best increasing run of length k + 1 found so far.
  const tails: number[] = [];
  const previous: number[] = new Array<number>(keys.length).fill(-1);
  keys.forEach((key, i) => {
    if (key === null) return;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[tails[mid]!]! < key) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) previous[i] = tails[lo - 1]!;
    tails[lo] = i;
  });
  const kept = new Set<number>();
  for (let i = tails.at(-1) ?? -1; i !== -1; i = previous[i]!) kept.add(i);
  return kept;
}

/**
 * New `z` keys that put objects in the order of `current`'s positions: a key
 * for each position that needs one, null for those whose key stays.
 * `current[i]` is the `z` the object at position i has now (null if it has
 * none, or a malformed one). The longest strictly increasing run keeps its
 * keys; each gap between two kept keys gets fresh keys between them. That's
 * the fewest keys that can be written: every object outside an increasing run
 * has to move.
 */
export function orderKeys(current: readonly (string | null)[]): (string | null)[] {
  const kept = longestIncreasing(current);
  const result: (string | null)[] = current.map(() => null);
  let i = 0;
  while (i < current.length) {
    if (kept.has(i)) {
      i++;
      continue;
    }
    let end = i;
    while (end < current.length && !kept.has(end)) end++;
    // The positions just outside the gap are kept, so their keys are set and in order.
    const below = i > 0 ? current[i - 1]! : null;
    const above = end < current.length ? current[end]! : null;
    generateNKeysBetween(below, above, end - i).forEach((key, k) => (result[i + k] = key));
    i = end;
  }
  return result;
}

/** Sets or deletes the keys of `ymap` that differ between the two forms of one object. */
function writeChangedFields(ymap: Y.Map<unknown>, before: DocObject, after: DocObject) {
  // An object stored as another type than it reads as (an equation written as a system, which reads as a system of
  // equations: validate.ts) is brought up to date against what is stored: its type and rows are written and its
  // old latex goes, and nothing else is touched, so a change made to another of its fields meanwhile isn't undone.
  // Its function ids are its row numbers, so two copies doing this write the same thing.
  if (ymap.has("type") && ymap.get("type") !== after.type) {
    const next = objectEntries(after);
    const kept = new Set(next.map(([key]) => key));
    for (const key of [...ymap.keys()]) if (key !== Z_KEY && !kept.has(key)) ymap.delete(key);
    for (const [key, value] of next) if (!ymap.has(key) || !deepEqual(ymap.get(key), value)) ymap.set(key, value);
    return;
  }
  const old = new Map(objectEntries(before));
  const next = objectEntries(after);
  for (const [key, value] of next) {
    // objectEntries keeps references for unchanged values, so most are skipped without a deep look.
    const was = old.get(key);
    if (was !== value && !(old.has(key) && deepEqual(was, value))) ymap.set(key, value);
    old.delete(key);
  }
  for (const key of old.keys()) ymap.delete(key);
  // A board saved before shapeContent: its old keys go once the pair is written together.
  if (after.type === "shape") for (const key of SHAPE_CONTENT_FIELDS) if (ymap.has(key)) ymap.delete(key);
}

/**
 * What writing the pages' difference does, or null if the pages are the same. Keys are worked out from the
 * keys in `ydoc` before anything is written, as objects' are.
 */
function writePagesDiff(ydoc: Y.Doc, before: WorkspaceDocument, after: WorkspaceDocument): (() => void) | null {
  if (before.pages === after.pages) return null;
  const pages = pagesMapOf(ydoc);
  const was = pagesOf(before);
  const now = pagesOf(after);
  if (was === now || deepEqual(was, now)) {
    // Same pages, though one form is the default's and the other holds it: nothing stored changes.
    return null;
  }
  const stored = (id: string) => {
    const value = pages.get(wellFormedText(id));
    return value instanceof Y.Map ? (value as Y.Map<unknown>) : undefined;
  };
  // A board whose only page is the default has nothing stored, so every page of the new list needs an entry.
  const current = now.map((p) => {
    const z = stored(p.id)?.get(Z_KEY);
    return isOrderKey(z) ? z : null;
  });
  const keys = orderKeys(current);
  return () => {
    for (const id of [...pages.keys()]) if (!now.some((p) => wellFormedText(p.id) === id)) pages.delete(id);
    now.forEach((page, i) => {
      const ymap = stored(page.id);
      if (!ymap) {
        pages.set(wellFormedText(page.id), new Y.Map<unknown>(pageEntries(page, keys[i] ?? current[i]!)));
        return;
      }
      const name = wellFormedText(page.name);
      if (ymap.get("name") !== name) ymap.set("name", name);
      if (keys[i] !== null && keys[i] !== undefined) ymap.set(Z_KEY, keys[i]!);
    });
  };
}

/** What writing the links' difference does, or null if the links are the same. */
function writeLinksDiff(ydoc: Y.Doc, before: WorkspaceDocument, after: WorkspaceDocument): (() => void) | null {
  if (before.links === after.links) return null;
  const was = before.links ?? {};
  const now = after.links ?? {};
  const links = linksMapOf(ydoc);
  const added = Object.keys(now).filter((key) => !deepEqual(was[key], now[key]) || !links.has(wellFormedText(key)));
  const removed = [...links.keys()].filter((key) => !Object.hasOwn(now, key));
  if (added.length === 0 && removed.length === 0) return null;
  return () => {
    for (const key of removed) links.delete(key);
    for (const key of added) links.set(wellFormedText(key), wellFormed(now[key]!));
  };
}

/**
 * Writes the difference between `before` (what `ydoc` holds now) and `after`
 * into `ydoc`, in one transaction with `origin`. Writes nothing when nothing
 * changed. New `z` keys are made between the neighbours' keys as read from
 * `ydoc`.
 */
export function writeDiff(ydoc: Y.Doc, before: WorkspaceDocument, after: WorkspaceDocument, origin?: unknown): void {
  if (before === after) return;
  const objects = objectsOf(ydoc);
  const mapOf = (id: ObjectId) => {
    const value = objects.get(wellFormedText(id));
    return value instanceof Y.Map ? (value as Y.Map<unknown>) : undefined;
  };

  // Objects that need a new Y.Map: new ones, and any whose Y.Map is missing.
  const created = new Set<ObjectId>();
  const changed: [ObjectId, DocObject, DocObject][] = [];
  const deleted: ObjectId[] = [];
  if (before.objects !== after.objects) {
    for (const [id, obj] of Object.entries(after.objects)) {
      const was = own(before.objects, id);
      if (was === obj) continue;
      if (was === undefined || !mapOf(id)) created.add(id);
      else changed.push([id, was, obj]);
    }
    for (const id of Object.keys(before.objects)) if (!Object.hasOwn(after.objects, id)) deleted.push(id);
  }

  // Stacking order, worked out from the keys in ydoc before anything is written.
  const zFor = new Map<ObjectId, string>();
  if (before.order !== after.order || created.size > 0) {
    const current = after.order.map((id) => {
      if (created.has(id)) return null;
      const z = mapOf(id)?.get(Z_KEY);
      return isOrderKey(z) ? z : null;
    });
    orderKeys(current).forEach((key, i) => {
      if (key !== null) zFor.set(after.order[i]!, key);
    });
  }

  const writePages = writePagesDiff(ydoc, before, after);
  const writeLinks = writeLinksDiff(ydoc, before, after);
  if (
    created.size === 0 &&
    changed.length === 0 &&
    deleted.length === 0 &&
    zFor.size === 0 &&
    !writePages &&
    !writeLinks
  )
    return;
  ydoc.transact(() => {
    writePages?.();
    writeLinks?.();
    for (const id of deleted) objects.delete(wellFormedText(id));
    for (const [id, was, obj] of changed) writeChangedFields(mapOf(id)!, was, obj);
    for (const id of created) {
      const obj = objectOf(after, id)!;
      objects.set(wellFormedText(id), new Y.Map<unknown>([...objectEntries(obj), [Z_KEY, zFor.get(id)]]));
    }
    for (const [id, z] of zFor) {
      if (created.has(id)) continue;
      const ymap = mapOf(id)!;
      if (ymap.get(Z_KEY) !== z) ymap.set(Z_KEY, z);
    }
  }, origin);
}
