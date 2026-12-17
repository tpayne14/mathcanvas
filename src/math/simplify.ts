/**
 * Step by step on an expression with no equals sign (owner list 17 December 2026, T9): simplifying it. The student
 * writes each line and MathCanvas checks that it is worth the same as the line before (evaluated at a few made-up
 * values), and gives hints: multiply out parentheses, then multiply numbers and add exponents inside one term, then
 * put like terms together, until nothing more applies. The moves work on the expression as it was written, so a hint's
 * next line is one small step, not the whole answer. Pure.
 *
 * Expressions are read as polynomials (whole-number powers of letters, fractions of numbers): 2(x + 3) − x,
 * 3x + 4 − x + 1, x²·x³. Anything else (roots, letters in a denominator) can still be checked, but has no hints.
 */
import { compileNumber, readMathAsTyped, unknownsOf } from "./functions";
import type { Phrase, StepCheck } from "./solving";

type Json = unknown;

const RELATION_HEADS = new Set(["Equal", "Less", "LessEqual", "Greater", "GreaterEqual", "NotEqual", "And", "Or"]);

const headOf = (node: Json): string | null => (Array.isArray(node) && typeof node[0] === "string" ? node[0] : null);
const argsOf = (node: Json): Json[] => (Array.isArray(node) ? node.slice(1) : []);
const m = (latex: string) => ({ math: latex });

/** Parentheses around a whole expression don't change it. */
function unwrapped(node: Json): Json {
  let n = node;
  while (headOf(n) === "Delimiter" && argsOf(n).length === 1) n = argsOf(n)[0];
  return n;
}

export type ExpressionRead =
  | { readonly ok: true; readonly json: Json; readonly letters: readonly string[] }
  | { readonly ok: false; readonly message: Phrase };

const readCache = new Map<string, ExpressionRead>();

/** An expression (anything readable as math that is not an equation or inequality), or why it isn't one. */
export function readExpression(latex: string): ExpressionRead {
  const key = latex.trim();
  const hit = readCache.get(key);
  if (hit) return hit;
  const result = readUncached(key);
  if (readCache.size > 500) readCache.clear();
  readCache.set(key, result);
  return result;
}

function readUncached(latex: string): ExpressionRead {
  if (!latex) return { ok: false, message: ["Write a line first, like 3x + 4 − x + 1."] };
  const raw = readMathAsTyped(latex);
  if (raw === null)
    return { ok: false, message: ["MathCanvas couldn't read this as math. Check it for a missing number or bracket."] };
  const json = unwrapped(raw);
  if (RELATION_HEADS.has(headOf(json) ?? "") || JSON.stringify(json).includes('"Equal"'))
    return { ok: false, message: ["This line has an equals sign or a comparison. Here, every line is an expression."] };
  let letters: string[];
  try {
    letters = [...unknownsOf(json)].sort();
  } catch {
    return { ok: false, message: ["MathCanvas couldn't read this as math."] };
  }
  return { ok: true, json, letters };
}

/** Whether a line is an expression (no equals sign or comparison) that can be simplified step by step. */
export const isExpression = (latex: string): boolean => readExpression(latex).ok;

// ------------------------------------------------------------------ polynomials

/** A number times letters to whole powers: 3x²y is { coef: 3, vars: { x: 2, y: 1 } }. */
interface Mono {
  readonly coef: number;
  readonly vars: Readonly<Record<string, number>>;
}
type Poly = readonly Mono[];

const key = (vars: Readonly<Record<string, number>>) =>
  Object.keys(vars)
    .sort()
    .map((v) => `${v}^${vars[v]}`)
    .join("*");

const tidyNumber = (n: number) => Math.round(n * 1e9) / 1e9;

/** Terms with the same letters put together; zeros dropped. Biggest degree first, then by letter. */
function normalize(poly: Poly): Poly {
  const sums = new Map<string, Mono>();
  for (const t of poly) {
    const k = key(t.vars);
    const was = sums.get(k);
    sums.set(k, { coef: (was?.coef ?? 0) + t.coef, vars: t.vars });
  }
  const degree = (t: Mono) => Object.values(t.vars).reduce((a, b) => a + b, 0);
  return [...sums.values()]
    .map((t) => ({ coef: tidyNumber(t.coef), vars: t.vars }))
    .filter((t) => t.coef !== 0)
    .sort((a, b) => degree(b) - degree(a) || key(a.vars).localeCompare(key(b.vars)));
}

const monoTimes = (a: Mono, b: Mono): Mono => {
  const vars: Record<string, number> = { ...a.vars };
  for (const [v, e] of Object.entries(b.vars)) vars[v] = (vars[v] ?? 0) + e;
  return { coef: a.coef * b.coef, vars };
};

const polyTimes = (a: Poly, b: Poly): Poly => a.flatMap((x) => b.map((y) => monoTimes(x, y)));

/** An expression as a polynomial, or null if it is anything else. */
function polyOf(node: Json): Poly | null {
  if (typeof node === "number") return Number.isFinite(node) ? [{ coef: node, vars: {} }] : null;
  if (typeof node === "string") return /^[a-zA-Z]$/.test(node) ? [{ coef: 1, vars: { [node]: 1 } }] : null;
  if (node !== null && typeof node === "object" && !Array.isArray(node) && "num" in node) {
    const v = Number((node as { num: unknown }).num);
    return Number.isFinite(v) ? [{ coef: v, vars: {} }] : null;
  }
  const head = headOf(node);
  const args = argsOf(node);
  switch (head) {
    case "Delimiter":
      return args.length === 1 ? polyOf(args[0]) : null;
    case "Add": {
      const parts = args.map(polyOf);
      return parts.every((p) => p) ? parts.flatMap((p) => p!) : null;
    }
    case "Subtract": {
      const first = polyOf(args[0]);
      const rest = args.slice(1).map(polyOf);
      if (!first || !rest.every((p) => p)) return null;
      return [...first, ...rest.flatMap((p) => p!.map((t) => ({ ...t, coef: -t.coef })))];
    }
    case "Negate": {
      const p = args.length === 1 ? polyOf(args[0]) : null;
      return p ? p.map((t) => ({ ...t, coef: -t.coef })) : null;
    }
    case "Multiply":
    case "InvisibleOperator": {
      let out: Poly = [{ coef: 1, vars: {} }];
      for (const a of args) {
        const p = polyOf(a);
        if (!p) return null;
        out = polyTimes(out, p);
      }
      return out;
    }
    case "Power":
    case "Square": {
      const base = polyOf(args[0]);
      const exponent = head === "Square" ? null : polyOf(args[1]);
      const n =
        head === "Square"
          ? 2
          : exponent?.length === 1 && !Object.keys(exponent[0]!.vars).length
            ? exponent[0]!.coef
            : NaN;
      if (!base || !Number.isInteger(n) || n < 0 || n > 6) return null;
      let out: Poly = [{ coef: 1, vars: {} }];
      for (let i = 0; i < n; i++) out = polyTimes(out, base);
      return out;
    }
    case "Divide":
    case "Rational": {
      const top = polyOf(args[0]);
      const bottom = polyOf(args[1]);
      if (!top || !bottom || bottom.length !== 1 || Object.keys(bottom[0]!.vars).length || bottom[0]!.coef === 0)
        return null;
      return top.map((t) => ({ ...t, coef: t.coef / bottom[0]!.coef }));
    }
    default:
      return null;
  }
}

// ------------------------------------------------------------------ writing math

/** A fraction p/q with a small bottom number, if the number is one. */
function asFraction(v: number): [number, number] | null {
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(v * q);
    if (Math.abs(v - p / q) < 1e-9) return [p, q];
  }
  return null;
}

/** A positive number as LaTeX: 3, 0.5 or \frac{1}{2}. */
function numberLatex(v: number): string {
  const f = asFraction(v);
  if (f && f[1] > 1) return `\\frac{${f[0]}}{${f[1]}}`;
  return String(tidyNumber(v));
}

/** A term without its sign: 6, x, 2x, 3x^{2}. */
function monoLatex(t: Mono): string {
  const abs = Math.abs(t.coef);
  const letters = Object.keys(t.vars)
    .sort()
    .map((v) => (t.vars[v] === 1 ? v : `${v}^{${t.vars[v]}}`))
    .join("");
  if (!letters) return numberLatex(abs);
  return `${abs === 1 ? "" : numberLatex(abs)}${letters}`;
}

/** Signed terms written one after the other: 2x+6-x. */
function joinTerms(terms: readonly { readonly sign: 1 | -1; readonly latex: string }[]): string {
  if (!terms.length) return "0";
  return terms.map((t, i) => (i === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? "-" : "+") + t.latex).join("");
}

const monoTerm = (t: Mono) => ({ sign: (t.coef < 0 ? -1 : 1) as 1 | -1, latex: monoLatex(t) });

/** A polynomial as simple as it can be written: 2x+5. */
export function polyLatex(poly: Poly): string {
  return joinTerms(normalize(poly).map(monoTerm));
}

/** An expression as it was written, as LaTeX. Only the shapes the hints keep. */
function nodeLatex(node: Json): string {
  if (typeof node === "number") return String(node);
  if (typeof node === "string") return node;
  if (node !== null && typeof node === "object" && !Array.isArray(node) && "num" in node)
    return String((node as { num: unknown }).num);
  const args = argsOf(node);
  switch (headOf(node)) {
    case "Delimiter":
      return `\\left(${args.map(nodeLatex).join(",")}\\right)`;
    case "Add":
      return joinTerms(termsOf(node).map((t) => ({ sign: t.sign, latex: nodeLatex(t.node) })));
    case "Subtract":
      return joinTerms(termsOf(node).map((t) => ({ sign: t.sign, latex: nodeLatex(t.node) })));
    case "Negate":
      return `-${nodeLatex(args[0])}`;
    case "Multiply":
      return args.map(nodeLatex).join("\\cdot ");
    case "InvisibleOperator":
      return args.map(nodeLatex).join("");
    case "Divide":
    case "Rational":
      return `\\frac{${nodeLatex(args[0])}}{${nodeLatex(args[1])}}`;
    case "Power":
      return `${nodeLatex(args[0])}^{${nodeLatex(args[1])}}`;
    case "Square":
      return `${nodeLatex(args[0])}^{2}`;
    case "Sqrt":
      return `\\sqrt{${nodeLatex(args[0])}}`;
    default:
      return "";
  }
}

// ------------------------------------------------------------------ moves

interface Term {
  readonly sign: 1 | -1;
  readonly node: Json;
}

/** An expression's terms as written: 3x + 4 − x + 1 is 3x, 4, −x and 1. Parentheses stay one term. */
function termsOf(node: Json, sign: 1 | -1 = 1, out: Term[] = []): Term[] {
  const head = headOf(node);
  const args = argsOf(node);
  if (head === "Add") for (const a of args) termsOf(a, sign, out);
  else if (head === "Subtract" && args.length >= 2) {
    termsOf(args[0], sign, out);
    for (const a of args.slice(1)) termsOf(a, sign === 1 ? -1 : 1, out);
  } else if (head === "Negate" && args.length === 1) termsOf(args[0], sign === 1 ? -1 : 1, out);
  else out.push({ sign, node });
  return out;
}

const isNumberNode = (n: Json) => typeof n === "number" || (n !== null && typeof n === "object" && !Array.isArray(n));

/** A term's factors if it is a product (3x is 3 and x), else just the term. */
function factorsOf(node: Json): Json[] {
  const head = headOf(node);
  return head === "Multiply" || head === "InvisibleOperator" ? argsOf(node).flatMap(factorsOf) : [node];
}

/** A sum in parentheses: (x + 3), (x − 1). */
function parenthesizedSum(node: Json): Json | null {
  if (headOf(node) !== "Delimiter" || argsOf(node).length !== 1) return null;
  const inner = argsOf(node)[0];
  const h = headOf(inner);
  return h === "Add" || h === "Subtract" ? inner : null;
}

interface Move {
  readonly kind: "distribute" | "tidy" | "combine" | "whole";
  readonly nudge: Phrase;
  readonly move: Phrase;
  readonly next: string;
}

/** The distributable term, if any: a number (or letters) times a sum in parentheses, or a sum with only a sign. */
function distribution(terms: readonly Term[]): { index: number; factor: Poly; sum: Json; sign: 1 | -1 } | null {
  for (let i = 0; i < terms.length; i++) {
    const t = terms[i]!;
    const factors = factorsOf(t.node);
    const at = factors.findIndex((f) => parenthesizedSum(f));
    if (at < 0) continue;
    const others = factors.filter((_, j) => j !== at).map(polyOf);
    if (!others.every((p) => p)) continue;
    const factor = others.reduce<Poly>((acc, p) => polyTimes(acc, p!), [{ coef: 1, vars: {} }]);
    return { index: i, factor, sum: parenthesizedSum(factors[at])!, sign: t.sign };
  }
  return null;
}

/** Whether a term is a product or sum of numbers and letters that can be written shorter: 2·3, x²·x³, 2x·3x. */
function needsTidying(node: Json): boolean {
  const head = headOf(node);
  if (parenthesizedSum(node)) return false;
  const poly = polyOf(node);
  if (!poly || poly.length !== 1) return false;
  if (head === "Delimiter") return true;
  if (head === "Multiply" || head === "InvisibleOperator") {
    const factors = factorsOf(node);
    const numbers = factors.filter(isNumberNode).length;
    const seen = new Set<string>();
    for (const f of factors) {
      const name =
        typeof f === "string" ? f : headOf(f) === "Power" && typeof argsOf(f)[0] === "string" ? argsOf(f)[0] : null;
      if (typeof name === "string") {
        if (seen.has(name)) return true;
        seen.add(name);
      }
    }
    // More than one number, or a number that is not the first factor, or something besides numbers and letters.
    return numbers > 1 || (numbers === 1 && !isNumberNode(factors[0])) || factors.some((f) => polyOf(f)?.length !== 1);
  }
  if (head === "Power") {
    const base = argsOf(node)[0];
    return typeof base !== "string";
  }
  // Numbers only, other than a plain number or a simple fraction: 6 ÷ 3, 2 + 3 inside a product.
  if (!Object.keys(poly[0]!.vars).length && (head === "Divide" || head === "Rational")) {
    return !argsOf(node).every(isNumberNode) || (asFraction(poly[0]!.coef)?.[1] ?? 0) === 1;
  }
  return false;
}

/** The next small step from an expression, or null when nothing more can be done (or it can't be read as a polynomial). */
export function nextMove(latex: string): Move | null {
  const read = readExpression(latex);
  if (!read.ok) return null;
  const terms = termsOf(read.json);
  const whole = polyOf(read.json);
  if (!whole) return null;

  // 1. Multiply out the first parentheses.
  const dist = distribution(terms);
  if (dist) {
    const inner = termsOf(dist.sum);
    const expanded: { sign: 1 | -1; latex: string }[] = [];
    for (const piece of inner) {
      const product = polyOf(piece.node);
      if (!product) return null;
      const made = normalize(polyTimes(dist.factor, product));
      for (const t of made) {
        const signed = t.coef * piece.sign * dist.sign;
        expanded.push(monoTerm({ coef: signed, vars: t.vars }));
      }
    }
    const next = joinTerms(
      terms.flatMap((t, i) => (i === dist.index ? expanded : [{ sign: t.sign, latex: nodeLatex(t.node) }])),
    );
    const shown = joinTerms(expanded);
    return {
      kind: "distribute",
      nudge: ["There are parentheses with something outside them. Multiply them out first."],
      move: [
        "Multiply the part outside the parentheses by every term inside. That part of the line becomes ",
        m(shown),
        ".",
      ],
      next,
    };
  }

  // 2. Products and arithmetic inside one term.
  if (terms.some((t) => needsTidying(t.node))) {
    const next = joinTerms(
      terms.map((t) => {
        if (!needsTidying(t.node)) return { sign: t.sign, latex: nodeLatex(t.node) };
        const poly = normalize(polyOf(t.node)!);
        const one = poly[0] ?? { coef: 0, vars: {} };
        return { sign: (t.sign * (one.coef < 0 ? -1 : 1)) as 1 | -1, latex: monoLatex(one) };
      }),
    );
    const powers = terms.some((t) => needsTidying(t.node) && /[a-zA-Z]/.test(JSON.stringify(t.node)));
    return {
      kind: "tidy",
      nudge: [powers ? "Look at the terms made by multiplying: some can be written shorter." : "Work out the numbers."],
      move: [
        powers
          ? "Multiply the numbers, and when the same letter is multiplied by itself, add its powers. It comes to "
          : "Work out the numbers in each term. It comes to ",
        m(next),
        ".",
      ],
      next,
    };
  }

  // 3. Like terms.
  const monos = terms.map((t) => polyOf(t.node));
  if (monos.every((p) => p && p.length === 1)) {
    const seen = new Set<string>();
    let alike = false;
    for (const p of monos) {
      const k = key(p![0]!.vars);
      if (seen.has(k)) alike = true;
      seen.add(k);
    }
    if (alike) {
      const next = polyLatex(whole);
      return {
        kind: "combine",
        nudge: ["Look for terms with the same letters (and powers): they can be put together."],
        move: ["Combine like terms: add the numbers in front of the same letters. It comes to ", m(next), "."],
        next,
      };
    }
  }
  return null;
}

// ------------------------------------------------------------------ checking

/** Made-up values, odd ones so nothing cancels by chance. */
const SAMPLES = [
  [1.37, -2.11, 0.73, 3.19, -1.61, 2.47, -0.59, 4.03],
  [-0.83, 2.93, -1.47, 0.61, 3.71, -2.29, 1.13, -3.37],
  [2.51, 0.37, -3.07, 1.91, -0.43, 1.29, 3.61, -1.77],
];

/** Whether two expressions are worth the same, evaluated at a few sets of values. Null if that can't be told. */
function sameValue(a: Json, b: Json, letters: readonly string[]): boolean | null {
  let fa: ((v: Record<string, number>) => number) | undefined;
  let fb: ((v: Record<string, number>) => number) | undefined;
  try {
    fa = compileNumber(a);
    fb = compileNumber(b);
  } catch {
    return null;
  }
  if (!fa || !fb) return null;
  let compared = 0;
  for (const set of SAMPLES) {
    const values = Object.fromEntries(letters.map((l, i) => [l, set[i % set.length]!]));
    const [x, y] = [fa(values), fb(values)];
    if (!Number.isFinite(x) && !Number.isFinite(y)) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (Math.abs(x - y) > 1e-9 * Math.max(1, Math.abs(x), Math.abs(y))) return false;
    compared++;
  }
  return compared > 0 ? true : null;
}

/** A line of an expression against the one before: is it worth the same? */
export function checkExpressionStep(previous: string, next: string): StepCheck {
  const after = readExpression(next);
  if (!after.ok) return { kind: "unreadable", message: after.message };
  const before = readExpression(previous);
  if (!before.ok)
    return { kind: "unchecked", message: ["The line before this one can't be read, so this one can't be checked."] };
  if (JSON.stringify(before.json) === JSON.stringify(after.json))
    return { kind: "unchanged", message: ["That's the same as the line before. Change something, then check it."] };
  const strange = after.letters.filter((n) => !before.letters.includes(n));
  if (strange.length) {
    return {
      kind: "unreadable",
      message: [
        "This line uses ",
        ...strange.flatMap((n, i) => (i ? [", ", m(n)] : [m(n)])),
        `, which ${strange.length > 1 ? "aren't" : "isn't"} in the line before.`,
      ],
    };
  }
  const letters = [...new Set([...before.letters, ...after.letters])];
  const same = sameValue(before.json, after.json, letters);
  if (same === null)
    return {
      kind: "unchecked",
      message: ["MathCanvas can't check this line: it can only compare what it can work out."],
    };
  return same
    ? { kind: "same", move: null, message: ["Yes, that is worth the same as the line before."] }
    : {
        kind: "different",
        message: ["That is not worth the same as the line before. Check each term and each sign."],
      };
}

/** A line is as simple as it gets when no move applies and it is a polynomial (or a number). */
export function isSimplified(latex: string): boolean {
  const read = readExpression(latex);
  return read.ok && polyOf(read.json) !== null && nextMove(latex) === null;
}
