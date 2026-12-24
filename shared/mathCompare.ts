/**
 * Whether two answers are the same math, by the shape of what was written and by numbers: no computer algebra (the
 * app's engine is about 6 MB, too big and slow to start for the Worker). The same function runs on the device and on
 * the server.
 *
 * "different" is said only with a witness: a value where they plainly disagree. Anything else that isn't clearly the
 * same is "unsure", which the checking calls "needs a look" and never "wrong". The work is bounded by a budget.
 */
import { readAnswer, type Answer, type MathNode, type Relation, type Statement } from "./mathRead";

export interface CompareOptions {
  /** "equal": any form of the same value counts. "exact": written the same way (order of a sum or product aside). */
  form: "equal" | "exact";
  /** How far off a number may be. */
  tolerance: number;
}

/** "form": the right value, but not the form the teacher asked for. */
export type Comparison = "equal" | "different" | "unsure" | "form";

export interface Budget {
  left: number;
}

export const COMPARE_BUDGET = 3_000_000;

const EPSILON = 1e-9;
/** Differences between EPSILON and this (relative) may be rounding. */
const CLOSE = 1e-6;

class OutOfBudget extends Error {}

type Values = Record<string, number>;

function evaluate(node: MathNode, values: Values, budget: Budget): number {
  if (--budget.left < 0) throw new OutOfBudget();
  switch (node.t) {
    case "num":
      return node.v;
    case "const":
      return node.n === "pi" ? Math.PI : Math.E;
    case "var":
      return values[node.n] ?? Number.NaN;
    case "add":
      return node.a.reduce((sum, n) => sum + evaluate(n, values, budget), 0);
    case "mul":
      return node.a.reduce((product, n) => product * evaluate(n, values, budget), 1);
    case "div":
      return finite(evaluate(node.a[0], values, budget) / evaluate(node.a[1], values, budget));
    case "neg":
      return -evaluate(node.a[0], values, budget);
    // Degrees inside something else (sin 30°); on its own "90°" is 90 (see bare).
    case "deg":
      return (evaluate(node.a[0], values, budget) * Math.PI) / 180;
    case "pow":
      return finite(Math.pow(evaluate(node.a[0], values, budget), evaluate(node.a[1], values, budget)));
    case "fn": {
      const x = evaluate(node.a[0]!, values, budget);
      const other = node.a[1] ? evaluate(node.a[1], values, budget) : undefined;
      if (node.n === "sqrt") return Math.sqrt(x);
      if (node.n === "abs") return Math.abs(x);
      if (node.n === "sin") return Math.sin(x);
      if (node.n === "cos") return Math.cos(x);
      if (node.n === "tan") return Math.tan(x);
      if (node.n === "ln") return finite(Math.log(x));
      if (node.n === "log") return finite(other === undefined ? Math.log10(x) : Math.log(x) / Math.log(other));
      // A root: odd roots of negative numbers are real.
      if (x < 0 && other !== undefined && Math.abs(other % 2) === 1) return -Math.pow(-x, 1 / other);
      return finite(Math.pow(x, 1 / other!));
    }
  }
}

const finite = (x: number) => (Number.isFinite(x) ? x : Number.NaN);

/** An answer that is only a number of degrees is that number. */
const bare = (node: MathNode): MathNode =>
  node.t === "deg" ? node.a[0] : node.t === "neg" && node.a[0].t === "deg" ? { t: "neg", a: [node.a[0].a[0]] } : node;

function variables(node: MathNode, into = new Set<string>()): Set<string> {
  if (node.t === "var") into.add(node.n);
  else if ("a" in node) for (const child of node.a) variables(child, into);
  return into;
}

const lettersOf = (s: Statement) => (s.kind === "expr" ? variables(s.e) : variables(s.r, variables(s.l)));

// Points to try: not whole, not symmetric, some small and some large, the same every time.
const SAMPLES = Array.from({ length: 24 }, (_, i) => {
  const t = (Math.sin((i + 1) * 12.9898) * 43758.5453) % 1;
  return (i % 2 ? 1 : -1) * (0.0137 + Math.abs(t) * (i < 12 ? 3 : 9));
});

const point = (letters: string[], i: number): Values =>
  Object.fromEntries(letters.map((letter, j) => [letter, SAMPLES[(i + j * 7) % SAMPLES.length]!]));

type Close = "same" | "maybe" | "apart";

function closeness(a: number, b: number, tolerance: number): Close {
  const gap = Math.abs(a - b);
  const size = Math.max(1, Math.abs(a), Math.abs(b));
  if (gap <= Math.max(tolerance, EPSILON * size) + Number.EPSILON * size * 8) return "same";
  return gap <= CLOSE * size ? "maybe" : "apart";
}

function values(a: MathNode, b: MathNode, options: CompareOptions, budget: Budget): Comparison {
  const letters = [...variables(a, variables(b))];
  if (letters.length === 0) {
    const [x, y] = [evaluate(a, {}, budget), evaluate(b, {}, budget)];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return "unsure";
    const close = closeness(x, y, options.tolerance);
    return close === "same" ? "equal" : close === "maybe" ? "unsure" : "different";
  }
  let both = 0;
  let doubt = false;
  for (let i = 0; i < SAMPLES.length; i++) {
    const at = point(letters, i);
    const [x, y] = [evaluate(a, at, budget), evaluate(b, at, budget)];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      both++;
      const close = closeness(x, y, options.tolerance);
      // With a tolerance, rounded coefficients drift further the further out: that is a doubt, not a mistake.
      if (close === "apart" && Math.abs(x - y) > options.tolerance * (1 + Math.max(...Object.values(at).map(Math.abs))))
        return "different";
      if (close !== "same") doubt = true;
    } else if (Number.isFinite(x) !== Number.isFinite(y)) doubt = true;
  }
  return both >= 6 && !doubt ? "equal" : "unsure";
}

/** left − right. */
const side = (s: { l: MathNode; r: MathNode }): MathNode => ({ t: "add", a: [s.l, { t: "neg", a: [s.r] }] });

/** True if one is the other times a number that isn't 0 (a positive one, when `positive`). */
function proportional(a: MathNode, b: MathNode, letters: string[], positive: boolean, budget: Budget): boolean {
  let ratio: number | undefined;
  let count = 0;
  for (let i = 0; i < SAMPLES.length; i++) {
    const at = point(letters, i);
    const [x, y] = [evaluate(a, at, budget), evaluate(b, at, budget)];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (Number.isFinite(x) !== Number.isFinite(y)) return false;
      continue;
    }
    if (Math.abs(x) < 1e-7 || Math.abs(y) < 1e-7) {
      if (Math.abs(x) > 1e-6 || Math.abs(y) > 1e-6) return false;
      continue;
    }
    const here = y / x;
    ratio ??= here;
    if (Math.abs(here - ratio) > EPSILON * 100 * Math.max(1, Math.abs(ratio))) return false;
    count++;
  }
  return count >= 4 && ratio !== undefined && Math.abs(ratio) > 1e-9 && (!positive || ratio > 0);
}

// Where to look for where something is zero: finely near 0, then further and further out.
const SCAN = [
  ...Array.from({ length: 161 }, (_, i) => (i - 80) * 0.5 + 0.0031),
  ...[50, 75, 100, 150, 200, 300, 400, 500, 750, 1000, 2000, 5000, 1e4, 1e5, 1e6].flatMap((x) => [x, -x]),
].sort((x, y) => x - y);

/** Where `f` crosses zero in one letter, the others held. */
function zeros(f: (x: number) => number): number[] {
  const found: number[] = [];
  let before = f(SCAN[0]!);
  for (let i = 1; i < SCAN.length && found.length < 4; i++) {
    const after = f(SCAN[i]!);
    if (Number.isFinite(before) && Number.isFinite(after) && before !== 0 && Math.sign(before) !== Math.sign(after)) {
      let [low, high, atLow] = [SCAN[i - 1]!, SCAN[i]!, before];
      for (let step = 0; step < 80; step++) {
        const middle = (low + high) / 2;
        const value = f(middle);
        if (value === 0) [low, high] = [middle, middle];
        else if (Math.sign(value) === Math.sign(atLow)) [low, atLow] = [middle, value];
        else high = middle;
      }
      const root = (low + high) / 2;
      // A jump (1/x) is not a zero.
      if (Math.abs(f(root)) < 1e-6 * Math.max(1, Math.abs(root))) found.push(root);
    }
    before = after;
  }
  return found;
}

/** The places where either side is zero: for each letter, with the others held at a few values. */
function boundaries(f: MathNode, letters: string[], budget: Budget): Values[] {
  const places: Values[] = [];
  for (const letter of letters) {
    for (let i = 0; i < (letters.length > 1 ? 3 : 1); i++) {
      const held = point(letters, i * 5 + 1);
      for (const root of zeros((x) => evaluate(f, { ...held, [letter]: x }, budget))) {
        places.push({ ...held, [letter]: root });
      }
    }
  }
  return places;
}

/** Zero here, allowing for rounding. */
const nearZero = (value: number, at: Values) =>
  Math.abs(value) <= 1e-7 * Math.max(1, ...Object.values(at).map(Math.abs));

function equations(a: MathNode, b: MathNode, letters: string[], budget: Budget): Comparison {
  if (proportional(a, b, letters, false, budget)) return "equal";
  // A witness: a solution of one that plainly isn't a solution of the other.
  for (const [f, g] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const at of boundaries(f, letters, budget)) {
      const value = evaluate(g, at, budget);
      const size = Math.max(1, ...Object.values(at).map(Math.abs));
      if (Number.isFinite(value) && Math.abs(value) > 1e-4 * size) return "different";
    }
  }
  return "unsure";
}

/** Each inequality as "f > 0", "f >= 0" or "f != 0". */
function positive(s: { op: Relation; l: MathNode; r: MathNode }): { f: MathNode; op: ">" | ">=" | "!=" } {
  if (s.op === "<") return { f: side({ l: s.r, r: s.l }), op: ">" };
  if (s.op === "<=") return { f: side({ l: s.r, r: s.l }), op: ">=" };
  return { f: side(s), op: s.op as ">" | ">=" | "!=" };
}

function inequalities(
  a: { op: Relation; l: MathNode; r: MathNode },
  b: { op: Relation; l: MathNode; r: MathNode },
  letters: string[],
  budget: Budget,
): Comparison {
  const [x, y] = [positive(a), positive(b)];
  const holds = (side: typeof x, at: Values): boolean | null => {
    const value = evaluate(side.f, at, budget);
    if (!Number.isFinite(value)) return null;
    const zero = nearZero(value, at);
    return side.op === "!=" ? !zero : side.op === ">" ? !zero && value > 0 : zero || value > 0;
  };
  const places = [
    ...SAMPLES.map((_, i) => point(letters, i)),
    ...boundaries(x.f, letters, budget),
    ...boundaries(y.f, letters, budget),
  ];
  let tried = 0;
  for (const at of places) {
    const [p, q] = [holds(x, at), holds(y, at)];
    if (p === null || q === null) continue;
    tried++;
    if (p !== q) return "different";
  }
  const same = x.op === y.op && proportional(x.f, y.f, letters, x.op !== "!=", budget);
  return tried >= 6 && same ? "equal" : "unsure";
}

/** A letter alone on one side: "x = 5" gives the letter and 5. */
function named(s: Statement): { letter: string; value: MathNode } | null {
  if (s.kind !== "rel" || s.op !== "=") return null;
  for (const [one, other] of [
    [s.l, s.r],
    [s.r, s.l],
  ] as const) {
    if (one.t === "var" && !variables(other).has(one.n)) return { letter: one.n, value: other };
  }
  return null;
}

/** The statement written one way, for "exact": a sum's and a product's parts in any order. */
function shape(node: MathNode): string {
  if (node.t === "num") return String(node.v);
  if (node.t === "var" || node.t === "const") return node.n;
  if (node.t === "neg") {
    const inner = node.a[0];
    return inner.t === "num" ? String(-inner.v) : `neg(${shape(inner)})`;
  }
  const flat = (n: MathNode): MathNode[] => (n.t === node.t ? (n as { a: MathNode[] }).a.flatMap(flat) : [n]);
  if (node.t === "add" || node.t === "mul") return `${node.t}(${flat(node).map(shape).sort().join(",")})`;
  return `${node.t === "fn" ? node.n : node.t}(${node.a.map(shape).join(",")})`;
}

function statementShape(s: Statement): string {
  if (s.kind === "expr") return shape(bare(s.e));
  const flip: Partial<Record<Relation, Relation>> = { ">": "<", ">=": "<=" };
  const [op, l, r] = flip[s.op] ? [flip[s.op]!, s.r, s.l] : [s.op, s.l, s.r];
  const sides = [shape(bare(l)), shape(bare(r))];
  if (op === "=" || op === "!=") sides.sort();
  return `${op}(${sides.join(",")})`;
}

const isNumber = (node: MathNode): boolean => node.t === "num" || (node.t === "neg" && isNumber(node.a[0]));

function statements(given: Statement, key: Statement, options: CompareOptions, budget: Budget): Comparison {
  // "x = 5" for "5", and "5" for "x = 5".
  const g = named(given);
  const k = named(key);
  if (given.kind === "rel" && key.kind === "expr" && g && !variables(key.e).has(g.letter)) {
    return statements({ kind: "expr", e: g.value }, key, options, budget);
  }
  if (given.kind === "expr" && k && variables(k.value).size === 0) {
    return statements(given, { kind: "expr", e: k.value }, options, budget);
  }
  if (given.kind !== key.kind) return "unsure";
  // A letter the teacher's answer doesn't use may be a unit or a slip of the finger.
  const known = lettersOf(key);
  if ([...lettersOf(given)].some((letter) => !known.has(letter))) return "unsure";

  let result: Comparison;
  if (given.kind === "expr" && key.kind === "expr") result = values(bare(given.e), bare(key.e), options, budget);
  else {
    const [a, b] = [given, key] as [Statement & { kind: "rel" }, Statement & { kind: "rel" }];
    const letters = [...known];
    // "x = 3.14" within a tolerance of "x = π".
    if (g && k && g.letter === k.letter && variables(k.value).size === 0 && variables(g.value).size === 0) {
      result = values(bare(g.value), bare(k.value), options, budget);
    } else if (a.op === "=" || b.op === "=") {
      result = a.op === b.op ? equations(side(a), side(b), letters, budget) : "different";
    } else if ((a.op === "!=") !== (b.op === "!=")) result = "different";
    else result = inequalities(a, b, letters, budget);
  }
  if (options.form === "equal" || result === "different") return result;
  if (statementShape(given) === statementShape(key)) return "equal";
  // Numbers within the tolerance are written "the same way".
  const number = (s: Statement) => (s.kind === "expr" ? bare(s.e) : (named(s)?.value ?? null));
  const [x, y] = [number(given), number(key)];
  if (result === "equal" && x && y && isNumber(x) && isNumber(y)) return "equal";
  return result === "equal" ? "form" : "unsure";
}

/** Each of the key's matched by one of those given, in any order. */
function lists(given: Statement[], key: Statement[], options: CompareOptions, budget: Budget): Comparison {
  const unique = (list: Statement[]) => [...new Map(list.map((s) => [statementShape(s), s])).values()];
  const [left, right] = [unique(given), unique(key)];
  if (left.length !== right.length) return "different";
  const free = [...left];
  let form = false;
  let unsure = false;
  for (const wanted of right) {
    const results = free.map((s) => statements(s, wanted, options, budget));
    const at = [results.indexOf("equal"), results.indexOf("form"), results.indexOf("unsure")].find((i) => i >= 0);
    if (at === undefined) return "different";
    form ||= results[at] === "form";
    unsure ||= results[at] === "unsure";
    free.splice(at, 1);
  }
  return unsure ? "unsure" : form ? "form" : "equal";
}

function compareParsed(given: Answer, key: Answer, options: CompareOptions, budget: Budget): Comparison {
  if (given.kind === "tuple" || key.kind === "tuple") {
    if (given.kind !== "tuple" || key.kind !== "tuple") return "unsure";
    if (given.items.length !== key.items.length) return "different";
    const results = given.items.map((e, i) =>
      statements({ kind: "expr", e }, { kind: "expr", e: key.items[i]! }, options, budget),
    );
    return (["different", "unsure", "form"] as const).find((r) => results.includes(r)) ?? "equal";
  }
  if (given.kind === "one" && key.kind === "one") return statements(given.s, key.s, options, budget);
  const all = (answer: Answer & { kind: "one" | "list" }) => (answer.kind === "one" ? [answer.s] : answer.items);
  // One equation may have all the answers of a list in it (x² = 4): not decided by counting.
  const [list, one] = given.kind === "list" ? [given, key] : [key as Answer & { kind: "list" }, given];
  if (one.kind === "one" && list.kind === "list") {
    const single = one.s;
    if (single.kind === "rel" && !named(single)) return "unsure";
  }
  return lists(all(given), all(key), options, budget);
}

/** Two answers already read. One comparison spends no more than its own budget, out of the one given. */
export function compareRead(given: Answer, key: Answer, options: CompareOptions, budget: Budget): Comparison {
  const spend = { left: Math.min(budget.left, COMPARE_BUDGET) };
  const before = spend.left;
  try {
    return compareParsed(given, key, options, spend);
  } catch (error) {
    if (error instanceof OutOfBudget) return "unsure";
    throw error;
  } finally {
    budget.left -= before - Math.max(0, spend.left);
  }
}

/** A tree's value with these letters; NaN where it has none, or once the budget is spent. */
export function mathValue(node: MathNode, values: Record<string, number>, budget: Budget): number {
  try {
    return evaluate(node, values, budget);
  } catch (error) {
    if (error instanceof OutOfBudget) return Number.NaN;
    throw error;
  }
}

/** Whether what was typed is the same math as the key. */
export function compareMath(
  given: string,
  key: string,
  options: CompareOptions,
  budget: Budget = { left: COMPARE_BUDGET },
): Comparison {
  const [g, k] = [readAnswer(given), readAnswer(key)];
  return g && k ? compareRead(g, k, options, budget) : "unsure";
}
