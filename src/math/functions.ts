import { compile, type Expression } from "@cortex-js/compute-engine";
import { ce } from "./engine";

export type ParameterValues = Readonly<Record<string, number>>;

export type ParsedFunction =
  | {
      readonly ok: true;
      /** Letters other than x, e.g. ["b", "m"] for y = mx + b. Sorted. */
      readonly parameters: readonly string[];
      /** y for a given x. NaN where the function isn't defined. */
      evaluate(x: number, parameters: ParameterValues): number;
    }
  | { readonly ok: false; readonly error: string };

const HINT = "Try something like y = 2x + 1.";

function fail(error: string): ParsedFunction {
  return { ok: false, error };
}

type MathJson = unknown;

/** Is this (as MathJSON) the left side of a function definition: y, or f(x)? */
function isOutputName(json: MathJson): boolean {
  if (json === "y") return true;
  return (
    Array.isArray(json) &&
    json.length === 2 &&
    json[1] === "x" &&
    typeof json[0] === "string" &&
    /^[a-zA-Z]$/.test(json[0])
  );
}

function parseUncached(latex: string): ParsedFunction {
  if (!latex) return fail(`Type a function. ${HINT}`);
  let expr: Expression;
  try {
    expr = ce.parse(latex);
  } catch {
    return fail(`MathCanvas couldn't read this. ${HINT}`);
  }
  if (!expr.isValid) return fail(`MathCanvas couldn't read this. ${HINT}`);

  let body = expr;
  const json = expr.json as MathJson;
  if (Array.isArray(json) && json[0] === "Equal") {
    const [, left, right] = json as [string, MathJson, MathJson];
    if (left === undefined || right === undefined) return fail(`MathCanvas couldn't read this. ${HINT}`);
    const isConstant = (side: MathJson) => (ce.box(side as never).unknowns ?? []).length === 0;
    if (isOutputName(left)) body = ce.box(right as never);
    else if (isOutputName(right)) body = ce.box(left as never);
    else if ((left === "x" && isConstant(right)) || (right === "x" && isConstant(left))) {
      return fail("Vertical lines like x = 3 can't be graphed yet.");
    } else return fail(`Write the function as y = something with x. ${HINT}`);
  }

  const unknowns = [...(body.unknowns ?? [])];
  if (unknowns.includes("y")) return fail(`Write the function as y = something with x. ${HINT}`);
  const parameters = unknowns.filter((name) => name !== "x").sort();

  let run: ((values: Record<string, number>) => unknown) | undefined;
  try {
    const compiled = compile(body);
    run =
      typeof compiled.run === "function" ? (compiled.run as (values: Record<string, number>) => unknown) : undefined;
  } catch {
    run = undefined;
  }
  if (!run) return fail(`MathCanvas can't graph this function yet. ${HINT}`);
  const evaluateCompiled = run;

  return {
    ok: true,
    parameters,
    evaluate(x, values) {
      try {
        const y = evaluateCompiled({ ...values, x });
        return typeof y === "number" ? y : Number.NaN;
      } catch {
        return Number.NaN;
      }
    },
  };
}

const cache = new Map<string, ParsedFunction>();

/** Reads a function typed as LaTeX ("y=2x+1", "f(x)=x^2", "mx+b"). Results are cached. */
export function parseFunction(latex: string): ParsedFunction {
  const key = latex.trim();
  const hit = cache.get(key);
  if (hit) return hit;
  const parsed = parseUncached(key);
  if (cache.size > 500) cache.clear();
  cache.set(key, parsed);
  return parsed;
}
