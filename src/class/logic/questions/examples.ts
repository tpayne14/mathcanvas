/** One made-up question of each type with its key: for the tests, and the test bench's page. */
import type { Keys, Question } from "../../../../shared/questions";

const id = (type: string) => `example-${type}`;
const labelled = (...texts: string[]) => texts.map((text, i) => ({ id: `p${i + 1}`, text }));

const questions: Question[] = [
  { id: id("number"), type: "number", prompt: "Solve 3x − 4 = 11. What is x?", points: 2 },
  {
    id: id("choice"),
    type: "choice",
    prompt: "Which is the slope of y = 3x − 2?",
    points: 1,
    choices: labelled("3", "−2", "2"),
    several: false,
  },
  {
    id: id("graph"),
    type: "graph",
    prompt: "Plot two points on the line y = x + 1.",
    points: 2,
    window: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  },
  { id: id("steps"), type: "steps", prompt: "Solve, one step on each line.", points: 3, given: "2x + 5 = 19" },
  {
    id: id("table"),
    type: "table",
    prompt: "Fill in the table for y = 2x + 1.",
    points: 2,
    columns: ["x", "y"],
    rows: [
      ["1", null],
      ["2", null],
    ],
  },
  {
    id: id("match"),
    type: "match",
    prompt: "Match each expression with what it equals.",
    points: 2,
    items: labelled("2(x + 3)", "x + x + x"),
    targets: [
      { id: "t1", text: "2x + 6" },
      { id: "t2", text: "3x" },
    ],
  },
  {
    id: id("geometry"),
    type: "geometry",
    prompt: "In the triangle beside, which corner is the right angle?",
    points: null,
    labels: labelled("Corner A", "Corner B", "Corner C"),
  },
  { id: id("open"), type: "open", prompt: "Explain how you would check your answer.", points: 2 },
];

const keys: Keys = {
  [id("number")]: { answer: "1234.5", form: "equal", tolerance: 0 },
  [id("choice")]: { correct: ["p1"] },
  [id("graph")]: { line: "y = x + 1", tolerance: 0.25 },
  [id("steps")]: { answer: "x = 777", form: "equal", tolerance: 0 },
  [id("table")]: { cells: { "0,1": "3", "1,1": "5" }, tolerance: 0 },
  [id("match")]: { pairs: { p1: "t1", p2: "t2" } },
  [id("geometry")]: { correct: ["p1"] },
};

export const EXAMPLES = { questions, keys } as const;
