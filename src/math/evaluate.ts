import { isFunction, isNumber, isSymbol, type Expression } from "@cortex-js/compute-engine";
import { gamma as gammaOf } from "@cortex-js/compute-engine/numerics";

/**
 * Functions evaluated without generating code (docs/canvas-plan.md, section 5).
 *
 * The Compute Engine's `compile` writes JavaScript source and runs it through
 * `new Function`, which needs `'unsafe-eval'` in the Content-Security-Policy.
 * This walks a boxed expression once and builds a tree of plain closures
 * instead: nothing is generated or evaluated as code. It gives the numbers
 * `compile` gives (its JavaScript target in Compute Engine 0.185.1, including
 * its helpers for tan, powers of negative numbers, sin(πx) and the rest), so
 * graphs, sounds, descriptions, the number line and solving don't change.
 *
 * Real numbers only. Where a function isn't defined over the real numbers
 * (log of a negative, arcsin 2) the value is NaN, which is what reaches the
 * app from `compile` too: it returns a complex number there, and the app
 * reads anything but a number as NaN. An operator it doesn't know makes
 * `evaluator` return nothing, which the app shows as "can't graph this yet",
 * as it did when `compile` failed.
 */

export type Values = Readonly<Record<string, number>>;
export type Evaluate = (values: Values) => number;

type Run = Evaluate;
type Test = (values: Values) => boolean;
type Node = { readonly kind: "number"; readonly run: Run } | { readonly kind: "boolean"; readonly test: Test };

/** Thrown while building when an expression uses something this doesn't evaluate. */
class Unsupported extends Error {}

/** Thrown while evaluating Mod or Remainder of a number beyond exact integers: the whole value is NaN. */
class BeyondExact extends Error {}

function usesExactIntegers(expr: Expression): boolean {
  return (
    isFunction(expr) && (expr.operator === "Mod" || expr.operator === "Remainder" || expr.ops.some(usesExactIntegers))
  );
}

/**
 * An expression as a function of its letters' values, or nothing if it uses
 * an operator this can't evaluate. A letter missing from the values is NaN.
 * A true-or-false expression (x < 1) is NaN as a number, as with `compile`.
 */
export function evaluator(expr: Expression): Evaluate | undefined {
  try {
    if (!expr.isValid) return undefined;
    const node = build(expr);
    if (node.kind !== "number") return () => Number.NaN;
    const run = node.run;
    if (!usesExactIntegers(expr)) return run;
    // Mod and Remainder give no value at all beyond exact integers, as in compiled code.
    return (values) => {
      try {
        return run(values);
      } catch (error) {
        if (error instanceof BeyondExact) return Number.NaN;
        throw error;
      }
    };
  } catch (error) {
    if (error instanceof Unsupported) return undefined;
    throw error;
  }
}

/** The operators `evaluator` knows, for tests and for anyone checking what can be graphed. */
export const OPERATORS: readonly string[] = [
  "Add",
  "Subtract",
  "Negate",
  "Multiply",
  "Divide",
  "Power",
  "Sqrt",
  "Root",
  "Exp",
  "Ln",
  "Log",
  "Lb",
  "Lg",
  "Abs",
  "Sign",
  "Floor",
  "Ceil",
  "Round",
  "Truncate",
  "Fract",
  "Min",
  "Max",
  "Mod",
  "Remainder",
  "Factorial",
  "Gamma",
  "Hypot",
  "Degrees",
  "Sin",
  "Cos",
  "Tan",
  "Cot",
  "Sec",
  "Csc",
  "Arcsin",
  "Arccos",
  "Arctan",
  "Arccot",
  "Arcsec",
  "Arccsc",
  "Arctan2",
  "Sinh",
  "Cosh",
  "Tanh",
  "Coth",
  "Sech",
  "Csch",
  "Arsinh",
  "Arcosh",
  "Artanh",
  "Arcoth",
  "Arsech",
  "Arcsch",
  "Boole",
  "If",
  "Which",
  "Less",
  "LessEqual",
  "Greater",
  "GreaterEqual",
  "Equal",
  "NotEqual",
  "And",
  "Or",
  "Not",
];

// ------------------------------------------------------------------ building

const number = (run: Run): Node => ({ kind: "number", run });
const boolean = (test: Test): Node => ({ kind: "boolean", test });

function numeric(expr: Expression): Run {
  const node = build(expr);
  if (node.kind !== "number") throw new Unsupported();
  return node.run;
}

function logical(expr: Expression): Test {
  const node = build(expr);
  if (node.kind !== "boolean") throw new Unsupported();
  return node.test;
}

function constantRun(value: number): Run {
  return () => value;
}

/**
 * A part without letters is worked out once, by the engine's own numeric
 * evaluation, as `compile` does: sin(π) is exactly 0, ln(−1) isn't a real
 * number. Nothing if the engine can't give a number or true or false.
 */
function constant(expr: Expression): Node | undefined {
  let value: Expression;
  try {
    value = expr.N();
  } catch {
    return undefined;
  }
  if (isSymbol(value, "True")) return boolean(() => true);
  if (isSymbol(value, "False")) return boolean(() => false);
  // The engine couldn't work it out (coth of complex infinity): it's built like any other part.
  if (!isNumber(value)) return undefined;
  const { re, im } = value;
  if (im === 0) return number(constantRun(re));
  // Complex infinity (1/0) is Infinity in compiled code; any other complex number isn't real.
  if (Math.abs(re) === Infinity && Math.abs(im) === Infinity) return number(constantRun(Infinity));
  return number(constantRun(Number.NaN));
}

function build(expr: Expression): Node {
  if (expr.unknowns.length === 0) {
    const value = constant(expr);
    if (value) return value;
    if (!isFunction(expr)) throw new Unsupported();
  } else if (isSymbol(expr)) {
    const name = expr.symbol;
    return number((values) => {
      const value = values[name];
      return value === undefined ? Number.NaN : value;
    });
  }
  if (!isFunction(expr)) throw new Unsupported();
  const make = OPERATIONS[expr.operator];
  if (!make) throw new Unsupported();
  return make(expr.ops);
}

type Ops = ReadonlyArray<Expression>;

function one(ops: Ops): Expression {
  if (ops.length !== 1) throw new Unsupported();
  return ops[0]!;
}

function two(ops: Ops): [Expression, Expression] {
  if (ops.length !== 2) throw new Unsupported();
  return [ops[0]!, ops[1]!];
}

/** An operator of one number, like sin or floor. */
function unary(f: (a: number) => number) {
  return (ops: Ops): Node => {
    const a = numeric(one(ops));
    return number((v) => f(a(v)));
  };
}

function binary(f: (a: number, b: number) => number) {
  return (ops: Ops): Node => {
    const [a, b] = two(ops).map(numeric) as [Run, Run];
    return number((v) => f(a(v), b(v)));
  };
}

/** The value of a part with no letters, or undefined. */
function constantValue(expr: Expression): number | undefined {
  if (expr.unknowns.length > 0) return undefined;
  const node = constant(expr);
  return node?.kind === "number" ? node.run({}) : undefined;
}

function sum(ops: Ops): Node {
  const runs = ops.map(numeric);
  if (runs.length === 0) throw new Unsupported();
  if (runs.length === 1) return number(runs[0]!);
  if (runs.length === 2) {
    const [a, b] = runs as [Run, Run];
    return number((v) => a(v) + b(v));
  }
  return number((v) => {
    let total = runs[0]!(v);
    for (let i = 1; i < runs.length; i++) total += runs[i]!(v);
    return total;
  });
}

function productOf(runs: readonly Run[]): Run {
  if (runs.length === 0) return constantRun(1);
  if (runs.length === 1) return runs[0]!;
  if (runs.length === 2) {
    const [a, b] = runs as [Run, Run];
    return (v) => a(v) * b(v);
  }
  return (v) => {
    let total = runs[0]!(v);
    for (let i = 1; i < runs.length; i++) total *= runs[i]!(v);
    return total;
  };
}

/** A fraction p/q written in the expression, as [p, q], or nothing. */
function fractionIn(expr: Expression): [number, number] | undefined {
  const json = expr.json;
  if (!Array.isArray(json) || json[0] !== "Rational") return undefined;
  const [, p, q] = json;
  return typeof p === "number" && typeof q === "number" ? [p, q] : undefined;
}

/**
 * A product, with a fraction in front divided out as `compile` does it
 * (x/3 rather than 0.333… × x), so the two round the same way.
 */
function product(ops: Ops): Run {
  const fraction = ops.length > 1 ? fractionIn(ops[0]!) : undefined;
  if (fraction && !Number.isInteger(Math.log2(fraction[1]))) {
    const [p, q] = fraction;
    const rest = productOf(ops.slice(1).map(numeric));
    if (p === 1) return (v) => rest(v) / q;
    if (p === -1) return (v) => -(rest(v) / q);
    return (v) => (rest(v) / q) * p;
  }
  return productOf(ops.map(numeric));
}

function power(ops: Ops): Node {
  const [base, exponent] = two(ops);
  if (isSymbol(base, "ExponentialE")) {
    const e = numeric(exponent);
    return number((v) => Math.exp(e(v)));
  }
  const b = numeric(base);
  const n = constantValue(exponent);
  if (n !== undefined) {
    if (n === 2)
      return number((v) => {
        const x = b(v);
        return x * x;
      });
    if (n === 3)
      return number((v) => {
        const x = b(v);
        return x * x * x;
      });
    if (n === 0.5) return number((v) => Math.sqrt(b(v)));
    if (n === -0.5) return number((v) => 1 / Math.sqrt(b(v)));
    if (n === -1) return number((v) => 1 / b(v));
    if (n === -2 && isSymbol(base))
      return number((v) => {
        const x = b(v);
        return 1 / x / x;
      });
    if (n === 4)
      return number((v) => {
        const x = b(v);
        const x2 = x * x;
        return x2 * x2;
      });
    if (n === 5)
      return number((v) => {
        const x = b(v);
        const x2 = x * x;
        return x2 * x2 * x;
      });
    if (Number.isInteger(n) && n !== 0) return number((v) => Math.pow(b(v), n));
    const fraction = fractionIn(exponent);
    if (fraction && fraction[0] === 2 && fraction[1] === 3)
      return number((v) => {
        const x = Math.cbrt(b(v));
        return x * x;
      });
    return number((v) => pow(b(v), n));
  }
  const e = numeric(exponent);
  return number((v) => pow(b(v), e(v)));
}

function root(ops: Ops): Node {
  const [radicand, index] = two(ops);
  const a = numeric(radicand);
  const n = constantValue(index);
  if (n === 2) return number((v) => Math.sqrt(a(v)));
  if (n === 3) return number((v) => Math.cbrt(a(v)));
  if (n !== undefined) return number((v) => rootOf(a(v), n));
  const m = numeric(index);
  return number((v) => rootOf(a(v), m(v)));
}

function log(ops: Ops): Node {
  if (ops.length === 1) return unary(Math.log10)(ops);
  const [arg, base] = two(ops);
  const a = numeric(arg);
  if (isSymbol(base, "ExponentialE")) return number((v) => Math.log(a(v)));
  const n = constantValue(base);
  if (n === 2) return number((v) => Math.log2(a(v)));
  if (n === 10) return number((v) => Math.log10(a(v)));
  const b = numeric(base);
  return number((v) => Math.log(a(v)) / Math.log(b(v)));
}

/**
 * sin, cos and tan of a multiple of π, as in sin(πx), use exact values at the
 * multiples of π/2 (sin(πx) is exactly 0 at whole numbers), as `compile` does.
 */
function piMultiple(arg: Expression): Run | undefined {
  if (isFunction(arg, "Negate")) {
    const inner = piMultiple(arg.ops[0]!);
    return inner && ((v) => -inner(v));
  }
  if (isFunction(arg, "Divide") && arg.nops === 2 && isSymbol(arg.ops[0], "Pi")) {
    if (mentionsPi(arg.ops[1]!)) return undefined;
    const d = numeric(arg.ops[1]!);
    return (v) => 1 / d(v);
  }
  if (isFunction(arg, "Multiply")) {
    const pi = arg.ops.findIndex((op) => isSymbol(op, "Pi"));
    if (pi < 0) return undefined;
    const rest = arg.ops.filter((_, i) => i !== pi);
    // Like compile, only when π is the multiple's only π: sin(π sin(πx)) is a plain sine.
    if (rest.some(mentionsPi)) return undefined;
    return product(rest);
  }
  return undefined;
}

function mentionsPi(expr: Expression): boolean {
  return isSymbol(expr, "Pi") || (isFunction(expr) && expr.ops.some(mentionsPi));
}

function trig(plain: (x: number) => number, pi: (t: number) => number) {
  return (ops: Ops): Node => {
    const arg = one(ops);
    const t = piMultiple(arg);
    if (t) return number((v) => pi(t(v)));
    const a = numeric(arg);
    return number((v) => plain(a(v)));
  };
}

function minMax(f: (...values: number[]) => number) {
  return (ops: Ops): Node => {
    const runs = ops.map(numeric);
    return number((v) => f(...runs.map((run) => run(v))));
  };
}

/** Whether a part with no letters is complex infinity (1/0, Γ(0)), which has no order. */
function complexInfinity(expr: Expression): boolean {
  if (expr.unknowns.length > 0) return false;
  try {
    const value = expr.N();
    if (isSymbol(value, "ComplexInfinity")) return true;
    return isNumber(value) && Math.abs(value.re) === Infinity && Math.abs(value.im) === Infinity;
  } catch {
    return false;
  }
}

function compare(test: (a: number, b: number) => boolean, unordered = false) {
  return (ops: Ops): Node => {
    if (ops.length < 2) throw new Unsupported();
    // x < 1/0 is never true: compile settles it before running, as the engine does.
    if (ops.some(complexInfinity)) return boolean(() => unordered);
    const runs = ops.map(numeric);
    if (runs.length === 2) {
      const [a, b] = runs as [Run, Run];
      return boolean((v) => test(a(v), b(v)));
    }
    // A chain like −1 < x < 1 is each neighboring pair, all true.
    return boolean((v) => {
      for (let i = 0; i + 1 < runs.length; i++) if (!test(runs[i]!(v), runs[i + 1]!(v))) return false;
      return true;
    });
  };
}

function which(ops: Ops): Node {
  if (ops.length === 0 || ops.length % 2 !== 0) throw new Unsupported();
  const arms: { test: Test; run: Run }[] = [];
  for (let i = 0; i < ops.length; i += 2) arms.push({ test: logical(ops[i]!), run: numeric(ops[i + 1]!) });
  return number((v) => {
    for (const arm of arms) if (arm.test(v)) return arm.run(v);
    return Number.NaN;
  });
}

const OPERATIONS: Readonly<Record<string, (ops: Ops) => Node>> = {
  Add: sum,
  Subtract: (ops) => {
    if (ops.length === 1) return unary((a) => -a)(ops);
    if (ops.length !== 2) throw new Unsupported();
    return binary((a, b) => a - b)(ops);
  },
  Negate: unary((a) => -a),
  Multiply: (ops) => {
    if (ops.length === 0) throw new Unsupported();
    return number(product(ops));
  },
  Divide: (ops) => {
    if (ops.length < 2) throw new Unsupported();
    const [first, ...rest] = ops.map(numeric);
    if (rest.length === 1) {
      const a = first!;
      const b = rest[0]!;
      return number((v) => a(v) / b(v));
    }
    return number((v) => {
      let total = first!(v);
      for (const run of rest) total /= run(v);
      return total;
    });
  },
  Power: power,
  Sqrt: unary(Math.sqrt),
  Root: root,
  Exp: unary(Math.exp),
  Ln: unary(Math.log),
  Log: log,
  Lb: unary(Math.log2),
  Lg: unary(Math.log10),
  Abs: unary(Math.abs),
  Sign: unary(Math.sign),
  Floor: unary(Math.floor),
  Ceil: unary(Math.ceil),
  Round: unary((a) => Math.sign(a) * Math.round(Math.abs(a))),
  Truncate: unary(Math.trunc),
  Fract: unary((a) => a - Math.floor(a)),
  Min: minMax(Math.min),
  Max: minMax(Math.max),
  Mod: binary(floorMod),
  Remainder: binary(remainder),
  Factorial: unary(factorial),
  Gamma: unary(gamma),
  Hypot: minMax(Math.hypot),
  Degrees: unary((a) => (a * Math.PI) / 180),
  Sin: trig(Math.sin, sinPi),
  Cos: trig(Math.cos, cosPi),
  Tan: trig((x) => nearPole(Math.tan(x), x), tanPi),
  Cot: unary((x) => nearPole(1 / Math.tan(x), x)),
  Sec: unary((x) => nearPole(1 / Math.cos(x), x)),
  Csc: unary((x) => nearPole(1 / Math.sin(x), x)),
  Arcsin: unary(Math.asin),
  Arccos: unary(Math.acos),
  Arctan: unary(Math.atan),
  Arccot: unary((x) => Math.PI / 2 - Math.atan(x)),
  Arcsec: unary((x) => Math.acos(1 / x)),
  Arccsc: unary((x) => Math.asin(1 / x)),
  Arctan2: binary(Math.atan2),
  Sinh: unary(Math.sinh),
  Cosh: unary(Math.cosh),
  Tanh: unary(Math.tanh),
  Coth: unary((x) => Math.cosh(x) / Math.sinh(x)),
  Sech: unary((x) => 1 / Math.cosh(x)),
  Csch: unary((x) => 1 / Math.sinh(x)),
  Arsinh: unary(Math.asinh),
  Arcosh: unary(Math.acosh),
  Artanh: unary(Math.atanh),
  Arcoth: unary((x) => Math.atanh(1 / x)),
  Arsech: unary((x) => (x === 0 ? Infinity : Math.acosh(1 / x))),
  Arcsch: unary((x) => Math.asinh(1 / x)),
  Boole: (ops) => {
    const test = logical(one(ops));
    return number((v) => (test(v) ? 1 : 0));
  },
  If: (ops) => {
    if (ops.length !== 2 && ops.length !== 3) throw new Unsupported();
    const test = logical(ops[0]!);
    const then = numeric(ops[1]!);
    const otherwise = ops[2] ? numeric(ops[2]) : constantRun(Number.NaN);
    return number((v) => (test(v) ? then(v) : otherwise(v)));
  },
  Which: which,
  Less: compare((a, b) => a < b),
  LessEqual: compare((a, b) => a <= b),
  Greater: compare((a, b) => a > b),
  GreaterEqual: compare((a, b) => a >= b),
  Equal: compare((a, b) => a === b),
  NotEqual: compare((a, b) => a !== b, true),
  And: (ops) => {
    const tests = ops.map(logical);
    return boolean((v) => tests.every((test) => test(v)));
  },
  Or: (ops) => {
    const tests = ops.map(logical);
    return boolean((v) => tests.some((test) => test(v)));
  },
  Not: (ops) => {
    const test = logical(one(ops));
    return boolean((v) => !test(v));
  },
};

// ------------------------------------------------------------------ numbers

/**
 * A power of a negative number to a fraction with an odd bottom is real:
 * (−8)^(1/3) is −2 and (−8)^(2/3) is 4. As in `compile`, the exponent counts
 * as a fraction p/q when it's that fraction to within a few units in the last place.
 */
function negativePower(base: number, exponent: number): number | undefined {
  if (!(base < 0) || !Number.isFinite(base) || !Number.isFinite(exponent) || Number.isInteger(exponent))
    return undefined;
  const fraction = asFraction(exponent);
  if (!fraction) return undefined;
  const [p, q] = fraction;
  if (q % 2 === 0) return undefined;
  const value = Math.pow(-base, exponent);
  if (!Number.isFinite(value)) return undefined;
  return p % 2 === 0 ? value : -value;
}

/** The fraction a number is, to within machine precision, by continued fractions; or nothing. */
function asFraction(n: number): [number, number] | undefined {
  const tolerance = Math.max(Number.MIN_VALUE, Math.abs(n) * 4 * Number.EPSILON, Math.abs(n) * 1e-16);
  let x = n;
  let a = Math.floor(x);
  let [p0, q0, p1, q1] = [1, 0, a, 1];
  if (Math.abs(p1 / q1 - n) > tolerance) {
    while (x - a > 1e-15 * q1 * q1) {
      x = 1 / (x - a);
      a = Math.floor(x);
      [p0, p1] = [p1, p0 + a * p1];
      [q0, q1] = [q1, q0 + a * q1];
      if (Math.abs(p1 / q1 - n) <= tolerance) break;
    }
  }
  if (!Number.isFinite(p1) || !Number.isFinite(q1) || q1 === 0) return undefined;
  if (Math.abs(p1 / q1 - n) > tolerance) return undefined;
  if ((12 / Math.PI ** 2) * q1 * q1 * tolerance > 1e-4) return undefined;
  return [p1, q1];
}

/** a^b as `compile` works it out: 0^0 isn't defined, and negative bases follow `negativePower`. */
function pow(a: number, b: number): number {
  if (a === 0 && b === 0) return Number.NaN;
  if (a < 0) {
    const value = negativePower(a, b);
    if (value !== undefined) return value;
  }
  return Math.pow(a, b);
}

/** The nth root: odd roots of negatives are negative, as `compile` works them out. */
function rootOf(a: number, n: number): number {
  if (a < 0 && Number.isInteger(n) && n % 2 !== 0) return -Math.pow(-a, 1 / n);
  if (a < 0) {
    const value = negativePower(a, 1 / n);
    if (value !== undefined) return value;
  }
  return Math.pow(a, 1 / n);
}

const MOST = 2 ** 40;
const CLOSE = 100 * 2 ** -53;

/**
 * tan, cot, sec and csc next to a pole, as `compile` gives them: a value so
 * large that it can only come from rounding near the pole is Infinity, so a
 * graph breaks there.
 */
function nearPole(value: number, x: number): number {
  const infinite = value === Infinity || value === -Infinity;
  if (infinite && x !== 0 && Math.abs(x) < Math.PI / 2) return value;
  const size = Math.abs(x);
  if (infinite || Math.abs(value) * (size < MOST ? size : MOST) * CLOSE >= 1) return Infinity;
  return value;
}

const HALF_SQRT3 = Math.sqrt(3) / 2;

/**
 * cos(πt) and sin(πt), exact at multiples of 1/2, 1/4 and 1/6 (written into
 * `out`, so nothing is allocated while plotting).
 */
function cosSinPi(t: number, out: [number, number]): [number, number] {
  const reduced = t - 2 * Math.round(t / 2);
  const quarter = Math.round(2 * reduced);
  const rest = reduced - quarter / 2;
  const size = Math.abs(rest);
  let c: number;
  let s: number;
  if (rest === 0) [c, s] = [1, 0];
  else if (size === 0.25) [c, s] = [Math.SQRT1_2, rest < 0 ? -Math.SQRT1_2 : Math.SQRT1_2];
  else if (size === 1 / 6) [c, s] = [HALF_SQRT3, rest < 0 ? -0.5 : 0.5];
  else [c, s] = [Math.cos(Math.PI * rest), Math.sin(Math.PI * rest)];
  switch (((quarter % 4) + 4) % 4) {
    case 0:
      [out[0], out[1]] = [c, s];
      break;
    case 1:
      [out[0], out[1]] = [-s, c];
      break;
    case 2:
      [out[0], out[1]] = [-c, -s];
      break;
    default:
      [out[0], out[1]] = [s, -c];
  }
  if (out[0] === 0) out[0] = 0;
  if (out[1] === 0) out[1] = 0;
  return out;
}

const scratch: [number, number] = [0, 0];

function sinPi(t: number): number {
  return cosSinPi(t, scratch)[1];
}

function cosPi(t: number): number {
  return cosSinPi(t, scratch)[0];
}

function tanPi(t: number): number {
  const [c, s] = cosSinPi(t, scratch);
  return c === 0 ? Infinity : s === 0 ? 0 : s / c;
}

/**
 * Mod and Remainder in compiled code only take numbers it can hold exactly;
 * beyond them the whole expression has no value (compiled code throws).
 */
function checkExact(n: number): void {
  if (n > Number.MAX_SAFE_INTEGER || n < -Number.MAX_SAFE_INTEGER) throw new BeyondExact();
}

/** a mod b, with the sign of b (−1 mod 3 is 2). */
function floorMod(a: number, b: number): number {
  checkExact(a);
  checkExact(b);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return ((a % b) + b) % b;
  const r = a % b;
  return r === 0 ? 0 : r < 0 !== b < 0 ? (r + b) % b : r;
}

function remainder(a: number, b: number): number {
  checkExact(a);
  checkExact(b);
  return a - b * Math.round(a / b);
}

function gamma(x: number): number {
  return Number.isInteger(x) && x <= 0 ? Infinity : gammaOf(x);
}

function factorial(x: number): number {
  if (!Number.isInteger(x)) return gammaOf(x + 1);
  if (x < 0) return Infinity;
  if (x > 170) return Infinity;
  let total = 1;
  for (let i = 2; i <= x; i++) total *= i;
  return total;
}
