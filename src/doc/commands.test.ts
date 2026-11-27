import { describe, expect, it } from "vitest";
import { applyCommand, CommandError, type Command } from "./commands";
import { createFrame, createFreehand, createShape, createText } from "./factories";
import { emptyDocument, type WorkspaceDocument } from "./types";

function docWith(...objects: ReturnType<typeof createText | typeof createShape>[]): WorkspaceDocument {
  return applyCommand(emptyDocument(), { type: "add", entries: objects.map((object) => ({ object })) }).doc;
}

const a = createText({ id: "a", text: "x + 1 = 3", position: { x: 0, y: 0 } });
const b = createShape({ id: "b", kind: "rectangle", position: { x: 10, y: 20 } });
const c = createShape({ id: "c", kind: "arrow", position: { x: 50, y: 50 } });

/** Applying a command then its inverse must give back the original document. */
function expectRoundTrip(doc: WorkspaceDocument, cmd: Command) {
  const forward = applyCommand(doc, cmd);
  expect(forward.changed).toBe(true);
  const back = applyCommand(forward.doc, forward.inverse);
  expect(back.doc).toEqual(doc);
  return forward;
}

describe("applyCommand", () => {
  it("adds objects on top by default and at an index when given", () => {
    const doc = docWith(a, b);
    const { doc: next } = applyCommand(doc, { type: "add", entries: [{ object: c, index: 1 }] });
    expect(next.order).toEqual(["a", "c", "b"]);
    expect(next.objects.c).toBe(c);
  });

  // Ids can be any string (a file from elsewhere, another device): ones an object inherits from its prototype
  // are only ever ids. Found by the store's fuzz test (seed 19), where undoing a delete of "valueOf" failed.
  it.each(["valueOf", "constructor", "toString", "hasOwnProperty", "__proto__"])(
    "adds, updates, deletes and undoes an object with the id %s",
    (id) => {
      const empty: WorkspaceDocument = emptyDocument();
      const obj = createText({ text: "hi", position: { x: 0, y: 0 }, id });
      const added = applyCommand(empty, { type: "add", entries: [{ object: obj }] });
      expect(added.changed).toBe(true);
      expect(Object.getPrototypeOf(added.doc.objects)).toBe(Object.prototype);
      expect(Object.keys(added.doc.objects)).toEqual([id]);
      expect(added.doc.objects[id]).toBe(obj);
      expect(() => applyCommand(added.doc, { type: "add", entries: [{ object: obj }] })).toThrow(CommandError);
      const moved = applyCommand(added.doc, { type: "update", id, patch: { position: { x: 5, y: 5 } } });
      expect(moved.doc.objects[id]?.position).toEqual({ x: 5, y: 5 });
      const deleted = applyCommand(moved.doc, { type: "delete", ids: [id] });
      expect(deleted.doc.order).toEqual([]);
      expect(Object.hasOwn(deleted.doc.objects, id)).toBe(false);
      // Undoing the delete puts it back; nothing on an empty board has that id.
      const back = applyCommand(deleted.doc, deleted.inverse);
      expect(back.doc.objects[id]?.position).toEqual({ x: 5, y: 5 });
      expect(applyCommand(empty, { type: "delete", ids: [id] }).changed).toBe(false);
      expect(() => applyCommand(empty, { type: "update", id, patch: { position: { x: 1, y: 1 } } })).toThrow(
        CommandError,
      );
      expect(({} as Record<string, unknown>).text).toBeUndefined();
    },
  );

  it("refuses to add a duplicate id", () => {
    expect(() => applyCommand(docWith(a), { type: "add", entries: [{ object: a }] })).toThrow(CommandError);
  });

  it("undoes an add", () => {
    expectRoundTrip(docWith(a), { type: "add", entries: [{ object: b }] });
  });

  it("restores deleted objects at their original depth", () => {
    const doc = docWith(a, b, c);
    const forward = expectRoundTrip(doc, { type: "delete", ids: ["c", "a"] });
    expect(forward.doc.order).toEqual(["b"]);
  });

  it("treats deleting missing objects as a no-op", () => {
    const result = applyCommand(docWith(a), { type: "delete", ids: ["nope"] });
    expect(result.changed).toBe(false);
  });

  it("updates fields and inverts to the previous values", () => {
    const doc = docWith(a, b);
    const forward = expectRoundTrip(doc, { type: "update", id: "b", patch: { position: { x: 99, y: 1 }, text: "A" } });
    expect(forward.doc.objects.b).toMatchObject({ position: { x: 99, y: 1 }, text: "A" });
    expect(forward.doc.objects.a).toBe(a);
  });

  it("reports an update with identical values as unchanged", () => {
    const result = applyCommand(docWith(b), { type: "update", id: "b", patch: { position: { x: 10, y: 20 } } });
    expect(result.changed).toBe(false);
  });

  it("rejects fields that do not belong to the object type", () => {
    const freehand = createFreehand({ id: "f", position: { x: 0, y: 0 }, points: [{ x: 0, y: 0 }] });
    const doc = applyCommand(emptyDocument(), { type: "add", entries: [{ object: freehand }] }).doc;
    expect(() => applyCommand(doc, { type: "update", id: "f", patch: { text: "nope" } })).toThrow(/no "text"/);
    expect(() => applyCommand(doc, { type: "update", id: "missing", patch: {} })).toThrow(CommandError);
  });

  it("reorders only with a full permutation", () => {
    const doc = docWith(a, b, c);
    expectRoundTrip(doc, { type: "setOrder", order: ["c", "a", "b"] });
    expect(() => applyCommand(doc, { type: "setOrder", order: ["a", "b"] })).toThrow(CommandError);
    expect(() => applyCommand(doc, { type: "setOrder", order: ["a", "a", "b"] })).toThrow(CommandError);
  });

  it("replaces the whole document and back", () => {
    expectRoundTrip(docWith(a), { type: "replace", doc: docWith(b, c) });
  });

  it("applies a batch in order and undoes it in reverse", () => {
    const doc = docWith(a);
    const forward = expectRoundTrip(doc, {
      type: "batch",
      commands: [
        { type: "add", entries: [{ object: b }] },
        { type: "update", id: "b", patch: { text: "inside" } },
        { type: "delete", ids: ["a"] },
        { type: "update", id: "b", patch: { text: "inside" } }, // no-op inside a batch is skipped
      ],
    });
    expect(forward.doc.order).toEqual(["b"]);
    expect(forward.inverse).toMatchObject({ type: "batch" });
    if (forward.inverse.type === "batch") expect(forward.inverse.commands).toHaveLength(3);
  });

  it("treats an empty batch as unchanged", () => {
    expect(applyCommand(docWith(a), { type: "batch", commands: [] }).changed).toBe(false);
  });
});

describe("frames", () => {
  const frame = createFrame({ id: "fr", position: { x: 0, y: 0 }, size: { width: 300, height: 200 } });
  const framed = () =>
    applyCommand(emptyDocument(), {
      type: "add",
      entries: [
        { object: { ...a, frameId: "fr" } },
        { object: { ...b, frameId: "fr" } },
        { object: c },
        { object: frame },
      ],
    }).doc;

  it("puts an object in a frame and takes it out with null, leaving no frameId behind", () => {
    const doc = docWith(b);
    const added = applyCommand(applyCommand(doc, { type: "add", entries: [{ object: frame }] }).doc, {
      type: "update",
      id: "b",
      patch: { frameId: "fr" },
    });
    expect(added.doc.objects.b).toMatchObject({ frameId: "fr" });
    const taken = expectRoundTrip(added.doc, { type: "update", id: "b", patch: { frameId: null } });
    expect(taken.doc.objects.b).not.toHaveProperty("frameId");
    // Undoing the first time it was put in a frame removes the field again.
    expect(applyCommand(added.doc, added.inverse).doc.objects.b).not.toHaveProperty("frameId");
  });

  it("leaves what was in a deleted frame on the board, and undo puts it back in the frame", () => {
    const doc = framed();
    const forward = expectRoundTrip(doc, { type: "delete", ids: ["fr"] });
    expect(forward.doc.order).toEqual(["a", "b", "c"]);
    expect(forward.doc.objects.a).not.toHaveProperty("frameId");
    expect(forward.doc.objects.b).not.toHaveProperty("frameId");
  });

  it("deletes a frame together with what's in it when both are deleted", () => {
    const forward = expectRoundTrip(framed(), { type: "delete", ids: ["fr", "a", "b"] });
    expect(forward.doc.order).toEqual(["c"]);
  });

  it("never puts a frame in a frame, or turns one", () => {
    const doc = framed();
    expect(() => applyCommand(doc, { type: "update", id: "fr", patch: { frameId: "fr" } })).toThrow(CommandError);
    expect(() => applyCommand(doc, { type: "update", id: "fr", patch: { rotation: 30 } })).toThrow(CommandError);
    expectRoundTrip(doc, { type: "update", id: "fr", patch: { label: "Work", size: { width: 10, height: 10 } } });
  });
});
