// What stops an assignment being given, who is left which questions, and a preview that carries no key.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Question } from "../../../../shared/questions";
import type { Status } from "../sync/sync";
import { contentFrom } from "./content";
import { endOf, dateOf } from "./dates";
import { everyOther, leaveOut, notReady, previewFor } from "./give";
import type { AssignmentState } from "./open";

const questions: Question[] = [1, 2, 3].map((n) => ({
  id: `question-${n}`,
  type: "number",
  prompt: `Question ${n}`,
  points: null,
}));
const keys = Object.fromEntries(questions.map((q, i) => [q.id, { answer: `98765${i}` }]));
const content = contentFrom({ title: "t", settings: DEFAULT_SETTINGS, questions, keys });
const fine = { empty: [], unplaced: [] };
const state = (more: Partial<AssignmentState> = {}, clashes = 0): AssignmentState => ({
  saved: { clashes: Array(clashes) } as never,
  outcome: "saved",
  notKept: false,
  ...more,
});
const board: Status = { device: "saved", server: "synced", unsent: 0, bad: 0 };

describe("before giving", () => {
  it("is ready only when everything is saved online and every question has its box and key", () => {
    expect(notReady(content, fine, state(), board)).toEqual([]);
    const none = contentFrom({ title: "t", settings: DEFAULT_SETTINGS, questions: [], keys: {} });
    expect(notReady(none, fine, state(), board)).toEqual(["no-questions"]);
    expect(notReady(content, { empty: [], unplaced: ["question-1"] }, state(), board)).toEqual(["unplaced"]);
    expect(notReady(content, { empty: [{} as never], unplaced: [] }, state(), board)).toEqual(["empty-box"]);
    expect(notReady(content, fine, state({}, 1), board)).toEqual(["clash"]);
    const unkeyed = { ...content, items: { ...content.items, "question-1": { question: questions[0]! } } };
    expect(notReady(unkeyed, fine, state(), board)).toEqual(["missing-key"]);
  });

  it("waits for the questions and the board to be saved online", () => {
    for (const outcome of [null, "offline", "conflict", "signed_out"] as const)
      expect(notReady(content, fine, state({ outcome }), board)).toEqual(["questions-not-saved"]);
    expect(notReady(content, fine, state({ notKept: true }), board)).toEqual(["questions-not-saved"]);
    for (const change of [{ server: "offline" }, { unsent: 1 }, { bad: 1 }, { device: "failed" }] as Partial<Status>[])
      expect(notReady(content, fine, state(), { ...board, ...change })).toEqual(["board-not-saved"]);
  });
});

describe("fewer questions", () => {
  it("starts with every other one, and takes the teacher's choice over the support", () => {
    expect(everyOther(questions)).toEqual(["question-2"]);
    const profiled = new Set(["ana", "ben"]);
    expect(leaveOut(["ana", "ben", "cy", "di"], profiled, { ben: [], cy: ["question-3", "gone"] }, questions)).toEqual({
      ana: ["question-2"],
      ben: [],
      cy: ["question-3"],
    });
  });
});

describe("the preview", () => {
  it("holds the questions a student gets, and no key", () => {
    const shown = previewFor(content, 7, ["question-2"]);
    expect(shown.map((q) => q.id)).toEqual(["question-1", "question-3"]);
    expect(JSON.stringify(shown)).not.toContain("98765");
  });
});

describe("a due date", () => {
  it("is the end of that day, and reads back as the same day", () => {
    expect(dateOf(endOf("2027-03-05"))).toBe("2027-03-05");
    expect(new Date(endOf("2027-03-05")!).getHours()).toBe(23);
    expect(endOf("")).toBeNull();
    expect(dateOf(null)).toBe("");
  });
});
