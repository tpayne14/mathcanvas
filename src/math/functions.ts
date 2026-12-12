import { ComputeEngine, type Expression } from "@cortex-js/compute-engine";
import { evaluator, type Evaluate } from "./evaluate";

/**
 * Graphs get their own Compute Engine, with every single letter but e and i
 * declared a real number from the start. An engine remembers what it has
 * decided each letter is: MathLive's fields share the app's engine, and typing
 * "a(" there (on the way to a(x − h)²) would make `a` a function for good, so
 * no graph using it as a number would work again until the page reloaded.
 * Declared up front, a(x − h) is always a times (x − h), whatever came before.
 */
const ce = new ComputeEngine();
for (const letter of "abcdfghjklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ") ce.declare(letter, "real");

export type ParameterValues = Readonly<Record<string, number>>;

interface Graphable {
  readonly ok: true;
  /** Letters other than x and y, e.g. ["b", "m"] for y = mx + b. Sorted. */
  readonly parameters: readonly string[];
  /**
   * The equation as one number at each point: its left side minus its right
   * side, 0 exactly on the graph (y − f(x) for y = f(x)). Reuses one argument
   * object, so it's fast enough to evaluate thousands of times while plotting.
   */
  level(parameters: ParameterValues): (x: number, y: number) => number;
  /**
   * For an inequality (y < 2x + 1, x² + y² ≥ 25): which side of its edge it
   * holds on, `level` above 0 (sign 1) or below (sign −1), and whether the edge
   * itself counts (≤ and ≥: `strict` false). Its edge, the equation with = for
   * the inequality sign, is what `kind` and `evaluate` describe. Null for an equation.
   */
  readonly inequality: Inequality | null;
  /**
   * Set when the side solved for y (or x) is a piecewise function, from cases: its pieces, each an expression
   * and the condition it holds on (as LaTeX; "otherwise" for the rest), so they can be told one by one and their
   * ends marked. A piecewise function nested inside something else has no `pieces` listed. Null otherwise.
   */
  readonly piecewise: Piecewise | null;
}

export interface Piece {
  readonly expression: string;
  readonly condition: string;
}

export interface Piecewise {
  readonly pieces: readonly Piece[];
}

export interface Inequality {
  /** Which side of the edge it holds on: 1 above 0, −1 below, or 0 for ≠ (both sides, never the edge itself). */
  readonly sign: 1 | -1 | 0;
  readonly strict: boolean;
}

/** Whether an inequality holds at a point, given its level there. */
export function holds(inequality: Inequality, level: number): boolean {
  if (inequality.sign === 0) return Number.isFinite(level) && level !== 0;
  const side = inequality.sign * level;
  return inequality.strict ? side > 0 : side >= 0;
}

/**
 * An equation or inequality that can be graphed:
 * - "y": solved for y (y = 2x + 1, y < x²); `evaluate` gives y for an x.
 * - "x": solved for x (x = 3, x = y², x ≥ 2); `evaluate` gives x for a y.
 * - "implicit": anything else in x and y (x² + y² = 25, xy ≤ 1), plotted where `level` is 0.
 */
export type ParsedFunction =
  | (Graphable & {
      readonly kind: "y" | "x";
      /** The other coordinate for this one. NaN where the equation isn't defined. */
      evaluate(at: number, parameters: ParameterValues): number;
    })
  | (Graphable & { readonly kind: "implicit" })
  | { readonly ok: false; readonly error: string };

const HINT = "Try something like y = 2x + 1, x^2 + y^2 = 25, y < x^2 or y ≠ x.";

function fail(error: string): ParsedFunction {
  return { ok: false, error };
}

type MathJson = unknown;

/** Each inequality's side of its edge (left − right above or below 0), and whether the edge counts. */
const INEQUALITIES: Readonly<Record<string, Inequality>> = {
  Less: { sign: -1, strict: true },
  LessEqual: { sign: -1, strict: false },
  Greater: { sign: 1, strict: true },
  GreaterEqual: { sign: 1, strict: false },
  /** ≠: everywhere but on the edge, so the edge is left out. */
  NotEqual: { sign: 0, strict: true },
};

/**
 * Tidies what a math field typed before it's read: "dx" is d times x here (math
 * fields turn it into a calculus differential), and f(x) = … means y = ….
 */
function normalize(latex: string): string {
  return latex
    .replace(/\\differentialD\s*/g, "d ")
    .replace(/^\s*[a-zA-Z]\s*(?:\\left)?\(\s*x\s*(?:\\right)?\)\s*=/, "y=");
}

type Run = Evaluate;

/**
 * An expression as plain closures, or nothing if it uses something that can't
 * be evaluated (src/math/evaluate.ts). Not the Compute Engine's `compile`: that
 * generates code, which needs `'unsafe-eval'` in the page's security policy.
 */
function compiled(expr: Expression): Run | undefined {
  try {
    return evaluator(expr);
  } catch {
    return undefined;
  }
}

/** The letters an expression uses, other than constants like e and π. */
export function unknownsOf(json: MathJson): string[] {
  return [...(ce.box(json as never).unknowns ?? [])];
}

/** LaTeX read as MathJSON by the graphs' engine, tidied the same way. Null if it can't be read. */
export function readMath(latex: string): MathJson | null {
  try {
    const expr = ce.parse(normalize(latex));
    return expr.isValid ? (expr.json as MathJson) : null;
  } catch {
    return null;
  }
}

/**
 * LaTeX read as MathJSON just as it was typed: not tidied into the engine's
 * own form, so 2x + 3 − 3 stays three terms and x ≥ −2 keeps x on the left.
 * Solving step by step needs to know what the student wrote. Null if it can't be read.
 */
export function readMathAsTyped(latex: string): MathJson | null {
  try {
    const expr = ce.parse(normalize(latex), { form: "raw" });
    return expr.isValid ? (expr.json as MathJson) : null;
  } catch {
    return null;
  }
}

/** An expression compiled to a function of its letters' values (NaN where it isn't defined), or nothing. */
export function compileNumber(json: MathJson): ((values: Record<string, number>) => number) | undefined {
  return compiled(ce.box(json as never));
}

function parseUncached(latex: string): ParsedFunction {
  if (!latex) return fail(`Type an equation. ${HINT}`);
  let expr: Expression;
  try {
    expr = ce.parse(normalize(latex));
  } catch {
    return fail(`MathCanvas couldn't read this. ${HINT}`);
  }
  if (!expr.isValid) return fail(`MathCanvas couldn't read this. ${HINT}`);

  return readJson(expr.json as MathJson);
}

/** The pieces of a function made of cases, if that is what `side` is (or holds one somewhere inside it). */
function piecewiseOf(side: MathJson): Piecewise | null {
  if (!JSON.stringify(side).includes('"Which"')) return null;
  if (!Array.isArray(side) || side[0] !== "Which") return { pieces: [] };
  const latexOf = (node: MathJson) => {
    try {
      return ((ce.box(node as never).latex as string) ?? "")
        .replace(/\\lt(?![a-zA-Z])/g, "<")
        .replace(/\\gt(?![a-zA-Z])/g, ">");
    } catch {
      return "";
    }
  };
  const pieces: Piece[] = [];
  for (let i = 1; i + 1 < side.length; i += 2) {
    const condition = side[i] as MathJson;
    pieces.push({
      expression: latexOf(side[i + 1] as MathJson),
      condition: condition === "True" ? "otherwise" : latexOf(condition),
    });
  }
  return { pieces };
}

/** One equation or inequality, as MathJSON. */
function readJson(json: MathJson): ParsedFunction {
  const head = Array.isArray(json) ? json[0] : null;
  const inequality = typeof head === "string" ? (INEQUALITIES[head] ?? null) : null;

  // Without an equals sign, an expression in x is the right side of y = ….
  let left: MathJson = "y";
  let right: MathJson = json;
  if (head === "Equal" || inequality) {
    const [, l, r, more] = json as [string, MathJson, MathJson, MathJson?];
    if (more !== undefined) return fail("Graph one inequality at a time, like y < 2x, or add one for each side.");
    if (l === undefined || r === undefined) return fail(`MathCanvas couldn't read this. ${HINT}`);
    left = l;
    right = r;
  } else if (unknownsOf(json).includes("y")) {
    return fail(`Add an equals sign to make it an equation. ${HINT}`);
  }

  const leftUnknowns = unknownsOf(left);
  const rightUnknowns = unknownsOf(right);
  const unknowns = new Set([...leftUnknowns, ...rightUnknowns]);
  if (!unknowns.has("x") && !unknowns.has("y")) return fail(`Use x or y in the equation. ${HINT}`);
  const parameters = [...unknowns].filter((name) => name !== "x" && name !== "y").sort();

  // The whole equation as left − right, for every kind.
  const difference = compiled(ce.box(["Subtract", left, right] as never));
  if (!difference) return fail(`MathCanvas can't graph this yet. ${HINT}`);
  const level = (values: ParameterValues) => {
    const args: Record<string, number> = { ...values, x: 0, y: 0 };
    return (x: number, y: number) => {
      args.x = x;
      args.y = y;
      return difference(args);
    };
  };

  // Solved for y or for x: one side is just that letter, and the other doesn't use it.
  const solvedFor = (name: "x" | "y"): MathJson | null => {
    if (left === name && !rightUnknowns.includes(name)) return right;
    if (right === name && !leftUnknowns.includes(name)) return left;
    return null;
  };
  for (const kind of ["y", "x"] as const) {
    const side = solvedFor(kind);
    if (side === null) continue;
    const run = compiled(ce.box(side as never));
    if (!run) return fail(`MathCanvas can't graph this yet. ${HINT}`);
    const other = kind === "y" ? "x" : "y";
    return {
      ok: true,
      kind,
      parameters,
      level,
      inequality,
      piecewise: piecewiseOf(side),
      evaluate: (at, values) => run({ ...values, [other]: at }),
    };
  }
  return { ok: true, kind: "implicit", parameters, level, inequality, piecewise: null };
}

const cache = new Map<string, ParsedFunction>();

/** Reads an equation typed as LaTeX ("y=2x+1", "f(x)=x^2", "mx+b", "x=3", "x^2+y^2=25"). Results are cached. */
export function parseFunction(latex: string): ParsedFunction {
  const key = latex.trim();
  const hit = cache.get(key);
  if (hit) return hit;
  const parsed = parseUncached(key);
  if (cache.size > 500) cache.clear();
  cache.set(key, parsed);
  return parsed;
}

type Readable = Extract<ParsedFunction, { ok: true }>;

/**
 * What a function on the plane is made of: one equation or inequality, or inequalities joined by "and" (a chain
 * like 0 < y < x, or `y > 1 and y < 3`: where all of them hold) or by "or" (`x < −1 or x > 3`: where any does).
 * Each part has its own boundary, drawn and described on its own, and its own letters for sliders.
 */
export type Shape =
  | {
      readonly ok: true;
      readonly mode: "single" | "and" | "or";
      readonly parts: readonly Readable[];
      readonly parameters: readonly string[];
    }
  | { readonly ok: false; readonly error: string };

const JOINED = "Join inequalities with and, or or, like y > 1 and y < 3, or chain them, like 1 < y < 3.";

const shapeCache = new Map<string, Shape>();

/** Reads a function as typed: a single equation or inequality, or a compound one (see `Shape`). Cached. */
export function parseShape(latex: string): Shape {
  const key = latex.trim();
  const hit = shapeCache.get(key);
  if (hit) return hit;
  const shape = shapeUncached(key);
  if (shapeCache.size > 500) shapeCache.clear();
  shapeCache.set(key, shape);
  return shape;
}

function shapeUncached(latex: string): Shape {
  const single = parseFunction(latex);
  if (single.ok) return { ok: true, mode: "single", parts: [single], parameters: single.parameters };
  const json = latex ? readMath(latex) : null;
  const head = Array.isArray(json) ? json[0] : null;
  const chained =
    typeof head === "string" && head in INEQUALITIES && (json as unknown[]).length > 3
      ? ((json as unknown[]).slice(1) as MathJson[])
      : null;
  if (head !== "And" && head !== "Or" && !chained) return single;

  const mode = head === "Or" ? "or" : "and";
  const relations: MathJson[] = [];
  const collect = (node: MathJson): string | null => {
    const h = Array.isArray(node) ? node[0] : null;
    if (h === "And" || h === "Or") {
      if (h !== (mode === "or" ? "Or" : "And")) return `Use only and, or only or in one function. ${JOINED}`;
      for (const arg of (node as unknown[]).slice(1)) {
        const problem = collect(arg as MathJson);
        if (problem) return problem;
      }
      return null;
    }
    if (typeof h === "string" && h in INEQUALITIES && (node as unknown[]).length > 3) {
      // A chain inside: each neighboring pair.
      const operands = (node as unknown[]).slice(1);
      for (let i = 0; i + 1 < operands.length; i++) relations.push([h, operands[i], operands[i + 1]]);
      return null;
    }
    relations.push(node);
    return null;
  };
  const problem = chained
    ? (chained.forEach((_, i) => {
        if (i + 1 < chained.length) relations.push([head, chained[i], chained[i + 1]]);
      }),
      null)
    : collect(json);
  if (problem) return { ok: false, error: problem };

  const parts: Readable[] = [];
  for (const relation of relations) {
    const part = readJson(relation);
    if (!part.ok) return part;
    if (!part.inequality)
      return {
        ok: false,
        error: `Each part of ${mode === "or" ? "an or" : "an and"} must be an inequality. ${JOINED}`,
      };
    parts.push(part);
  }
  const parameters = [...new Set(parts.flatMap((p) => p.parameters))].sort();
  return { ok: true, mode, parts, parameters };
}

/** Whether a point is in the shaded region of a function: all of an "and"'s parts, any of an "or"'s, the inequality of a single one. */
export function shapeHolds(
  shape: Extract<Shape, { ok: true }>,
  values: ParameterValues,
): (x: number, y: number) => boolean {
  const checks = shape.parts.map((part) => {
    const level = part.level(values);
    const inequality = part.inequality;
    return (x: number, y: number) => inequality !== null && holds(inequality, level(x, y));
  });
  if (shape.mode === "or") return (x, y) => checks.some((check) => check(x, y));
  return (x, y) => checks.every((check) => check(x, y));
}
