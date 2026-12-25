import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Question, type Settings } from "../../../../shared/questions";
import type { QuestionResult } from "../../../../shared/marking";
import type { StudentWorkBody } from "../../../../shared/work";
import { createActions } from "../../../doc/actions";
import { createQuestionBox } from "../../../doc/factories";
import { createWorkspaceStore } from "../../../doc/store";
import { createQuestionSet } from "../questions/set";
import { inReadingOrder, mergeView, oneAtATime, objectOfQuestion, position, setStart, step, whatShows } from "./view";

const q = (id: string): Question => ({ id, type: "number", prompt: `What is ${id}?`, points: 1 }) as Question;
const questions = [q("question-a"), q("question-b"), q("question-c")];

const result = (verdict: "right" | "wrong"): QuestionResult => ({
  verdict,
  share: verdict === "right" ? 1 : 0,
  answer: { text: "4" },
  entryId: "e1",
  triesUsed: 2,
  notCounted: {},
});

function view(over: Partial<StudentWorkBody> = {}, settings: Partial<Settings> = {}): StudentWorkBody {
  return {
    id: "work-1",
    title: "Fractions",
    status: "started",
    settings: { ...DEFAULT_SETTINGS, ...settings },
    questions,
    answers: { "question-a": { text: "3" } },
    triesUsed: { "question-a": 1 },
    notCounted: {},
    round: 0,
    handedInAt: null,
    locked: false,
    timeLeft: null,
    key: {
      keys: { "question-a": { answer: "4" } } as never,
      results: { "question-a": result("wrong") },
    },
    mark: null,
    teacher: {},
    ...over,
  };
}

describe("the question set's start", () => {
  it("is practice: answer mode, checked right away, with keys, tries used and plain results", () => {
    const start = setStart(view({}, { tries: 3, points: true, partial: true }));
    expect(start).toMatchObject({ mode: "answer", check: true, partial: true, tries: 3, showPoints: true });
    expect(start.used).toEqual({ "question-a": 1 });
    expect(Object.keys(start.keys!)).toEqual(["question-a"]);
    expect(start.results).toEqual({ "question-a": { verdict: "wrong", share: 0 } });
    expect(() => createQuestionSet(start)).not.toThrow();
  });

  it("gives no keys or results and no check while the key is held", () => {
    const start = setStart(view({ key: "held" }, { check: "later" }));
    expect(start.keys).toBeUndefined();
    expect(start.results).toBeUndefined();
    expect(start.check).toBe(false);
  });

  it("is never checked right away in a test", () => {
    const test = { shuffle: false, numbers: false, minutes: 20 };
    expect(setStart(view({}, { test })).check).toBe(false);
  });

  it("looks once locked, or handed in where handing in locks", () => {
    expect(setStart(view({ locked: true })).mode).toBe("look");
    expect(setStart(view({ status: "handed_in" }, { changeAfterHandIn: false })).mode).toBe("look");
    expect(setStart(view({ status: "handed_in" }, { changeAfterHandIn: true })).mode).toBe("answer");
    const test = { shuffle: false, numbers: false, minutes: null };
    expect(setStart(view({ status: "handed_in" }, { test })).mode).toBe("look");
    expect(setStart(view({ status: "returned" }, { changeAfterHandIn: false })).mode).toBe("answer");
  });

  it("lays the newest unconfirmed answer of each question over the server's", () => {
    const start = setStart(view(), [
      { questionId: "question-a", answer: { text: "5" }, deviceAt: 10, n: 1 },
      { questionId: "question-a", answer: { text: "6" }, deviceAt: 10, n: 2 },
      { questionId: "question-a", answer: { text: "old" }, deviceAt: 9, n: 9 },
      { questionId: "question-b", answer: { text: "7" }, deviceAt: 1, n: 1 },
    ]);
    expect(start.answers).toEqual({ "question-a": { text: "6" }, "question-b": { text: "7" } });
  });
});

describe("reading order", () => {
  it("follows the board, with questions that have no box last", () => {
    const workspace = createWorkspaceStore();
    const actions = createActions(workspace);
    actions.addObjects([
      createQuestionBox({ position: { x: 0, y: 600 }, questionId: "question-c" }),
      createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-b" }),
      createQuestionBox({ position: { x: 0, y: 300 }, questionId: "question-gone" }),
    ]);
    expect(inReadingOrder(workspace.getState().doc, questions)).toEqual(["question-b", "question-c", "question-a"]);
  });
});

describe("the object of a question", () => {
  it("finds the box on the board, or none", () => {
    const workspace = createWorkspaceStore();
    const actions = createActions(workspace);
    const [box] = actions.addObjects([createQuestionBox({ position: { x: 0, y: 0 }, questionId: "question-b" })]);
    expect(objectOfQuestion(workspace.getState().doc, "question-b")).toBe(box!.id);
    expect(objectOfQuestion(workspace.getState().doc, "question-a")).toBeNull();
  });
});

describe("one at a time", () => {
  const order = ["a", "b", "c"];
  it("starts from the setting", () => {
    expect(oneAtATime({ ...DEFAULT_SETTINGS, oneAtATime: true })).toBe(true);
    expect(oneAtATime(DEFAULT_SETTINGS)).toBe(false);
  });
  it("steps and stops at the ends", () => {
    expect(step(order, "a", 1)).toBe("b");
    expect(step(order, "c", 1)).toBe("c");
    expect(step(order, "a", -1)).toBe("a");
    expect(step(order, null, 1)).toBe("a");
    expect(step(order, "zzz", 1)).toBe("a");
    expect(step([], "a", 1)).toBeNull();
  });
  it("says where it is", () => {
    expect(position(order, "b")).toEqual({ n: 2, of: 3 });
    expect(position(order, "nope")).toEqual({ n: 0, of: 3 });
  });
});

describe("a newer view", () => {
  it("replaces the old unless it is older in round or less far on", () => {
    const old = view({ round: 1, status: "handed_in" });
    expect(mergeView(null, old)).toBe(old);
    expect(mergeView(old, view({ round: 0, status: "started" }))).toBe(old);
    expect(mergeView(old, view({ round: 1, status: "started" }))).toBe(old);
    const sent = view({ round: 2, status: "returned" });
    expect(mergeView(old, sent)).toBe(sent);
    const same = view({ round: 1, status: "handed_in", timeLeft: 5 });
    expect(mergeView(old, same)).toBe(same);
  });
});

describe("what shows", () => {
  it("offers Hand in while open", () => {
    expect(whatShows(view())).toMatchObject({ handIn: true, handInAgain: false, mark: false, late: false });
  });
  it("offers Hand in again for work sent back, and not once locked", () => {
    expect(whatShows(view({ status: "returned" }))).toMatchObject({ handIn: false, handInAgain: true });
    expect(whatShows(view({ status: "returned", locked: true }))).toMatchObject({ handInAgain: false, locked: true });
  });
  it("is late once the due time has passed", () => {
    expect(whatShows(view({}, { due: 100 }), 99).late).toBe(false);
    expect(whatShows(view({}, { due: 100 }), 101).late).toBe(true);
  });
  it("shows a mark only when there is one", () => {
    const mark = { points: 1, outOf: 2 } as never;
    expect(whatShows(view({ mark })).mark).toBe(true);
    expect(whatShows(view({ mark, key: "held" })).mark).toBe(false);
  });
});
