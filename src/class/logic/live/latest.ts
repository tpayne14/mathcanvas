/**
 * A work's answers as a live screen shows them: the latest of each, typed or checked, with the computer's verdict only
 * when it is about that very answer. Logic only.
 */
import type { Answer } from "../../../../shared/questions";
import type { StaffWork } from "../../../../shared/replies";

type Verdict = StaffWork["results"][string]["verdict"];

export interface Latest {
  answers: Record<string, Answer>;
  results: StaffWork["results"];
}

export function latestOf(work: Pick<StaffWork, "entries" | "results">): Latest {
  const inOrder = [...work.entries].sort((a, b) => a.deviceAt - b.deviceAt || a.n - b.n);
  const last = new Map(inOrder.map((e) => [e.questionId, e]));
  return {
    answers: Object.fromEntries([...last].map(([id, e]) => [id, e.answer])),
    results: Object.fromEntries(
      Object.entries(work.results).filter(([id, result]) => result.entryId === (last.get(id)?.id ?? null)),
    ),
  };
}

export interface Line {
  /** The question's place in the assignment, from 1. */
  number: number;
  questionId: string;
  answer: Answer;
  verdict: Verdict | null;
}

/** The questions that have an answer, in the assignment's order. */
export function answerLines(work: Pick<StaffWork, "questions" | "entries" | "results">): Line[] {
  const { answers, results } = latestOf(work);
  return work.questions.flatMap((q, i) => {
    const answer = answers[q.id];
    return answer ? [{ number: i + 1, questionId: q.id, answer, verdict: results[q.id]?.verdict ?? null }] : [];
  });
}
