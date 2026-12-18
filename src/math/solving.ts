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
 * Quadratics (degree 2 in one variable) are read as well: both steps' answers
 * are found exactly from their coefficients (so x² = 400 is fine), the moves
 * are named (expand, factor, move a term, divide, square root with ± kept,
 * zero-product split), and a step may be several branches on one line joined
 * by "or" (x + 2 = 0 or x + 3 = 0, or x = ±3, which is read as x = 3 or x = −3).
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
import {
  SYSTEM_VARIABLE,
  boardLine,
  checkSystemStep,
  isSystemSolve,
  systemHint,
  systemMoveNote,
  systemMovePhrase,
  systemProblem,
  systemSolvedMessage,
  systemState,
  type SystemMove,
} from "./systems";
import { isSystemLatex } from "./systemRows";
import { checkExpressionStep, isExpression, isSimplified, nextMove, readExpression } from "./simplify";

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
  /** The equations of an "or" line, when each part is one equation: x + 2 = 0 or x + 3 = 0. */
  readonly branches?: readonly Simple[];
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

/** x = −2, x = −3 (a list of equations) says the same as x = −2 or x = −3. */
function commaAsOr(node: Json): Json {
  if (headOf(node) !== "Delimiter") return node;
  const inner = argsOf(node)[0];
  if (headOf(inner) !== "Sequence") return node;
  const parts = argsOf(inner);
  return parts.length > 1 && parts.every(isRelation) ? ["Or", ...parts] : node;
}

/** One equation inside an "or" line, or null if it's anything else. */
function equationOf(node: Json): Simple | null {
  const n = unwrapped(node);
  const args = argsOf(n);
  return headOf(n) === "Equal" && args.length === 2
    ? { kind: "simple", relation: "=", left: unwrapped(args[0]), right: unwrapped(args[1]) }
    : null;
}

/** Each way a ± can go in a piece of math: x = ±3 is x = 3 and x = −3. At most four ways. */
function plusMinusWays(node: Json): Json[] {
  if (!Array.isArray(node)) return [node];
  const args = argsOf(node);
  if (headOf(node) === "Measurement" && args.length === 2) {
    const [a, b] = args;
    const ways: Json[] = [];
    for (const first of plusMinusWays(a))
      for (const second of plusMinusWays(b))
        ways.push(
          a === 0 ? second : ["Add", first, second],
          a === 0 ? ["Negate", second] : ["Subtract", first, second],
        );
    return ways;
  }
  let ways: Json[][] = [[]];
  for (const arg of args) {
    const options = plusMinusWays(arg);
    ways = ways.flatMap((w) => options.map((o) => [...w, o]));
    if (ways.length > 4) return [node];
  }
  return ways.map((w) => [node[0], ...w]);
}

/** A step with ± written out as "or": x = ±3 is read as x = 3 or x = −3. */
function normalized(node: Json): Json {
  const head = headOf(node);
  const args = argsOf(node);
  if (head === "Or" || head === "And") return [head, ...args.map(normalized)];
  if (head !== "Equal" || args.length !== 2) return node;
  const ways = plusMinusWays(node);
  return ways.length > 1 ? ["Or", ...ways] : node;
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
  const json = normalized(unwrapped(commaAsOr(raw)));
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
  const branches = head === "Or" ? args.map(equationOf) : [];
  const statement: Simple | Compound =
    head in RELATION_HEADS && args.length === 2
      ? { kind: "simple", relation: RELATION_HEADS[head]!, left: unwrapped(args[0]), right: unwrapped(args[1]) }
      : branches.length && branches.every((b) => b !== null)
        ? { kind: "compound", branches: branches as Simple[] }
        : { kind: "compound" };
  return { ok: true, step: { json, statement, letters } };
}

/**
 * The letters an equation can be solved for, the likeliest first: x, then y,
 * then the rest in order. Empty if it isn't an equation or inequality, or has no letters.
 */
export function solvingVariables(latex: string): string[] {
  if (isSystemLatex(latex)) return [SYSTEM_VARIABLE];
  // An expression is simplified, not solved for a letter.
  if (isExpression(latex)) return [];
  const read = readStep(latex);
  if (!read.ok) return [];
  const rank = (name: string) => (name === "x" ? 0 : name === "y" ? 1 : 2);
  return [...read.step.letters].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Why an equation can't be solved step by step, or null if it can. */
export function cannotSolve(latex: string): string | null {
  if (isSystemLatex(latex)) return systemProblem(latex);
  if (!latex.trim()) return "Type an expression or an equation first, like 2(x + 3) − x or 2x + 3 = 7.";
  // An expression with no equals sign is simplified, step by step.
  if (isExpression(latex)) return null;
  const read = readStep(latex);
  if (!read.ok)
    return "Step by step needs an expression, like 2(x + 3) − x, or an equation or inequality, like 2x + 3 = 7.";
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
  /** The number of x² when it has one (a quadratic): c·x² + a·x + b. */
  readonly c?: number;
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

// ------------------------------------------------------------------ quadratic sides

/** A side worked out as c·x² + a·x + b: a polynomial of degree 2 or less in the one variable. */
export type Quad = Linear & { readonly c: number };

/** A side as a polynomial of degree 2 or less in the variable (and no other letters), if it is one. */
function quadOf(side: Json, variable: string): Quad | null {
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
  const [y0, y1, yMinus] = [at(0), at(1), at(-1)];
  const c0 = y0;
  const c2 = (y1 + yMinus) / 2 - y0;
  const c1 = (y1 - yMinus) / 2;
  if (![c0, c1, c2].every(Number.isFinite)) return null;
  for (const t of [...PROBES, 2.5, -3.3, 11.7]) {
    const y = at(t);
    if (!Number.isFinite(y) || !near(y, c2 * t * t + c1 * t + c0, 1e-9)) return null;
  }
  return { c: tidy(c2), a: tidy(c1), b: tidy(c0) };
}

/**
 * An equation with a polynomial of degree 2 or less in x on each side, as whole-number coefficients (algebra tiles
 * can show it), or a plain reason it can't be. Only "=": an inequality has no mat.
 */
export function tilePolynomials(
  latex: string,
): { readonly left: Quad; readonly right: Quad } | { readonly error: string } {
  const read = readStep(latex);
  if (!read.ok) return { error: phraseText(read.message) };
  const st = read.step.statement;
  if (st.kind !== "simple" || st.relation !== "=") return { error: "Tiles show one equation with an equals sign." };
  if (read.step.letters.some((n) => n !== "x")) return { error: "Tiles show equations in x only." };
  const left = quadOf(st.left, "x");
  const right = quadOf(st.right, "x");
  if (!left || !right) return { error: "Tiles show x², x and whole numbers only." };
  const whole = [left, right].every((q) => [q.c, q.a, q.b].every((v) => Number.isInteger(v) && Math.abs(v) <= 20));
  if (!whole) return { error: "Tiles need whole numbers, each no bigger than 20." };
  return { left, right };
}

/**
 * What a line says as tiles, for a mat linked to an equation or an expression (Track O, step O4): the one letter
 * it uses (any name; `null` when it has none), the polynomial of degree 2 or less on each side of an "=" (a plain
 * expression has only a left), and, when tiles can't show it, a plain reason (a power past 2, a second letter,
 * a coefficient that isn't a whole number, more than 20 of a tile).
 */
export type TileForm =
  | {
      readonly letter: string | null;
      readonly left: Quad;
      readonly right?: Quad;
    }
  | { readonly error: string };

export function tileForm(latex: string): TileForm {
  if (!latex.trim()) return { error: "There is nothing written to show." };
  const wholeNumbers = (...quads: Quad[]) =>
    quads.every((q) => [q.c, q.a, q.b].every((v) => Number.isInteger(v) && Math.abs(v) <= 20));
  const expression = readExpression(latex);
  if (expression.ok) {
    if (expression.letters.length > 1) return { error: "Tiles show one letter only." };
    const letter = expression.letters[0] ?? null;
    const left = quadOf(expression.json, letter ?? "x");
    if (!left) return { error: "Tiles show a letter, its square and whole numbers only." };
    if (!wholeNumbers(left)) return { error: "Tiles need whole numbers, each no bigger than 20." };
    return { letter, left };
  }
  const read = readStep(latex);
  if (!read.ok) return { error: phraseText(read.message) };
  const st = read.step.statement;
  if (st.kind !== "simple" || st.relation !== "=") return { error: "Tiles show one equation with an equals sign." };
  if (read.step.letters.length > 1) return { error: "Tiles show one letter only." };
  const letter = read.step.letters[0] ?? null;
  const left = quadOf(st.left, letter ?? "x");
  const right = quadOf(st.right, letter ?? "x");
  if (!left || !right) return { error: "Tiles show a letter, its square and whole numbers only." };
  if (!wholeNumbers(left, right)) return { error: "Tiles need whole numbers, each no bigger than 20." };
  return { letter, left, right };
}

const quadMinus = (p: Quad, q: Quad): Quad => ({ c: tidy(p.c - q.c), a: tidy(p.a - q.a), b: tidy(p.b - q.b) });
const quadTimes = (p: Quad, k: number): Quad => ({ c: tidy(p.c * k), a: tidy(p.a * k), b: tidy(p.b * k) });
const sameQuad = (p: Quad, q: Quad) => near(p.c, q.c, 1e-9) && near(p.a, q.a, 1e-9) && near(p.b, q.b, 1e-9);
const quadIsZero = (p: Quad) => p.c === 0 && p.a === 0 && p.b === 0;

/** c·x² + a·x + b as LaTeX, the way it would be written: x^2+5x+6, -2x^2+3. */
function quadLatex(p: Linear, variable: string): string {
  const c = p.c ?? 0;
  if (c === 0) return linearLatex(p, variable);
  let out = c === 1 ? `${variable}^2` : c === -1 ? `-${variable}^2` : `${numberLatex(c)}${variable}^2`;
  if (p.a !== 0) out += (p.a < 0 ? "-" : "+") + termLatex(Math.abs(p.a), variable);
  if (p.b !== 0) out += p.b < 0 ? `-${numberLatex(-p.b)}` : `+${numberLatex(p.b)}`;
  return out;
}

/** c·x² + a·x + b as plain text for the board: x² + 5x + 6. */
function quadText(p: Linear, variable: string): string {
  const c = p.c ?? 0;
  if (c === 0) return linearText(p, variable);
  let out = c === 1 ? `${variable}²` : c === -1 ? `−${variable}²` : `${numberText(c)}${variable}²`;
  if (p.a !== 0) {
    const mag = Math.abs(p.a);
    out += `${p.a < 0 ? " − " : " + "}${mag === 1 ? variable : `${numberText(mag)}${variable}`}`;
  }
  if (p.b !== 0) out += `${p.b < 0 ? " − " : " + "}${numberText(Math.abs(p.b))}`;
  return out;
}

/** A polynomial's leading number: the one that decides whether adding it reads as subtracting. */
const leadingOf = (p: Linear) => ((p.c ?? 0) !== 0 ? p.c! : p.a !== 0 ? p.a : p.b);
const polyLatex = (p: Linear, variable: string) => quadLatex(p, variable);
const polyText = (p: Linear, variable: string) => quadText(p, variable);
const negatedPoly = (p: Linear): Linear => ({ c: -(p.c ?? 0) || 0, a: -p.a || 0, b: -p.b || 0 });

/** The exact answers of a step made of equations that are polynomials of degree 2 or less, or null if it isn't. */
function exactAnswers(step: Step, variable: string): { answers: Interval[]; degree: number } | null {
  if (step.letters.some((n) => n !== variable)) return null;
  const equations =
    step.statement.kind === "simple"
      ? step.statement.relation === "="
        ? [step.statement]
        : null
      : (step.statement.branches ?? null);
  if (!equations) return null;
  const roots: number[] = [];
  let degree = 0;
  for (const eq of equations) {
    const left = quadOf(eq.left, variable);
    const right = quadOf(eq.right, variable);
    if (!left || !right) return null;
    if (left.c !== 0 || right.c !== 0) degree = 2;
    else if (left.a !== 0 || right.a !== 0) degree = Math.max(degree, 1);
    const q = quadMinus(left, right);
    if (q.c === 0) {
      if (q.a === 0) {
        if (q.b === 0) return { answers: [everyNumber()], degree };
        continue;
      }
      roots.push(tidy(-q.b / q.a));
      continue;
    }
    const d = q.a * q.a - 4 * q.c * q.b;
    const eps = 1e-9 * Math.max(1, q.a * q.a, Math.abs(4 * q.c * q.b));
    if (d < -eps) continue;
    if (d <= eps) roots.push(tidy(-q.a / (2 * q.c)));
    else {
      // The stable way round: no cancelling when b is large.
      const t = -(q.a + Math.sign(q.a || 1) * Math.sqrt(d)) / 2;
      roots.push(tidy(t / q.c), tidy(q.b / t));
    }
  }
  roots.sort((p, q) => p - q);
  const answers: Interval[] = [];
  for (const r of roots) {
    if (answers.length && near(answers.at(-1)!.from, r, 1e-9)) continue;
    answers.push({ from: r, to: r, fromIncluded: true, toIncluded: true });
  }
  return { answers, degree };
}

const everyNumber = (): Interval => ({ from: -Infinity, to: Infinity, fromIncluded: false, toIncluded: false });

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
  if (isSurdAnswer(n)) return true;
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

/** An integer plus or minus a whole number of square roots of one non-square integer: 1 + √5, 3 − 2√7. */
interface Surd {
  readonly rat: number;
  readonly coef: number;
  readonly rad: number;
}

/** A whole number with no square factor but 1, so its square root can't be written any simpler: 5, 6, 7, 10. */
function isSquareFree(v: number): boolean {
  for (let f = 2; f * f <= v; f++) if (v % (f * f) === 0) return false;
  return true;
}

function parseSurd(node: Json): Surd | null {
  const n = unwrapped(node);
  if (typeof n === "number") return Number.isInteger(n) ? { rat: n, coef: 0, rad: 0 } : null;
  const head = headOf(n);
  const args = argsOf(n);
  if (head === "Negate" && args.length === 1) {
    const p = parseSurd(args[0]);
    return p ? { rat: -p.rat || 0, coef: -p.coef || 0, rad: p.rad } : null;
  }
  if (head === "Sqrt" && args.length === 1) {
    const v = compiledSide(args[0])?.({});
    return v !== undefined && isPlainNumber(args[0]) && Number.isInteger(v) && v > 1 && isSquareFree(v)
      ? { rat: 0, coef: 1, rad: v }
      : null;
  }
  if ((head === "Multiply" || head === "InvisibleOperator") && args.length === 2) {
    const k = args[0];
    const r = parseSurd(args[1]);
    return typeof k === "number" && Number.isInteger(k) && r && r.rat === 0 && r.coef !== 0
      ? { rat: 0, coef: r.coef * k, rad: r.rad }
      : null;
  }
  if ((head === "Add" || head === "Subtract") && args.length === 2) {
    const p = parseSurd(args[0]);
    const q = parseSurd(args[1]);
    if (!p || !q || (p.coef && q.coef && p.rad !== q.rad)) return null;
    const sign = head === "Add" ? 1 : -1;
    return { rat: p.rat + sign * q.rat, coef: p.coef + sign * q.coef, rad: p.rad || q.rad };
  }
  return null;
}

/** A worked-out answer with a surd in it, beyond a lone √n: 1 + √5, (−1 + √5)/2. It can't be simplified further. */
function isSurdAnswer(node: Json): boolean {
  const n = unwrapped(node);
  const args = argsOf(n);
  const divided = (headOf(n) === "Divide" || headOf(n) === "Rational") && args.length === 2;
  const den = divided ? compiledSide(args[1])?.({}) : 1;
  if (den === undefined || !Number.isInteger(den) || den < 1 || (divided && den < 2)) return false;
  if (divided && !isPlainNumber(args[1])) return false;
  const surd = parseSurd(divided ? args[0] : n);
  if (!surd || surd.coef === 0 || (surd.rat === 0 && den === 1)) return false;
  return gcd(gcd(Math.abs(surd.rat), Math.abs(surd.coef)), den) === 1;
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

/** A side that's something with the variable in it, squared: x², (x + 1)². */
function isSquareSide(node: Json, variable: string): boolean {
  const n = unwrapped(node);
  return headOf(n) === "Power" && argsOf(n)[1] === 2 && uses(argsOf(n)[0], variable);
}

/** A square equal to a negative number (x² = −4): no real number is an answer. */
function squaredIsNegative(step: Step, variable: string): boolean {
  const { statement } = step;
  if (statement.kind !== "simple" || statement.relation !== "=") return false;
  const [square, other] = isSquareSide(statement.left, variable)
    ? [statement.left, statement.right]
    : isSquareSide(statement.right, variable)
      ? [statement.right, statement.left]
      : [null, null];
  if (!square || uses(other, variable) || lettersOf(other).length) return false;
  const value = compiledSide(other)?.({});
  return value !== undefined && Number.isFinite(value) && value < 0;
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
  /** An expression with no more to do: as simple as it gets. */
  | { readonly kind: "simplified"; readonly latex: string }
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
  if (isSystemSolve(variable, latex)) return systemState(latex);
  if (isExpression(latex)) return isSimplified(latex) ? { kind: "simplified", latex: latex.trim() } : null;
  const read = readStep(latex);
  if (!read.ok) return null;
  const { step } = read;
  if (squaredIsNegative(step, variable)) return { kind: "none" };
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
  if (state.kind === "simplified") return ["Simplified: ", m(state.latex), ". Nothing more can be done."];
  if (isSystemSolve(variable, original)) return systemSolvedMessage(state, original);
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
      readonly how: "parentheses" | "likeTerms" | "fractions" | "simplify" | "factor" | "expand";
      readonly side: Side;
    }
  /** Set each factor of a product equal to 0, because a product is 0 only when a factor is (the zero-product property). */
  | { readonly kind: "split"; readonly solved: boolean }
  /** Took the square root of both sides, keeping both the positive and the negative answer. */
  | { readonly kind: "squareRoot" }
  /** On a line of branches, did the same sort of thing to each branch. */
  | { readonly kind: "eachBranch"; readonly moves: readonly Move[] }
  /** On a system of two equations: solved one for a letter, substituted it into the other, or simplified one. */
  | SystemMove;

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
      const negative = leadingOf(amount) < 0;
      const shown = negative ? negatedPoly(amount) : amount;
      return negative
        ? [verb("subtract"), " ", m(polyLatex(shown, variable)), " from both sides."]
        : [verb("add"), " ", m(polyLatex(shown, variable)), " to both sides."];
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
        factor: `You factored ${where}.`,
        expand: `You expanded ${where}: multiplied out the brackets.`,
      };
      const todo: Record<typeof move.how, string> = {
        parentheses: `Multiply out the parentheses on ${where}.`,
        likeTerms: `Combine like terms on ${where}.`,
        fractions: `Work out the fractions on ${where}.`,
        simplify: `Simplify ${where}.`,
        factor: `Factor ${where}.`,
        expand: `Expand ${where}: multiply out the brackets.`,
      };
      return [tense === "did" ? did[move.how] : todo[move.how]];
    }
    case "split":
      return tense === "did"
        ? [
            move.solved
              ? "You set each factor equal to 0 and solved each one, because a product is 0 only when one of its factors is."
              : "You set each factor equal to 0, because a product is 0 only when one of its factors is.",
          ]
        : [
            move.solved
              ? "Set each factor equal to 0 and solve each one, because a product is 0 only when one of its factors is."
              : "Set each factor equal to 0, because a product is 0 only when one of its factors is.",
          ];
    case "squareRoot":
      return tense === "did"
        ? ["You took the square root of both sides and kept both answers, the positive and the negative."]
        : ["Take the square root of both sides, and keep both answers, the positive and the negative (±)."];
    case "system":
      return systemMovePhrase(move, tense);
    case "eachBranch": {
      const first = move.moves[0]!;
      const same = move.moves.every((mv) => sameJson(mv, first));
      return same
        ? [tense === "did" ? "In each branch: " : "In each branch: ", ...lowerFirst(movePhrase(first, tense))]
        : [tense === "did" ? "You worked on each branch." : "Work on each branch."];
    }
  }
}

/** A move as a short note written beside the step on the board. */
function moveNote(move: Move): string {
  switch (move.kind) {
    case "add": {
      const { amount, variable } = move;
      const negative = leadingOf(amount) < 0;
      const shown = polyText(negative ? negatedPoly(amount) : amount, variable);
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
        factor: "factor",
        expand: "expand the brackets",
      }[move.how];
    case "split":
      return "set each factor equal to 0";
    case "squareRoot":
      return "take the square root of both sides, keeping ±";
    case "system":
      return systemMoveNote(move);
    case "eachBranch": {
      const first = move.moves[0]!;
      return move.moves.every((mv) => sameJson(mv, first))
        ? `in each branch, ${moveNote(first)}`
        : "work on each branch";
    }
  }
}

/** A phrase with its first letter in lower case, to follow "In each branch: ". */
function lowerFirst(phrase: Phrase): Phrase {
  const [head, ...rest] = phrase;
  return typeof head === "string" ? [head.charAt(0).toLowerCase() + head.slice(1), ...rest] : phrase;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** How a side was rewritten, from the way it was written before and after. */
function rewriteOf(before: Json, after: Json, variable: string): Extract<Move, { kind: "rewrite" }>["how"] {
  if (!isFactored(before, variable) && isFactored(after, variable)) return "factor";
  if (isFactored(before, variable) && !isFactored(after, variable)) return "expand";
  if (hasParentheses(before, variable) && !hasParentheses(after, variable)) return "parentheses";
  if (termsOf(after).length < termsOf(before).length) return "likeTerms";
  if (denominatorsOf(after).length < denominatorsOf(before).length) return "fractions";
  return "simplify";
}

/** A side that's a product with the variable in two of its factors, or a sum squared: (x + 2)(x + 3), x(x + 5), (x + 1)². */
function isFactored(side: Json, variable: string): boolean {
  const n = unwrapped(side);
  const head = headOf(n);
  const args = argsOf(n);
  if (head === "Power") {
    const base = headOf(unwrapped(args[0]));
    return args[1] === 2 && (base === "Add" || base === "Subtract") && uses(args[0], variable);
  }
  if (head === "Negate" && args.length === 1) return isFactored(args[0], variable);
  if (head !== "InvisibleOperator" && head !== "Multiply") return false;
  return args.filter((arg) => uses(arg, variable)).length >= 2;
}

const sameJson = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

/** The move from one linear comparison to another with the same answers, if it's one move. */
function moveBetween(before: Simple, after: Simple, variable: string): Move | null {
  const L1 = linearOf(before.left, variable);
  const R1 = linearOf(before.right, variable);
  const L2 = linearOf(after.left, variable);
  const R2 = linearOf(after.right, variable);
  if (!L1 || !R1 || !L2 || !R2) return quadraticMove(before, after, variable) ?? rewriteOnly(before, after, variable);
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

/** The move from one quadratic comparison to another with the same answers, if it's one move: move a term, or divide. */
function quadraticMove(before: Simple, after: Simple, variable: string): Move | null {
  const sides = [before.left, before.right, after.left, after.right].map((side) => quadOf(side, variable));
  if (sides.some((q) => !q)) return null;
  const [L1, R1, L2, R2] = sides as Quad[];
  const dL = quadMinus(L2!, L1!);
  const dR = quadMinus(R2!, R1!);
  const sameRelation = after.relation === before.relation;
  if (!sameRelation || (quadIsZero(dL) && quadIsZero(dR))) return null;
  if (sameQuad(dL, dR)) return { kind: "add", amount: dL, variable };
  const [p, q] = [L1!, R1!];
  const first = [p.c, p.a, p.b, q.c, q.a, q.b].findIndex((v) => v !== 0);
  const [after6, before6] = [
    [L2!.c, L2!.a, L2!.b, R2!.c, R2!.a, R2!.b],
    [p.c, p.a, p.b, q.c, q.a, q.b],
  ];
  if (first < 0) return null;
  const k = tidy(after6[first]! / before6[first]!);
  if (!Number.isFinite(k) || k === 0 || k === 1 || !plainFactor(k)) return null;
  return sameQuad(L2!, quadTimes(L1!, k)) && sameQuad(R2!, quadTimes(R1!, k))
    ? { kind: "multiply", factor: k, flip: false }
    : null;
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
  if (isSystemSolve(variable, previous, next)) return checkSystemStep(previous, next);
  // Simplifying an expression: each line must be worth the same as the one before.
  if (isExpression(previous)) return checkExpressionStep(previous, next);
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
  // Quadratics (and what they turn into) are compared by their exact answers, wherever on the line they are.
  const exactBefore = exactAnswers(before.step, variable);
  const exactAfter = exactAnswers(after.step, variable);
  const exact = exactBefore && exactAfter && (exactBefore.degree >= 2 || exactAfter.degree >= 2);
  const a = exact ? [exactBefore.answers] : answersOf(before.step, variable, sets);
  const b = exact ? [exactAfter.answers] : answersOf(after.step, variable, sets);
  if (!a || !b)
    return {
      kind: "unchecked",
      message: [
        "MathCanvas can't check this step: it can only check equations and inequalities it can work out with numbers.",
      ],
    };
  const same = a.every((answers, i) => sameIntervals(answers, b[i]!));
  if (same) {
    const move = moveAcross(before.step, after.step, variable);
    const message: Phrase = move
      ? ["Yes, that keeps the same answer. ", ...movePhrase(move, "did")]
      : ["Yes, that keeps the same answer."];
    return { kind: "same", move, message };
  }
  return { kind: "different", message: mistakeMessage(before.step, after.step, variable, a, b, previous) };
}

/** The move from one step to the next, if it's one move: within one comparison, or across a line of branches. */
function moveAcross(before: Step, after: Step, variable: string): Move | null {
  const from = before.statement;
  const to = after.statement;
  if (from.kind === "simple" && to.kind === "simple") return moveBetween(from, to, variable);
  if (from.kind === "simple" && to.kind === "compound" && to.branches) return splitMove(from, to.branches, variable);
  if (
    from.kind === "compound" &&
    to.kind === "compound" &&
    from.branches &&
    to.branches &&
    from.branches.length === to.branches.length
  ) {
    const moves: Move[] = [];
    for (let i = 0; i < to.branches.length; i++) {
      if (sameJson(from.branches[i], to.branches[i])) continue;
      const move = moveBetween(from.branches[i]!, to.branches[i]!, variable);
      if (!move) return null;
      moves.push(move);
    }
    return moves.length === 0 ? null : moves.length === 1 ? moves[0]! : { kind: "eachBranch", moves };
  }
  return null;
}

/** One equation turned into branches: a product equal to 0 split into its factors, or a square root with both signs. */
function splitMove(before: Simple, branches: readonly Simple[], variable: string): Move | null {
  if (before.relation !== "=" || branches.length < 2) return null;
  const zeroSide = unwrapped(before.right) === 0 ? before.left : unwrapped(before.left) === 0 ? before.right : null;
  if (zeroSide && isFactored(zeroSide, variable))
    return { kind: "split", solved: branches.every((br) => isolated(br, variable) !== null) };
  const squared = isSquareSide(before.left, variable) || isSquareSide(before.right, variable);
  const other = isSquareSide(before.left, variable) ? before.right : before.left;
  if (squared && !uses(other, variable) && branches.length === 2) return { kind: "squareRoot" };
  return null;
}

function joinPhrases(parts: readonly { math: string }[]): (string | { math: string })[] {
  const out: (string | { math: string })[] = [];
  parts.forEach((p, i) => {
    if (i > 0) out.push(i === parts.length - 1 ? " and " : ", ");
    out.push(p);
  });
  return out;
}

const TWO_ROOTS =
  "When you take a square root there are two answers, a positive one and a negative one: keep both, with “or” or ±.";

/** Whether a step is a square equal to something, the kind where a square root has two answers. */
function squareRootOf(step: Step): boolean {
  const { statement } = step;
  if (statement.kind !== "simple" || statement.relation !== "=") return false;
  const variable = step.letters[0];
  return variable !== undefined && (isSquareSide(statement.left, variable) || isSquareSide(statement.right, variable));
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
  if (before.statement.kind === "simple" && after.statement.kind === "simple") {
    const found = quadraticMistake(before.statement, after.statement, variable);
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
      ...(squareRootOf(before) ? [" " + TWO_ROOTS] : []),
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

/** What a plain change to one side of a quadratic was: multiplied by a number, or something added. */
function changeOfQuad(before: Quad, after: Quad, prefer?: SideChange["kind"]): SideChange | null {
  const d = quadMinus(after, before);
  if (quadIsZero(d)) return null;
  const parts = [before.c, before.a, before.b];
  const i = parts.findIndex((v) => v !== 0);
  const k = tidy(i < 0 ? NaN : [after.c, after.a, after.b][i]! / parts[i]!);
  const scaled = Number.isFinite(k) && k !== 0 && k !== 1 && sameQuad(after, quadTimes(before, k));
  if (before.c === 0 && before.a === 0 && after.c === 0 && after.a === 0)
    return scaled && prefer === "multiply" && plainFactor(k)
      ? { kind: "multiply", factor: k }
      : { kind: "add", amount: d };
  if (scaled) return { kind: "multiply", factor: k };
  // Adding one term is something a student does to a side; several at once isn't.
  return [d.c, d.a, d.b].filter((v) => v !== 0).length === 1 ? { kind: "add", amount: d } : null;
}

/** A mistake in a step between quadratic comparisons, said plainly. Null if it isn't one of the usual ones. */
function quadraticMistake(before: Simple, after: Simple, variable: string): Phrase | null {
  const quads = [before.left, before.right, after.left, after.right].map((side) => quadOf(side, variable));
  if (quads.some((q) => !q) || !quads.some((q) => q!.c !== 0)) return null;
  const [L1, R1, L2, R2] = quads as [Quad, Quad, Quad, Quad];
  const v = variable;

  if (after.relation !== before.relation)
    return [
      "The sign changed from ",
      m(RELATION_LATEX[before.relation]),
      " to ",
      m(RELATION_LATEX[after.relation]),
      ". Keep the same sign from step to step.",
    ];

  // A side written another way (factored or multiplied out) that came out different.
  for (const [side, was, now, wasQ, nowQ, otherSame] of [
    ["left", before.left, after.left, L1, L2, sameQuad(R1, R2)],
    ["right", before.right, after.right, R1, R2, sameQuad(L1, L2)],
  ] as const) {
    if (sameJson(was, now) || !otherSame || sameQuad(wasQ, nowQ)) continue;
    if (!isFactored(was, v) && isFactored(now, v))
      return [
        "Multiply your factors back out on the ",
        side,
        " side: they come to ",
        m(quadLatex(nowQ, v)),
        ", not ",
        m(quadLatex(wasQ, v)),
        ". Check the numbers in your brackets.",
      ];
    if (isFactored(was, v) && !isFactored(now, v))
      return [
        "On the ",
        side,
        " side, multiplying out the brackets gives ",
        m(quadLatex(wasQ, v)),
        ", not ",
        m(quadLatex(nowQ, v)),
        ". Multiply every term in one bracket by every term in the other.",
      ];
  }

  // The same thing wasn't done to both sides (only said between two quadratic lines).
  if (!(L1.c !== 0 || R1.c !== 0) || !(L2.c !== 0 || R2.c !== 0)) return null;
  const leftFirst = L1.c !== 0 || L1.a !== 0 || (R1.c === 0 && R1.a === 0);
  const first = leftFirst ? changeOfQuad(L1, L2) : changeOfQuad(R1, R2);
  const second = leftFirst ? changeOfQuad(R1, R2, first?.kind) : changeOfQuad(L1, L2, first?.kind);
  const [leftChange, rightChange] = leftFirst ? [first, second] : [second, first];
  if (!leftChange !== !rightChange) {
    const side: "left" | "right" = leftChange ? "left" : "right";
    return [
      "You ",
      ...didToSide((leftChange ?? rightChange)!, v),
      ` on the ${side} side, but not on the ${side === "left" ? "right" : "left"}. Whatever you do to one side, do to the other side too.`,
    ];
  }
  if (leftChange && rightChange)
    return [
      "On the left you ",
      ...didToSide(leftChange, v),
      ", but on the right you ",
      ...didToSide(rightChange, v),
      ". Do the same to both sides.",
    ];
  return null;
}

/** "subtracted 3", "added 2x", "multiplied by 2", for saying what was done to one side. */
function didToSide(change: SideChange, variable: string): Phrase {
  if (change.kind === "add") {
    const negative = leadingOf(change.amount) < 0;
    const shown = negative ? negatedPoly(change.amount) : change.amount;
    return [negative ? "subtracted " : "added ", m(polyLatex(shown, variable))];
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
  "MathCanvas can check every step of this, but it only has hints for linear and quadratic equations so far, like 2x + 3 = 7 or x² + 5x + 6 = 0.",
];

function comparisonLatex(left: string, relation: Relation, right: string): string {
  return `${left}${RELATION_LATEX[relation]}${right}`;
}

/** A hint for the next line of an expression being simplified. */
function expressionHint(latex: string): Hint {
  const move = nextMove(latex);
  if (move) return { kind: "hint", nudge: move.nudge, move: move.move, next: move.next };
  if (isSimplified(latex))
    return {
      kind: "done",
      message: [
        "There's nothing more to do: ",
        ...solvedMessage({ kind: "simplified", latex: latex.trim() }, "x", latex),
      ],
      next: null,
    };
  const read = readExpression(latex);
  return {
    kind: "none",
    message: read.ok
      ? [
          "MathCanvas can check every line of this, but it only has hints for expressions made of numbers, letters, parentheses and whole-number powers.",
        ]
      : read.message,
  };
}

/** A hint for the next step from this one, solving for `variable`. */
export function hintFor(latex: string, variable: string): Hint {
  if (isSystemSolve(variable, latex)) return systemHint(latex);
  if (isExpression(latex)) return expressionHint(latex);
  const read = readStep(latex);
  if (!read.ok) return { kind: "none", message: read.message };
  const solved = solvedState(latex, variable);
  // A line of branches still to work out has no single next line to give: the quadratic hints below do.
  if (solved && !(solved.kind === "notWorkedOut" && !solved.next && read.step.statement.kind === "compound")) {
    if (solved.kind === "notWorkedOut")
      return { kind: "done", message: solvedMessage(solved, variable, latex), next: solved.next };
    return {
      kind: "done",
      message: ["There's nothing more to do: ", ...solvedMessage(solved, variable, latex)],
      next: null,
    };
  }
  const { statement } = read.step;
  const quadratic = quadraticNext(read.step, variable, "auto");
  if (quadratic) {
    if ("error" in quadratic) return { kind: "none", message: quadratic.error };
    if ("done" in quadratic) return { kind: "done", message: quadratic.done, next: null };
    return { kind: "hint", nudge: quadratic.nudge, move: quadratic.move, next: quadratic.next };
  }
  if (statement.kind !== "simple") return { kind: "none", message: NO_HINTS };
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

// ------------------------------------------------------------------ quadratic hints and moves

/** A way of solving a quadratic, said or typed while solving: "factor", "complete the square", and so on. */
export type QuadraticMove = "factor" | "completeSquare" | "formula" | "squareRoot";

type Prefer = "auto" | QuadraticMove;

/** The next line of a quadratic, what to do to get there, or why there isn't one. */
type QuadraticNext =
  | { readonly next: string; readonly nudge: Phrase; readonly move: Phrase }
  | { readonly done: Phrase }
  | { readonly error: Phrase };

const CLEAR = (v: string): Phrase => [
  "Square roots, factoring and the formula work on a quadratic, like ",
  m(`${v}^2+5${v}+6=0`),
  ".",
];

const whole = (...values: number[]) => values.every((n) => Number.isInteger(n));

/** The value of a side with no letters in it, or undefined. */
function constantOf(node: Json): number | undefined {
  if (lettersOf(node).length) return undefined;
  const value = compiledSide(node)?.({});
  return value !== undefined && Number.isFinite(value) ? value : undefined;
}

/** A number written plainly: 5, −5 (not 2·1 or 25 − 24). */
function isPlainNumber(node: Json): boolean {
  const n = unwrapped(node);
  if (typeof n === "number") return true;
  return headOf(n) === "Negate" && typeof unwrapped(argsOf(n)[0]) === "number";
}

/** A number wrapped in brackets when it's negative, to sit inside a product or a power. */
const wrapped = (n: number) => (n < 0 ? `(${numberLatex(n)})` : numberLatex(n));

/** What a product is made of, flattened: (x + 2)(x + 3) is x + 2 and x + 3. */
function factorsOf(node: Json): Json[] {
  const n = unwrapped(node);
  const head = headOf(n);
  if (head === "Negate" && argsOf(n).length === 1) return factorsOf(argsOf(n)[0]);
  if (head === "InvisibleOperator" || head === "Multiply") return argsOf(n).flatMap(factorsOf);
  if (head === "Power" && argsOf(n)[1] === 2 && headOf(unwrapped(argsOf(n)[0])) !== null) return [argsOf(n)[0]];
  return [n];
}

/** The product that's equal to 0, if a step is one: the side with the product, and the factors with the variable. */
function zeroProduct(simple: Simple, variable: string): Json[] | null {
  if (simple.relation !== "=") return null;
  const zeroOnRight = constantOf(simple.right) === 0 && isPlainNumber(simple.right);
  const zeroOnLeft = constantOf(simple.left) === 0 && isPlainNumber(simple.left);
  const side = zeroOnRight ? simple.left : zeroOnLeft ? simple.right : null;
  if (side === null || !isFactored(side, variable)) return null;
  return factorsOf(side).filter((f) => uses(f, variable));
}

/** (x + 2)(x + 3) for x² + 5x + 6, or null when it doesn't factor over whole numbers. */
function factoredLatex(q: Quad, variable: string): string | null {
  const fractions = [q.c, q.a, q.b].map(asFraction);
  if (fractions.some((f) => !f)) return null;
  const scale = fractions.reduce((k, f) => lcm(k, f![1]), 1);
  const [A, B, C] = [q.c, q.a, q.b].map((n) => tidy(n * scale)) as [number, number, number];
  if (A === 0 || !whole(A, B, C)) return null;
  const D = B * B - 4 * A * C;
  if (D < 0) return null;
  const s = Math.round(Math.sqrt(D));
  if (s * s !== D) return null;
  const root = (sign: 1 | -1): [number, number] => {
    let n = -B + sign * s;
    let d = 2 * A;
    const g = gcd(Math.abs(n), Math.abs(d)) || 1;
    n /= g;
    d /= g;
    return d < 0 ? [-n, -d] : [n, d];
  };
  const roots = [root(1), root(-1)];
  // The factors (d·x − n), one for each root, and what's left in front.
  let factors = roots.map(([n, d]) => ({ a: d, b: -n }));
  const lead = scale === 1 ? A / (factors[0]!.a * factors[1]!.a) : 1;
  if (!Number.isInteger(lead) || lead === 0) return null;
  factors = factors.sort((p, q2) => Math.abs(p.b) - Math.abs(q2.b) || p.b - q2.b);
  const text = (f: { a: number; b: number }) =>
    f.b === 0 ? termLatex(f.a, variable) : `(${linearLatex(f, variable)})`;
  const same = factors[0]!.a === factors[1]!.a && factors[0]!.b === factors[1]!.b;
  const body = same ? `${text(factors[0]!)}^2` : `${text(factors[0]!)}${text(factors[1]!)}`;
  const front = lead === 1 ? "" : lead === -1 ? "-" : String(lead);
  return `${front}${body}`;
}

/** The side of an equation with the variable in it as a quadratic, and the side with only a number. */
function splitSides(simple: Simple, variable: string): { big: Quad; rest: Quad; bigNode: Json; restNode: Json } | null {
  const left = quadOf(simple.left, variable);
  const right = quadOf(simple.right, variable);
  if (!left || !right) return null;
  const leftHas = left.c !== 0 || left.a !== 0;
  const rightHas = right.c !== 0 || right.a !== 0;
  if (leftHas && rightHas) return { big: left, rest: right, bigNode: simple.left, restNode: simple.right };
  if (rightHas) return { big: right, rest: left, bigNode: simple.right, restNode: simple.left };
  return { big: left, rest: right, bigNode: simple.left, restNode: simple.right };
}

function quadraticNext(step: Step, variable: string, prefer: Prefer): QuadraticNext | null {
  if (step.letters.some((n) => n !== variable)) return null;
  const { statement } = step;
  if (statement.kind === "compound") return statement.branches ? branchesNext(statement.branches, variable) : null;
  if (statement.relation !== "=") return null;
  const v = variable;
  const sides = splitSides(statement, v);
  if (!sides) return null;
  const { big, rest, bigNode } = sides;
  // Not a quadratic after all (x + 1 = 3, or the squares cancel): the linear hints are for these.
  const left = quadOf(statement.left, v)!;
  const right = quadOf(statement.right, v)!;
  if (left.c === 0 && right.c === 0) return null;
  const answer = (nudge: Phrase, move: Phrase, next: string): QuadraticNext => ({ nudge, move, next });
  const net = quadMinus(left, right);
  const restValue = rest.c === 0 && rest.a === 0 ? rest.b : undefined;

  // Something squared equals a number: take the square root of both sides.
  const squared = isSquareSide(bigNode, v) && restValue !== undefined ? unwrapped(bigNode) : null;
  if (squared && prefer !== "factor" && prefer !== "formula") {
    const inner = linearOf(argsOf(squared)[0], v);
    if (!inner) return null;
    const shown = linearLatex(inner, v);
    if (restValue! < 0) return { done: ["A square can't be negative, so there is no real solution."] };
    const root = Math.sqrt(restValue!);
    const rootLatex =
      Number.isInteger(tidy(root)) || asFraction(root)
        ? numberLatex(tidy(root))
        : `\\sqrt{${numberLatex(tidy(restValue!))}}`;
    return answer(
      [m(shown), " is squared. Undo that."],
      [
        "Take the square root of both sides. Remember there are two: a positive one and a negative one. Write them with “or”, like ",
        m(`${v}=3\\text{ or }${v}=-3`),
        ".",
      ],
      restValue === 0 ? `${shown}=0` : `${shown}=${rootLatex}\\text{ or }${shown}=-${rootLatex}`,
    );
  }

  // A product equal to 0: each factor can be 0.
  const factors = zeroProduct(statement, v);
  if (factors && factors.length >= 2) {
    const parts = factors.map((f) => linearOf(f, v));
    if (parts.every((p) => p)) {
      const lines = [...new Set(parts.map((p) => `${linearLatex(p!, v)}=0`))];
      return answer(
        ["A product is 0 only when one of its factors is 0."],
        ["Set each factor equal to 0, and join the equations with “or”."],
        lines.join("\\text{ or }"),
      );
    }
  }
  if (factors && factors.length === 1) {
    const part = linearOf(factors[0]!, v);
    if (part)
      return answer(["Something squared is 0 only when it is 0."], ["Set it equal to 0."], `${linearLatex(part, v)}=0`);
  }

  // Brackets still in the way: multiply them out.
  if (
    [statement.left, statement.right].some(
      (side) => hasParentheses(side, v) || (isFactored(side, v) && quadOf(side, v)!.c !== 0),
    )
  )
    return answer(
      ["There are brackets to multiply out first."],
      ["Multiply out the brackets: multiply every term in one by every term in the other."],
      `${quadLatex(left, v)}=${quadLatex(right, v)}`,
    );

  const scaleBy = [net.c, net.a, net.b].map((n) => asFraction(n)?.[1] ?? NaN);
  const rightIsZero = constantOf(statement.right) === 0 && isPlainNumber(statement.right);

  // Completing the square, partway: x² + bx + (b/2)² = k + (b/2)² is written as a square.
  if (
    (prefer === "auto" || prefer === "completeSquare") &&
    big.c === 1 &&
    restValue !== undefined &&
    !rightIsZero &&
    !isFactored(bigNode, v) &&
    big.b > 0 &&
    near(big.b, (big.a / 2) ** 2, 1e-9)
  )
    return answer(
      ["The left side is now a perfect square: it can be written as one."],
      ["Write the left side as a square, and work out the right side."],
      `(${linearLatex({ a: 1, b: tidy(big.a / 2) }, v)})^2=${numberLatex(restValue)}`,
    );
  // ... and before that, x² + bx = k: add (b/2)² to both sides.
  if (
    (prefer === "auto" || prefer === "completeSquare") &&
    big.c !== 0 &&
    big.a !== 0 &&
    big.b === 0 &&
    restValue !== undefined &&
    !(prefer === "auto" && rightIsZero)
  ) {
    if (big.c !== 1)
      return answer(
        ["The number in front of ", m(`${v}^2`), " has to be 1 to complete the square."],
        ["Divide both sides by ", m(numberLatex(big.c)), "."],
        `${quadLatex({ c: 1, a: tidy(big.a / big.c), b: 0 }, v)}=${numberLatex(tidy(restValue / big.c))}`,
      );
    const half = tidy((big.a / 2) ** 2);
    return answer(
      ["Take half of the number in front of ", m(v), ", and square it."],
      ["Add ", m(numberLatex(half)), " to both sides: it is half of ", m(numberLatex(big.a)), ", squared."],
      `${quadLatex({ c: 1, a: big.a, b: half }, v)}=${numberLatex(restValue)}+${numberLatex(half)}`,
    );
  }

  // Pure square with a number in front: 3x² = 12.
  if (
    (prefer === "auto" || prefer === "squareRoot" || prefer === "completeSquare") &&
    big.c !== 0 &&
    big.a === 0 &&
    big.b === 0 &&
    big.c !== 1 &&
    restValue !== undefined
  )
    return answer(
      [m(`${v}^2`), " is being multiplied by ", m(numberLatex(big.c)), ". Undo that."],
      ["Divide both sides by ", m(numberLatex(big.c)), "."],
      `${v}^2=${numberLatex(tidy(restValue / big.c))}`,
    );

  // Everything on the left, the other side 0.
  const zeroLeft = constantOf(statement.left) === 0 && isPlainNumber(statement.left);
  if (!rightIsZero) {
    if (zeroLeft)
      return answer(["It reads better with the 0 on the right."], ["Swap the two sides."], `${quadLatex(big, v)}=0`);
    const negative = leadingOf(right) < 0;
    return answer(
      ["Get everything on one side, with 0 on the other."],
      [
        negative ? "Add " : "Subtract ",
        m(quadLatex(negative ? negatedPoly(right) : right, v)),
        negative ? " to both sides" : " from both sides",
        ", so the right side is 0.",
      ],
      `${quadLatex(net, v)}=0`,
    );
  }
  // The left side written in order, with like terms together.
  const tidied = readStep(`${quadLatex(net, v)}=0`);
  if (tidied.ok && tidied.step.statement.kind === "simple" && !sameJson(tidied.step.statement.left, statement.left))
    return answer(
      ["Put the terms in order and combine like terms."],
      ["Write ", m(`${quadLatex(net, v)}=0`), ", with the like terms together."],
      `${quadLatex(net, v)}=0`,
    );

  // Standard form: a·x² + b·x + c = 0. Which way to solve it?
  const [A, B, C] = [net.c, net.a, net.b];
  if (A === 0) return null;
  if (scaleBy.some((d) => !Number.isFinite(d)) || !whole(A, B, C)) {
    const k = scaleBy.reduce((p, d) => lcm(p, d), 1);
    return answer(
      ["There are fractions. Clearing them first makes the rest easier."],
      ["Multiply both sides by ", m(String(k)), " so there are no fractions."],
      `${quadLatex(quadTimes(net, k), v)}=0`,
    );
  }
  const factored = factoredLatex(net, v);
  const half = B / 2;
  const route: Prefer =
    prefer !== "auto"
      ? prefer
      : B === 0
        ? "squareRoot"
        : C === 0 || factored
          ? "factor"
          : A === 1 && Number.isInteger(half)
            ? "completeSquare"
            : "formula";

  if (route === "factor") {
    if (!factored)
      return {
        error: ["This doesn't factor over whole numbers. Try completing the square, or the quadratic formula."],
      };
    return answer(
      [m(quadLatex(net, v)), " can be factored: look for two numbers that fit."],
      ["Factor the left side. It comes to ", m(factored), "."],
      `${factored}=0`,
    );
  }
  if (route === "squareRoot") {
    if (B !== 0)
      return {
        error: [
          "A square root only works when ",
          m(v),
          " is only squared, like ",
          m(`${v}^2=9`),
          " or ",
          m(`(${v}+2)^2=9`),
          ". Try completing the square first.",
        ],
      };
    return answer(
      [m(`${v}^2`), " is on its own with a number. Get it alone."],
      [C > 0 ? "Subtract " : "Add ", m(numberLatex(Math.abs(C))), C > 0 ? " from both sides." : " to both sides."],
      `${quadLatex({ c: A, a: 0, b: 0 }, v)}=${numberLatex(-C)}`,
    );
  }
  if (route === "completeSquare") {
    if (A !== 1)
      return answer(
        ["The number in front of ", m(`${v}^2`), " has to be 1 to complete the square."],
        ["Divide both sides by ", m(numberLatex(A)), "."],
        `${quadLatex(quadTimes(net, 1 / A), v)}=0`,
      );
    if (C === 0)
      return answer(
        [m(`${v}^2+${numberLatex(B)}${v}`), " has no number on its own."],
        ["Factoring is quicker here: take out ", m(v), "."],
        `${v}(${v}${B < 0 ? "-" : "+"}${numberLatex(Math.abs(B))})=0`,
      );
    return answer(
      ["Get the ", m(`${v}^2`), " and ", m(v), " terms on one side, and the number on the other."],
      [C > 0 ? "Subtract " : "Add ", m(numberLatex(Math.abs(C))), C > 0 ? " from both sides." : " to both sides."],
      `${quadLatex({ c: 1, a: B, b: 0 }, v)}=${numberLatex(-C)}`,
    );
  }
  // The quadratic formula, with the numbers put in.
  return answer(
    ["The quadratic formula works for any quadratic: ", m(`${v}=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}`), "."],
    [
      "Put ",
      m(`a=${numberLatex(A)}`),
      ", ",
      m(`b=${numberLatex(B)}`),
      " and ",
      m(`c=${numberLatex(C)}`),
      " into the formula.",
    ],
    `${v}=\\frac{${numberLatex(-B)}\\pm\\sqrt{${wrapped(B)}^2-4\\cdot ${wrapped(A)}\\cdot ${wrapped(C)}}}{2\\cdot ${wrapped(A)}}`,
  );
}

/** A number or an expression with no letters as LaTeX, as it was written: 1 − √2, (−1 + √5)/2. Null if it's anything else. */
function constLatex(node: Json): string | null {
  const n = unwrapped(node);
  if (typeof n === "number") return numberLatex(n);
  const head = headOf(n);
  const parts = argsOf(n).map(constLatex);
  if (parts.some((p) => p === null)) return null;
  const [a, b] = parts as string[];
  switch (head) {
    case "Negate":
      return ["Add", "Subtract"].includes(headOf(unwrapped(argsOf(n)[0])) ?? "") ? `-(${a})` : `-${a}`;
    case "Sqrt":
      return `\\sqrt{${a}}`;
    case "Divide":
    case "Rational":
      return `\\frac{${a}}{${b}}`;
    case "Add":
      return `${a}+${b}`;
    case "Subtract":
      return `${a}-${b}`;
    case "Multiply":
    case "InvisibleOperator":
      return /^[0-9]/.test(b!) ? `${a}\\cdot ${b}` : `${a}${b}`;
    case "Delimiter":
      return `(${a})`;
    default:
      return null;
  }
}

/** A square root pulled apart: 12 is 2² × 3, so √12 is 2√3. */
function simplifiedRoot(value: number): { outside: number; inside: number } {
  let outside = 1;
  let inside = value;
  for (let f = 2; f * f <= inside; f++)
    while (inside % (f * f) === 0) [inside, outside] = [inside / (f * f), outside * f];
  return { outside, inside };
}

/** A line of branches: each solved on its own, or the answers of the quadratic formula worked out. */
function branchesNext(branches: readonly Simple[], variable: string): QuadraticNext | null {
  const v = variable;
  const first = branches[0]!;
  const alone = isolated(first, v);
  const value = alone?.value;
  const top = value !== undefined ? unwrapped(value) : null;
  // x = (−b + √D) / 2a, from the formula, still to be simplified.
  if (top && headOf(top) === "Divide" && argsOf(top).length === 2) {
    const [numerator, denominator] = argsOf(top);
    const sum = unwrapped(numerator);
    const [head, parts] = [headOf(sum), argsOf(sum)];
    const root = parts[1] === undefined ? null : unwrapped(parts[1]);
    if ((head === "Add" || head === "Subtract") && root && headOf(root) === "Sqrt") {
      const A = constantOf(parts[0]);
      const D = constantOf(argsOf(root)[0]);
      const den = constantOf(denominator);
      if (A !== undefined && D !== undefined && den !== undefined && whole(A, D, den) && den > 0) {
        if (D < 0) return { done: ["The number under the square root is negative, so there is no real solution."] };
        const plain = isPlainNumber(argsOf(root)[0]) && isPlainNumber(denominator) && isPlainNumber(parts[0]);
        if (!plain)
          return {
            next: `${v}=\\frac{${numberLatex(A)}\\pm\\sqrt{${numberLatex(D)}}}{${numberLatex(den)}}`,
            nudge: ["Work out what's under the square root, and the bottom."],
            move: [
              "Work out ",
              m("b^2-4ac"),
              " under the square root, and ",
              m("2a"),
              " on the bottom. It comes to ",
              m(`\\sqrt{${numberLatex(D)}}`),
              " over ",
              m(numberLatex(den)),
              ".",
            ],
          };
        const { outside, inside } = simplifiedRoot(D);
        if (inside === 1 && D !== 0) {
          const answers = [...new Set([(A + outside) / den, (A - outside) / den].map((n) => numberLatex(tidy(n))))];
          return {
            next: answers.map((a) => `${v}=${a}`).join("\\text{ or }"),
            nudge: ["The square root is a whole number. Split the ± into two answers."],
            move: [
              "Take the square root, ",
              m(`\\sqrt{${numberLatex(D)}}=${outside}`),
              ", then add it and subtract it: two answers.",
            ],
          };
        }
        if (D === 0)
          return {
            next: `${v}=${numberLatex(tidy(A / den))}`,
            nudge: ["The square root is 0, so there is one answer."],
            move: ["Work out ", m(`\\frac{${numberLatex(A)}}{${numberLatex(den)}}`), "."],
          };
        const g = gcd(gcd(Math.abs(A), outside), den);
        if (outside > 1 || g > 1) {
          const [a2, k2, d2] = [A / g, outside / g, den / g];
          const surd = `${k2 === 1 ? "" : k2}\\sqrt{${inside}}`;
          return {
            next: d2 === 1 ? `${v}=${a2}\\pm ${surd}` : `${v}=\\frac{${a2}\\pm ${surd}}{${d2}}`,
            nudge: [outside > 1 ? "The square root can be simplified." : "The answer can be written in lowest terms."],
            move:
              outside > 1
                ? ["Pull the square out of ", m(`\\sqrt{${D}}`), ": it is ", m(`${outside}\\sqrt{${inside}}`), "."]
                : ["Divide the top and the bottom by ", m(String(g)), "."],
          };
        }
      }
    }
  }
  // Otherwise each branch is solved on its own, a step at a time, together.
  const lines: string[] = [];
  let work: { nudge: Phrase; move: Phrase } | null = null;
  for (const branch of branches) {
    const l = linearOf(branch.left, v);
    const value = constantOf(branch.right);
    if (l && value !== undefined && !asFraction(value)) {
      // An irrational answer, like x + 1 = √2: written out, not worked from its decimal.
      const written = constLatex(branch.right);
      if (!written || branch.relation !== "=" || l.a !== 1) return null;
      if (l.b === 0) lines.push(`${v}=${written}`);
      else {
        lines.push(`${v}=${written}${l.b > 0 ? "-" : "+"}${numberLatex(Math.abs(l.b))}`);
        work ??= {
          nudge: [
            "What's being done to ",
            m(v),
            "? ",
            m(numberLatex(Math.abs(l.b))),
            l.b > 0 ? " is added." : " is subtracted.",
          ],
          move: [
            l.b > 0 ? "Subtract " : "Add ",
            m(numberLatex(Math.abs(l.b))),
            l.b > 0 ? " from both sides." : " to both sides.",
          ],
        };
      }
      continue;
    }
    const r = linearOf(branch.right, v);
    if (!l || !r) return null;
    const latex = `${linearLatex(l, v)}${RELATION_LATEX[branch.relation]}${linearLatex(r, v)}`;
    const hint = hintFor(latex, v);
    if (hint.kind === "hint" && hint.next) {
      lines.push(hint.next);
      work ??= { nudge: hint.nudge, move: hint.move };
    } else if (hint.kind === "done" && hint.next) {
      lines.push(hint.next);
      work ??= { nudge: ["Work out the number."], move: hint.message };
    } else lines.push(latex);
  }
  if (!work) return null;
  return {
    next: lines.join("\\text{ or }"),
    nudge: ["Each part of the “or” is solved on its own. ", ...work.nudge],
    move: ["In each part: ", ...lowerFirst(work.move)],
  };
}

/** What a typed or spoken way of solving does to the line: the next line to write, or why it can't. */
export function quadraticStepFor(
  latex: string,
  variable: string,
  move: QuadraticMove,
):
  | { readonly kind: "next"; readonly latex: string; readonly phrase: Phrase }
  | { readonly kind: "error"; readonly message: Phrase } {
  if (isSystemSolve(variable, latex))
    return { kind: "error", message: ["That's a move for a quadratic equation. A system is solved by substituting."] };
  const read = readStep(latex);
  if (!read.ok) return { kind: "error", message: read.message };
  const solved = solvedState(latex, variable);
  if (solved && solved.kind !== "notWorkedOut")
    return { kind: "error", message: ["There's nothing more to do: ", ...solvedMessage(solved, variable, latex)] };
  const result = quadraticNext(read.step, variable, move);
  if (!result) return { kind: "error", message: CLEAR(variable) };
  if ("error" in result) return { kind: "error", message: result.error };
  if ("done" in result) return { kind: "error", message: result.done };
  return { kind: "next", latex: result.next, phrase: result.move };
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
  if (isSystemSolve(solving.variable, latex, ...solving.steps.map((s) => s.latex))) {
    const lines = [latex, ...solving.steps.map((s) => s.latex)].map(boardLine);
    return `\\begin{aligned}${lines.join("\\\\")}\\end{aligned}`;
  }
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
  solving: { variable: string; steps: readonly StepLike[]; hintsUsed?: number } | undefined,
): string {
  const hints = solving?.hintsUsed ? `${solving.hintsUsed} hint${solving.hintsUsed > 1 ? "s" : ""} used.` : "";
  if (!solving?.steps.length) return hints;
  const { variable, steps } = solving;
  const system = isSystemSolve(variable, latex);
  const expression = isExpression(latex);
  const said: string[] = [
    `${system ? "Solving the system" : expression ? "Simplifying" : `Solving for ${variable}`} in ${steps.length} step${steps.length > 1 ? "s" : ""}.`,
  ];
  let previous = latex;
  steps.forEach((step, i) => {
    const note = phraseText(stepNote(previous, step.latex, variable).spoken).replace(/\.$/, "");
    const math = speakLatex(step.latex) || "empty";
    said.push(`Step ${i + 1}: ${math}${note ? `, ${note.charAt(0).toLowerCase()}${note.slice(1)}` : ""}.`);
    previous = step.latex;
  });
  const state = solvedState(previous, variable);
  if (state?.kind === "simplified") said.push(`Simplified: ${speakLatex(state.latex)}.`);
  else if (state?.kind === "answer") said.push(`Solved: ${speakLatex(state.latex)}.`);
  else if (state?.kind === "none")
    said.push(
      system ? "No point is on both lines: no solution, the lines are parallel." : "No number works: no solution.",
    );
  else if (state?.kind === "all")
    said.push(system ? "The equations are the same line: infinitely many solutions." : "Every number works.");
  else said.push(expression ? "Not simplified yet." : "Not solved yet.");
  if (hints) said.push(hints);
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
