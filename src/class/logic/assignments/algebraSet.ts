/**
 * A small Algebra 1 set (docs/phase3-plan.md, section 1), a draft for the owner to correct: every title starts
 * "Draft: ". docs/algebra-set-draft.md lists every question and answer; a test keeps the two the same.
 */
import type { Key, Keys, Question } from "../../../../shared/questions";

export interface ReadyMade {
  /** Names it in this file and its questions' ids. */
  id: string;
  title: string;
  questions: Question[];
  keys: Keys;
}

/** A question without its id, and what is right (none for an open answer). */
type Item = [Omit<Question, "id" | "points"> & Record<string, unknown>, Key?];

function assignment(id: string, title: string, items: Item[]): ReadyMade {
  const questions = items.map(([q], i) => ({ ...q, id: `algebra-${id}-${i + 1}`, points: null }) as Question);
  const keys = Object.fromEntries(items.flatMap(([, key], i) => (key ? [[questions[i]!.id, key]] : [])));
  return { id, title: `Draft: ${title}`, questions, keys };
}

const number = (prompt: string, answer: string, form: Key["form"] = "equal"): Item => [
  { type: "number", prompt },
  { answer, form },
];
const solve = (given: string, answer: string, prompt = `Solve ${given}. Show each step.`): Item => [
  { type: "steps", prompt, given },
  { answer },
];
const open = (prompt: string): Item => [{ type: "open", prompt }];
const choice = (prompt: string, choices: string[], right: number): Item => [
  { type: "choice", prompt, several: false, choices: choices.map((text, i) => ({ id: `c${i + 1}`, text })) },
  { correct: [`c${right + 1}`] },
];
const match = (prompt: string, pairs: [string, string][]): Item => [
  {
    type: "match",
    prompt,
    items: pairs.map(([text], i) => ({ id: `i${i + 1}`, text })),
    targets: pairs.map(([, text], i) => ({ id: `t${i + 1}`, text })).reverse(),
  },
  { pairs: Object.fromEntries(pairs.map((_, i) => [`i${i + 1}`, `t${i + 1}`])) },
];
/** A table of x and y; null in `rows` is for the student, and `answers` fills them in reading order. */
const table = (prompt: string, rows: (string | null)[][], answers: string[]): Item => {
  const empty = rows.flatMap((row, r) => row.flatMap((cell, c) => (cell === null ? [`${r},${c}`] : [])));
  return [
    { type: "table", prompt, columns: ["x", "y"], rows },
    { cells: Object.fromEntries(empty.map((cell, i) => [cell, answers[i]!])) },
  ];
};
const graph = (prompt: string, key: Key): Item => [
  { type: "graph", prompt, window: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 } },
  key,
];

export const ALGEBRA_SET: readonly ReadyMade[] = [
  assignment("onestep", "One-step equations", [
    solve("x + 7 = 12", "x = 5"),
    solve("x - 4 = 9", "x = 13"),
    number("Solve 6x = 42. What is x?", "7"),
    number("Solve x / 5 = -3. What is x?", "-15"),
    choice("Which step solves x + 9 = 2?", ["Add 9 to both sides", "Subtract 9 from both sides", "Divide by 9"], 1),
    match("Match each equation with its solution.", [
      ["x + 3 = 10", "x = 7"],
      ["3x = 12", "x = 4"],
      ["x - 6 = -1", "x = 5"],
    ]),
  ]),
  assignment("twostep", "Two-step equations", [
    solve("2x + 3 = 11", "x = 4"),
    solve("5x - 8 = 22", "x = 6"),
    number("Solve x / 3 + 4 = 9. What is x?", "15"),
    solve("7 - 2x = 15", "x = -4"),
    choice("To solve 4x - 5 = 19, what do you do first?", ["Divide by 4", "Add 5 to both sides", "Subtract 19"], 1),
    open("Explain in your own words how you would check that your answer to 2x + 3 = 11 is right."),
  ]),
  assignment("liketerms", "Combining like terms", [
    number("Simplify 3x + 4x.", "7x", "exact"),
    number("Simplify 9y - 2y + 6.", "7y + 6", "exact"),
    number("Simplify 5a + 3 - 2a + 8.", "3a + 11", "exact"),
    number("Simplify 4x + 2y - x + 5y.", "3x + 7y", "exact"),
    number("Simplify 2(x + 3) + 4x.", "6x + 6", "exact"),
    choice("Which are like terms?", ["3x and 3y", "5x and -2x", "4x and 4x²", "7 and 7x"], 1),
  ]),
  assignment("slope", "Slope from two points", [
    number("What is the slope of the line through (1, 2) and (3, 8)?", "3"),
    number("What is the slope of the line through (0, 5) and (4, 1)?", "-1"),
    number("What is the slope of the line through (2, 3) and (6, 5)?", "1/2"),
    number("What is the slope of the line through (-2, 4) and (3, 4)?", "0"),
    choice(
      "What is the slope of a vertical line, such as the one through (3, 1) and (3, 7)?",
      ["0", "1", "It has no slope (undefined)", "6"],
      2,
    ),
    open("A line has slope -2. Say in words what happens to y as x goes up by 1."),
  ]),
  assignment("graphing", "Graphing a line", [
    graph("Graph the line y = 2x + 1. Plot two points on it.", { line: "y = 2x + 1" }),
    graph("Graph the line y = -x + 4. Plot two points on it.", { line: "y = -x + 4" }),
    graph("Graph the line y = x / 2 - 3. Plot two points on it.", { line: "y = x/2 - 3" }),
    graph("Plot the y-intercept of y = 3x - 5.", { points: [[0, -5]] }),
    number("What is the y-intercept of y = -4x + 7? Give the y value.", "7"),
    choice("Which line is steepest?", ["y = x + 9", "y = 5x", "y = 2x + 7", "y = x / 3"], 1),
  ]),
  assignment("table", "Table of a linear function", [
    table(
      "Complete the table for y = 2x + 3.",
      [
        ["0", null],
        ["1", null],
        ["2", null],
        ["5", null],
      ],
      ["3", "5", "7", "13"],
    ),
    table(
      "Complete the table for y = -x + 6.",
      [
        ["-2", null],
        ["0", null],
        ["4", null],
      ],
      ["8", "6", "2"],
    ),
    table(
      "Complete the table for y = 3x - 2.",
      [
        ["1", null],
        [null, "10"],
        ["6", null],
      ],
      ["1", "4", "16"],
    ),
    number("In y = 4x + 1, what is y when x = 3?", "13"),
    choice("A table has x: 0, 1, 2 and y: 4, 7, 10. Which rule fits?", ["y = 4x + 3", "y = 3x + 4", "y = x + 4"], 1),
    graph("The function is y = x + 2. Plot the points for x = 0 and x = 3.", {
      points: [
        [0, 2],
        [3, 5],
      ],
    }),
  ]),
  assignment("systems", "Systems of equations by substitution", [
    table("Solve by substitution: y = x + 2 and x + y = 10.", [[null, null]], ["4", "6"]),
    table("Solve by substitution: y = 2x and x + y = 9.", [[null, null]], ["3", "6"]),
    table("Solve by substitution: x = y - 1 and 2x + y = 7.", [[null, null]], ["2", "3"]),
    table("Solve by substitution: y = 3x - 4 and y = x + 2.", [[null, null]], ["3", "5"]),
    choice(
      "In y = 2x + 1 and 3x + y = 11, what do you substitute first?",
      ["2x + 1 for y in the second equation", "11 for x in the first equation", "3x for y in the first equation"],
      0,
    ),
    open("How can you check that a pair (x, y) solves both equations?"),
  ]),
  assignment("factoring", "Factoring simple quadratics", [
    number("Factor x² + 5x + 6.", "(x + 2)(x + 3)", "exact"),
    number("Factor x² + 7x + 12.", "(x + 3)(x + 4)", "exact"),
    number("Factor x² - 5x + 6.", "(x - 2)(x - 3)", "exact"),
    number("Factor x² + x - 12.", "(x + 4)(x - 3)", "exact"),
    number("Factor x² - 9.", "(x - 3)(x + 3)", "exact"),
    choice("Which two numbers multiply to 8 and add to 6?", ["1 and 8", "2 and 4", "-2 and -4", "3 and 3"], 1),
  ]),
];
