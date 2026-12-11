/**
 * Systems of two equations in x and y, solved step by step (roadmap 2.8, Step A3).
 *
 * A line of the solution holds one or two equations (`systemRows.ts` says how
 * they are written). Each equation is read as a straight line, a x + b y + c = 0
 * (found by evaluating it, so any way of writing it is fine), and a line of the
 * solution has the points that lie on all its equations: nothing, one point, a
 * whole line, or the whole plane. A step is right when its points are the
 * points of the step before. So every substitution move is checked by its
 * solution set, as the one-variable steps are by theirs.
 *
 * What a system's lines are solved for is the marker {@link SYSTEM_VARIABLE}.
 */
import { compileNumber, readMathAsTyped, unknownsOf } from "./functions";
import {
  asFraction,
  hintFor,
  numberLatex,
  phraseText,
  solvedState,
  splitRelation,
  type Hint,
  type Phrase,
  type StepCheck,
} from "./solving";
import { isSystemLatex, joinRows, rowsOf } from "./systemRows";

type Json = unknown;

/** What a system's lines are "solved for": both letters. (It's the `variable` kept with the steps.) */
export const SYSTEM_VARIABLE = "system";

const m = (latex: string) => ({ math: latex });

/** Whether lines are of a system: the variable says so, or one of the two lines is written as one. */
export function isSystemSolve(variable: string, ...lines: readonly string[]): boolean {
  return variable === SYSTEM_VARIABLE || lines.some(isSystemLatex);
}

// ------------------------------------------------------------------ reading

function headOf(node: Json): string | null {
  return Array.isArray(node) && typeof node[0] === "string" ? node[0] : null;
}

function argsOf(node: Json): Json[] {
  return Array.isArray(node) ? node.slice(1) : [];
}

function unwrapped(node: Json): Json {
  let n = node;
  while (headOf(n) === "Delimiter" && argsOf(n).length === 1) n = argsOf(n)[0];
  return n;
}

function usesLetter(node: Json, letter: string): boolean {
  if (node === letter) return true;
  return Array.isArray(node) && node.slice(1).some((n) => usesLetter(n, letter));
}

const near = (a: number, b: number, tolerance = 1e-7) =>
  a === b || Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));

function tidy(v: number): number {
  const f = asFraction(v);
  const r = f ? f[0] / f[1] : v;
  return r === 0 ? 0 : r;
}

/** One equation of a line, as a straight line a x + b y + c = 0. */
export interface Row {
  readonly latex: string;
  readonly left: Json;
  readonly right: Json;
  readonly leftLatex: string;
  readonly rightLatex: string;
  readonly a: number;
  readonly b: number;
  readonly c: number;
  /** Which of x and y it uses. */
  readonly letters: readonly string[];
}

type Fail = { readonly ok: false; readonly kind: "unreadable" | "unchecked"; readonly message: Phrase };

const SAMPLES: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [2, 3],
  [-1.5, 0.5],
  [4, -2],
];

function readRow(text: string): { ok: true; row: Row } | Fail {
  const latex = text.trim();
  if (!latex)
    return { ok: false, kind: "unreadable", message: ["Write both equations of the system, like y = 2x + 1."] };
  const raw = readMathAsTyped(latex);
  if (raw === null)
    return {
      ok: false,
      kind: "unreadable",
      message: ["MathCanvas couldn't read this as math. Check it for a missing number or bracket."],
    };
  const json = unwrapped(raw);
  const args = argsOf(json);
  if (headOf(json) !== "Equal" || args.length !== 2)
    return {
      ok: false,
      kind: "unreadable",
      message: ["Each equation of a system needs one equals sign, like x + y = 7."],
    };
  const letters = [...unknownsOf(json as never)].sort();
  const other = letters.filter((l) => l !== "x" && l !== "y");
  if (other.length)
    return {
      ok: false,
      kind: "unreadable",
      message: ["A system here uses the letters x and y only, but this uses ", ...other.map((l) => m(l)), "."],
    };
  const value = compileNumber(["Subtract", args[0], args[1]] as never);
  const f = (x: number, y: number) => (value ? value({ x, y }) : NaN);
  const cc = f(0, 0);
  const a = f(1, 0) - cc;
  const b = f(0, 1) - cc;
  const linear = SAMPLES.every(([x, y]) => {
    const got = f(x, y);
    return Number.isFinite(got) && near(got, a * x + b * y + cc, 1e-6);
  });
  if (!value || !linear)
    return {
      ok: false,
      kind: "unchecked",
      message: ["MathCanvas can only check equations that make straight lines, like 2x + y = 7."],
    };
  const split = splitRelation(latex);
  return {
    ok: true,
    row: {
      latex,
      left: unwrapped(args[0]),
      right: unwrapped(args[1]),
      leftLatex: split?.left ?? latex,
      rightLatex: split?.right ?? "",
      a: tidy(a),
      b: tidy(b),
      c: tidy(cc),
      letters,
    },
  };
}

export type LineRead = { readonly ok: true; readonly rows: readonly Row[] } | Fail;

const cache = new Map<string, LineRead>();

/** A line of a system: its one or two equations. */
export function readLine(latex: string): LineRead {
  const key = latex.trim();
  const hit = cache.get(key);
  if (hit) return hit;
  const parts = rowsOf(key);
  let read: LineRead;
  if (parts.length > 2)
    read = {
      ok: false,
      kind: "unchecked",
      message: ["MathCanvas works with two equations at a time."],
    };
  else {
    const rows: Row[] = [];
    let failed: Fail | null = null;
    for (const part of parts) {
      const one = readRow(part);
      if (!one.ok) {
        failed ??= one;
        continue;
      }
      rows.push(one.row);
    }
    read = failed ?? { ok: true, rows };
  }
  if (cache.size > 500) cache.clear();
  cache.set(key, read);
  return read;
}

/** Why a system can't be solved step by step, or null if it can. */
export function systemProblem(latex: string): string | null {
  const parts = rowsOf(latex);
  if (parts.length < 2) return "A system needs two equations, like y = 2x + 1 and x + y = 7.";
  const read = readLine(latex);
  if (read.ok) {
    if (read.rows.length !== 2) return "A system needs two equations.";
    return null;
  }
  return phraseText(read.message);
}

// ------------------------------------------------------------------ solution sets

type Points =
  | { readonly k: "empty" }
  | { readonly k: "plane" }
  | { readonly k: "line"; readonly a: number; readonly b: number; readonly c: number }
  | { readonly k: "point"; readonly x: number; readonly y: number };

function lineOf(a: number, b: number, c: number): Points {
  if (near(a, 0, 1e-12) && near(b, 0, 1e-12)) return near(c, 0, 1e-12) ? { k: "plane" } : { k: "empty" };
  const size = Math.hypot(a, b);
  let [na, nb, nc] = [a / size, b / size, c / size];
  if (na < -1e-12 || (Math.abs(na) <= 1e-12 && nb < 0)) [na, nb, nc] = [-na, -nb, -nc];
  return { k: "line", a: na, b: nb, c: nc };
}

function intersect(p: Points, q: Points): Points {
  if (p.k === "empty" || q.k === "empty") return { k: "empty" };
  if (p.k === "plane") return q;
  if (q.k === "plane") return p;
  if (p.k === "point" || q.k === "point") {
    const pt = (p.k === "point" ? p : q) as Extract<Points, { k: "point" }>;
    const other = p.k === "point" ? q : p;
    if (other.k === "point") return near(pt.x, other.x) && near(pt.y, other.y) ? pt : { k: "empty" };
    if (other.k !== "line") return pt;
    return near(other.a * pt.x + other.b * pt.y + other.c, 0, 1e-7) ? pt : { k: "empty" };
  }
  const det = p.a * q.b - q.a * p.b;
  if (Math.abs(det) < 1e-9)
    return near(p.c, q.c, 1e-7) && near(p.a, q.a, 1e-7) && near(p.b, q.b, 1e-7) ? p : { k: "empty" };
  return { k: "point", x: (p.b * q.c - q.b * p.c) / det, y: (q.a * p.c - p.a * q.c) / det };
}

/** The points on every equation of a line. */
export function pointsOf(rows: readonly Row[]): Points {
  return rows.reduce<Points>((all, r) => intersect(all, lineOf(r.a, r.b, r.c)), { k: "plane" });
}

function samePoints(p: Points, q: Points): boolean {
  if (p.k !== q.k) return false;
  if (p.k === "point" && q.k === "point") return near(p.x, q.x) && near(p.y, q.y);
  if (p.k === "line" && q.k === "line") return near(p.a, q.a) && near(p.b, q.b) && near(p.c, q.c);
  return true;
}

const isConstant = (r: Row) => r.letters.length === 0 || (near(r.a, 0, 1e-12) && near(r.b, 0, 1e-12));
const constantHolds = (r: Row) => near(r.c, 0, 1e-9);

// ------------------------------------------------------------------ solved

/** The same shape as the one-variable `SolvedState`, so the solving screen needs no new cases. */
export type SystemState =
  | { readonly kind: "answer"; readonly latex: string; readonly point?: { readonly x: number; readonly y: number } }
  | { readonly kind: "notWorkedOut"; readonly next: string | null }
  | { readonly kind: "none" }
  | { readonly kind: "all" };

/** The letter and number of a row that is `x = number` (or `number = x`), worked out. */
function knownValue(row: Row): { letter: string; value: number } | null {
  if (row.letters.length !== 1) return null;
  const letter = row.letters[0]!;
  const state = solvedState(row.latex, letter);
  if (state?.kind !== "answer") return null;
  // x = 2 or 2 = x: the row's own line says it: a·letter + c = 0.
  const coef = letter === "x" ? row.a : row.b;
  if (coef === 0) return null;
  return { letter, value: tidy(-row.c / coef) };
}

/** Whether a line is the end of solving: x and y both known, or a false or always-true equation. Null if not. */
export function systemState(latex: string): SystemState | null {
  const read = readLine(latex);
  if (!read.ok) return null;
  const { rows } = read;
  if (rows.some((r) => isConstant(r) && !constantHolds(r))) return { kind: "none" };
  if (rows.some((r) => isConstant(r) && constantHolds(r))) {
    const rest = pointsOf(rows);
    return rest.k === "line" || rest.k === "plane" ? { kind: "all" } : null;
  }
  const known = rows.map(knownValue);
  const x = known.find((k) => k?.letter === "x");
  const y = known.find((k) => k?.letter === "y");
  if (rows.length === 2 && x && y)
    return {
      kind: "answer",
      latex: `x=${numberLatex(x.value)},\\ y=${numberLatex(y.value)}`,
      point: { x: x.value, y: y.value },
    };
  // x = 4 − 2: not worked out yet, but would be.
  for (const row of rows) {
    const side = isolated(row);
    if (!side) continue;
    const value = compileNumber(side.valueJson as never)?.({});
    if (value !== undefined && Number.isFinite(value) && asFraction(value) && usesNoLetters(side.valueJson))
      if (!knownValue(row)) return { kind: "notWorkedOut", next: null };
  }
  return null;
}

function usesNoLetters(node: Json): boolean {
  return !usesLetter(node, "x") && !usesLetter(node, "y");
}

export function systemSolvedMessage(state: SystemState, original: string): Phrase {
  switch (state.kind) {
    case "none":
      return ["That's never true, so no point is on both lines: the system has no solution (the lines are parallel)."];
    case "all":
      return [
        "That's always true, so the two equations are the same line: the system has infinitely many solutions, every point on it.",
      ];
    case "notWorkedOut":
      return ["One letter is by itself. Now work out the other side."];
    case "answer": {
      const out: (string | { math: string })[] = ["Solved: ", m(state.latex), "."];
      const check = state.point ? checkInOriginal(state.point, original) : null;
      if (check) out.push(" ", ...check);
      return out;
    }
  }
}

/** "Check: in the first equation, 5 = 5; in the second equation, 7 = 7." */
function checkInOriginal(point: { x: number; y: number }, original: string): Phrase | null {
  const parts = rowsOf(original);
  if (parts.length < 2) return null;
  const x = { value: point.x };
  const y = { value: point.y };
  const ordinal = ["first", "second"];
  const said: (string | { math: string })[] = ["Check it in both equations. "];
  for (let i = 0; i < parts.length; i++) {
    const one = readRow(parts[i]!);
    if (!one.ok) return null;
    const left = compileNumber(one.row.left as never)?.({ x: x.value, y: y.value });
    const right = compileNumber(one.row.right as never)?.({ x: x.value, y: y.value });
    if (left === undefined || right === undefined || !Number.isFinite(left) || !Number.isFinite(right)) return null;
    const match = near(left, right, 1e-9);
    said.push(
      `In the ${ordinal[i] ?? i + 1} equation, the left side is `,
      m(numberLatex(tidy(left))),
      " and the right side is ",
      m(numberLatex(tidy(right))),
      match ? ", which match. " : ", which don't match, so check the steps again. ",
    );
  }
  return said;
}

// ------------------------------------------------------------------ moves

export type SystemMove =
  | { readonly kind: "system"; readonly how: "solveFor"; readonly variable: string; readonly row: Place }
  | {
      readonly kind: "system";
      readonly how: "substitute";
      readonly variable: string;
      readonly value: string;
      readonly row: Place;
    }
  | { readonly kind: "system"; readonly how: "work"; readonly row: Place }
  /** Elimination: multiplied every term of an equation by a number. */
  | { readonly kind: "system"; readonly how: "scale"; readonly factor: number; readonly row: Place }
  /** Elimination: wrote the sum of the two equations in place of one of them. */
  | { readonly kind: "system"; readonly how: "add"; readonly row: Place }
  /** Elimination: wrote one equation minus the other in place of one of them. */
  | {
      readonly kind: "system";
      readonly how: "subtract";
      readonly row: Place;
      readonly order: "firstMinusSecond" | "secondMinusFirst";
    };

type Place = "first" | "second" | "equation";

const placeWords = (row: Place) => (row === "equation" ? "the equation" : `the ${row} equation`);

export function systemMovePhrase(move: SystemMove, tense: "do" | "did"): Phrase {
  const did = tense === "did";
  switch (move.how) {
    case "solveFor":
      return [
        did ? "You solved " : "Solve ",
        placeWords(move.row),
        " for ",
        m(move.variable),
        did ? ": " : " (get it by itself). ",
        did ? "now it says what " : "Then you can say what ",
        m(move.variable),
        " is equal to.",
      ];
    case "substitute":
      return [
        did ? "You substituted " : "Substitute ",
        m(`${move.variable}=${move.value}`),
        did ? " into " : " into ",
        placeWords(move.row),
        did ? ": wherever it had " : ": wherever it has ",
        m(move.variable),
        did ? ", you wrote what it equals." : ", write what it equals.",
      ];
    case "work":
      return [did ? "You simplified " : "Simplify ", placeWords(move.row), "."];
    case "scale":
      return [
        did ? "You multiplied " : "Multiply ",
        placeWords(move.row),
        " by ",
        m(numberLatex(move.factor)),
        did
          ? ", every term on both sides, so a letter's number matches the other equation's."
          : ": every term, on both sides, so a letter's number matches the other equation's.",
      ];
    case "add":
      return [
        did ? "You added the two equations" : "Add the two equations",
        ": the left sides together and the right sides together. A letter with opposite numbers disappears.",
      ];
    case "subtract":
      return [
        did ? "You subtracted the equations" : "Subtract the equations",
        move.order === "firstMinusSecond" ? " (the first minus the second)" : " (the second minus the first)",
        ": the left sides and the right sides. A letter with the same number disappears.",
      ];
  }
}

export function systemMoveNote(move: SystemMove): string {
  switch (move.how) {
    case "solveFor":
      return `solve for ${move.variable}`;
    case "substitute":
      return `substitute ${move.variable}`;
    case "work":
      return "simplify";
    case "scale":
      return `multiply ${move.row === "equation" ? "the equation" : `the ${move.row} equation`} by ${numberLatex(move.factor)}`;
    case "add":
      return "add the equations";
    case "subtract":
      return "subtract the equations";
  }
}

/** The letter an equation is alone for, and what it equals: `y = 2x + 1` gives y and `2x + 1`. */
function isolated(row: Row): { variable: string; valueLatex: string; valueJson: Json } | null {
  for (const letter of ["x", "y"]) {
    if (row.left === letter && !usesLetter(row.right, letter))
      return { variable: letter, valueLatex: row.rightLatex, valueJson: row.right };
    if (row.right === letter && !usesLetter(row.left, letter))
      return { variable: letter, valueLatex: row.leftLatex, valueJson: row.left };
  }
  return null;
}

const placeOf = (i: number, count: number): Place => (count === 1 ? "equation" : i === 0 ? "first" : "second");

const keyOf = (row: Row) => JSON.stringify([row.left, row.right]);

/** What a right step did, if it was one thing: solve for a letter, substitute, or simplify one equation. */
function moveBetween(before: readonly Row[], after: readonly Row[]): SystemMove | null {
  if (before.length !== after.length) return null;
  const changed = before.map((_, i) => i).filter((i) => keyOf(before[i]!) !== keyOf(after[i]!));
  if (changed.length !== 1) return null;
  const i = changed[0]!;
  const was = before[i]!;
  const now = after[i]!;
  const row = placeOf(i, before.length);
  if (before.length === 2) {
    const kept = before[1 - i]!;
    const alone = isolated(kept);
    if (
      alone &&
      (usesLetter(was.left, alone.variable) || usesLetter(was.right, alone.variable)) &&
      !usesLetter(now.left, alone.variable) &&
      !usesLetter(now.right, alone.variable)
    )
      return { kind: "system", how: "substitute", variable: alone.variable, value: alone.valueLatex, row };
  }
  if (before.length === 2) {
    const other = before[1 - i]!;
    const v = (r: Row) => [r.a, r.b, r.c] as const;
    const same = (p: readonly number[], q: readonly number[], sign = 1) =>
      p.every((n, k) => near(n, sign * q[k]!, 1e-9));
    const sum = v(was).map((n, k) => n + v(other)[k]!);
    const first = v(i === 0 ? was : other);
    const second = v(i === 0 ? other : was);
    const diff = first.map((n, k) => n - second[k]!);
    if (same(v(now), sum) || same(v(now), sum, -1)) return { kind: "system", how: "add", row };
    if (same(v(now), diff) || same(v(now), diff, -1))
      return { kind: "system", how: "subtract", row, order: "firstMinusSecond" };
    const other2 = second.map((n, k) => n - first[k]!);
    if (same(v(now), other2) || same(v(now), other2, -1))
      return { kind: "system", how: "subtract", row, order: "secondMinusFirst" };
  }
  {
    const w = [was.a, was.b, was.c];
    const n = [now.a, now.b, now.c];
    const at = w.findIndex((q) => Math.abs(q) > 1e-9);
    if (at >= 0) {
      const factor = tidy(n[at]! / w[at]!);
      if (factor !== 1 && factor !== -1 && factor !== 0 && w.every((q, k) => near(q * factor, n[k]!, 1e-9)))
        return { kind: "system", how: "scale", factor, row };
    }
  }
  const nowAlone = isolated(now);
  if (nowAlone && !isolated(was) && was.letters.length > 1)
    return { kind: "system", how: "solveFor", variable: nowAlone.variable, row };
  return { kind: "system", how: "work", row };
}

// ------------------------------------------------------------------ checking

const NOT_QUITE = "Not quite: that changes the answer. ";
const AGAIN = " Try again, or ask for a hint.";

/** Checks a line of a system against the one before it. */
export function checkSystemStep(previous: string, next: string): StepCheck {
  const after = readLine(next);
  if (!after.ok) return after.kind === "unreadable" ? after : { kind: "unchecked", message: after.message };
  const before = readLine(previous);
  if (!before.ok)
    return { kind: "unchecked", message: ["The step before this one can't be read, so this one can't be checked."] };
  const clean = (rows: readonly Row[]) => rows.map(keyOf).join("|");
  if (clean(before.rows) === clean(after.rows))
    return { kind: "unchanged", message: ["That's the same as the step before. Change something, then check it."] };
  const a = pointsOf(before.rows);
  const b = pointsOf(after.rows);
  if (samePoints(a, b)) {
    const move = moveBetween(before.rows, after.rows);
    const message: Phrase = move
      ? ["Yes, that keeps the same answer. ", ...systemMovePhrase(move, "did")]
      : ["Yes, that keeps the same answer."];
    return { kind: "same", move, message };
  }
  return { kind: "different", message: mistakeMessage(before.rows, after.rows) };
}

function mistakeMessage(before: readonly Row[], after: readonly Row[]): Phrase {
  if (after.length < before.length)
    return [
      NOT_QUITE,
      "A system needs both of its equations, or the answer changes: keep both, or write an equation that says the same.",
      AGAIN,
    ];
  if (before.length === 2 && after.length === 2) {
    const changed = [0, 1].filter((i) => keyOf(before[i]!) !== keyOf(after[i]!));
    if (changed.length === 1) {
      const i = changed[0]!;
      const kept = before[1 - i]!;
      const alone = isolated(kept);
      const was = before[i]!;
      if (alone && (usesLetter(was.left, alone.variable) || usesLetter(was.right, alone.variable))) {
        return [
          NOT_QUITE,
          "To substitute, put ",
          m(alone.valueLatex),
          " in for ",
          m(alone.variable),
          " in ",
          placeWords(placeOf(i, 2)),
          ", and keep brackets round it if it has more than one term.",
          AGAIN,
        ];
      }
      return [
        NOT_QUITE,
        "Whatever you do to ",
        placeWords(placeOf(i, 2)),
        ", do the same to both of its sides. Check the signs and the numbers.",
        AGAIN,
      ];
    }
  }
  return [NOT_QUITE, "Check each equation: what you do to one side you do to the other.", AGAIN];
}

// ------------------------------------------------------------------ hints and substitution

/** Replaces a letter in a piece of LaTeX by a value, with brackets where it needs them. */
export function replaceLetter(text: string, letter: string, value: string): string {
  const atom = /^\d+(\.\d+)?$/.test(value) || /^[a-zA-Z]$/.test(value);
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const before = text[i - 1] ?? "";
    const after = text[i + 1] ?? "";
    if (c !== letter || /[A-Za-z\\]/.test(before) || /[A-Za-z]/.test(after)) {
      out += c;
      continue;
    }
    const glued = /[0-9.)]/.test(before) || /[0-9^]/.test(after);
    out += atom && !glued ? value : `(${value})`;
  }
  return out;
}

/** An equation with a letter put in place of another: `x+y=7` with y := 2x+1 is `x+(2x+1)=7`. */
function substituted(row: Row, letter: string, value: string): string {
  const l = replaceLetter(row.leftLatex, letter, value);
  const r = replaceLetter(row.rightLatex, letter, value);
  return `${l}=${r}`;
}

/** `a x + b y + c` as LaTeX, leading with x, then y, then the number. */
function linearText(a: number, b: number, c: number): string {
  const parts: string[] = [];
  const add = (coef: number, letter: string) => {
    if (coef === 0) return;
    const size = Math.abs(coef);
    const body = letter ? (size === 1 ? letter : `${numberLatex(size)}${letter}`) : numberLatex(size);
    parts.push(coef < 0 ? `-${body}` : parts.length ? `+${body}` : body);
  };
  add(a, "x");
  add(b, "y");
  add(c, "");
  return parts.join("") || "0";
}

/** The equation that has `letter` alone, as LaTeX, worked out from the row's line. */
function solvedFor(row: Row, letter: string): string | null {
  const own = letter === "x" ? row.a : row.b;
  if (own === 0) return null;
  const other = letter === "x" ? row.b : row.a;
  const rest = other === 0 ? 0 : tidy(-other / own);
  const constant = tidy(-row.c / own);
  const side = letter === "x" ? linearText(0, rest, constant) : linearText(rest, 0, constant);
  return `${letter}=${side}`;
}

type Next =
  | { readonly kind: "step"; readonly nudge: Phrase; readonly move: Phrase; readonly latex: string }
  | { readonly kind: "done"; readonly message: Phrase };

/** The line's next step, by the substitution method: what to do and the line it gives. */
function nextStep(latex: string): Next | { readonly kind: "error"; readonly message: Phrase } {
  const read = readLine(latex);
  if (!read.ok) return { kind: "error", message: read.message };
  const { rows } = read;
  const state = systemState(latex);
  if (state && state.kind !== "notWorkedOut")
    return { kind: "done", message: ["There's nothing more to do: ", ...systemSolvedMessage(state, latex)] };
  const join = (a: string, b: string) => joinRows([a, b]);
  const latexOf = (i: number) => rows[i]!.latex;

  if (rows.length === 1) {
    // One equation left (a student's own line): solve it for what it has.
    const row = rows[0]!;
    if (row.letters.length === 1) {
      const hint = hintFor(row.latex, row.letters[0]!);
      if (hint.kind === "hint" && hint.next)
        return { kind: "step", nudge: hint.nudge, move: hint.move, latex: hint.next };
    }
    return { kind: "error", message: ["A system needs two equations. Take back the line, or write both equations."] };
  }

  // 1. A letter whose value is known, and the other equation still has it: substitute the number in.
  for (let i = 0; i < 2; i++) {
    const known = knownValue(rows[i]!);
    const other = rows[1 - i]!;
    if (!known || !other.letters.includes(known.letter)) continue;
    const value = numberLatex(known.value);
    const swapped = substituted(other, known.letter, value);
    return {
      kind: "step",
      nudge: ["You know what ", m(known.letter), " is. Put it in the other equation, where ", m(known.letter), " is."],
      move: [
        "Substitute ",
        m(`${known.letter}=${value}`),
        " into ",
        placeWords(placeOf(1 - i, 2)),
        ": write ",
        m(value),
        " wherever it has ",
        m(known.letter),
        ".",
      ],
      latex: i === 0 ? join(latexOf(0), swapped) : join(swapped, latexOf(1)),
    };
  }

  // 2. An equation with only one letter, not yet worked out: solve it.
  for (let i = 0; i < 2; i++) {
    const row = rows[i]!;
    if (row.letters.length !== 1 || knownValue(row)) continue;
    const letter = row.letters[0]!;
    const hint = hintFor(row.latex, letter);
    if (hint.kind !== "hint" && hint.kind !== "done") continue;
    if (hint.kind === "done" && !hint.next) continue;
    const next = hint.next;
    if (!next) continue;
    const place = placeOf(i, 2);
    return {
      kind: "step",
      nudge: [`Look at ${placeWords(place)}: it has only `, m(letter), " in it now. Solve it for ", m(letter), "."],
      move: hint.kind === "hint" ? hint.move : hint.message,
      latex: i === 0 ? join(next, latexOf(1)) : join(latexOf(0), next),
    };
  }

  // 3. An equation with a letter alone, and the other has it: substitute it.
  for (let i = 0; i < 2; i++) {
    const alone = isolated(rows[i]!);
    const other = rows[1 - i]!;
    if (!alone || !other.letters.includes(alone.variable) || rows[i]!.letters.length < 2) continue;
    const swapped = substituted(other, alone.variable, alone.valueLatex);
    return {
      kind: "step",
      nudge: [
        m(alone.variable),
        " is by itself in ",
        placeWords(placeOf(i, 2)),
        ". The other equation has ",
        m(alone.variable),
        " too: use it there.",
      ],
      move: [
        "Substitute ",
        m(`${alone.variable}=${alone.valueLatex}`),
        " into ",
        placeWords(placeOf(1 - i, 2)),
        ": write ",
        m(alone.valueLatex),
        " (in brackets, if it has more than one term) wherever it has ",
        m(alone.variable),
        ".",
      ],
      latex: i === 0 ? join(latexOf(0), swapped) : join(swapped, latexOf(1)),
    };
  }

  // 4. Neither letter is alone. A letter with the same number in both equations goes by adding or subtracting.
  const matched = matchingLetter(rows);
  if (matched) return combineStep(rows, matched, latexOf);

  // 5. Get one letter alone, preferring a letter with a 1 in front; with no 1 anywhere, line two numbers up.
  const hasOne = rows.some((row) => Math.abs(row.a) === 1 || Math.abs(row.b) === 1);
  if (!hasOne) {
    const set = scaleStep(rows, latexOf);
    if (set) return set;
  }
  const options: { i: number; letter: string; score: number }[] = [];
  rows.forEach((row, i) => {
    for (const letter of ["x", "y"]) {
      const own = letter === "x" ? row.a : row.b;
      if (own === 0 || !row.letters.includes(letter)) continue;
      options.push({
        i,
        letter,
        score: (Math.abs(own) === 1 ? 0 : 2) + (letter === "y" ? 0 : 1) + (i === 0 ? 0 : 0.5),
      });
    }
  });
  options.sort((p, q) => p.score - q.score);
  const pick = options[0];
  if (pick) {
    const row = rows[pick.i]!;
    const solved = solvedFor(row, pick.letter);
    if (solved)
      return {
        kind: "step",
        nudge: ["Get one letter by itself in one of the equations. ", m(pick.letter), " is the easiest to get alone."],
        move: [
          "Solve ",
          placeWords(placeOf(pick.i, 2)),
          " for ",
          m(pick.letter),
          ": move everything else to the other side. It comes to ",
          m(solved),
          ".",
        ],
        latex: pick.i === 0 ? join(solved, latexOf(1)) : join(latexOf(0), solved),
      };
  }
  return { kind: "error", message: ["MathCanvas can't see a next step here. Try writing the equations another way."] };
}

const COEF = { x: (r: Row) => r.a, y: (r: Row) => r.b } as const;

/** A letter that has the same size of number (not 0) in both equations, so adding or subtracting removes it. */
function matchingLetter(rows: readonly Row[]): "x" | "y" | null {
  if (rows.length !== 2) return null;
  for (const letter of ["x", "y"] as const) {
    const p = COEF[letter](rows[0]!);
    const q = COEF[letter](rows[1]!);
    if (p !== 0 && q !== 0 && near(Math.abs(p), Math.abs(q), 1e-9)) return letter;
  }
  return null;
}

/** The equation a x + b y = number, from a row's line: how elimination writes its lines. */
function equationText(a: number, b: number, c: number): string {
  return `${linearText(tidy(a), tidy(b), 0)}=${numberLatex(tidy(-c) || 0)}`;
}

/** The step that adds or subtracts the two equations to remove `letter`; it replaces the second equation. */
function combineStep(
  rows: readonly Row[],
  letter: "x" | "y",
  latexOf: (i: number) => string,
  force?: "add" | "subtract",
): Next {
  const [p, q] = rows as [Row, Row];
  const opposite = COEF[letter](p) * COEF[letter](q) < 0;
  const how = force ?? (opposite ? "add" : "subtract");
  const result =
    how === "add" ? equationText(p.a + q.a, p.b + q.b, p.c + q.c) : equationText(p.a - q.a, p.b - q.b, p.c - q.c);
  const gone = letter === "x" ? "y" : "x";
  const removes = (how === "add") === opposite;
  return {
    kind: "step",
    nudge: [
      m(letter),
      removes
        ? " has the same size of number in both equations. Add or subtract the equations to make it disappear."
        : " is in both equations.",
    ],
    move: [
      how === "add" ? "Add the two equations" : "Subtract the equations (the first minus the second)",
      ": the left sides together and the right sides together. ",
      m(letter),
      removes ? " disappears, and what is left is " : " stays, and what is left is ",
      m(result),
      removes ? ` (only ${gone} is left).` : ".",
    ],
    latex: joinRows([latexOf(0), result]),
  };
}

/** The step that multiplies an equation so that a letter's numbers match, then adding or subtracting works. */
function scaleStep(rows: readonly Row[], latexOf: (i: number) => string): Next | null {
  if (rows.length !== 2) return null;
  let best: { letter: "x" | "y"; lcm: number } | null = null;
  for (const letter of ["x", "y"] as const) {
    const p = Math.abs(COEF[letter](rows[0]!));
    const q = Math.abs(COEF[letter](rows[1]!));
    if (!Number.isInteger(p) || !Number.isInteger(q) || p === 0 || q === 0) continue;
    const lcm = (p / gcdOf(p, q)) * q;
    if (!best || lcm < best.lcm) best = { letter, lcm };
  }
  if (!best) return null;
  const { letter, lcm } = best;
  const first = lcm / Math.abs(COEF[letter](rows[0]!));
  const row = first !== 1 ? 0 : 1;
  const factor = row === 0 ? first : lcm / Math.abs(COEF[letter](rows[1]!));
  if (factor === 1) return null;
  const target = rows[row]!;
  const scaled = equationText(target.a * factor, target.b * factor, target.c * factor);
  return {
    kind: "step",
    nudge: ["Make the numbers in front of ", m(letter), " match, so adding or subtracting removes it."],
    move: [
      "Multiply ",
      placeWords(placeOf(row, 2)),
      " by ",
      m(String(factor)),
      " (every term, both sides). It comes to ",
      m(scaled),
      ".",
    ],
    latex: row === 0 ? joinRows([scaled, latexOf(1)]) : joinRows([latexOf(0), scaled]),
  };
}

function gcdOf(a: number, b: number): number {
  return b === 0 ? a : gcdOf(b, a % b);
}

/** "Eliminate", "multiply the first equation by 2", "add the equations": the step asked for, or why not. */
export function eliminationStepFor(
  latex: string,
  ask:
    | { readonly kind: "eliminate" }
    | { readonly kind: "scale"; readonly row: 0 | 1; readonly factor: number }
    | { readonly kind: "combine"; readonly how: "add" | "subtract" },
):
  | { readonly kind: "next"; readonly latex: string; readonly phrase: Phrase }
  | { readonly kind: "error"; readonly message: Phrase } {
  const fail = (...message: Phrase) => ({ kind: "error" as const, message });
  const read = readLine(latex);
  if (!read.ok) return fail(...read.message);
  if (read.rows.length !== 2) return fail("This is for a system of two equations.");
  const { rows } = read;
  const latexOf = (i: number) => rows[i]!.latex;
  const state = systemState(latex);
  if (state && state.kind !== "notWorkedOut")
    return fail("There's nothing more to do: ", ...systemSolvedMessage(state, latex));
  if (ask.kind === "scale") {
    if (!Number.isFinite(ask.factor) || ask.factor === 0) return fail("Multiply by a number that isn't 0.");
    const target = rows[ask.row]!;
    const scaled = equationText(target.a * ask.factor, target.b * ask.factor, target.c * ask.factor);
    return {
      kind: "next",
      latex: ask.row === 0 ? joinRows([scaled, latexOf(1)]) : joinRows([latexOf(0), scaled]),
      phrase: systemMovePhrase({ kind: "system", how: "scale", factor: ask.factor, row: placeOf(ask.row, 2) }, "do"),
    };
  }
  if (ask.kind === "combine") {
    const [p, q] = rows as [Row, Row];
    const result =
      ask.how === "add" ? equationText(p.a + q.a, p.b + q.b, p.c + q.c) : equationText(p.a - q.a, p.b - q.b, p.c - q.c);
    return {
      kind: "next",
      latex: joinRows([latexOf(0), result]),
      phrase:
        ask.how === "add"
          ? systemMovePhrase({ kind: "system", how: "add", row: "second" }, "do")
          : systemMovePhrase({ kind: "system", how: "subtract", row: "second", order: "firstMinusSecond" }, "do"),
    };
  }
  // "Eliminate": the next step of the elimination method for this line.
  if (rows.some((r) => r.letters.length < 2))
    return fail("An equation already has only one letter. Solve it, then substitute.");
  const matched = matchingLetter(rows);
  if (matched) {
    const step = combineStep(rows, matched, latexOf);
    return step.kind === "step" ? { kind: "next", latex: step.latex, phrase: step.move } : fail("No step here.");
  }
  const set = scaleStep(rows, latexOf);
  if (set && set.kind === "step") return { kind: "next", latex: set.latex, phrase: set.move };
  return fail("MathCanvas can't line up the numbers here. Multiply an equation by a number yourself.");
}

/** The point where a system's two lines cross, if they cross in one point. */
export function crossingOf(latex: string): { x: number; y: number } | null {
  const read = readLine(latex);
  if (!read.ok || read.rows.length !== 2) return null;
  const at = pointsOf(read.rows);
  return at.k === "point" ? { x: tidy(at.x), y: tidy(at.y) } : null;
}

/** A hint for the next line of a system. */
export function systemHint(latex: string): Hint {
  const next = nextStep(latex);
  if (next.kind === "error") return { kind: "none", message: next.message };
  if (next.kind === "done") return { kind: "done", message: next.message, next: null };
  return { kind: "hint", nudge: next.nudge, move: next.move, next: next.latex };
}

/** "Substitute" said or typed while solving a system: the next line, or why there isn't one. */
export function substituteStepFor(
  latex: string,
):
  | { readonly kind: "next"; readonly latex: string; readonly phrase: Phrase }
  | { readonly kind: "error"; readonly message: Phrase } {
  if (!isSystemLatex(latex))
    return { kind: "error", message: ["Substituting is for a system of two equations. This is one equation."] };
  const next = nextStep(latex);
  if (next.kind === "error") return next;
  if (next.kind === "done") return { kind: "error", message: next.message };
  return { kind: "next", latex: next.latex, phrase: next.move };
}

// ------------------------------------------------------------------ on the board

/** A line as the board draws it: a system in a brace, its equations lined up on their equals signs. */
export function boardLine(latex: string): string {
  const parts = rowsOf(latex);
  if (parts.length < 2) return parts[0] ? `&${parts[0]}` : "&";
  const rows = parts.map((p) => {
    const split = splitRelation(p);
    return split ? `${split.left}&${split.relation}${split.right}` : `&${p}`;
  });
  return `&\\left\\{\\begin{aligned}${rows.join("\\\\")}\\end{aligned}\\right.`;
}
