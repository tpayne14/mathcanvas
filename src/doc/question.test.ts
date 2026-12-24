// The question box (Phase 3, Q2a): a frame and a question's id and nothing else, on the board, in files, on the
// clipboard and through sync; and the student's locks.
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { parseDocumentFile, serializeDocument } from "../persistence/file";
import { documentOf } from "../test/documents";
import { createActions } from "./actions";
import { clipboardText, copiedObjects, pasteCopies, readClipboard } from "./clipboard";
import { describe as describeObject } from "./describe";
import { createQuestionBox, createShape } from "./factories";
import { displayName } from "./naming";
import { liveDoc } from "./pages";
import { setQuestionSlot, type QuestionSlot } from "./questionSlot";
import { createWorkspaceStore } from "./store";
import { isTeachersLocked, keepsTeachersWork, teacherLockOf } from "./teacherLock";
import type { DocObject } from "./types";
import { validateDocument, validateObject } from "./validate";

const PLANTED = ["plantedprompt", "plantedkey", "plantedanswer", "plantedlabel", "plantedlink"];

const hostile = {
  id: "box-1",
  type: "question",
  position: { x: 10, y: 20 },
  size: { width: 500, height: 300 },
  rotation: 90,
  questionId: "question-0001",
  label: "plantedlabel",
  link: "https://plantedlink.example",
  prompt: "plantedprompt",
  key: { answer: "plantedkey" },
  answer: { text: "plantedanswer" },
  choices: [{ id: "a", text: "plantedprompt" }],
};

const slot = (over: Partial<QuestionSlot> = {}): QuestionSlot => ({
  Card: () => null,
  words: () => "plantedprompt",
  printLines: () => [{ text: "plantedprompt" }],
  copy: (id) => `${id}-copy`,
  ...over,
});

afterEach(() => setQuestionSlot(null));

describe("what a question box holds", () => {
  it("is a frame and an id, whatever a file or another device carries", () => {
    const clean = validateObject(hostile, "box-1");
    expect(clean).toEqual({
      id: "box-1",
      type: "question",
      position: { x: 10, y: 20 },
      rotation: 0,
      label: "",
      style: expect.anything(),
      questionId: "question-0001",
      size: { width: 500, height: 300 },
    });
    for (const word of PLANTED) expect(JSON.stringify(clean)).not.toContain(word);
    expect(validateObject({ ...hostile, label: "Question 12" }, "box-1").label).toBe("Question 12");
  });

  it("refuses an id that isn't one, and keeps a box usable whatever its size", () => {
    for (const questionId of ["", "x", "<img src=x>", "a".repeat(65), 7, null])
      expect(() => validateObject({ ...hostile, questionId }, "box-1")).toThrow();
    const sized = validateObject({ ...hostile, size: { width: 0, height: 1e9 } }, "box-1");
    expect(sized).toMatchObject({ size: { width: 240, height: 4000 } });
  });

  it("never throws anything but a format error on anything at all", () => {
    fc.assert(
      fc.property(fc.anything(), fc.anything(), (questionId, size) => {
        try {
          validateObject({ ...hostile, questionId, size }, "box-1");
        } catch (error) {
          expect((error as Error).name).toBe("DocumentFormatError");
        }
      }),
    );
  });

  it("puts no word of a question in the board, its updates, a file or the clipboard", () => {
    setQuestionSlot(slot());
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const updates: Uint8Array[] = [];
    store.getState().ydoc.on("update", (u: Uint8Array) => updates.push(u));
    const [box] = actions.addObjects([createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-0001" })]);
    actions.moveTo(box!.id, { x: 40 });
    const doc = store.getState().doc;
    const text = [
      JSON.stringify(doc),
      serializeDocument(doc),
      clipboardText(copiedObjects(doc, [box!.id])),
      ...updates.map((u) => new TextDecoder().decode(u)),
      new TextDecoder().decode(Y.encodeStateAsUpdate(store.getState().ydoc)),
    ].join("\n");
    expect(text).toContain("question-0001");
    for (const word of PLANTED) expect(text).not.toContain(word);
  });

  it("opens again from a file and from another device", () => {
    const box = createQuestionBox({ position: { x: 1, y: 2 }, questionId: "question-0001", id: "box-1" });
    const doc = documentOf([box]);
    expect(parseDocumentFile(serializeDocument(doc))).toEqual(validateDocument(doc));
    const here = createWorkspaceStore(doc);
    const there = createWorkspaceStore();
    there.getState().restore(Y.encodeStateAsUpdate(here.getState().ydoc), "test");
    expect(there.getState().doc.objects["box-1"]).toEqual(box);
  });

  it("is named by its number, and reads as a class question with nothing to fill it", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const [box] = actions.addObjects([createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-0001" })]);
    expect(displayName(box!)).toBe("Question 1");
    expect(describeObject(box!)).toMatch(/^A question from a class assignment, at /);
    setQuestionSlot(slot());
    expect(describeObject(box!)).toContain("Question 1: plantedprompt");
    expect(actions.rename(box!.id, "the answer is 4")).toBe(false);
    expect(displayName(store.getState().doc.objects[box!.id]!)).toBe("Question 1");
  });
});

describe("copying a question box", () => {
  const box = createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-0001", id: "box-1" });

  it("asks the source for a copy of its content under a new id", () => {
    setQuestionSlot(slot());
    expect(pasteCopies(readClipboard(clipboardText([box])))[0]).toMatchObject({ questionId: "question-0001-copy" });
  });

  it("leaves the box out when the source says no, and copies it as it is with no source", () => {
    const shape = createShape({ kind: "rectangle", position: { x: 0, y: 0 } });
    expect(pasteCopies([box, shape])).toHaveLength(2);
    setQuestionSlot(slot({ copy: () => null }));
    expect(pasteCopies([box, shape]).map((o) => o.type)).toEqual(["shape"]);
  });
});

describe("the student's locks (3.10)", () => {
  const lockedBoard = () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const [box, shape] = actions.addObjects([
      createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-0001" }),
      createShape({ kind: "rectangle", position: { x: 600, y: 0 } }),
    ]);
    actions.lockTeachersWork(true);
    return { store, actions, box: box!, shape: shape!, before: store.getState().doc };
  };

  const same = (a: ReturnType<typeof lockedBoard>) => {
    const doc = a.store.getState().doc;
    expect(doc.objects[a.box.id]).toEqual(a.before.objects[a.box.id]);
    expect(doc.objects[a.shape.id]).toEqual(a.before.objects[a.shape.id]);
  };

  it("lets nothing move, change, delete or unlock what the teacher placed, by any command", () => {
    const b = lockedBoard();
    const { box, shape, actions, store } = b;
    const execute = store.getState().execute;
    for (const id of [box.id, shape.id]) {
      actions.moveBy([id], 5, 5);
      actions.remove([id]);
      actions.restyle([id], { stroke: "#e03131" });
      actions.setStyle(id, { stroke: "#e03131" });
      actions.rotate(id, 45);
      actions.setBackground([id], true);
      actions.applyChanges([{ kind: "delete", id }]);
      actions.applyChanges([{ kind: "update", id, patch: { locked: null, position: { x: 9, y: 9 } } }]);
      execute({ type: "update", id, patch: { locked: true } }, "lock");
      execute({ type: "delete", ids: [id] }, "delete");
    }
    execute({ type: "setOrder", order: [shape.id, box.id] }, "order");
    execute({ type: "replace", doc: { schemaVersion: 1, objects: {}, order: [] } }, "replace");
    actions.clear();
    actions.editBackground(true);
    expect(store.getState().editBackground).toBe(false);
    expect(actions.undo()).toBe(false);
    same(b);
  });

  it("leaves the student their own work, marked as theirs whatever the app's mode, and its undo", () => {
    const b = lockedBoard();
    const { actions, store } = b;
    const [mine] = actions.addObjects([createShape({ kind: "ellipse", position: { x: 0, y: 500 } })]);
    expect(store.getState().doc.objects[mine!.id]).toMatchObject({ byStudent: true });
    expect(actions.moveBy([mine!.id], 10, 0)).toBe(true);
    expect(actions.undo()).toBe(true);
    actions.redo();
    // Theirs may go to the back, under the teacher's.
    expect(store.getState().execute({ type: "setOrder", order: [mine!.id, b.box.id, b.shape.id] }, "back")).toBe(true);
    expect(actions.clear()).toBe(true);
    expect(Object.keys(store.getState().doc.objects)).toEqual([b.box.id, b.shape.id]);
    same(b);
  });

  it("pastes no teacher's object: a copy of one is the student's own", () => {
    const b = lockedBoard();
    const copies = pasteCopies(copiedObjects(b.before, [b.shape.id]));
    b.actions.applyChanges(copies.map((object) => ({ kind: "add" as const, object })));
    expect(b.store.getState().doc.objects[copies[0]!.id]).toMatchObject({ byStudent: true });
    same(b);
  });

  it("shows the teacher's objects locked, and only theirs, for as long as it is on", () => {
    const b = lockedBoard();
    const view = liveDoc(b.store.getState());
    expect(isTeachersLocked(view.objects[b.box.id])).toBe(true);
    expect(view.objects[b.box.id]).toMatchObject({ locked: true });
    expect(b.store.getState().doc.objects[b.box.id]!.locked).toBeUndefined();
    b.actions.lockTeachersWork(false);
    expect(liveDoc(b.store.getState()).objects[b.box.id]!.locked).toBeUndefined();
  });

  it("holds a question box even when it was added in Student mode, and lets a student add none", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store, () => true);
    const [box] = actions.addObjects([createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-0001" })]);
    actions.lockTeachersWork(true);
    expect(actions.remove([box!.id])).toBe(false);
    expect(actions.moveBy([box!.id], 5, 5)).toBe(false);
    actions.addObjects([createQuestionBox({ position: { x: 9, y: 9 }, questionId: "question-0002" })]);
    actions.clear();
    expect(store.getState().doc.order).toEqual([box!.id]);
  });

  it("keeps the teacher's pages", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    actions.addPage("Teacher's page");
    actions.lockTeachersWork(true);
    const [first, theirs] = store.getState().doc.pages!;
    expect(actions.renamePage("mine now", theirs!.id)).toBe(false);
    expect(actions.deletePage(first!.id)).toBe(false);
    const mine = actions.addPage("Mine")!;
    expect(mine).toBeTruthy();
    expect(actions.deletePage(mine.id)).toBe(true);
  });

  it("holds for any order of changes, the student's and attempts on the teacher's", () => {
    vi.useFakeTimers();
    const step = fc.record({ what: fc.nat(6), which: fc.nat(3) });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
        const b = lockedBoard();
        for (const { what, which } of steps) {
          const order = b.store.getState().doc.order;
          const id = order[which % order.length]!;
          if (what === 0) b.actions.addObjects([createShape({ kind: "diamond", position: { x: which, y: 0 } })]);
          if (what === 1) b.actions.moveBy([id], 3, 3);
          if (what === 2) b.actions.remove([id]);
          if (what === 3) b.actions.undo();
          if (what === 4) b.actions.redo();
          if (what === 5) b.actions.clear();
          if (what === 6) b.store.getState().execute({ type: "setOrder", order: [...order].reverse() }, "reverse");
        }
        const doc = b.store.getState().doc;
        expect(keepsTeachersWork(b.before, doc, teacherLockOf(b.before))).toBe(true);
        same(b);
        const mine = doc.order.map((i) => doc.objects[i] as DocObject).filter((o) => o.id !== b.box.id);
        expect(mine.filter((o) => o.id !== b.shape.id).every((o) => o.byStudent)).toBe(true);
      }),
      { numRuns: 40 },
    );
    vi.useRealTimers();
  });
});
