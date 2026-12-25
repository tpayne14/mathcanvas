/** The ready-made set written out, question by answer, as docs/algebra-set-draft.md has it. */
import type { Key, Question } from "../../../../shared/questions";
import type { ReadyMade } from "./algebraSet";

const textOf = (parts: readonly { id: string; text: string }[], id: string) => parts.find((p) => p.id === id)!.text;

function answerOf(question: Question, key: Key | undefined): string {
  if (!key) return "You judge it (an open answer).";
  switch (question.type) {
    case "choice":
      return key.correct!.map((id) => textOf(question.choices, id)).join("; ");
    case "match":
      return question.items
        .map((item) => `${item.text} → ${textOf(question.targets, key.pairs![item.id]!)}`)
        .join("; ");
    case "table":
      return question.rows
        .map((row, r) => `(${row.map((cell, c) => cell ?? key.cells![`${r},${c}`]).join(", ")})`)
        .join(" ");
    case "graph":
      return key.line ? `Any two points on ${key.line}` : key.points!.map(([x, y]) => `(${x}, ${y})`).join(" and ");
    default:
      return key.answer!;
  }
}

export function draftList(set: readonly ReadyMade[]): string {
  return set
    .map(({ title, questions, keys }) =>
      [
        `## ${title}`,
        "",
        ...questions.map((q, i) => {
          const choices = q.type === "choice" ? ` (${q.choices.map((c) => c.text).join(" / ")})` : "";
          return `${i + 1}. [${q.type}] ${q.prompt}${choices}\n   - Answer: ${answerOf(q, keys[q.id])}`;
        }),
      ].join("\n"),
    )
    .join("\n\n");
}
