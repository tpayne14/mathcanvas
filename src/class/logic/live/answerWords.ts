/** A quick question's answer as plain text, for the teacher's list. */
import type { Answer, Question } from "../../../../shared/questions";

export function answerWords(question: Question, answer: Answer): string {
  if ("text" in answer) return answer.text;
  if ("lines" in answer) return answer.lines.join(" · ");
  if ("chosen" in answer) {
    const choices = question.type === "choice" ? question.choices : [];
    return answer.chosen.map((id) => choices.find((c) => c.id === id)?.text ?? id).join(", ");
  }
  if ("points" in answer) return answer.points.map(([x, y]) => `(${x}, ${y})`).join(", ");
  return Object.values("cells" in answer ? answer.cells : answer.pairs).join(", ");
}
