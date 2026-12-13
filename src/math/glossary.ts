import { likeTermGroups, termsOfFormula } from "./colorTerms";

/**
 * The glossary (roadmap 2.20, Track K): about twenty Algebra 1 words, each with a definition in plain words, an
 * example and a picture. It is the app's own data: nothing is fetched. The pictures are drawn by code from the
 * `picture` field (src/ui/glossary/GlossaryPicture.tsx), and each has a description in words, so a picture is
 * never the only way to get a definition.
 */

/** What a picture shows, as data. Everything is drawn with design tokens, and labelled in text too. */
export type PictureSpec =
  /** Pieces of an expression in a row, some with a label under them (a bracket joins the label to its piece). */
  | { readonly kind: "expression"; readonly parts: readonly { readonly text: string; readonly label?: string }[] }
  /** The line y = m x + b on a plane, with some of its parts marked. */
  | {
      readonly kind: "line";
      readonly slope: number;
      readonly intercept: number;
      readonly marks: readonly ("rise-run" | "y-intercept" | "x-intercept")[];
    }
  /** The parabola y = x squared minus 1, with some of its parts marked. */
  | { readonly kind: "parabola"; readonly marks: readonly ("vertex" | "roots")[] }
  /** A number line from -4 to 4 with a dot, a ray, or both. */
  | {
      readonly kind: "numberline";
      readonly dot?: number;
      readonly ray?: { readonly from: number; readonly open: boolean; readonly direction: "left" | "right" };
    }
  /** Two lines that cross, the crossing marked. */
  | { readonly kind: "crossing" }
  /** Inputs on the left going to outputs on the right, with one side picked out. */
  | {
      readonly kind: "mapping";
      readonly pairs: readonly (readonly [number, number])[];
      readonly show: "domain" | "range" | "both";
    };

export interface GlossaryEntry {
  /** The word as a student says it: lowercase, "like terms", "system of equations". */
  readonly word: string;
  /** Other ways to say it: plurals and short forms. Matching is lowercase and ignores a final "s". */
  readonly also: readonly string[];
  /** A definition in plain words: short sentences, nothing above about a grade 6 reading level. */
  readonly definition: string;
  /** An example: `latex` is typeset, `says` is the same example in a sentence. */
  readonly example: { readonly latex: string; readonly says: string };
  readonly picture: PictureSpec;
  /** What the picture shows, in words: said by Read aloud and named by the picture for screen readers. */
  readonly pictureText: string;
}

export const GLOSSARY: readonly GlossaryEntry[] = [
  {
    word: "term",
    also: [],
    definition: "A term is one part of an expression. Terms are added or taken away from each other.",
    example: { latex: "3x+5", says: "In 3x + 5 there are two terms: 3x and 5." },
    picture: {
      kind: "expression",
      parts: [{ text: "3x", label: "term" }, { text: "+" }, { text: "5", label: "term" }],
    },
    pictureText: "The expression 3x + 5. The 3x is marked as a term, and so is the 5.",
  },
  {
    word: "coefficient",
    also: [],
    definition: "A coefficient is the number that multiplies a letter. It sits right in front of the letter.",
    example: { latex: "3x+5", says: "In 3x + 5, the coefficient is 3." },
    picture: {
      kind: "expression",
      parts: [{ text: "3", label: "coefficient" }, { text: "x" }, { text: "+" }, { text: "5" }],
    },
    pictureText: "The expression 3x + 5. The 3 in front of the x is marked as the coefficient.",
  },
  {
    word: "constant",
    also: [],
    definition: "A constant is a number on its own. It never changes, because it has no letter.",
    example: { latex: "3x+5", says: "In 3x + 5, the constant is 5." },
    picture: {
      kind: "expression",
      parts: [{ text: "3x" }, { text: "+" }, { text: "5", label: "constant" }],
    },
    pictureText: "The expression 3x + 5. The 5, which has no letter, is marked as the constant.",
  },
  {
    word: "variable",
    also: [],
    definition: "A variable is a letter that stands for a number. The number can change.",
    example: { latex: "3x+5", says: "In 3x + 5, the variable is x." },
    picture: {
      kind: "expression",
      parts: [{ text: "3" }, { text: "x", label: "variable" }, { text: "+" }, { text: "5" }],
    },
    pictureText: "The expression 3x + 5. The letter x is marked as the variable.",
  },
  {
    word: "like terms",
    also: ["like term"],
    definition: "Like terms have the same letters with the same powers. You can add them together.",
    example: { latex: "3x+2x+5", says: "3x and 2x are like terms, so 3x + 2x makes 5x." },
    picture: {
      kind: "expression",
      parts: [
        { text: "3x", label: "like" },
        { text: "+" },
        { text: "2x", label: "like" },
        { text: "+" },
        { text: "5" },
      ],
    },
    pictureText: "The expression 3x + 2x + 5. The 3x and the 2x are both marked, because they are like terms.",
  },
  {
    word: "expression",
    also: [],
    definition:
      "An expression is numbers and letters put together with plus, minus, times or divide. It has no equals sign.",
    example: { latex: "4x-7", says: "4x − 7 is an expression." },
    picture: { kind: "expression", parts: [{ text: "4x" }, { text: "-" }, { text: "7" }] },
    pictureText: "The expression 4x − 7. There is no equals sign in it.",
  },
  {
    word: "equation",
    also: [],
    definition: "An equation says two things are equal. It has an equals sign.",
    example: { latex: "2x+3=7", says: "2x + 3 = 7 is an equation." },
    picture: {
      kind: "expression",
      parts: [{ text: "2x+3", label: "left" }, { text: "=" }, { text: "7", label: "right" }],
    },
    pictureText: "The equation 2x + 3 = 7. The equals sign has 2x + 3 on its left and 7 on its right.",
  },
  {
    word: "inequality",
    also: [],
    definition: "An inequality says one side is bigger or smaller than the other. It uses a sign like < or >.",
    example: { latex: "x>1", says: "x > 1 means x is any number bigger than 1." },
    picture: { kind: "numberline", ray: { from: 1, open: true, direction: "right" } },
    pictureText:
      "A number line. An open circle at 1, and an arrow from it to the right, for every number bigger than 1.",
  },
  {
    word: "solution",
    also: [],
    definition: "A solution is a number that makes an equation true. Put it in for the letter and both sides match.",
    example: { latex: "x+2=5", says: "3 is the solution of x + 2 = 5, because 3 + 2 is 5." },
    picture: { kind: "numberline", dot: 3 },
    pictureText: "A number line with a dot at 3, the number that makes the equation true.",
  },
  {
    word: "slope",
    also: ["steepness"],
    definition: "Slope tells how steep a line is. It is the rise divided by the run.",
    example: { latex: "y=x+1", says: "The line y = x + 1 goes up 1 for every 1 across, so its slope is 1." },
    picture: { kind: "line", slope: 1, intercept: 1, marks: ["rise-run"] },
    pictureText: "The line y = x + 1 on a plane. A step across, marked run, and a step up, marked rise.",
  },
  {
    word: "y-intercept",
    also: ["y intercept"],
    definition: "The y-intercept is where a line crosses the y-axis. Its x is always 0.",
    example: { latex: "y=x+1", says: "The line y = x + 1 crosses the y-axis at (0, 1)." },
    picture: { kind: "line", slope: 1, intercept: 1, marks: ["y-intercept"] },
    pictureText: "The line y = x + 1 on a plane. A dot where it crosses the up-and-down axis, at 1.",
  },
  {
    word: "x-intercept",
    also: ["x intercept"],
    definition: "The x-intercept is where a line crosses the x-axis. Its y is always 0.",
    example: { latex: "y=x+1", says: "The line y = x + 1 crosses the x-axis at (−1, 0)." },
    picture: { kind: "line", slope: 1, intercept: 1, marks: ["x-intercept"] },
    pictureText: "The line y = x + 1 on a plane. A dot where it crosses the across axis, at −1.",
  },
  {
    word: "parabola",
    also: [],
    definition: "A parabola is the U-shaped curve you get from an x squared equation. It is the same on both sides.",
    example: { latex: "y=x^2-1", says: "y = x² − 1 makes a parabola that opens upward." },
    picture: { kind: "parabola", marks: [] },
    pictureText: "The curve y = x² − 1 on a plane: a U shape that opens upward.",
  },
  {
    word: "vertex",
    also: [],
    definition: "The vertex is the turning point of a parabola. It is the lowest or the highest point.",
    example: { latex: "y=x^2-1", says: "The vertex of y = x² − 1 is (0, −1), its lowest point." },
    picture: { kind: "parabola", marks: ["vertex"] },
    pictureText: "The curve y = x² − 1 on a plane. A dot at the bottom of the U, at (0, −1), marked vertex.",
  },
  {
    word: "root",
    also: [],
    definition: "A root is an x where the graph crosses the x-axis. At a root, y is 0.",
    example: { latex: "y=x^2-1", says: "y = x² − 1 has two roots: −1 and 1." },
    picture: { kind: "parabola", marks: ["roots"] },
    pictureText:
      "The curve y = x² − 1 on a plane. Two dots where it crosses the across axis, at −1 and 1, marked roots.",
  },
  {
    word: "function",
    also: [],
    definition: "A function gives exactly one output for each input. Put in a number, get one number back.",
    example: { latex: "f(x)=2x+1", says: "For f(x) = 2x + 1, the input 3 gives the output 7." },
    picture: {
      kind: "mapping",
      pairs: [
        [1, 3],
        [2, 5],
        [3, 7],
      ],
      show: "both",
    },
    pictureText: "Three inputs, 1, 2 and 3, with an arrow from each to one output: 3, 5 and 7.",
  },
  {
    word: "domain",
    also: ["inputs"],
    definition: "The domain is all the inputs a function can take. These are the x values.",
    example: { latex: "f(x)=2x+1", says: "If f(x) = 2x + 1 takes 1, 2 and 3, the domain is 1, 2, 3." },
    picture: {
      kind: "mapping",
      pairs: [
        [1, 3],
        [2, 5],
        [3, 7],
      ],
      show: "domain",
    },
    pictureText:
      "Inputs 1, 2 and 3 on the left, joined by a bracket and marked domain. Outputs 3, 5 and 7 on the right.",
  },
  {
    word: "range",
    also: ["outputs"],
    definition: "The range is all the outputs a function gives. These are the y values.",
    example: { latex: "f(x)=2x+1", says: "If f(x) = 2x + 1 takes 1, 2 and 3, the range is 3, 5, 7." },
    picture: {
      kind: "mapping",
      pairs: [
        [1, 3],
        [2, 5],
        [3, 7],
      ],
      show: "range",
    },
    pictureText:
      "Inputs 1, 2 and 3 on the left. Outputs 3, 5 and 7 on the right, joined by a bracket and marked range.",
  },
  {
    word: "system of equations",
    also: ["system", "systems of equations"],
    definition: "A system is two or more equations solved together. The solution makes all of them true.",
    example: { latex: "y=x+1,\\ y=-x+3", says: "y = x + 1 and y = −x + 3 are true together at (1, 2)." },
    picture: { kind: "crossing" },
    pictureText: "Two lines on a plane that cross at one dot, at (1, 2): the solution of the system.",
  },
  {
    word: "factor",
    also: [],
    definition: "A factor is a number or expression you multiply to make another one. 2 and 3 are factors of 6.",
    example: { latex: "6=2\\cdot3", says: "2 and 3 are factors of 6, because 2 times 3 is 6." },
    picture: {
      kind: "expression",
      parts: [
        { text: "2", label: "factor" },
        { text: "×" },
        { text: "3", label: "factor" },
        { text: "=" },
        { text: "6" },
      ],
    },
    pictureText: "The sum 2 × 3 = 6. The 2 and the 3 are marked as factors.",
  },
];

/** A word as it is typed or said, folded for matching: lowercase, one space between words, no final "s". */
function fold(text: string): string {
  const t = text
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim();
  return t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
}

/** The entry for a word, or undefined. Plurals, "y intercept" and "the answer" all find their entry. */
export function glossaryEntry(text: string): GlossaryEntry | undefined {
  const wanted = fold(text.replace(/^(a|an|the)\s+/i, ""));
  if (!wanted) return undefined;
  return GLOSSARY.find((e) => fold(e.word) === wanted || e.also.some((a) => fold(a) === wanted));
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every way of saying a word (the word, its other names), longest first, each as the entry's word. */
const FORMS = GLOSSARY.flatMap((e) =>
  [e.word, ...e.also].map((form) => ({ form: form.toLowerCase(), word: e.word })),
).sort((a, b) => b.form.length - a.form.length);
// "square root" and "cube root" are another meaning of "root", so they are not marked.
const WORD_PATTERN = new RegExp(
  `(?<!\\b(?:square|cube|cubic) )\\b(${FORMS.map((f) => escape(f.form).replace(/ /g, "[ -]")).join("|")})(?:s|es)?\\b`,
  "gi",
);

/** A text cut where it says a glossary word: pieces of plain text, and pieces that are a word (with its entry's word). */
export function glossaryWordsIn(text: string): { text: string; word?: string }[] {
  const out: { text: string; word?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD_PATTERN)) {
    const entry = glossaryEntry(m[0]);
    if (!entry) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], word: entry.word });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The glossary words that describe a formula: what it is (an equation, an inequality, an expression) and its parts. */
export function glossaryWordsOf(latex: string): string[] {
  const terms = termsOfFormula(latex);
  if (!terms.length) return [];
  const words: string[] = [];
  const relation = /\\(?:le|ge|leq|geq|ne|neq)\b|[<>]/.test(latex);
  words.push(relation ? "inequality" : /=/.test(latex) ? "equation" : "expression");
  const lettered = terms.filter((t) => t.kind !== "");
  if (lettered.length) words.push("variable");
  if (lettered.some((t) => /^\s*\d/.test(t.body))) words.push("coefficient");
  if (terms.some((t) => t.kind === "")) words.push("constant");
  if (terms.length > 1) words.push("term");
  if (likeTermGroups(latex).length) words.push("like terms");
  return words;
}
