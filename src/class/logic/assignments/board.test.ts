// An assignment's board and its questions: what doesn't match, moving boxes, renumbering, where a new one goes.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../../../shared/questions";
import { createQuestionBox } from "../../../doc/factories";
import { createWorkspace } from "../../../doc/workspace";
import { isTeachers } from "../../../doc/teacherLock";
import { audit, boxes, freeSpot, renumbered, savingOrder, swap, withoutStudentMarks } from "./board";
import { contentFrom } from "./content";

const content = (...ids: string[]) =>
  contentFrom({
    title: "t",
    settings: DEFAULT_SETTINGS,
    questions: ids.map((id) => ({ id, type: "open", prompt: id, points: null })),
    keys: {},
  });

function board(...ids: string[]) {
  const workspace = createWorkspace(() => false);
  ids.forEach((questionId) => {
    const doc = workspace.store.getState().doc;
    workspace.actions.addObjects([createQuestionBox({ questionId, position: freeSpot(doc, "page-1") })]);
  });
  return { ...workspace, doc: () => workspace.store.getState().doc };
}

describe("an assignment's board", () => {
  it("lays boxes out one below another, numbered as added", () => {
    const b = board("question-a", "question-b");
    const [first, second] = boxes(b.doc());
    expect([first!.label, second!.label]).toEqual(["Question 1", "Question 2"]);
    expect(second!.position.y).toBeGreaterThanOrEqual(first!.position.y + first!.size.height);
  });

  it("swaps two, and numbers them as they then read", () => {
    const b = board("question-a", "question-b");
    const [first, second] = boxes(b.doc());
    expect(b.actions.applyChanges(swap(first!, second!))).toBe(true);
    expect(boxes(b.doc()).map((box) => box.questionId)).toEqual(["question-b", "question-a"]);
    expect(savingOrder(b.doc(), content("question-a", "question-b"))).toEqual(["question-b", "question-a"]);
    b.actions.applyChanges(renumbered(b.doc()));
    expect(boxes(b.doc()).map((box) => box.label)).toEqual(["Question 1", "Question 2"]);
  });

  it("can leave an object for students to change, and take a student's mark off", () => {
    const b = board("question-a");
    const [box] = boxes(b.doc());
    b.actions.addShape({ kind: "rectangle", position: { x: 500, y: 500 } });
    const shape = b.doc().order.find((id) => id !== box!.id)!;
    const patch = (value: object) => b.actions.applyChanges([{ kind: "update", id: shape, patch: value as never }]);
    expect(patch({ studentsMayChange: true })).toBe(true);
    expect(b.doc().objects[shape]).toMatchObject({ studentsMayChange: true });
    expect(isTeachers(b.doc().objects[shape]!)).toBe(false);
    expect(patch({ studentsMayChange: null })).toBe(true);
    expect(isTeachers(b.doc().objects[shape]!)).toBe(true);
    patch({ byStudent: true });
    b.actions.applyChanges(withoutStudentMarks(b.doc()));
    expect(b.doc().objects[shape]).not.toHaveProperty("byStudent");
    // A question box is always the teacher's.
    expect(() =>
      b.actions.applyChanges([{ kind: "update", id: box!.id, patch: { studentsMayChange: true } as never }]),
    ).toThrow();
  });

  it("finds a question with no box and a box with no question", () => {
    const b = board("question-a", "question-gone");
    const found = audit(b.doc(), content("question-a", "question-unplaced"));
    expect(found.unplaced).toEqual(["question-unplaced"]);
    expect(found.empty.map((box) => box.questionId)).toEqual(["question-gone"]);
    expect(savingOrder(b.doc(), content("question-a", "question-unplaced"))).toEqual([
      "question-a",
      "question-unplaced",
    ]);
  });
});
