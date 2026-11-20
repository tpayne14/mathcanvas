import { ComputeEngine, compile, type Expression } from "@cortex-js/compute-engine";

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
}

export interface Inequality {
  readonly sign: 1 | -1;
  readonly strict: boolean;
}

/** Whether an inequality holds at a point, given its level there. */
export function holds(inequality: Inequality, level: number): boolean {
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

const HINT = "Try something like y = 2x + 1, x^2 + y^2 = 25 or y < x^2.";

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

type Run = (values: Record<string, number>) => unknown;

/** Compiles to real code, or nothing: the step-by-step fallback is far too slow to plot. */
function compiled(expr: Expression): Run | undefined {
  try {
    const result = compile(expr);
    return result.success && typeof result.run === "function" ? (result.run as Run) : undefined;
  } catch {
    return undefined;
  }
}

function numberFrom(run: Run, values: Record<string, number>): number {
  try {
    const value = run(values);
    return typeof value === "number" ? value : Number.NaN;
  } catch {
    return Number.NaN;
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
  const run = compiled(ce.box(json as never));
  return run && ((values) => numberFrom(run, values));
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

  const json = expr.json as MathJson;
  const head = Array.isArray(json) ? json[0] : null;
  if (head === "NotEqual") return fail(`"Not equal to" can't be graphed. ${HINT}`);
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
      return numberFrom(difference, args);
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
      evaluate: (at, values) => numberFrom(run, { ...values, [other]: at }),
    };
  }
  return { ok: true, kind: "implicit", parameters, level, inequality };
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
