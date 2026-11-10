import { describe, expect, it } from "vitest";
import { applyCommand, CommandError, type Command } from "./commands";
import { createFreehand, createShape, createText } from "./factories";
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
