import { describe, expect, it } from "vitest";
import { answerLines } from "./latest";

const entry = (id: string, questionId: string, text: string, deviceAt: number) =>
  ({ id, questionId, answer: { text }, deviceAt, n: 1 }) as never;

describe("a student's answers on the wall", () => {
  it("shows the latest of each in the assignment's order, with a verdict only about that answer", () => {
    const lines = answerLines({
      questions: [{ id: "a" }, { id: "b" }, { id: "c" }] as never,
      entries: [entry("3", "b", "8", 3), entry("2", "a", "5", 2), entry("1", "a", "4", 1)],
      results: {
        a: { entryId: "1", verdict: "wrong" },
        b: { entryId: "3", verdict: "right" },
      } as never,
    });
    expect(lines).toEqual([
      { number: 1, questionId: "a", answer: { text: "5" }, verdict: null },
      { number: 2, questionId: "b", answer: { text: "8" }, verdict: "right" },
    ]);
  });
});
