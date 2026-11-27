/** The store running on a Y.Doc with Y.UndoManager (docs/yjs-plan.md, section 3; step 3 of section 9). */
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createActions } from "./actions";
import { applyCommand, type Command } from "./commands";
import { deepEqual } from "./equality";
import { createFrame, createGraph, createShape } from "./factories";
import { COALESCE_MS, createWorkspaceStore, HISTORY_LIMIT } from "./store";
import type { Graph, WorkspaceDocument } from "./types";
import { anyCommand } from "../test/commands";
import { documentOf, validDocument } from "../test/documents";

const RUNS = Number(import.meta.env.FUZZ_RUNS ?? 100);

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

afterEach(() => {
  vi.useRealTimers();
});

describe("the store on a Y.Doc", () => {
  it("matches applyCommand and its inverses through random commands, undos and redos", () => {
    fc.assert(
      fc.property(validDocument(8), fc.array(fc.nat(9), { minLength: 1, maxLength: 14 }), fc.gen(), (start, ops, g) => {
        const store = createWorkspaceStore(start);
        // The reference: the store as it was before Yjs, undoing by applying inverses.
        let doc = start;
        const past: { command: Command; inverse: Command }[] = [];
        const future: Command[] = [];
        expect(json(store.getState().doc)).toEqual(json(doc));
        for (const op of ops) {
          if (op === 0) {
            const entry = past.pop();
            expect(store.getState().undo()).toBe(entry !== undefined);
            if (entry) {
              doc = applyCommand(doc, entry.inverse).doc;
              future.push(entry.command);
            }
          } else if (op === 1) {
            const command = future.pop();
            expect(store.getState().redo()).toBe(command !== undefined);
            if (command) {
              const result = applyCommand(doc, command);
              doc = result.doc;
              past.push({ command, inverse: result.inverse });
            }
          } else {
            const current = doc;
            const command = g(() => anyCommand(current));
            const result = applyCommand(doc, command);
            // A replace with an equal document is a change to applyCommand, but nothing to store or undo.
            const changed = result.changed && !deepEqual(result.doc, doc);
            expect(store.getState().execute(command, "step")).toBe(changed);
            if (changed) {
              doc = result.doc;
              past.push({ command, inverse: result.inverse });
              future.length = 0;
            }
          }
          const state = store.getState();
          expect(json(state.doc)).toEqual(json(doc));
          expect(state.past).toHaveLength(past.length);
          expect(state.future).toHaveLength(future.length);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("keeps the references of objects a command doesn't touch, and gives undo back the very objects it had", () => {
    const shapes = [0, 1, 2].map((i) =>
      createShape({ kind: "rectangle", position: { x: i * 100, y: 0 }, id: `s${i}` }),
    );
    const store = createWorkspaceStore(documentOf(shapes));
    const actions = createActions(store);
    const before = store.getState().doc;
    actions.moveTo("s1", { x: 500, y: 500 });
    const after = store.getState().doc;
    expect(after.objects.s0).toBe(before.objects.s0);
    expect(after.objects.s2).toBe(before.objects.s2);
    expect(after.objects.s1).not.toBe(before.objects.s1);
    expect(after.order).toBe(before.order);

    actions.undo();
    expect(store.getState().doc).toBe(before);
    actions.redo();
    const redone = store.getState().doc;
    expect(redone.objects.s0).toBe(before.objects.s0);
    expect(redone.objects.s1).toEqual(after.objects.s1);

    // A stacking-order change touches no object.
    actions.applyChanges([{ kind: "reorder", order: ["s2", "s0", "s1"] }]);
    const reordered = store.getState().doc;
    expect(reordered.order).toEqual(["s2", "s0", "s1"]);
    for (const id of ["s0", "s1", "s2"]) expect(reordered.objects[id]).toBe(redone.objects[id]);
  });

  it("shows someone else's change to one object, keeps the others' references, and doesn't undo it", () => {
    const shapes = [0, 1].map((i) => createShape({ kind: "rectangle", position: { x: i * 100, y: 0 }, id: `s${i}` }));
    const store = createWorkspaceStore(documentOf(shapes));
    const actions = createActions(store);
    actions.moveTo("s0", { x: 7, y: 7 });

    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(store.getState().ydoc));
    other.on("update", (update: Uint8Array) => Y.applyUpdate(store.getState().ydoc, update, "remote"));
    const before = store.getState().doc;
    (other.getMap("objects").get("s1") as Y.Map<unknown>).set("position", { x: 42, y: 42 });

    const after = store.getState().doc;
    expect(after.objects.s1?.position).toEqual({ x: 42, y: 42 });
    expect(after.objects.s0).toBe(before.objects.s0);
    expect(store.getState().past).toHaveLength(1);
    actions.undo();
    expect(store.getState().doc.objects.s0?.position).toEqual({ x: 0, y: 0 });
    expect(store.getState().doc.objects.s1?.position).toEqual({ x: 42, y: 42 });
  });

  it("puts things back in a frame when undo brings the frame back", () => {
    const shape = createShape({ kind: "rectangle", position: { x: 0, y: 0 }, id: "s" });
    const frame = createFrame({ position: { x: -10, y: -10 }, size: { width: 100, height: 100 }, id: "fr" });
    const store = createWorkspaceStore(documentOf([{ ...shape, frameId: "fr" }, frame]));
    const actions = createActions(store);
    actions.remove(["fr"]);
    expect(store.getState().doc.objects.s).not.toHaveProperty("frameId");
    actions.undo();
    expect(store.getState().doc.objects.s).toMatchObject({ frameId: "fr" });
  });

  it("merges a slider burst into one step only within the time, with the same key, and with nothing to redo", () => {
    vi.useFakeTimers();
    const graph: Graph = { ...createGraph({ position: { x: 0, y: 0 }, functions: ["y=mx"], id: "g" }) };
    const store = createWorkspaceStore();
    const actions = createActions(store);
    actions.addObjects([graph]);
    const m = () => (store.getState().doc.objects.g as Graph).parameters[0]!.value;
    const steps = () => store.getState().past.length;

    actions.setParameter("g", "m", 2);
    vi.advanceTimersByTime(COALESCE_MS - 100);
    actions.setParameter("g", "m", 3);
    expect(steps()).toBe(2);
    expect(store.getState().past.at(-1)?.label).toBe("Set m to 3 on Graph 1");

    vi.advanceTimersByTime(COALESCE_MS + 1);
    actions.setParameter("g", "m", 4);
    expect(steps()).toBe(3);

    // An edit with another key in between starts a new step.
    actions.rename("g", "Slopes");
    actions.setParameter("g", "m", 5);
    expect(steps()).toBe(5);

    // After an undo, the next slider move is a step of its own.
    actions.undo();
    actions.setParameter("g", "m", 6);
    expect(steps()).toBe(5);
    actions.undo();
    expect(m()).toBe(4);
    actions.undo();
    actions.undo();
    expect(m()).toBe(3);
    actions.undo();
    expect(m()).toBe(1);
    expect(actions.redo()).toBe(true);
    expect(m()).toBe(3);
  });

  it("merges a run of canvas changes with the same key (arrow-key moves) into one step", () => {
    vi.useFakeTimers();
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const rect = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    const move = (x: number) =>
      actions.applyChanges([{ kind: "update", id: rect.id, patch: { position: { x, y: 0 } } }], {
        coalesce: `arrow-move:${rect.id}`,
      });
    move(10);
    move(20);
    move(30);
    expect(store.getState().past).toHaveLength(2);
    expect(store.getState().past.at(-1)?.label).toBe("Moved Rectangle 1");
    actions.undo();
    expect(store.getState().doc.objects[rect.id]?.position).toEqual({ x: 0, y: 0 });
    // A drag (no key) is a step of its own.
    actions.redo();
    actions.applyChanges([{ kind: "update", id: rect.id, patch: { position: { x: 99, y: 0 } } }]);
    expect(store.getState().past).toHaveLength(3);
  });

  it("caps history at the oldest steps, and everything kept can still be undone", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const rect = actions.addShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) actions.moveTo(rect.id, { x: i, y: 0 });
    expect(store.getState().past).toHaveLength(HISTORY_LIMIT);
    expect(store.getState().past[0]?.label).toBe("Moved Rectangle 1 to (6, 0)");
    for (let i = 0; i < HISTORY_LIMIT; i++) expect(actions.undo()).toBe(true);
    expect(actions.undo()).toBe(false);
    // The add and the first five moves are past the cap, so they stay.
    expect(store.getState().doc.objects[rect.id]?.position).toEqual({ x: 5, y: 0 });
    expect(store.getState().future).toHaveLength(HISTORY_LIMIT);
  });

  it("discards the last step for good", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    actions.addText({ text: "a", position: { x: 0, y: 0 } });
    const geo = actions.addGeometry({ position: { x: 0, y: 0 } });
    expect(actions.dropEmptyGeometry(geo.id)).toBe(true);
    expect(store.getState().doc.objects[geo.id]).toBeUndefined();
    expect(store.getState().past).toHaveLength(1);
    expect(store.getState().future).toHaveLength(0);
    expect(store.getState().lastEvent).toMatchObject({ kind: "do", label: expect.stringContaining("Removed") });
  });

  it("makes no step for a replace with an equal document (a file the same as the board)", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    actions.addText({ text: "a", position: { x: 0, y: 0 } });
    expect(actions.replaceDocument(structuredClone(store.getState().doc), "Opened a.json")).toBe(false);
    expect(store.getState().past).toHaveLength(1);
  });

  it("loads a board with no history, and later commands write into the same Y.Doc", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    actions.addText({ text: "old", position: { x: 0, y: 0 } });
    const doc = documentOf([createShape({ kind: "rectangle", position: { x: 0, y: 0 }, id: "s" })]);
    store.getState().load(doc);
    expect(store.getState().doc).toBe(doc);
    expect(store.getState().past).toHaveLength(0);
    actions.moveTo("s", { x: 3, y: 3 });
    const ymap = store.getState().ydoc.getMap("objects").get("s") as Y.Map<unknown>;
    expect(ymap.get("position")).toEqual({ x: 3, y: 3 });
    actions.undo();
    expect(store.getState().doc.objects.s).toBe(doc.objects.s);
    expect(actions.undo()).toBe(false);
  });
});

describe("a 500-object board", () => {
  it("loads, moves, undoes and redoes quickly", () => {
    const shapes = Array.from({ length: 500 }, (_, i) =>
      createShape({ kind: "rectangle", position: { x: (i % 25) * 60, y: Math.floor(i / 25) * 60 }, id: `s${i}` }),
    );
    const doc: WorkspaceDocument = documentOf(shapes);
    const move: Command = { type: "update", id: "s250", patch: { position: { x: 1, y: 1 } } };
    const time = (run: () => unknown) => {
      const start = performance.now();
      run();
      return performance.now() - start;
    };

    // Today's work without Yjs, for comparison: applyCommand alone.
    const plainMove = time(() => applyCommand(doc, move));

    const store = createWorkspaceStore();
    const load = time(() => store.getState().load(doc));
    const moveTime = time(() => store.getState().execute(move, "Moved"));
    const undo = time(() => store.getState().undo());
    const redo = time(() => store.getState().redo());
    const created = time(() => createWorkspaceStore(doc));
    expect(store.getState().doc.objects.s250?.position).toEqual({ x: 1, y: 1 });
    expect(store.getState().doc.objects.s0).toBe(doc.objects.s0);

    const ms = (n: number) => `${n.toFixed(1)} ms`;
    console.log(
      `500 objects: load ${ms(load)}, new store ${ms(created)}, move ${ms(moveTime)} (applyCommand alone ${ms(plainMove)}), undo ${ms(undo)}, redo ${ms(redo)}`,
    );
    // Loose bounds: a slow test machine is fine, a slow algorithm isn't.
    expect(load).toBeLessThan(2000);
    expect(moveTime).toBeLessThan(250);
    expect(undo).toBeLessThan(250);
    expect(redo).toBeLessThan(250);
  });
});
