/**
 * What differs between students in a test: the order of questions and choices, and generated numbers. All of it comes
 * from a seed the server draws and keeps, so it stays the same for one student. This is for variety, not secrecy: the
 * seed and the keys never leave the server while a key is held back.
 */
import { mathValue } from "./mathCompare";
import { readAnswer } from "./mathRead";
import type { Key, Labelled, Question, Settings, Variable } from "./questions";

/** A small seeded generator (mulberry32). */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (seed: number, text: string) =>
  [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, seed ^ 2166136261);

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

/** The variables' values. A worked-out one that can't be worked out is 0. */
export function draw(variables: readonly Variable[], random: () => number): Record<string, number> {
  const values: Record<string, number> = {};
  for (const variable of variables) {
    if ("from" in variable) {
      const read = readAnswer(fill(variable.from, values));
      const value =
        read?.kind === "one" && read.s.kind === "expr" ? mathValue(read.s.e, {}, { left: 10_000 }) : Number.NaN;
      values[variable.name] = Number.isFinite(value) ? tidy(value) : 0;
      continue;
    }
    const { min, max, step, not } = variable;
    const count = Math.floor((max - min) / step + 1e-9) + 1;
    const all = (i: number) => tidy(min + i * step);
    let value = all(Math.floor(random() * count));
    for (let i = 0; i < 50 && not.includes(value); i++) value = all(Math.floor(random() * count));
    values[variable.name] = value;
  }
  return values;
}

/** "[[a]]" replaced by the value of a; "+ [[b]]" with b below 0 reads "- 3", and elsewhere a negative is "(-3)". */
export function fill(text: string, values: Record<string, number>): string {
  return text.replace(
    /([+-])?(\s*)\[\[([a-z])\]\]/g,
    (whole, sign: string | undefined, space: string, name: string) => {
      const value = values[name];
      if (value === undefined) return whole;
      if (value >= 0) return `${sign ?? ""}${space}${value}`;
      if (sign) return `${sign === "+" ? "-" : "+"}${space}${-value}`;
      return `${space}(${value})`;
    },
  );
}

function withValues(question: Question, key: Key | undefined, values: Record<string, number>) {
  const f = (text: string) => fill(text, values);
  const labels = (all: Labelled[]) => all.map((l) => ({ ...l, text: f(l.text) }));
  let q: Question = { ...question, prompt: f(question.prompt) };
  if (q.type === "steps") q = { ...q, given: f(q.given) };
  if (q.type === "choice") q = { ...q, choices: labels(q.choices) };
  if (q.type === "match") q = { ...q, items: labels(q.items), targets: labels(q.targets) };
  if (q.type === "table") q = { ...q, rows: q.rows.map((row) => row.map((c) => (c === null ? c : f(c)))) };
  delete q.variables;
  const k: Key | undefined = key && {
    ...key,
    ...(key.answer !== undefined && { answer: f(key.answer) }),
    ...(key.line !== undefined && { line: f(key.line) }),
    ...(key.cells && { cells: Object.fromEntries(Object.entries(key.cells).map(([c, v]) => [c, f(v)])) }),
  };
  return { question: q, key: k };
}

/**
 * One student's copy: their questions (and keys) in their order. Without a test that asks for it, everyone gets the
 * same numbers and order.
 */
export function variation(
  questions: readonly Question[],
  keys: Record<string, Key>,
  settings: Settings,
  seed: number,
  leftOut: readonly string[] = [],
): { questions: Question[]; keys: Record<string, Key> } {
  const numbers = settings.test?.numbers ? seed : 0;
  const kept = questions.filter((q) => !leftOut.includes(q.id));
  const made = kept.map((q) =>
    q.variables?.length
      ? withValues(q, keys[q.id], draw(q.variables, seeded(hash(numbers, q.id))))
      : { question: q, key: keys[q.id] },
  );
  let out = made.map((m) => m.question);
  if (settings.test?.shuffle) {
    out = shuffled(out, seeded(hash(seed, "order"))).map((q) =>
      q.type === "choice"
        ? { ...q, choices: shuffled(q.choices, seeded(hash(seed, q.id))) }
        : q.type === "match"
          ? { ...q, targets: shuffled(q.targets, seeded(hash(seed, q.id))) }
          : q,
    );
  }
  return { questions: out, keys: Object.fromEntries(made.flatMap((m) => (m.key ? [[m.question.id, m.key]] : []))) };
}
