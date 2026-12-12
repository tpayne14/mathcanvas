/**
 * Random valid commands for tests: fast-check arbitraries that, given a
 * document, make commands applyCommand accepts and whose result is in the
 * clean form validateObject makes (so a copy read back out of storage or a
 * Y.Doc equals it). Used by the Y.Doc tests (docs/yjs-plan.md, section 9).
 */
import fc from "fast-check";
import { applyCommand, patchable, type Command } from "../doc/commands";
import { deepEqual } from "../doc/equality";
import {
  pagesOf,
  PAGES_MAX,
  type DocObject,
  type ObjectId,
  type ObjectPatch,
  type WorkspaceDocument,
} from "../doc/types";
import { keepGraphLinksThatExist, validateObject } from "../doc/validate";
import { anyObject, validDocument } from "./documents";

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

/** Whether an object is already what validateObject makes of it. */
export function isClean(obj: DocObject): boolean {
  try {
    return deepEqual(json(validateObject(obj, obj.id)), json(obj));
  } catch {
    return false;
  }
}

/** A random object with this id in its clean form, in no frame. */
function cleanObject(id: ObjectId, type?: DocObject["type"]): fc.Arbitrary<DocObject> {
  return anyObject(id, type).map((obj) => validateObject(obj, id));
}

const framesOf = (doc: WorkspaceDocument) => doc.order.filter((id) => doc.objects[id]!.type === "frame");

/** Ids no object in `doc` has. */
function freshIds(doc: WorkspaceDocument): fc.Arbitrary<string[]> {
  return fc
    .uniqueArray(
      fc.stringMatching(/^[A-Za-z0-9_-]{1,11}$/).map((s) => `n${s}`),
      { minLength: 1, maxLength: 3 },
    )
    .map((ids) => ids.filter((id) => !Object.hasOwn(doc.objects, id)));
}

/** Adds one to three new objects, some at a stacking position, some in a frame. */
export function addCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  const frames = framesOf(doc);
  return freshIds(doc).chain((ids) =>
    fc
      .tuple(
        ...ids.map((id) =>
          fc.record({
            object: cleanObject(id),
            index: fc.option(fc.integer({ min: -1, max: doc.order.length + 1 }), { nil: undefined }),
            frame: frames.length ? fc.option(fc.constantFrom(...frames), { nil: undefined }) : fc.constant(undefined),
          }),
        ),
      )
      .map((entries): Command => ({
        type: "add",
        entries: entries.map(({ object, index, frame }) => ({
          object: frame && object.type !== "frame" ? { ...object, frameId: frame } : object,
          ...(index === undefined ? {} : { index }),
        })),
      })),
  );
}

/** Deletes some objects (frames too, which lets go of what's in them), sometimes naming one that isn't there. */
export function deleteCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  const ids = [...doc.order, "no-such-object"];
  return fc
    .subarray(ids, { minLength: 1, maxLength: Math.min(3, ids.length) })
    .map((ids): Command => ({ type: "delete", ids }));
}

function objectAfter(doc: WorkspaceDocument, cmd: Command & { type: "update" }): DocObject | undefined {
  try {
    return applyCommand(doc, cmd).doc.objects[cmd.id];
  } catch {
    return undefined;
  }
}

/**
 * Changes some fields of one object: values from a random object of the same
 * type, sometimes a new frame or none (`frameId: null`), `link: null`, and
 * `clear` of fields it can do without. A mix of fields that wouldn't make a
 * valid object (a line's points without its size, say) becomes every field of
 * the random object instead.
 */
export function updateCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  const frames = framesOf(doc);
  return fc.constantFrom(...doc.order).chain((id) => {
    const current = doc.objects[id]!;
    const fields = current as unknown as Record<string, unknown>;
    const clearable = Object.keys(current).filter((key) => {
      if (!patchable(current.type, key)) return false;
      const { [key]: _gone, ...rest } = fields;
      return isClean(rest as unknown as DocObject);
    });
    const frameChoices = frames.filter((f) => f !== id);
    return fc
      .record({
        fresh: cleanObject(id, current.type),
        pick: fc.array(fc.boolean(), { minLength: 30, maxLength: 30 }),
        clear: fc.subarray([...clearable, "link"]),
        frame:
          current.type === "frame"
            ? fc.constant(undefined)
            : fc.option(fc.constantFrom<string | null>(null, ...frameChoices), { nil: undefined }),
        unlink: fc.boolean(),
      })
      .map(({ fresh, pick, clear, frame, unlink }): Command => {
        const freshFields = fresh as unknown as Record<string, unknown>;
        const keys = Object.keys(fresh).filter((key) => key !== "frameId" && patchable(current.type, key));
        const patch: Record<string, unknown> = {};
        keys.forEach((key, i) => {
          if (pick[i % pick.length]) patch[key] = freshFields[key];
        });
        if (frame !== undefined) patch.frameId = frame;
        if (unlink && patchable(current.type, "link")) patch.link = null;
        const cmd: Command & { type: "update" } = {
          type: "update",
          id,
          patch: patch as ObjectPatch,
          ...(clear.length ? { clear: clear.filter((key) => patchable(current.type, key)) } : {}),
        };
        const after = objectAfter(doc, cmd);
        if (after && isClean(after)) return cmd;
        // Every field of the random object, and none it doesn't have: the random object itself.
        const whole: Command & { type: "update" } = {
          type: "update",
          id,
          patch: Object.fromEntries(keys.map((key) => [key, freshFields[key]])) as ObjectPatch,
          clear: Object.keys(current).filter(
            (key) => key !== "frameId" && patchable(current.type, key) && !keys.includes(key),
          ),
        };
        const wholeAfter = objectAfter(doc, whole);
        return wholeAfter && isClean(wholeAfter) ? whole : { type: "update", id, patch: { position: fresh.position } };
      });
  });
}

/** Moves one object from one place in the stacking order to another. */
export function moveCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  const last = Math.max(0, doc.order.length - 1);
  return fc.tuple(fc.nat(last), fc.nat(last)).map(([from, to]): Command => {
    const order = [...doc.order];
    const [id] = order.splice(from, 1);
    if (id !== undefined) order.splice(to, 0, id);
    return { type: "setOrder", order };
  });
}

/** A new stacking order: a single move, or a random permutation of every object. */
export function setOrderCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  return fc.oneof(
    moveCommand(doc),
    fc
      .shuffledSubarray([...doc.order], { minLength: doc.order.length, maxLength: doc.order.length })
      .map((order): Command => ({ type: "setOrder", order })),
  );
}

/**
 * Replaces the document (as importing a file does) with one that keeps some
 * objects as they are, some as equal copies, and brings in others, some with
 * the ids of objects it drops (even of another type).
 */
export function replaceCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  return fc
    .tuple(validDocument(6), fc.subarray([...doc.order]), fc.subarray([...doc.order]), fc.boolean())
    .chain(([incoming, kept, copied, reuseIds]) => {
      const objects = new Map<ObjectId, DocObject>();
      for (const id of kept)
        objects.set(id, copied.includes(id) ? structuredClone(doc.objects[id]!) : doc.objects[id]!);
      // Some incoming objects take the ids of objects that are dropped.
      const dropped = doc.order.filter((id) => !objects.has(id));
      incoming.order.forEach((id, i) => {
        const takeId = reuseIds ? dropped[i] : undefined;
        const obj = incoming.objects[id]!;
        const newId = takeId ?? id;
        if (objects.has(newId)) return;
        objects.set(newId, newId === id ? obj : { ...obj, id: newId });
      });
      // A frame that isn't there any more (or was renamed) isn't one to be in.
      for (const [id, obj] of objects) {
        if (obj.frameId !== undefined && objects.get(obj.frameId)?.type !== "frame") {
          const { frameId: _gone, ...rest } = obj;
          objects.set(id, rest as DocObject);
        }
      }
      // A link to a graph that isn't there (or was renamed) isn't one to keep.
      keepGraphLinksThatExist(objects);
      const ids = [...objects.keys()];
      return fc.shuffledSubarray(ids, { minLength: ids.length, maxLength: ids.length }).map((order): Command => ({
        type: "replace",
        doc: { schemaVersion: 1, objects: Object.fromEntries(objects), order },
      }));
    });
}

/**
 * Links a table or an equation to a graph (sometimes one it is linked to already, or to another), or takes a
 * link away. Only for a document with a table or equation and a graph.
 */
export function linkCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  const sources = doc.order.filter((id) => ["table", "equation"].includes(doc.objects[id]!.type));
  const graphs = doc.order.filter((id) => doc.objects[id]!.type === "graph");
  if (sources.length === 0 || graphs.length === 0) return fc.constant({ type: "batch", commands: [] });
  return fc
    .oneof(
      { arbitrary: fc.tuple(fc.constantFrom(...sources), fc.constantFrom(...graphs)), weight: 3 },
      { arbitrary: fc.tuple(fc.constantFrom(...sources), fc.constant(undefined)), weight: 1 },
    )
    .chain(([source, graph]) => fc.tuple(fc.constant(source), fc.constant(graph), fc.boolean()))
    .map(([source, graph, fill]): Command => {
      if (graph === undefined) return { type: "unlinkGraph", source };
      // Only a table's y column can be filled from the graph.
      return { type: "linkGraph", source, graph, ...(fill && doc.objects[source]!.type === "table" ? { fill } : {}) };
    });
}

/** Ids a new page is given (some are taken already, which the command skips). */
const NEW_PAGE_IDS = ["page-1", "pa", "pb", "pc", "pd", "pe"];

/**
 * Adds a page (at a place, sometimes one past either end), takes one away (never the last), names one or moves
 * one. Deleting a page takes what is on it too.
 */
export function pageCommand(doc: WorkspaceDocument): fc.Arbitrary<Command> {
  const pages = pagesOf(doc);
  const ids = pages.map((p) => p.id);
  const free = NEW_PAGE_IDS.filter((id) => !ids.includes(id));
  const name = fc.stringMatching(/^[A-Za-z0-9 ]{0,12}$/);
  const none = fc.constant<Command>({ type: "batch", commands: [] });
  return fc.oneof(
    free.length && pages.length < PAGES_MAX
      ? fc
          .tuple(fc.constantFrom(...free), name, fc.integer({ min: -1, max: pages.length + 1 }), fc.boolean())
          .map(([id, name, index, at]): Command => ({
            type: "addPage",
            page: { id, name },
            ...(at ? { index } : {}),
          }))
      : none,
    pages.length > 1 ? fc.constantFrom(...ids).map((id): Command => ({ type: "deletePage", id })) : none,
    fc.tuple(fc.constantFrom(...ids), name).map(([id, name]): Command => ({ type: "renamePage", id, name })),
    fc
      .tuple(fc.constantFrom(...ids), fc.integer({ min: -1, max: pages.length + 1 }))
      .map(([id, index]): Command => ({ type: "movePage", id, index })),
  );
}

/** Commands one after another, each made for the document the ones before it leave. */
function sequence(doc: WorkspaceDocument, length: number, depth: number): fc.Arbitrary<Command[]> {
  if (length === 0) return fc.constant([]);
  return anyCommand(doc, depth).chain((cmd) =>
    sequence(applyCommand(doc, cmd).doc, length - 1, depth).map((rest) => [cmd, ...rest]),
  );
}

/** A batch of up to three commands (nested batches up to `depth`). */
export function batchCommand(doc: WorkspaceDocument, depth = 1): fc.Arbitrary<Command> {
  return fc
    .integer({ min: 0, max: 3 })
    .chain((length) => sequence(doc, length, depth - 1))
    .map((commands): Command => ({ type: "batch", commands }));
}

/** Any valid command for `doc`: add, delete, update, setOrder, linkGraph, unlinkGraph, a page command, replace or batch (nested up to `depth`). */
export function anyCommand(doc: WorkspaceDocument, depth = 1): fc.Arbitrary<Command> {
  const empty = doc.order.length === 0;
  return fc.oneof(
    { arbitrary: addCommand(doc), weight: empty ? 6 : 3 },
    { arbitrary: deleteCommand(doc), weight: 2 },
    ...(empty ? [] : [{ arbitrary: updateCommand(doc), weight: 5 }]),
    { arbitrary: setOrderCommand(doc), weight: 3 },
    { arbitrary: linkCommand(doc), weight: 3 },
    { arbitrary: pageCommand(doc), weight: 3 },
    { arbitrary: replaceCommand(doc), weight: 1 },
    ...(depth > 0 ? [{ arbitrary: batchCommand(doc, depth), weight: 1 }] : []),
  );
}

/** Up to `maxLength` valid commands for `doc`, each made for the document the ones before it leave. */
export function commandSequence(doc: WorkspaceDocument, maxLength = 8): fc.Arbitrary<Command[]> {
  return fc.integer({ min: 1, max: maxLength }).chain((length) => sequence(doc, length, 1));
}
