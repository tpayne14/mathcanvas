/** The words the question screens use, and nothing else. */
import type { Part, Verdict } from "../../../../shared/checking";
import type { QuestionType } from "../../../../shared/questions";
import type { ProblemCode } from "../../logic/questions/draft";

export const TYPE_NAMES: Record<QuestionType, string> = {
  number: "Number or equation",
  choice: "Multiple choice",
  graph: "Graph",
  steps: "Step by step",
  table: "Table",
  match: "Match or sort",
  geometry: "Geometry",
  open: "Open answer",
};

export const VERDICTS: Record<Verdict, { sign: string; words: string }> = {
  right: { sign: "✓", words: "That's right" },
  wrong: { sign: "↻", words: "Check this again" },
  partly: { sign: "◐", words: "Partly right" },
  look: { sign: "👁", words: "Your teacher will look at this one" },
  none: { sign: "○", words: "No answer yet" },
};

/** The same, said to a teacher who looks at a student's answer. */
export const THEIR_VERDICTS: typeof VERDICTS = {
  right: { ...VERDICTS.right, words: "Right" },
  wrong: { ...VERDICTS.wrong, words: "Not right" },
  partly: VERDICTS.partly,
  look: { ...VERDICTS.look, words: "For you to check" },
  none: { ...VERDICTS.none, words: "No answer" },
};

export const PARTS: Record<Part, { sign: string; words: string }> = {
  right: { sign: "✓", words: "Right" },
  wrong: { sign: "↻", words: "Check this" },
  look: { sign: "👁", words: "Your teacher will look" },
  form: { sign: "≈", words: "Right value, not the form asked for" },
  none: { sign: "○", words: "Empty" },
};

export const THEIR_PARTS: typeof PARTS = {
  ...PARTS,
  wrong: { ...PARTS.wrong, words: "Not right" },
  look: { ...PARTS.look, words: "For you to check" },
};

export const PROBLEMS: Record<ProblemCode, string> = {
  empty: "Fill this in.",
  unreadable: "The computer can't read this, so it couldn't check answers. Write it like 3x + 4, x = 5 or 1/2.",
  "not-a-line": "Write the line as an equation, like y = 2x + 1.",
  "not-points": "Write the points like (1, 2), (3, -4).",
  number: "Write a number here.",
  choose: "Choose the right answer.",
  "too-few": "Add at least two.",
  "no-open-cell": "Leave at least one cell for the student to fill.",
  name: "A made-up number is named by one small letter, each a different one.",
  range: "Check the smallest, the largest and the step.",
  "no-variable": "A [[letter]] here has no made-up number. Add it below.",
};

export const NOT_HERE = "This question isn't part of this assignment.";

export const pointsWords = (points: number | null) =>
  points === null ? "" : points === 1 ? "1 point" : `${points} points`;

export const pointWords = ([x, y]: readonly [number, number]) => `(${x}, ${y})`;
