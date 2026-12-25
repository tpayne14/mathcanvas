// The ready-made set: it holds as the server checks it, its keys mark right answers right (and unsimplified or
// unfactored ones wrong), and the draft list in docs/ says the same questions and answers.
import { describe, expect, it } from "vitest";
import { checkAnswer } from "../../../../shared/checking";
import { parseQuestions, type Answer, type Key, type Question } from "../../../../shared/questions";
import { ALGEBRA_SET } from "./algebraSet";
import { draftList } from "./algebraSetList";
import written from "../../../../docs/algebra-set-draft.md?raw";

const verdict = (question: Question, key: Key | undefined, answer: Answer) =>
  checkAnswer(question, key, answer, false).verdict;

/** An answer that is right by the key. */
function rightAnswer(question: Question, key: Key): Answer {
  switch (question.type) {
    case "number":
      return { text: key.answer! };
    case "steps":
      return { lines: [key.answer!] };
    case "choice":
      return { chosen: key.correct! };
    case "table":
      return { cells: key.cells! };
    case "match":
      return { pairs: key.pairs! };
    case "graph":
      if (key.points) return { points: key.points };
      // Two points on the line, worked out from how it is written here.
      return {
        points: [-2, 2].map((x): [number, number] => {
          const right = key.line!.split("=")[1]!;
          const js = right.replace(/(\d)x/g, "$1*x").replace(/x/g, `(${x})`);
          return [x, Function(`"use strict"; return ${js}`)() as number];
        }),
      };
    default:
      throw new Error(question.type);
  }
}

describe("the Algebra 1 draft set", () => {
  it("has eight drafts of five to eight questions that hold", () => {
    expect(ALGEBRA_SET).toHaveLength(8);
    for (const { title, questions, keys } of ALGEBRA_SET) {
      expect(title).toMatch(/^Draft: /);
      expect(questions.length).toBeGreaterThanOrEqual(5);
      expect(questions.length).toBeLessThanOrEqual(8);
      expect(parseQuestions(questions, keys).questions).toEqual(questions);
    }
    const ids = ALGEBRA_SET.flatMap((a) => a.questions.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("marks the answer in each key right", () => {
    for (const { questions, keys } of ALGEBRA_SET)
      for (const q of questions.filter((q) => q.type !== "open")) {
        const key = parseQuestions([q], { [q.id]: keys[q.id] }).keys[q.id]!;
        expect(verdict(q, key, rightAnswer(q, key)), q.prompt).toBe("right");
      }
  });

  it("doesn't take the problem copied out as simplified or factored", () => {
    const find = (prompt: string) => {
      const set = ALGEBRA_SET.find((a) => a.questions.some((q) => q.prompt === prompt))!;
      const question = set.questions.find((q) => q.prompt === prompt)!;
      return [question, set.keys[question.id]] as const;
    };
    expect(verdict(...find("Simplify 3x + 4x."), { text: "3x + 4x" })).not.toBe("right");
    expect(verdict(...find("Simplify 9y - 2y + 6."), { text: "6 + 7y" })).toBe("right");
    expect(verdict(...find("Factor x² + 5x + 6."), { text: "x^2 + 5x + 6" })).not.toBe("right");
    expect(verdict(...find("Factor x² + 5x + 6."), { text: "(x+3)(x+2)" })).toBe("right");
    expect(verdict(...find("Factor x² - 5x + 6."), { text: "(x-3)(x-2)" })).toBe("right");
  });

  it("is listed, question by answer, in the draft for the owner", () => {
    for (const line of draftList(ALGEBRA_SET).split("\n").filter(Boolean)) expect(written).toContain(line);
  });
});
