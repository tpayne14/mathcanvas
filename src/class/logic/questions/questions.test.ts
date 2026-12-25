// The question source and the editing of questions: what is kept apart, copied, handed over to save and refused.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkAnswer } from "../../../../shared/checking";
import { parseQuestions, QUESTION_TYPES, type Answer, type Key, type Question } from "../../../../shared/questions";
import { createQuestionBox } from "../../../doc/factories";
import { createWorkspaceStore } from "../../../doc/store";
import { createActions } from "../../../doc/actions";
import { printLines } from "../../screens/questions/print";
import { addPoint, openCells, removePoint, setLine, toggleChosen } from "./answers";
import { build, draftOf, newDraft, preview, readPoints } from "./draft";
import { move, snap, stepFor } from "./grid";
import { boardQuestions, forSaving } from "./saving";
import { canCheck, createQuestionSet } from "./set";
import { EXAMPLES } from "./examples";

const all = EXAMPLES.questions;
const number = all.find((q) => q.type === "number")!;

describe("the example of each type", () => {
  it("is accepted as the server would accept it, one of each", () => {
    expect(all.map((q) => q.type).sort()).toEqual([...QUESTION_TYPES].sort());
    expect(() => parseQuestions(all, EXAMPLES.keys)).not.toThrow();
  });

  it("comes through editing unchanged", () => {
    for (const q of all) {
      const built = build(draftOf(q, EXAMPLES.keys[q.id]));
      expect(built.problems, q.type).toEqual([]);
      const read = parseQuestions([built.result!.question], built.result!.key ? { [q.id]: built.result!.key } : {});
      const was = parseQuestions([q], EXAMPLES.keys[q.id] ? { [q.id]: EXAMPLES.keys[q.id] } : {});
      expect(read, q.type).toEqual(was);
    }
  });

  it("prints each one's words (printing is never given a key)", () => {
    for (const q of all) expect(JSON.stringify(printLines(q)), q.type).toContain(q.prompt);
  });
});

describe("the editor", () => {
  const written = (over: Partial<ReturnType<typeof newDraft>>, type = "number" as const) => ({
    ...newDraft(type, "question-0009"),
    prompt: "How many?",
    ...over,
  });

  it("refuses a key the computer can't read, with the reason", () => {
    for (const answer of ["", "three or so", "x = = 2", "<img>"]) {
      const built = build(written({ answer }));
      expect(built.result, answer).toBeNull();
      expect(built.problems.map((p) => p.field)).toContain("answer");
    }
    expect(build(written({ answer: "1/2" })).problems).toEqual([]);
  });

  it("never lets through a key that would leave a written answer unchecked", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (answer) => {
        const built = build(written({ answer }));
        if (!built.result) return;
        const result = checkAnswer(built.result.question, built.result.key, { text: answer }, false);
        expect(result.verdict).toBe("right");
      }),
      { numRuns: 300 },
    );
  });

  it("asks for a line as an equation, and reads points", () => {
    const graph = newDraft("graph", "question-0009");
    expect(build({ ...graph, prompt: "Plot", onLine: true, line: "2x + 1" }).problems).toEqual([
      { field: "line", code: "not-a-line" },
    ]);
    expect(readPoints("(1, 2), (−3, 4.5)")).toEqual([
      [1, 2],
      [-3, 4.5],
    ]);
    for (const bad of ["", "1, 2", "(1, 2) x", "(a, 2)"]) expect(readPoints(bad), bad).toBeNull();
  });

  it("fills made-up numbers, and asks for one for every [[letter]]", () => {
    const draft = written({ prompt: "Add [[a]] and [[b]]", answer: "[[a]] + [[b]]" });
    expect(build(draft).problems.every((p) => p.code === "no-variable")).toBe(true);
    const variables = [
      { name: "a", worked: false, min: "2", max: "2", step: "1", not: "", from: "" },
      { name: "b", worked: true, min: "", max: "", step: "", not: "", from: "[[a]] * 3" },
    ];
    const built = build({ ...draft, variables });
    expect(built.problems).toEqual([]);
    const shown = preview(built.result!.question, built.result!.key, 4);
    expect(shown.question.prompt).toBe("Add 2 and 6");
    expect(checkAnswer(shown.question, shown.key, { text: "8" }, false).verdict).toBe("right");
  });
});

describe("the set of questions", () => {
  const make = () => createQuestionSet({ mode: "make", questions: all, keys: EXAMPLES.keys });

  it("adds, changes, copies, removes and reorders, refusing what doesn't hold", () => {
    const store = make();
    const s = store.getState;
    expect(s().add({ ...number })).toBe(false);
    expect(s().add({ ...number, id: "question-new1" })).toBe(false);
    expect(s().add({ ...number, id: "question-new1" }, { answer: "2" })).toBe(true);
    expect(s().change({ ...number, prompt: "" }, { answer: "2" })).toBe(false);
    const copy = s().copy(number.id)!;
    expect(copy).not.toBe(number.id);
    expect(s().keys[copy]).toEqual(s().keys[number.id]);
    s().reorder(copy, 0);
    expect(s().order[0]).toBe(copy);
    s().remove(copy);
    expect(s().order).not.toContain(copy);
    // Its content stays, so that an undone delete on the board finds it.
    expect(s().questions[copy]).toBeDefined();
    expect(forSaving(s()).questions.map((q) => q.id)).not.toContain(copy);
  });

  it("hands over the board's questions in reading order, and brings one back with its box", () => {
    const set = make();
    const workspace = createWorkspaceStore();
    const actions = createActions(workspace);
    const [a, b] = [all[1]!, all[0]!];
    const boxes = actions.addObjects([
      createQuestionBox({ position: { x: 0, y: 600 }, questionId: a.id }),
      createQuestionBox({ position: { x: 0, y: 0 }, questionId: b.id }),
    ]);
    const saved = () => forSaving(set.getState(), boardQuestions(workspace.getState().doc));
    expect(saved().questions.map((q) => q.id)).toEqual([b.id, a.id]);
    expect(Object.keys(saved().keys).sort()).toEqual([a.id, b.id].sort());
    actions.remove([boxes[1]!.id]);
    expect(saved().questions.map((q) => q.id)).toEqual([a.id]);
    actions.undo();
    expect(saved().questions.map((q) => q.id)).toEqual([b.id, a.id]);
  });

  it("copies nothing for a student", () => {
    const store = createQuestionSet({ mode: "answer", questions: all });
    expect(store.getState().copy(number.id)).toBeNull();
    expect(store.getState().add({ ...number, id: "question-new1" }, { answer: "2" })).toBe(false);
    expect(store.getState().change(number, { answer: "2" })).toBe(false);
  });

  it("checks only with a key and tries left, and never calls what it can't read wrong", () => {
    const key: Key = EXAMPLES.keys[number.id]!;
    const answering = (tries: number | null, keys: Record<string, Key> = { [number.id]: key }) =>
      createQuestionSet({ mode: "answer", questions: [number as Question], keys, check: true, tries });
    const check = (store: ReturnType<typeof answering>, answer: Answer) => {
      store.getState().answer(number.id, answer);
      store.getState().checkNow(number.id);
      return store.getState().results[number.id]?.verdict;
    };
    const store = answering(2);
    expect(check(store, { text: "about four" })).toBe("look");
    expect(check(store, { text: "3" })).toBe("wrong");
    expect(canCheck(store.getState(), number.id)).toBe(false);
    expect(check(answering(null, {}), { text: "3" })).toBeUndefined();
    const right = answering(null);
    expect(check(right, { text: key.answer! })).toBe("right");
    expect(canCheck(right.getState(), number.id)).toBe(false);
  });
});

describe("changing an answer", () => {
  it("toggles, fills lines and keeps points once", () => {
    expect(toggleChosen({ chosen: ["a"] }, "b", false)).toEqual({ chosen: ["b"] });
    expect(toggleChosen({ chosen: ["a"] }, "b", true)).toEqual({ chosen: ["a", "b"] });
    expect(toggleChosen({ chosen: ["a"] }, "a", true)).toEqual({ chosen: [] });
    expect(setLine(undefined, 2, "x = 1")).toEqual({ lines: ["", "", "x = 1"] });
    expect(addPoint({ points: [[1, 2]] }, [1, 2])).toEqual({ points: [[1, 2]] });
    expect(removePoint({ points: [[1, 2]] }, 0)).toEqual({ points: [] });
    const table = all.find((q) => q.type === "table")!;
    expect(openCells(table as Question & { type: "table" }).length).toBeGreaterThan(0);
  });

  it("keeps the graph cursor on the grid and inside the window", () => {
    const window = { xMin: -10, xMax: 10, yMin: 0, yMax: 100 };
    expect(stepFor(-10, 10)).toBe(1);
    expect(stepFor(0, 100)).toBe(5);
    expect(snap(window, 2.4, 1000)).toEqual([2, 100]);
    expect(move(window, [10, 0], 1, -1)).toEqual([10, 0]);
  });
});

describe("taking in what the server says", () => {
  const first = number.id;
  const typed = { text: "typing" } as unknown as Answer;

  it("brings in results, tries, keys, mode and check, and leaves every answer as it is", () => {
    const store = createQuestionSet({ mode: "answer", questions: all, answers: { [first]: typed } });
    store.getState().takeIn({
      mode: "look",
      keys: EXAMPLES.keys,
      results: { [first]: { verdict: "right", share: 1 } },
      used: { [first]: 2 },
      check: true,
    });
    const state = store.getState();
    expect(state.answers[first]).toBe(typed);
    expect(state.results[first]?.verdict).toBe("right");
    expect(state.used[first]).toBe(2);
    expect(state.keys[first]).toEqual(EXAMPLES.keys[first]);
    expect(state.mode).toBe("look");
    expect(state.check).toBe(true);
  });

  it("never lowers the tries used, keeps a result for an answer changed since, and takes nothing away", () => {
    const store = createQuestionSet({ mode: "answer", questions: all, keys: EXAMPLES.keys, used: { [first]: 3 } });
    store
      .getState()
      .takeIn({ used: { [first]: 1 }, results: { [first]: { verdict: "wrong", share: 0 } }, except: [first] });
    expect(store.getState().used[first]).toBe(3);
    expect(store.getState().results[first]).toBeUndefined();
    store.getState().takeIn({});
    expect(store.getState().keys[first]).toBeDefined();
  });

  it("does nothing to a set being made", () => {
    const store = createQuestionSet({ mode: "make", questions: all });
    store.getState().takeIn({ mode: "look", check: true });
    expect(store.getState().mode).toBe("make");
  });
});
