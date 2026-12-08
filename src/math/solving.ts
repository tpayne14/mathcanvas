/**
 * Solving an equation step by step (SPEC Phase 4, item 13): the student writes
 * each step, and MathCanvas checks it, names what it did, says what went wrong
 * when it didn't keep the same answer, and gives hints.
 *
 * A step is right when it has exactly the same answers as the step before.
 * That's checked by numbers, not algebra, with the number line's solver: each
 * step's answers are found as stretches of the line (one number for most
 * equations), and the two are compared. So any equation or inequality in one
 * variable can be checked: linear, quadratic, absolute value, fractions with x
 * underneath (where multiplying by x would add an answer). Other letters
 * (solving ax + b = c for x) are given several sets of made-up values.
 *
 * Naming a move ("subtract 3 from both sides"), spotting a mistake and giving
 * hints work on equations and inequalities whose sides are each a number times
 * the variable plus a number (once worked out): the linear ones of Algebra 1.
 * Each side is evaluated at a few points to find that number times x plus a
 * number; the way it was typed (parentheses, fractions, like terms) is read
 * from the step just as it was written.
 */
import { formatNumber } from "./format";
import { compileNumber, readMathAsTyped, unknownsOf, type ParameterValues } from "./functions";
import { solveNumberLine, type Condition, type Interval, type NumberLineParse } from "./numberLine";
import { speakLatex } from "./speech";

type Json = unknown;

// ------------------------------------------------------------------ phrases

/**
 * Feedback written as words and bits of math. The math is typeset on screen
 * and said with the app's math speech, so "3/2" is read "3 halves", not "3 slash 2".
 */
export type Phrase = readonly (string | { readonly math: string })[];

/** A phrase as plain words, for the announcer and read-aloud. */
export function phraseText(phrase: Phrase): string {
  return phrase
    .map((part) => (typeof part === "string" ? part : speakLatex(part.math) || part.math))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

const m = (latex: string) => ({ math: latex });

// ------------------------------------------------------------------ relations

export type Relation = "=" | "<" | "<=" | ">" | ">=" | "!=";

const RELATION_HEADS: Readonly<Record<string, Relation>> = {
  Equal: "=",
  Less: "<",
  LessEqual: "<=",
  Greater: ">",
  GreaterEqual: ">=",
  NotEqual: "!=",
};

const RELATION_LATEX: Readonly<Record<Relation, string>> = {
  "=": "=",
  "<": "<",
  "<=": "\\le ",
  ">": ">",
  ">=": "\\ge ",
  "!=": "\\ne ",
};

/** The relation that says the same with its sides swapped, or after multiplying by a negative number. */
const FLIPPED: Readonly<Record<Relation, Relation>> = {
  "=": "=",
  "<": ">",
  "<=": ">=",
  ">": "<",
  ">=": "<=",
  "!=": "!=",
};

const isInequality = (r: Relation) => r !== "=" && r !== "!=";

// ------------------------------------------------------------------ reading a step

/** One comparison of two sides, like 2x + 3 = 7 or −2x < 6. */
interface Simple {
  readonly kind: "simple";
  readonly relation: Relation;
  readonly left: Json;
  readonly right: Json;
}

/** Comparisons joined by "and" or "or", or a chain like −2 < x ≤ 5. */
interface Compound {
  readonly kind: "compound";
}

interface Step {
  readonly json: Json;
  readonly statement: Simple | Compound;
  /** Its letters, sorted. */
  readonly letters: readonly string[];
}

type StepRead = { readonly ok: true; readonly step: Step } | { readonly ok: false; readonly message: Phrase };

const STEP_EXAMPLE = "like 2x = 4";

function headOf(node: Json): string | null {
  return Array.isArray(node) && typeof node[0] === "string" ? node[0] : null;
}

function argsOf(node: Json): Json[] {
  return Array.isArray(node) ? node.slice(1) : [];
}

/** Parentheses around a whole side (or step) don't change it. */
function unwrapped(node: Json): Json {
  let n = node;
  while (headOf(n) === "Delimiter" && argsOf(n).length === 1) n = argsOf(n)[0];
  return n;
}

function isRelation(node: Json): boolean {
  const head = headOf(node);
  if (head === "And" || head === "Or") return argsOf(node).every(isRelation);
  return head !== null && head in RELATION_HEADS && argsOf(node).length >= 2;
}

const readCache = new Map<string, StepRead>();

export function readStep(latex: string): StepRead {
  const key = latex.trim();
  const hit = readCache.get(key);
  if (hit) return hit;
  const read = readStepUncached(key);
  if (readCache.size > 500) readCache.clear();
  readCache.set(key, read);
  return read;
}

function readStepUncached(latex: string): StepRead {
  if (!latex) return { ok: false, message: [`Write a step first, ${STEP_EXAMPLE}.`] };
  const raw = readMathAsTyped(latex);
  if (raw === null)
    return { ok: false, message: ["MathCanvas couldn't read this as math. Check it for a missing number or bracket."] };
  const json = unwrapped(raw);
  if (!isRelation(json)) {
    return {
      ok: false,
      message: [`A step needs an equals sign (or <, >, ≤ or ≥), ${STEP_EXAMPLE}.`],
    };
  }
  let letters: string[];
  try {
    letters = [...unknownsOf(json)].sort();
  } catch {
    return { ok: false, message: ["MathCanvas couldn't read this as math."] };
  }
  const head = headOf(json)!;
  const args = argsOf(json);
  const statement: Simple | Compound =
    head in RELATION_HEADS && args.length === 2
      ? { kind: "simple", relation: RELATION_HEADS[head]!, left: unwrapped(args[0]), right: unwrapped(args[1]) }
      : { kind: "compound" };
  return { ok: true, step: { json, statement, letters } };
}

/**
 * The letters an equation can be solved for, the likeliest first: x, then y,
 * then the rest in order. Empty if it isn't an equation or inequality, or has no letters.
 */
export function solvingVariables(latex: string): string[] {
  const read = readStep(latex);
  if (!read.ok) return [];
  const rank = (name: string) => (name === "x" ? 0 : name === "y" ? 1 : 2);
  return [...read.step.letters].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Why an equation can't be solved step by step, or null if it can. */
export function cannotSolve(latex: string): string | null {
  if (!latex.trim()) return "Type an equation first, like 2x + 3 = 7.";
  const read = readStep(latex);
  if (!read.ok) return "Solving step by step needs an equation or inequality, like 2x + 3 = 7 or 2x + 3 < 7.";
  if (!read.step.letters.length) return "There's no letter to solve for. Use one, like x in 2x + 3 = 7.";
  return null;
}

// ------------------------------------------------------------------ numbers

/** A number as a fraction p/q (q > 0) with a small denominator, if it is one. */
export function asFraction(v: number): [number, number] | null {
  if (!Number.isFinite(v)) return null;
  if (Number.isInteger(v)) return [v, 1];
  let [h0, h1, k0, k1] = [1, 0, 0, 1];
  let x = v;
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(x);
    const h2 = a * h0 + h1;
    const k2 = a * k0 + k1;
    if (k2 > 10000) break;
    [h1, h0, k1, k0] = [h0, h2, k0, k2];
    if (Math.abs(v - h0 / k0) <= 1e-9 * Math.max(1, Math.abs(v))) return [h0, k0];
    const rest = x - a;
    if (rest === 0) break;
    x = 1 / rest;
  }
  return null;
}

/** A number found by evaluating, tidied to the fraction it almost certainly is. */
function tidy(v: number): number {
  const f = asFraction(v);
  const r = f ? f[0] / f[1] : v;
  return r === 0 ? 0 : r;
}

/** A number as LaTeX: 3, −3, \frac{7}{3}, −\frac{7}{3}, or a decimal. */
export function numberLatex(v: number): string {
  const f = asFraction(v);
  if (!f) return formatNumber(v);
  const [p, q] = f;
  if (q === 1) return String(p);
  return `${p < 0 ? "-" : ""}\\frac{${Math.abs(p)}}{${q}}`;
}

/** A number as plain text for the board: 3, −3, 7/3. */
function numberText(v: number): string {
  const f = asFraction(v);
  const text = !f ? formatNumber(v) : f[1] === 1 ? String(f[0]) : `${f[0]}/${f[1]}`;
  return text.replace(/^-/, "−");
}

function near(a: number, b: number, tolerance = 1e-7): boolean {
  if (a === b) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
}

// ------------------------------------------------------------------ evaluating

type Evaluate = (values: Record<string, number>) => number;

const compiledSides = new Map<string, Evaluate | null>();

function compiledSide(side: Json): Evaluate | null {
  const key = JSON.stringify(side);
  if (compiledSides.has(key)) return compiledSides.get(key)!;
  let f: Evaluate | null = null;
  try {
    f = compileNumber(side) ?? null;
  } catch {
    f = null;
  }
  if (compiledSides.size > 2000) compiledSides.clear();
  compiledSides.set(key, f);
  return f;
}

/** Made-up values for letters other than the one being solved for: odd ones, so nothing cancels by chance. */
const PARAMETER_SAMPLES = [
  [1.37, -2.11, 0.73, 3.19, -1.61, 2.47, -0.59, 4.03],
  [-0.83, 2.93, -1.47, 0.61, 3.71, -2.29, 1.13, -3.37],
];

function parameterSets(letters: readonly string[], variable: string): ParameterValues[] {
  const others = letters.filter((name) => name !== variable);
  if (!others.length) return [{}];
  return PARAMETER_SAMPLES.map((sample) =>
    Object.fromEntries(others.map((name, i) => [name, sample[i % sample.length]!])),
  );
}

type Parsed = Extract<NumberLineParse, { ok: true }>;

/**
 * The step as the number line's solver wants it: each comparison as its left
 * side minus its right side. A difference that's 0 but for rounding (2(x + 1)
 * and 2x + 2 can differ in the last digit) counts as 0, so an equation true for
 * every number is found to be.
 */
function conditionOf(node: Json, counter: { n: number }): Condition | null {
  const head = headOf(node);
  if (head === "And" || head === "Or") {
    const parts: Condition[] = [];
    for (const arg of argsOf(node)) {
      const part = conditionOf(arg, counter);
      if (!part) return null;
      parts.push(part);
    }
    return { kind: head === "And" ? "and" : "or", parts };
  }
  const relation = head ? RELATION_HEADS[head] : undefined;
  if (!relation) return null;
  const args = argsOf(node);
  const parts: Condition[] = [];
  for (let i = 0; i + 1 < args.length; i++) {
    const left = compiledSide(args[i]);
    const right = compiledSide(args[i + 1]);
    if (!left || !right) return null;
    const level = (values: Record<string, number>) => {
      const a = left(values);
      const b = right(values);
      const d = a - b;
      return Math.abs(d) <= 1e-10 * (1 + Math.abs(a) + Math.abs(b)) ? 0 : d;
    };
    parts.push({ kind: "compare", index: counter.n++, relation, level });
  }
  return parts.length === 1 ? parts[0]! : { kind: "and", parts };
}

const SEARCHED = { min: -10, max: 10 };

/** The step's answers, for each set of made-up values of its other letters. Null if it can't be worked out. */
export function answersOf(step: Step, variable: string, sets: readonly ParameterValues[]): Interval[][] | null {
  const condition = conditionOf(step.json, { n: 0 });
  if (!condition) return null;
  const parsed: Parsed = {
    ok: true,
    variable,
    parameters: step.letters.filter((n) => n !== variable),
    condition,
    inequality: true,
  };
  try {
    return sets.map((values) => solveNumberLine(parsed, values, SEARCHED));
  } catch {
    return null;
  }
}

function sameIntervals(a: readonly Interval[], b: readonly Interval[]): boolean {
  return (
    a.length === b.length &&
    a.every((i, n) => {
      const j = b[n]!;
      return (
        near(i.from, j.from) && near(i.to, j.to) && i.fromIncluded === j.fromIncluded && i.toIncluded === j.toIncluded
      );
    })
  );
}

/** Single numbers only: each in `a` is also in `b`. */
function pointsWithin(a: readonly Interval[], b: readonly Interval[]): boolean {
  return a.every((i) => i.from === i.to && b.some((j) => j.from === j.to && near(i.from, j.from)));
}

// ------------------------------------------------------------------ linear sides

/** A side worked out as a·x + b. */
interface Linear {
  readonly a: number;
  readonly b: number;
}

const PROBES = [0, 1, -2, 3.5, 0.37, -7.1];

/** A side as a number times the variable plus a number, if it is one (and has no other letters). */
function linearOf(side: Json, variable: string): Linear | null {
  let letters: string[];
  try {
    letters = unknownsOf(side);
  } catch {
    return null;
  }
  if (letters.some((n) => n !== variable)) return null;
  const f = compiledSide(side);
  if (!f) return null;
  const at = (t: number) => f({ [variable]: t });
  const b = at(0);
  const a = at(1) - b;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  for (const t of PROBES) {
    const y = at(t);
    if (!Number.isFinite(y) || !near(y, a * t + b, 1e-9)) return null;
  }
  return { a: tidy(a), b: tidy(b) };
}

const sameLinear = (p: Linear, q: Linear) => near(p.a, q.a, 1e-9) && near(p.b, q.b, 1e-9);
const minus = (p: Linear, q: Linear): Linear => ({ a: tidy(p.a - q.a), b: tidy(p.b - q.b) });
const times = (p: Linear, k: number): Linear => ({ a: tidy(p.a * k), b: tidy(p.b * k) });
const isZero = (p: Linear) => p.a === 0 && p.b === 0;

/** a·x as LaTeX: x, −x, 2x, \frac{2}{3}x. */
function termLatex(a: number, variable: string): string {
  if (a === 1) return variable;
  if (a === -1) return `-${variable}`;
  return `${numberLatex(a)}${variable}`;
}

/** a·x + b as LaTeX, the way it would be written: 2x+6, -x-3, x, 0. */
export function linearLatex(p: Linear, variable: string): string {
  let out = p.a !== 0 ? termLatex(p.a, variable) : "";
  if (p.b !== 0) {
    if (!out) out = numberLatex(p.b);
    else out += p.b < 0 ? `-${numberLatex(-p.b)}` : `+${numberLatex(p.b)}`;
  }
  return out || "0";
}

/** a·x + b as plain text for the board: 2x + 6, −x − 3. */
function linearText(p: Linear, variable: string): string {
  const term = (a: number) => (a === 1 ? variable : a === -1 ? `−${variable}` : `${numberText(a)}${variable}`);
  let out = p.a !== 0 ? term(p.a) : "";
  if (p.b !== 0) {
    if (!out) out = numberText(p.b);
    else out += p.b < 0 ? ` − ${numberText(-p.b)}` : ` + ${numberText(p.b)}`;
  }
  return out || "0";
}

// ------------------------------------------------------------------ the way a side is written

function uses(node: Json, variable: string): boolean {
  if (node === variable) return true;
  return Array.isArray(node) && node.slice(1).some((n) => uses(n, variable));
}

interface Term {
  readonly sign: 1 | -1;
  readonly node: Json;
}

/** A side's terms as written: 3x + 2x − 4 is 3x, 2x and −4. Parentheses stay one term. */
function termsOf(node: Json, sign: 1 | -1 = 1, out: Term[] = []): Term[] {
  const head = headOf(node);
  const args = argsOf(node);
  if (head === "Add") for (const arg of args) termsOf(arg, sign, out);
  else if (head === "Subtract" && args.length >= 2) {
    termsOf(args[0], sign, out);
    for (const arg of args.slice(1)) termsOf(arg, sign === 1 ? -1 : 1, out);
  } else if (head === "Negate" && args.length === 1 && headOf(args[0]) !== "Delimiter")
    termsOf(args[0], sign === 1 ? -1 : 1, out);
  else out.push({ sign, node });
  return out;
}

/** Parentheses holding a sum with the variable in it, inside a side: 2(x + 3), −(x − 1), 4 + (x + 2). */
function hasParentheses(side: Json, variable: string): boolean {
  const walk = (node: Json): boolean => {
    if (!Array.isArray(node)) return false;
    if (headOf(node) === "Delimiter") {
      const inner = unwrapped(node);
      const h = headOf(inner);
      if ((h === "Add" || h === "Subtract") && uses(inner, variable)) return true;
    }
    return node.slice(1).some(walk);
  };
  return walk(side);
}

/** The whole-number denominators of a side's fractions: 3 in x/3, 2 in (x + 1)/2 and ½x. */
function denominatorsOf(side: Json): number[] {
  const out: number[] = [];
  const walk = (node: Json) => {
    if (!Array.isArray(node)) return;
    const head = headOf(node);
    const args = argsOf(node);
    if ((head === "Divide" || head === "Rational") && args.length === 2) {
      const den = compiledSide(args[1])?.({});
      if (den !== undefined && Number.isInteger(den) && Math.abs(den) > 1) out.push(Math.abs(den));
    }
    args.forEach(walk);
  };
  walk(side);
  return out;
}

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

/** Like terms that can be put together: two terms with the variable, or two numbers. */
function hasLikeTerms(side: Json, variable: string): boolean {
  const terms = termsOf(side);
  const withVariable = terms.filter((t) => uses(t.node, variable)).length;
  return withVariable > 1 || terms.length - withVariable > 1;
}

// ------------------------------------------------------------------ solved

/** A side that's simply a number: 4, −4, 7/3, √5, 2√3, a decimal. Other letters count (solving for one letter). */
function isWorkedOut(node: Json, variable: string): boolean {
  const n = unwrapped(node);
  if (typeof n === "number") return Number.isFinite(n);
  if (n !== null && typeof n === "object" && !Array.isArray(n) && "num" in n) return true;
  if (typeof n === "string") return n !== variable;
  const head = headOf(n);
  const args = argsOf(n);
  if (head === "Negate") return headOf(unwrapped(args[0])) !== "Negate" && isWorkedOut(args[0], variable);
  if (head === "Divide" || head === "Rational") {
    const [p, q] = args.map((a) => compiledSide(a)?.({}));
    if (p === undefined || q === undefined || !Number.isInteger(p) || !Number.isInteger(q))
      return lettersOtherThan(n, variable);
    return q > 1 && gcd(p, q) === 1;
  }
  if (head === "Sqrt") {
    const v = compiledSide(args[0])?.({});
    return v !== undefined && Number.isInteger(v) && v > 1 && !Number.isInteger(Math.sqrt(v));
  }
  if ((head === "InvisibleOperator" || head === "Multiply") && args.length === 2 && typeof args[0] === "number") {
    return headOf(args[1]) === "Sqrt" && isWorkedOut(args[1], variable);
  }
  // Solving for one letter of several, the answer is in the others: worked out enough.
  return lettersOtherThan(n, variable);
}

function lettersOtherThan(node: Json, variable: string): boolean {
  try {
    const letters = unknownsOf(node);
    return letters.length > 0 && !letters.includes(variable);
  } catch {
    return false;
  }
}

/** The variable alone on one side of a comparison: the other side, and whether the variable is on the left. */
function isolated(simple: Simple, variable: string): { value: Json; onLeft: boolean } | null {
  if (simple.left === variable && !uses(simple.right, variable)) return { value: simple.right, onLeft: true };
  if (simple.right === variable && !uses(simple.left, variable)) return { value: simple.left, onLeft: false };
  return null;
}

/** Each comparison in a step joined by "and" or "or", or a chain. */
function comparisonsIn(node: Json): Simple[] {
  const head = headOf(node);
  if (head === "And" || head === "Or") return argsOf(node).flatMap(comparisonsIn);
  const relation = head ? RELATION_HEADS[head] : undefined;
  if (!relation) return [];
  const args = argsOf(node);
  const out: Simple[] = [];
  for (let i = 0; i + 1 < args.length; i++) {
    out.push({ kind: "simple", relation, left: unwrapped(args[i]), right: unwrapped(args[i + 1]) });
  }
  return out;
}

export type SolvedState =
  /** The variable is alone and what it equals is worked out: the answer. */
  | { readonly kind: "answer"; readonly latex: string }
  /** The variable is alone, but the other side can still be worked out (x = 4 − 2). */
  | { readonly kind: "notWorkedOut"; readonly next: string | null }
  /** No variable left, and it's false (3 = 5): no number is an answer. */
  | { readonly kind: "none" }
  /** No variable left, and it's true (0 = 0): every number is an answer. */
  | { readonly kind: "all" };

/** Whether a step is the end of solving: the variable alone, or gone. Null if it isn't. */
export function solvedState(latex: string, variable: string): SolvedState | null {
  const read = readStep(latex);
  if (!read.ok) return null;
  const { step } = read;
  if (!step.letters.includes(variable)) {
    const answers = answersOf(step, variable, parameterSets(step.letters, variable));
    const first = answers?.[0];
    if (!first) return null;
    if (!first.length) return { kind: "none" };
    if (first.length === 1 && first[0]!.from === -Infinity && first[0]!.to === Infinity) return { kind: "all" };
    return null;
  }
  const comparisons = comparisonsIn(step.json);
  if (!comparisons.length) return null;
  // A chain like −2 < x ≤ 5 has the variable alone in each comparison.
  const alone = comparisons.map((c) => isolated(c, variable));
  if (alone.some((a) => !a)) return null;
  if (alone.every((a) => isWorkedOut(a!.value, variable))) return { kind: "answer", latex: latex.trim() };
  // x = 4 − 2: what it would be, worked out.
  if (step.statement.kind === "simple") {
    const value = compiledSide(alone[0]!.value)?.({});
    if (value !== undefined && Number.isFinite(value) && asFraction(value)) {
      const relation = step.statement.relation;
      const shown = alone[0]!.onLeft ? relation : FLIPPED[relation];
      return { kind: "notWorkedOut", next: `${variable}${RELATION_LATEX[shown]}${numberLatex(tidy(value))}` };
    }
  }
  return { kind: "notWorkedOut", next: null };
}

/** What a solved step means, in words, and how to check it in the first equation. */
export function solvedMessage(state: SolvedState, variable: string, original: string): Phrase {
  switch (state.kind) {
    case "none":
      return ["That's never true, so no number works: the equation has no solution."];
    case "all":
      return ["That's always true, so every number works: every number is a solution."];
    case "notWorkedOut":
      return [m(variable), " is by itself. Now work out the other side."];
    case "answer": {
      const out: (string | { math: string })[] = ["Solved: ", m(state.latex), "."];
      const check = checkInOriginal(state.latex, variable, original);
      if (check) out.push(" ", ...check);
      return out;
    }
  }
}

/** "Check: with x = 2, the left side 2x + 3 is 7 and the right side is 7." For one number in an equation. */
function checkInOriginal(answer: string, variable: string, original: string): Phrase | null {
  const read = readStep(answer);
  const first = readStep(original);
  if (!read.ok || !first.ok) return null;
  const { statement } = read.step;
  const start = first.step.statement;
  if (statement.kind !== "simple" || statement.relation !== "=" || start.kind !== "simple" || start.relation !== "=")
    return null;
  if (first.step.letters.some((n) => n !== variable)) return null;
  const alone = isolated(statement, variable);
  const value = alone && compiledSide(alone.value)?.({});
  const left = compiledSide(start.left);
  const right = compiledSide(start.right);
  if (value === undefined || value === null || !Number.isFinite(value) || !left || !right) return null;
  const l = left({ [variable]: value });
  const r = right({ [variable]: value });
  if (!Number.isFinite(l) || !Number.isFinite(r)) return null;
  const same = near(l, r, 1e-9);
  return [
    "Check it in the first equation: with ",
    m(`${variable}=${numberLatex(tidy(value))}`),
    ", the left side is ",
    m(numberLatex(tidy(l))),
    " and the right side is ",
    m(numberLatex(tidy(r))),
    same ? ", so they match." : ". They don't match, so check the steps again.",
  ];
}

// ------------------------------------------------------------------ moves

/** What a right step did to the one before. */
export type Move =
  /** Added the same to both sides (a negative amount: subtracted). */
  | { readonly kind: "add"; readonly amount: Linear; readonly variable: string }
  /** Multiplied both sides by the same number (a fraction: divided), flipping an inequality's sign if it's negative. */
  | { readonly kind: "multiply"; readonly factor: number; readonly flip: boolean }
  /** Swapped the two sides. */
  | { readonly kind: "swap" }
  /** Wrote a side another way, keeping its value. */
  | {
      readonly kind: "rewrite";
      readonly how: "parentheses" | "likeTerms" | "fractions" | "simplify";
      readonly side: Side;
    };

type Side = "left" | "right" | "both";

const sideWords = (side: Side) => (side === "both" ? "both sides" : `the ${side} side`);

/** What multiplying by a factor is said as: dividing by 2 rather than multiplying by ½. */
function factorWords(factor: number): { verb: "multiply" | "divide"; by: number } {
  const reciprocal = 1 / factor;
  if (!Number.isInteger(factor) && Number.isInteger(tidy(reciprocal))) return { verb: "divide", by: tidy(reciprocal) };
  return { verb: "multiply", by: factor };
}

const VERB_PAST: Record<string, string> = {
  add: "added",
  subtract: "subtracted",
  multiply: "multiplied",
  divide: "divided",
};

/** A move as words: "subtract 3 from both sides" (or "You subtracted 3 from both sides" in the past). */
export function movePhrase(move: Move, tense: "do" | "did"): Phrase {
  const verb = (v: string) => (tense === "did" ? `You ${VERB_PAST[v] ?? v}` : capitalized(v));
  switch (move.kind) {
    case "add": {
      const { amount, variable } = move;
      const negative = amount.a < 0 || (amount.a === 0 && amount.b < 0);
      const shown = negative ? times(amount, -1) : amount;
      return negative
        ? [verb("subtract"), " ", m(linearLatex(shown, variable)), " from both sides."]
        : [verb("add"), " ", m(linearLatex(shown, variable)), " to both sides."];
    }
    case "multiply": {
      const { verb: v, by } = factorWords(move.factor);
      const flip =
        move.flip && tense === "did"
          ? ", and flipped the inequality sign"
          : move.flip
            ? ", and flip the inequality sign"
            : "";
      return [verb(v), " both sides by ", m(numberLatex(by)), `${flip}.`];
    }
    case "swap":
      return [tense === "did" ? "You swapped the two sides." : "Swap the two sides."];
    case "rewrite": {
      const where = sideWords(move.side);
      const did: Record<typeof move.how, string> = {
        parentheses: `You multiplied out the parentheses on ${where}.`,
        likeTerms: `You combined like terms on ${where}.`,
        fractions: `You worked out the fractions on ${where}.`,
        simplify: `You simplified ${where}.`,
      };
      const todo: Record<typeof move.how, string> = {
        parentheses: `Multiply out the parentheses on ${where}.`,
        likeTerms: `Combine like terms on ${where}.`,
        fractions: `Work out the fractions on ${where}.`,
        simplify: `Simplify ${where}.`,
      };
      return [tense === "did" ? did[move.how] : todo[move.how]];
    }
  }
}

/** A move as a short note written beside the step on the board. */
function moveNote(move: Move): string {
  switch (move.kind) {
    case "add": {
      const { amount, variable } = move;
      const negative = amount.a < 0 || (amount.a === 0 && amount.b < 0);
      const shown = linearText(negative ? times(amount, -1) : amount, variable);
      return negative ? `subtract ${shown} from both sides` : `add ${shown} to both sides`;
    }
    case "multiply": {
      const { verb, by } = factorWords(move.factor);
      return `${verb} both sides by ${numberText(by)}${move.flip ? ", flip the sign" : ""}`;
    }
    case "swap":
      return "swap the sides";
    case "rewrite":
      return {
        parentheses: "multiply out the parentheses",
        likeTerms: "combine like terms",
        fractions: "work out the fractions",
        simplify: "simplify",
      }[move.how];
  }
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** How a side was rewritten, from the way it was written before and after. */
function rewriteOf(before: Json, after: Json, variable: string): Extract<Move, { kind: "rewrite" }>["how"] {
  if (hasParentheses(before, variable) && !hasParentheses(after, variable)) return "parentheses";
  if (termsOf(after).length < termsOf(before).length) return "likeTerms";
  if (denominatorsOf(after).length < denominatorsOf(before).length) return "fractions";
  return "simplify";
}

const sameJson = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

/** The move from one linear comparison to another with the same answers, if it's one move. */
function moveBetween(before: Simple, after: Simple, variable: string): Move | null {
  const L1 = linearOf(before.left, variable);
  const R1 = linearOf(before.right, variable);
  const L2 = linearOf(after.left, variable);
  const R2 = linearOf(after.right, variable);
  if (!L1 || !R1 || !L2 || !R2) return rewriteOnly(before, after, variable);
  const dL = minus(L2, L1);
  const dR = minus(R2, R1);
  const sameRelation = after.relation === before.relation;
  if (isZero(dL) && isZero(dR) && sameRelation) return rewriteOnly(before, after, variable);
  if (sameLinear(dL, dR) && sameRelation) return { kind: "add", amount: dL, variable };
  // Both sides times the same number.
  const factor =
    L1.a !== 0 ? L2.a / L1.a : L1.b !== 0 ? L2.b / L1.b : R1.a !== 0 ? R2.a / R1.a : R1.b !== 0 ? R2.b / R1.b : NaN;
  if (Number.isFinite(factor) && factor !== 0 && factor !== 1) {
    const k = tidy(factor);
    if (sameLinear(L2, times(L1, k)) && sameLinear(R2, times(R1, k))) {
      const flip = after.relation !== before.relation;
      if (after.relation === (k < 0 ? FLIPPED[before.relation] : before.relation))
        return { kind: "multiply", factor: k, flip };
    }
  }
  if (sameLinear(L2, R1) && sameLinear(R2, L1) && after.relation === FLIPPED[before.relation]) return { kind: "swap" };
  return null;
}

/** Sides with the same values written another way (or swapped), without needing them to be linear. */
function rewriteOnly(before: Simple, after: Simple, variable: string): Move | null {
  const sets = parameterSets(
    [
      ...new Set([
        ...lettersOf(before.left),
        ...lettersOf(before.right),
        ...lettersOf(after.left),
        ...lettersOf(after.right),
      ]),
    ],
    variable,
  );
  const leftSame = sameValue(before.left, after.left, variable, sets);
  const rightSame = sameValue(before.right, after.right, variable, sets);
  if (leftSame && rightSame && after.relation === before.relation) {
    const leftChanged = !sameJson(before.left, after.left);
    const rightChanged = !sameJson(before.right, after.right);
    if (!leftChanged && !rightChanged) return null;
    const side: Side = leftChanged && rightChanged ? "both" : leftChanged ? "left" : "right";
    const how =
      side === "right" ? rewriteOf(before.right, after.right, variable) : rewriteOf(before.left, after.left, variable);
    return { kind: "rewrite", how, side };
  }
  if (
    after.relation === FLIPPED[before.relation] &&
    sameValue(before.left, after.right, variable, sets) &&
    sameValue(before.right, after.left, variable, sets)
  )
    return { kind: "swap" };
  return null;
}

function lettersOf(node: Json): string[] {
  try {
    return unknownsOf(node);
  } catch {
    return [];
  }
}

/** Whether two sides have the same value wherever they're worked out (checked at a few points). */
function sameValue(a: Json, b: Json, variable: string, sets: readonly ParameterValues[]): boolean {
  const f = compiledSide(a);
  const g = compiledSide(b);
  if (!f || !g) return false;
  let compared = 0;
  for (const values of sets) {
    for (const t of PROBES) {
      const args = { ...values, [variable]: t };
      const p = f(args);
      const q = g(args);
      if (Number.isNaN(p) !== Number.isNaN(q)) return false;
      if (Number.isNaN(p)) continue;
      if (!near(p, q, 1e-9)) return false;
      compared++;
    }
  }
  return compared > 0;
}

// ------------------------------------------------------------------ checking a step

export type StepCheck =
  /** It can't be read as a step: no equals sign, or not math. */
  | { readonly kind: "unreadable"; readonly message: Phrase }
  /** It's the step before, unchanged. */
  | { readonly kind: "unchanged"; readonly message: Phrase }
  /** It keeps the same answers: a right step. `move` is what it did, if that's one thing. */
  | { readonly kind: "same"; readonly move: Move | null; readonly message: Phrase }
  /** It changes the answers. */
  | { readonly kind: "different"; readonly message: Phrase }
  /** MathCanvas can't work out its answers to compare. */
  | { readonly kind: "unchecked"; readonly message: Phrase };

const checkCache = new Map<string, StepCheck>();

/**
 * Checks a step against the one before it, solving for `variable`: whether it
 * keeps the same answers, what it did, or what went wrong.
 */
export function checkStep(previous: string, next: string, variable: string): StepCheck {
  const key = `${variable}\u0000${previous.trim()}\u0000${next.trim()}`;
  const hit = checkCache.get(key);
  if (hit) return hit;
  const check = checkStepUncached(previous, next, variable);
  if (checkCache.size > 500) checkCache.clear();
  checkCache.set(key, check);
  return check;
}

function checkStepUncached(previous: string, next: string, variable: string): StepCheck {
  const after = readStep(next);
  if (!after.ok) return { kind: "unreadable", message: after.message };
  const before = readStep(previous);
  if (!before.ok)
    return { kind: "unchecked", message: ["The step before this one can't be read, so this one can't be checked."] };
  if (sameJson(before.step.json, after.step.json))
    return { kind: "unchanged", message: ["That's the same as the step before. Change something, then check it."] };
  const strange = after.step.letters.filter((n) => !before.step.letters.includes(n));
  if (strange.length) {
    const named = strange.map((n) => m(n));
    return {
      kind: "unreadable",
      message: [
        "This step uses ",
        ...joinPhrases(named),
        `, which ${strange.length > 1 ? "aren't" : "isn't"} in the step before. `,
        ...(before.step.letters.includes(variable) ? ["Did you mean ", m(variable), "?"] : []),
      ],
    };
  }
  const letters = [...new Set([...before.step.letters, ...after.step.letters])];
  const sets = parameterSets(letters, variable);
  const a = answersOf(before.step, variable, sets);
  const b = answersOf(after.step, variable, sets);
  if (!a || !b)
    return {
      kind: "unchecked",
      message: [
        "MathCanvas can't check this step: it can only check equations and inequalities it can work out with numbers.",
      ],
    };
  const same = a.every((answers, i) => sameIntervals(answers, b[i]!));
  if (same) {
    const move =
      before.step.statement.kind === "simple" && after.step.statement.kind === "simple"
        ? moveBetween(before.step.statement, after.step.statement, variable)
        : null;
    const message: Phrase = move
      ? ["Yes, that keeps the same answer. ", ...movePhrase(move, "did")]
      : ["Yes, that keeps the same answer."];
    return { kind: "same", move, message };
  }
  return { kind: "different", message: mistakeMessage(before.step, after.step, variable, a, b, previous) };
}

function joinPhrases(parts: readonly { math: string }[]): (string | { math: string })[] {
  const out: (string | { math: string })[] = [];
  parts.forEach((p, i) => {
    if (i > 0) out.push(i === parts.length - 1 ? " and " : ", ");
    out.push(p);
  });
  return out;
}

const NOT_QUITE = "Not quite: that changes the answer. ";
const AGAIN = " Try again, or ask for a hint.";

/** What went wrong in a step that changed the answers, as best it can be told. */
function mistakeMessage(
  before: Step,
  after: Step,
  variable: string,
  a: readonly Interval[][],
  b: readonly Interval[][],
  previous: string,
): Phrase {
  if (before.statement.kind === "simple" && after.statement.kind === "simple") {
    const found = linearMistake(before.statement, after.statement, variable);
    if (found) return [NOT_QUITE, ...found, AGAIN];
  }
  // Answers lost or added, with single numbers (x² = 9 to x = 3): said without giving them away.
  const lost = a.some((answers, i) => pointsWithin(b[i]!, answers) && answers.length > b[i]!.length);
  const added = a.some((answers, i) => pointsWithin(answers, b[i]!) && b[i]!.length > answers.length);
  if (lost)
    return [
      "Not quite: that loses an answer. There's a number that makes ",
      m(previous.trim()),
      " true but not this step.",
      AGAIN,
    ];
  if (added)
    return [
      "Not quite: that adds an answer. There's a number that makes this step true but not ",
      m(previous.trim()),
      ".",
      AGAIN,
    ];
  return [NOT_QUITE, "It doesn't have the same answer as ", m(previous.trim()), ".", AGAIN];
}

/** "subtracted 3", "added 2x", "multiplied by 2", for saying what was done to one side. */
function didToSide(change: SideChange, variable: string): Phrase {
  if (change.kind === "add") {
    const negative = change.amount.a < 0 || (change.amount.a === 0 && change.amount.b < 0);
    const shown = negative ? times(change.amount, -1) : change.amount;
    return [negative ? "subtracted " : "added ", m(linearLatex(shown, variable))];
  }
  const { verb, by } = factorWords(change.factor);
  return [`${VERB_PAST[verb]} by `, m(numberLatex(by))];
}

type SideChange = { kind: "add"; amount: Linear } | { kind: "multiply"; factor: number };

/** A factor a student would multiply or divide by: a whole number, or one over one. */
const plainFactor = (k: number) => Number.isInteger(k) || Number.isInteger(tidy(1 / k));

/**
 * A plain change to one side: the same amount added, or the whole side times a
 * number. A side that's only a number could be either (7 to 10 is adding 3 or
 * multiplying by 10/7): it's read the way `prefer` says, what the other side had done to it.
 */
function changeOf(before: Linear, after: Linear, prefer?: SideChange["kind"]): SideChange | null {
  const d = minus(after, before);
  if (isZero(d)) return null;
  const k = tidy(before.a !== 0 ? after.a / before.a : before.b !== 0 ? after.b / before.b : NaN);
  const scaled = Number.isFinite(k) && k !== 0 && k !== 1 && sameLinear(after, times(before, k));
  if (before.a === 0 && after.a === 0) {
    // Just a number.
    return scaled && prefer === "multiply" && plainFactor(k)
      ? { kind: "multiply", factor: k }
      : { kind: "add", amount: d };
  }
  // 2x to x is "divided by 2" rather than "subtracted x"; 2x + 4 to x + 2 is dividing too.
  if (scaled) return { kind: "multiply", factor: k };
  // Adding a number or an x term is one thing; adding 2x − 3 at once isn't something a student does to one side.
  if (d.a === 0 || d.b === 0) return { kind: "add", amount: d };
  return null;
}

/** A mistake in a step between linear comparisons, said plainly. Null if it isn't one of the usual ones. */
function linearMistake(before: Simple, after: Simple, variable: string): Phrase | null {
  const L1 = linearOf(before.left, variable);
  const R1 = linearOf(before.right, variable);
  const L2 = linearOf(after.left, variable);
  const R2 = linearOf(after.right, variable);
  if (!L1 || !R1 || !L2 || !R2) return null;

  // An inequality's sign: right sides, wrong way round.
  if (isInequality(before.relation) && after.relation !== before.relation) {
    const k = L1.a !== 0 ? L2.a / L1.a : L1.b !== 0 ? L2.b / L1.b : NaN;
    if (Number.isFinite(k) && sameLinear(L2, times(L1, tidy(k))) && sameLinear(R2, times(R1, tidy(k)))) {
      if (k > 0 && after.relation === FLIPPED[before.relation])
        return [
          "The inequality sign only flips when you multiply or divide both sides by a negative number. Here it stays ",
          m(RELATION_LATEX[before.relation]),
          ".",
        ];
    }
  }
  if (isInequality(before.relation) && after.relation === before.relation) {
    if (sameLinear(L2, R1) && sameLinear(R2, L1))
      return [
        "When you swap the two sides, turn the inequality sign around too: ",
        m(`3${RELATION_LATEX[before.relation]}${variable}`),
        " means ",
        m(`${variable}${RELATION_LATEX[FLIPPED[before.relation]]}3`),
        ".",
      ];
    const k = L1.a !== 0 ? L2.a / L1.a : L1.b !== 0 ? L2.b / L1.b : NaN;
    if (Number.isFinite(k) && k < 0 && sameLinear(L2, times(L1, tidy(k))) && sameLinear(R2, times(R1, tidy(k))))
      return [
        "When you multiply or divide both sides by a negative number, flip the inequality sign: ",
        m(RELATION_LATEX[before.relation]),
        " becomes ",
        m(RELATION_LATEX[FLIPPED[before.relation]]),
        ".",
      ];
  }
  if (
    after.relation !== before.relation &&
    !(isInequality(before.relation) && after.relation === FLIPPED[before.relation])
  )
    return [
      "The sign changed from ",
      m(RELATION_LATEX[before.relation]),
      " to ",
      m(RELATION_LATEX[after.relation]),
      ". Keep the same sign from step to step.",
    ];

  // Dividing only some of the terms: 2x + 4 = 10 to x + 4 = 5.
  for (const [side, [s1, s2], [o1, o2]] of [
    ["left", [L1, L2], [R1, R2]],
    ["right", [R1, R2], [L1, L2]],
  ] as const) {
    if (s1.a === 0 || s1.b === 0) continue;
    const k = tidy(o1.a !== 0 ? o2.a / o1.a : o1.b !== 0 ? o2.b / o1.b : NaN);
    if (!Number.isFinite(k) || k === 0 || k === 1 || !plainFactor(k) || !sameLinear(o2, times(o1, k))) continue;
    const onlyTerm = near(s2.a, s1.a * k) && near(s2.b, s1.b);
    const onlyNumber = near(s2.a, s1.a) && near(s2.b, s1.b * k);
    if (!onlyTerm && !onlyNumber) continue;
    const { verb, by } = factorWords(k);
    const done = onlyTerm ? linearLatex({ a: s1.a, b: 0 }, variable) : numberLatex(s1.b);
    const skipped = onlyTerm ? numberLatex(s1.b) : linearLatex({ a: s1.a, b: 0 }, variable);
    return [
      `On the ${side} side you ${VERB_PAST[verb]} `,
      m(done),
      " by ",
      m(numberLatex(by)),
      " but not ",
      m(skipped),
      `. ${capitalized(verb)} every term on both sides by `,
      m(numberLatex(by)),
      ".",
    ];
  }

  // The side with the variable says what was being done; a side that's just a number is read to match.
  const leftFirst = L1.a !== 0 || R1.a === 0;
  const firstChange = leftFirst ? changeOf(L1, L2) : changeOf(R1, R2);
  const secondChange = leftFirst ? changeOf(R1, R2, firstChange?.kind) : changeOf(L1, L2, firstChange?.kind);
  const [leftChange, rightChange] = leftFirst ? [firstChange, secondChange] : [secondChange, firstChange];
  const sideOf = (s: "left" | "right") => (s === "left" ? before.left : before.right);
  const latexOf = (s: Linear) => linearLatex(s, variable);

  // One side changed and the other didn't.
  if (!leftChange !== !rightChange) {
    const side: "left" | "right" = leftChange ? "left" : "right";
    const other = side === "left" ? "right" : "left";
    const [s1, s2] = side === "left" ? [L1, L2] : [R1, R2];
    const was = sideOf(side);
    const now = side === "left" ? after.left : after.right;
    // Rewriting it (multiplying out, combining) went wrong: it's not the same any more.
    if (hasParentheses(was, variable) && !hasParentheses(now, variable))
      return [
        "On the ",
        side,
        " side, ",
        m(latexOf(s1)),
        " isn't the same as ",
        m(latexOf(s2)),
        ". To multiply out parentheses, multiply the number in front by every term inside them.",
      ];
    if (hasLikeTerms(was, variable) && termsOf(now).length < termsOf(was).length)
      return [
        "On the ",
        side,
        " side, combining like terms changed its value: it should come to ",
        m(latexOf(s1)),
        ". Check the signs and the adding.",
      ];
    const change = (side === "left" ? leftChange : rightChange)!;
    return [
      "You ",
      ...didToSide(change, variable),
      ` on the ${side} side, but not on the ${other}. Whatever you do to one side, do to the other side too.`,
    ];
  }

  if (leftChange && rightChange) {
    // Different things to each side.
    return [
      "On the left you ",
      ...didToSide(leftChange, variable),
      ", but on the right you ",
      ...didToSide(rightChange, variable),
      ". Do the same to both sides.",
    ];
  }
  return null;
}

// ------------------------------------------------------------------ hints

export type Hint =
  | {
      readonly kind: "hint";
      /** Where to look: a first, small nudge. */
      readonly nudge: Phrase;
      /** The move to make. */
      readonly move: Phrase;
      /** The step it leads to, as LaTeX, if it can be worked out. */
      readonly next: string | null;
    }
  /** Nothing more to do (or only the other side to work out, then `next`). */
  | { readonly kind: "done"; readonly message: Phrase; readonly next: string | null }
  /** No hint for this kind of step. */
  | { readonly kind: "none"; readonly message: Phrase };

const NO_HINTS: Phrase = [
  "MathCanvas can check every step of this, but it only has hints for linear equations and inequalities so far, like 2x + 3 = 7.",
];

function comparisonLatex(left: string, relation: Relation, right: string): string {
  return `${left}${RELATION_LATEX[relation]}${right}`;
}

/** A hint for the next step from this one, solving for `variable`. */
export function hintFor(latex: string, variable: string): Hint {
  const read = readStep(latex);
  if (!read.ok) return { kind: "none", message: read.message };
  const solved = solvedState(latex, variable);
  if (solved) {
    if (solved.kind === "notWorkedOut")
      return { kind: "done", message: solvedMessage(solved, variable, latex), next: solved.next };
    return {
      kind: "done",
      message: ["There's nothing more to do: ", ...solvedMessage(solved, variable, latex)],
      next: null,
    };
  }
  const { statement } = read.step;
  if (statement.kind !== "simple") return { kind: "none", message: NO_HINTS };
  const square = squareRootHint(statement, variable);
  if (square) return square;
  const L = linearOf(statement.left, variable);
  const R = linearOf(statement.right, variable);
  if (!L || !R) return { kind: "none", message: NO_HINTS };
  const rel = statement.relation;
  const v = variable;
  const next = (l: Linear, r: Linear, relation: Relation = rel) =>
    comparisonLatex(linearLatex(l, v), relation, linearLatex(r, v));

  // Parentheses first.
  for (const side of ["left", "right"] as const) {
    const node = side === "left" ? statement.left : statement.right;
    if (!hasParentheses(node, v)) continue;
    return {
      kind: "hint",
      nudge: [`There are parentheses on the ${side} side. Get rid of them first.`],
      move: [
        `Multiply out the parentheses on the ${side} side: multiply the number in front by every term inside. It comes to `,
        m(linearLatex(side === "left" ? L : R, v)),
        ".",
      ],
      next: next(L, R),
    };
  }

  // Fractions, unless it's only the variable's own number (x/3 = 4 is one step: multiply by 3).
  const denominators = [...denominatorsOf(statement.left), ...denominatorsOf(statement.right)];
  const single =
    (L.a !== 0 && L.b === 0 && R.a === 0 && termsOf(statement.left).length === 1) ||
    (R.a !== 0 && R.b === 0 && L.a === 0 && termsOf(statement.right).length === 1);
  if (denominators.length && !single) {
    const k = denominators.reduce(lcm, 1);
    return {
      kind: "hint",
      nudge: ["There are fractions. Clearing them first makes the rest easier."],
      move: [
        "Multiply both sides by ",
        m(String(k)),
        `, ${denominators.length > 1 ? "a number every bottom number goes into" : "the bottom number"}, so there are no fractions.`,
      ],
      next: next(times(L, k), times(R, k)),
    };
  }

  // Like terms.
  for (const side of ["left", "right"] as const) {
    const node = side === "left" ? statement.left : statement.right;
    if (!hasLikeTerms(node, v)) continue;
    return {
      kind: "hint",
      nudge: [`Look at the ${side} side: some of its terms can be put together.`],
      move: [`Combine like terms on the ${side} side: it comes to `, m(linearLatex(side === "left" ? L : R, v)), "."],
      next: next(L, R),
    };
  }

  // The variable on both sides: move it to the side with more of it.
  if (L.a !== 0 && R.a !== 0) {
    const fromRight = L.a >= R.a;
    const amount: Linear = { a: fromRight ? R.a : L.a, b: 0 };
    const negative = amount.a < 0;
    const shown = linearLatex(negative ? times(amount, -1) : amount, v);
    return {
      kind: "hint",
      nudge: [m(v), " is on both sides. Get it on one side."],
      move: [
        negative ? "Add " : "Subtract ",
        m(shown),
        negative ? " to both sides, " : " from both sides, ",
        "so ",
        m(v),
        ` is only on the ${fromRight ? "left" : "right"}.`,
      ],
      next: next(minus(L, amount), minus(R, amount)),
    };
  }

  // The variable on one side.
  const onLeft = L.a !== 0;
  const [S, O] = onLeft ? [L, R] : [R, L];
  const where = onLeft ? "left" : "right";
  const ordered = (s: Linear, o: Linear, relation: Relation = rel) =>
    onLeft ? next(s, o, relation) : next(o, s, relation);
  if (S.b !== 0) {
    const amount: Linear = { a: 0, b: S.b };
    const shown = numberLatex(Math.abs(S.b));
    return {
      kind: "hint",
      nudge: [
        "What's being done to ",
        m(linearLatex({ a: S.a, b: 0 }, v)),
        ` on the ${where} side? `,
        m(shown),
        S.b > 0 ? " is added to it. Undo that." : " is subtracted from it. Undo that.",
      ],
      move: [S.b > 0 ? "Subtract " : "Add ", m(shown), S.b > 0 ? " from both sides." : " to both sides."],
      next: ordered(minus(S, amount), minus(O, amount)),
    };
  }
  // Only a number times the variable is left.
  const factor = tidy(1 / S.a);
  const flip = isInequality(rel) && factor < 0;
  const relation = flip ? FLIPPED[rel] : rel;
  const { verb, by } = S.a === -1 ? { verb: "multiply" as const, by: -1 } : factorWords(factor);
  const flipWords = isInequality(rel)
    ? flip
      ? " It's a negative number, so flip the inequality sign."
      : " It's a positive number, so the inequality sign stays the same."
    : "";
  return {
    kind: "hint",
    nudge: [m(v), " is being multiplied by ", m(numberLatex(S.a)), ". Undo that."],
    move: [`${capitalized(verb)} both sides by `, m(numberLatex(by)), `.${flipWords}`],
    next: ordered(times(S, factor), times(O, factor), relation),
  };
}

/** x² = 9: take the square root of both sides, remembering the negative one. */
function squareRootHint(statement: Simple, variable: string): Hint | null {
  if (statement.relation !== "=") return null;
  const isSquare = (n: Json) => headOf(n) === "Power" && argsOf(n)[0] === variable && argsOf(n)[1] === 2;
  const [square, other] = isSquare(statement.left)
    ? [statement.left, statement.right]
    : isSquare(statement.right)
      ? [statement.right, statement.left]
      : [null, null];
  if (!square || uses(other, variable)) return null;
  const value = compiledSide(other)?.({});
  if (value === undefined || !Number.isFinite(value) || value < 0) return null;
  const root = Math.sqrt(value);
  const shown =
    Number.isInteger(tidy(root)) || asFraction(root) ? numberLatex(tidy(root)) : `\\sqrt{${numberLatex(tidy(value))}}`;
  return {
    kind: "hint",
    nudge: [m(variable), " is squared. Undo that."],
    move: [
      "Take the square root of both sides. Remember there are two: a positive one and a negative one. Write them with “or”, like ",
      m(`${variable}=3\\text{ or }${variable}=-3`),
      ".",
    ],
    next: value === 0 ? `${variable}=0` : `${variable}=${shown}\\text{ or }${variable}=-${shown}`,
  };
}

// ------------------------------------------------------------------ on the board

/** One step of a solution, as kept on an equation. */
export interface StepLike {
  readonly latex: string;
}

/** What's written beside a step on the board (and said with it): its move, or what's wrong with it. */
export function stepNote(previous: string, latex: string, variable: string): { text: string; spoken: Phrase } {
  const check = checkStep(previous, latex, variable);
  switch (check.kind) {
    case "same":
      return check.move
        ? { text: moveNote(check.move), spoken: movePhrase(check.move, "do") }
        : { text: "", spoken: [] };
    case "different":
      return { text: "not the same answer", spoken: ["This step doesn't have the same answer as the one before."] };
    case "unchanged":
      return { text: "", spoken: [] };
    default:
      return { text: "not checked", spoken: ["This step couldn't be checked."] };
  }
}

/** The position of a step's relation sign at the top level of its LaTeX: where it's split to line steps up. */
function relationAt(latex: string): { at: number; length: number } | null {
  let depth = 0;
  const tokens = [
    "\\leqslant",
    "\\geqslant",
    "\\leq",
    "\\geq",
    "\\neq",
    "\\le",
    "\\ge",
    "\\ne",
    "\\lt",
    "\\gt",
    "=",
    "<",
    ">",
    "≤",
    "≥",
    "≠",
  ];
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i]!;
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (depth === 0) {
      for (const t of tokens) {
        if (!latex.startsWith(t, i)) continue;
        // A command like \left or \lt…: only a whole one counts.
        if (t.startsWith("\\") && /[a-zA-Z]/.test(latex[i + t.length] ?? "")) continue;
        return { at: i, length: t.length };
      }
      if (c === "\\") {
        // Skip a command's name so "\leftarrow" isn't read as "<" later in it.
        let j = i + 1;
        while (j < latex.length && /[a-zA-Z]/.test(latex[j]!)) j++;
        i = Math.max(i, j - 1);
      }
    }
  }
  return null;
}

/** A line cut at its top-level relation sign ("2x+3=7" into "2x+3", "=", "7"), or null when it has none. */
export function splitRelation(latex: string): { left: string; relation: string; right: string } | null {
  const at = relationAt(latex);
  if (!at) return null;
  return {
    left: latex.slice(0, at.at).trim(),
    relation: latex.slice(at.at, at.at + at.length),
    right: latex.slice(at.at + at.length).trim(),
  };
}

/**
 * An equation with its steps as one piece of LaTeX for the board: each step on
 * a line of its own under the one before, lined up at the equals sign.
 */
export function workedLatex(
  latex: string,
  solving: { variable: string; steps: readonly StepLike[] } | undefined,
): string {
  if (!solving?.steps.length) return latex;
  // No notes beside the lines (the owner's decision, 8 December 2026): the lines alone, lined up on the sign.
  const rows = [latex, ...solving.steps.map((s) => s.latex)].map((line) => {
    const split = relationAt(line);
    return split ? `${line.slice(0, split.at)}&${line.slice(split.at)}` : `&${line}`;
  });
  return `\\begin{aligned}${rows.join("\\\\")}\\end{aligned}`;
}

/**
 * An equation's steps in words, for its description and read-aloud: "Solving
 * for x in 2 steps. Step 1: 2 x equals 4, subtract 3 from both sides. Step 2:
 * x equals 2, divide both sides by 2. Solved: x equals 2."
 */
export function describeSolving(
  latex: string,
  solving: { variable: string; steps: readonly StepLike[] } | undefined,
): string {
  if (!solving?.steps.length) return "";
  const { variable, steps } = solving;
  const said: string[] = [`Solving for ${variable} in ${steps.length} step${steps.length > 1 ? "s" : ""}.`];
  let previous = latex;
  steps.forEach((step, i) => {
    const note = phraseText(stepNote(previous, step.latex, variable).spoken).replace(/\.$/, "");
    const math = speakLatex(step.latex) || "empty";
    said.push(`Step ${i + 1}: ${math}${note ? `, ${note.charAt(0).toLowerCase()}${note.slice(1)}` : ""}.`);
    previous = step.latex;
  });
  const state = solvedState(previous, variable);
  if (state?.kind === "answer") said.push(`Solved: ${speakLatex(state.latex)}.`);
  else if (state?.kind === "none") said.push("No number works: no solution.");
  else if (state?.kind === "all") said.push("Every number works.");
  else said.push("Not solved yet.");
  return said.join(" ");
}

/** An equation with its steps, said: what the board's copy of it is called for screen readers. */
export function workedSpeech(
  latex: string,
  solving: { variable: string; steps: readonly StepLike[] } | undefined,
): string {
  const said = speakLatex(latex) || "Empty equation";
  const steps = describeSolving(latex, solving);
  return steps ? `${said}. ${steps}` : said;
}
