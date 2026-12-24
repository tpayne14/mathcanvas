/** A question as it prints: lines of words, and a blank grid to plot on. Never the key, never an answer. */
import type { PrintLine } from "../../../doc/questionSlot";
import type { Question } from "../../../../shared/questions";

const BLANK = "________";

export function printLines(question: Question): PrintLine[] {
  const lines: PrintLine[] = [{ text: question.prompt, bold: true }];
  const add = (text: string) => lines.push({ text });
  switch (question.type) {
    case "number":
      add(`Answer: ${BLANK}`);
      break;
    case "choice":
      add(question.several ? "Choose every one that fits." : "Choose one.");
      question.choices.forEach((c) => add(`☐  ${c.text}`));
      break;
    case "geometry":
      if (question.labels) question.labels.forEach((c) => add(`☐  ${c.text}`));
      else add(`Measure: ${BLANK}`);
      break;
    case "steps":
      // Math as it is kept: typeset like any formula in the words.
      add(`Start: \\(${question.given}\\)`);
      for (let i = 1; i <= 4; i++) add(`${i}.  ${BLANK}${BLANK}`);
      break;
    case "graph":
      add(
        `Grid from ${question.window.xMin} to ${question.window.xMax} across, ${question.window.yMin} to ${question.window.yMax} up.`,
      );
      lines.push({ grid: true });
      break;
    case "table":
      add(question.columns.join("   |   "));
      question.rows.forEach((row) => add(row.map((cell) => cell ?? BLANK).join("   |   ")));
      break;
    case "match":
      question.items.forEach((item) => add(`${item.text}   ${BLANK}`));
      add(`Choose from: ${question.targets.map((t) => t.text).join(",  ")}`);
      break;
    case "open":
      for (let i = 0; i < 5; i++) add(`${BLANK}${BLANK}${BLANK}`);
      break;
  }
  return lines;
}
