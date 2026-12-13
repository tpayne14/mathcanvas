import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { pasteCopies } from "./clipboard";
import { createShape } from "./factories";
import { stampAuthor } from "./pages";
import { createWorkspaceStore } from "./store";
import type { Command } from "./commands";
import { validateDocument } from "./validate";
import { fromYDoc, toYDoc } from "./ydoc";

const rect = (id: string) => createShape({ kind: "rectangle", position: { x: 0, y: 0 }, id });
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;

describe("what a student adds is marked, so a worksheet can leave it out", () => {
  it("stamps added objects only for a student, through batches, and leaves a background alone", () => {
    const add: Command = { type: "add", entries: [{ object: rect("a") }] };
    expect(stampAuthor(add, false)).toBe(add);
    const stamped = stampAuthor(add, true) as Extract<Command, { type: "add" }>;
    expect(stamped.entries[0]!.object.byStudent).toBe(true);
    const batch: Command = { type: "batch", commands: [add, { type: "update", id: "x", patch: { label: "y" } }] };
    const inBatch = stampAuthor(batch, true) as Extract<Command, { type: "batch" }>;
    expect((inBatch.commands[0] as Extract<Command, { type: "add" }>).entries[0]!.object.byStudent).toBe(true);
    const behind = { ...rect("b"), onBackground: true } as const;
    const bg: Command = { type: "add", entries: [{ object: behind }] };
    expect(stampAuthor(bg, true)).toBe(bg);
  });

  it("is set by the actions of a student and not by a teacher's, and kept through saving and merging", () => {
    for (const student of [false, true]) {
      const store = createWorkspaceStore();
      const actions = createActions(store, () => student);
      actions.addObjects([rect("a")]);
      const doc = store.getState().doc;
      expect(doc.objects["a"]!.byStudent === true).toBe(student);
      expect(json(validateDocument(json(doc)))).toEqual(json(doc));
      expect(fromYDoc(toYDoc(doc)).objects["a"]!.byStudent === true).toBe(student);
    }
  });

  it("is not carried to a copy: a pasted object is the pasting person's", () => {
    const original = { ...rect("a"), byStudent: true } as ReturnType<typeof rect>;
    const copies = pasteCopies([original], 20);
    expect(copies[0]!.byStudent).toBeUndefined();
  });
});
