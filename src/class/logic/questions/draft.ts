/**
 * A question while the teacher writes it: the fields as typed, what is wrong with them (as codes; the screen has the
 * words), and the question and key they make. A key that shared/mathRead.ts can't read is a problem as soon as it is
 * typed, so that no answer is ever checked against it.
 */
import { readAnswer } from "../../../../shared/mathRead";
import {
  DEFAULT_SETTINGS,
  VARIABLES_MAX,
  type Key,
  type Labelled,
  type Question,
  type QuestionType,
  type Variable,
} from "../../../../shared/questions";
import { fill, variation } from "../../../../shared/variation";
import { newId } from "../../../doc/factories";

export interface VariableDraft {
  name: string;
  /** Picked from a range, or worked out from the ones before it. */
  worked: boolean;
  min: string;
  max: string;
  step: string;
  not: string;
  from: string;
}

export interface Draft {
  id: string;
  type: QuestionType;
  prompt: string;
  points: string;
  /** number, steps, a geometry measure. */
  answer: string;
  form: "equal" | "exact";
  tolerance: string;
  /** choice, or a geometry question's labelled parts. */
  choices: Labelled[];
  several: boolean;
  correct: string[];
  /** geometry: pick a part, or give a measure. */
  measure: boolean;
  window: { xMin: string; xMax: string; yMin: string; yMax: string };
  /** graph: any points on this line, or else these points. */
  onLine: boolean;
  line: string;
  plotted: string;
  given: string;
  columns: string[];
  /** A null cell is one the student fills. */
  rows: (string | null)[][];
  cells: Record<string, string>;
  items: Labelled[];
  targets: Labelled[];
  pairs: Record<string, string>;
  variables: VariableDraft[];
}

export type ProblemCode =
  | "empty"
  | "unreadable"
  | "not-a-line"
  | "not-points"
  | "number"
  | "choose"
  | "too-few"
  | "no-open-cell"
  | "name"
  | "range"
  | "no-variable";

export interface Problem {
  /** Which field: "prompt", "answer", "choice:c1", "cell:0,1", "pair:i1", "variable:0"… */
  field: string;
  code: ProblemCode;
}

const part = (): Labelled => ({ id: newId(), text: "" });

export const newVariable = (name: string): VariableDraft => ({
  name,
  worked: false,
  min: "1",
  max: "10",
  step: "1",
  not: "",
  from: "",
});

/** The next letter not yet used for a made-up number. */
export function nextName(variables: readonly VariableDraft[]): string | null {
  if (variables.length >= VARIABLES_MAX) return null;
  return [..."abcdefghijklmnopqrstuvw"].find((letter) => !variables.some((v) => v.name === letter)) ?? null;
}

export function newDraft(type: QuestionType, id: string = newId()): Draft {
  return {
    id,
    type,
    prompt: "",
    points: "",
    answer: "",
    form: "equal",
    tolerance: "",
    choices: [part(), part()],
    several: false,
    correct: [],
    measure: false,
    window: { xMin: "-10", xMax: "10", yMin: "-10", yMax: "10" },
    onLine: false,
    line: "",
    plotted: "",
    given: "",
    columns: ["x", "y"],
    rows: [
      ["1", null],
      ["2", null],
    ],
    cells: {},
    items: [part(), part()],
    targets: [part(), part()],
    pairs: {},
    variables: [],
  };
}

const str = (n: number | undefined) => (n === undefined ? "" : String(n));

export function draftOf(question: Question, key: Key | undefined): Draft {
  const draft = newDraft(question.type, question.id);
  draft.prompt = question.prompt;
  draft.points = str(question.points ?? undefined);
  draft.answer = key?.answer ?? "";
  draft.form = key?.form ?? "equal";
  draft.tolerance = key?.tolerance ? String(key.tolerance) : "";
  draft.correct = [...(key?.correct ?? [])];
  draft.cells = { ...key?.cells };
  draft.pairs = { ...key?.pairs };
  draft.variables = (question.variables ?? []).map((v) =>
    "from" in v
      ? { ...newVariable(v.name), worked: true, from: v.from }
      : { ...newVariable(v.name), min: str(v.min), max: str(v.max), step: str(v.step), not: v.not.join(", ") },
  );
  if (question.type === "choice") {
    draft.choices = [...question.choices];
    draft.several = question.several;
  }
  if (question.type === "graph") {
    const w = question.window;
    draft.window = { xMin: str(w.xMin), xMax: str(w.xMax), yMin: str(w.yMin), yMax: str(w.yMax) };
    draft.onLine = key?.line !== undefined;
    draft.line = key?.line ?? "";
    draft.plotted = (key?.points ?? []).map(([x, y]) => `(${x}, ${y})`).join(", ");
  }
  if (question.type === "steps") draft.given = question.given;
  if (question.type === "table") {
    draft.columns = [...question.columns];
    draft.rows = question.rows.map((row) => [...row]);
  }
  if (question.type === "match") {
    draft.items = [...question.items];
    draft.targets = [...question.targets];
  }
  if (question.type === "geometry") {
    draft.measure = question.labels === null;
    if (question.labels) draft.choices = [...question.labels];
  }
  return draft;
}

/** "(1, 2), (3, -4)" as points; null when it is anything else. */
export function readPoints(text: string): [number, number][] | null {
  const number = String.raw`\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*`;
  const one = new RegExp(String.raw`\(${number},${number}\)`, "g");
  const points = [...text.replaceAll("−", "-").matchAll(one)].map((m): [number, number] => [
    Number(m[1]),
    Number(m[2]),
  ]);
  const left = text
    .replaceAll("−", "-")
    .replace(one, "")
    .replace(/[\s,;]|and/g, "");
  return points.length > 0 && !left ? points : null;
}

const numberOf = (text: string): number | null => {
  const value = Number(text.trim().replaceAll("−", "-"));
  return text.trim() && Number.isFinite(value) ? value : null;
};

/** Made-up numbers' placeholders filled with one of each, so the rest can be read. */
const sample = (text: string, names: readonly string[]) => fill(text, Object.fromEntries(names.map((n) => [n, 2])));

export interface Built {
  problems: Problem[];
  /** Null while there are problems. */
  result: { question: Question; key: Key | undefined } | null;
}

export function build(draft: Draft): Built {
  const problems: Problem[] = [];
  const add = (field: string, code: ProblemCode) => problems.push({ field, code });
  const names = draft.variables.map((v) => v.name);
  /** Text that may hold [[a]]: every one needs its number. */
  const placeholders = (field: string, text: string) => {
    if ([...text.matchAll(/\[\[([a-z])\]\]/g)].some((m) => !names.includes(m[1]!))) add(field, "no-variable");
  };
  const words = (field: string, text: string) => {
    if (!text.trim()) add(field, "empty");
    placeholders(field, text);
  };
  const math = (field: string, text: string) => {
    if (!text.trim()) add(field, "empty");
    else if (!readAnswer(sample(text, names))) add(field, "unreadable");
    placeholders(field, text);
  };
  const atLeastZero = (field: string, text: string): number => {
    if (!text.trim()) return 0;
    const value = numberOf(text);
    if (value === null || value < 0 || value > 1e6) add(field, "number");
    return value ?? 0;
  };

  const variables: Variable[] = draft.variables.map((v, i) => {
    const field = `variable:${i}`;
    if (!/^[a-z]$/.test(v.name) || names.indexOf(v.name) !== i) add(field, "name");
    if (v.worked) {
      const before = names.slice(0, i);
      if (!v.from.trim()) add(field, "empty");
      else if (!readAnswer(sample(v.from, before))) add(field, "unreadable");
      if ([...v.from.matchAll(/\[\[([a-z])\]\]/g)].some((m) => !before.includes(m[1]!))) add(field, "no-variable");
      return { name: v.name, from: v.from };
    }
    const min = numberOf(v.min);
    const max = numberOf(v.max);
    const step = v.step.trim() ? numberOf(v.step) : 1;
    const not = v.not.trim() ? v.not.split(",").map(numberOf) : [];
    if (min === null || max === null || step === null || not.includes(null)) add(field, "number");
    else if (min > max || min < -1000 || max > 1000 || step < 0.01 || step > 1000 || not.length > 20)
      add(field, "range");
    return { name: v.name, min: min ?? 0, max: max ?? 0, step: step ?? 1, not: not.map((n) => n ?? 0) };
  });

  words("prompt", draft.prompt);
  const points = draft.points.trim() ? atLeastZero("points", draft.points) : null;
  if (points !== null && points > 1000) add("points", "number");
  const base = { id: draft.id, prompt: draft.prompt, points, ...(variables.length > 0 && { variables }) };

  const labelled = (kind: string, list: readonly Labelled[], min: number) => {
    list.forEach((item) => words(`${kind}:${item.id}`, item.text));
    if (list.length < min) add(kind, "too-few");
    return list.map((item) => ({ ...item }));
  };
  const mathKey = (): Key => {
    math("answer", draft.answer);
    return { answer: draft.answer, form: draft.form, tolerance: atLeastZero("tolerance", draft.tolerance) };
  };
  const picked = (list: readonly Labelled[]): Key => {
    const correct = draft.correct.filter((id) => list.some((item) => item.id === id));
    if (correct.length === 0) add("correct", "choose");
    return { correct };
  };

  let question: Question;
  let key: Key | undefined;
  switch (draft.type) {
    case "number":
      question = { ...base, type: draft.type };
      key = mathKey();
      break;
    case "open":
      question = { ...base, type: draft.type };
      break;
    case "choice": {
      const choices = labelled("choice", draft.choices, 2);
      question = { ...base, type: draft.type, choices, several: draft.several };
      key = picked(choices);
      if (!draft.several && key.correct!.length > 1) add("correct", "choose");
      break;
    }
    case "steps":
      math("given", draft.given);
      question = { ...base, type: draft.type, given: draft.given };
      key = mathKey();
      break;
    case "graph": {
      const [xMin, xMax, yMin, yMax] = [draft.window.xMin, draft.window.xMax, draft.window.yMin, draft.window.yMax].map(
        numberOf,
      );
      if (xMin == null || xMax == null || yMin == null || yMax == null) add("window", "number");
      else if (xMin >= xMax || yMin >= yMax || [xMin, xMax, yMin, yMax].some((v) => Math.abs(v) > 1e6))
        add("window", "range");
      question = {
        ...base,
        type: draft.type,
        window: { xMin: xMin ?? -10, xMax: xMax ?? 10, yMin: yMin ?? -10, yMax: yMax ?? 10 },
      };
      const tolerance = draft.tolerance.trim() ? atLeastZero("tolerance", draft.tolerance) : 0.25;
      if (tolerance > 1000) add("tolerance", "number");
      if (draft.onLine) {
        const read = readAnswer(sample(draft.line, names));
        math("line", draft.line);
        if (read && !(read.kind === "one" && read.s.kind === "rel" && read.s.op === "=")) add("line", "not-a-line");
        key = { line: draft.line, tolerance };
      } else {
        const read = readPoints(sample(draft.plotted, names));
        if (!read) add("plotted", "not-points");
        key = { points: read ?? [], tolerance };
      }
      break;
    }
    case "table": {
      draft.columns.forEach((c, i) => placeholders(`column:${i}`, c));
      draft.rows.forEach((row, r) => row.forEach((c, i) => c !== null && placeholders(`cell:${r},${i}`, c)));
      question = { ...base, type: draft.type, columns: [...draft.columns], rows: draft.rows.map((row) => [...row]) };
      const open = draft.rows.flatMap((row, r) => row.flatMap((c, i) => (c === null ? [`${r},${i}`] : [])));
      if (open.length === 0) add("table", "no-open-cell");
      open.forEach((cell) => math(`cell:${cell}`, draft.cells[cell] ?? ""));
      key = {
        cells: Object.fromEntries(open.map((cell) => [cell, draft.cells[cell] ?? ""])),
        tolerance: atLeastZero("tolerance", draft.tolerance),
      };
      break;
    }
    case "match": {
      const items = labelled("item", draft.items, 1);
      const targets = labelled("target", draft.targets, 1);
      question = { ...base, type: draft.type, items, targets };
      const pairs = Object.fromEntries(
        items.flatMap((item) => {
          const target = draft.pairs[item.id];
          if (targets.some((t) => t.id === target)) return [[item.id, target!]];
          add(`pair:${item.id}`, "choose");
          return [];
        }),
      );
      key = { pairs };
      break;
    }
    case "geometry": {
      const labels = draft.measure ? null : labelled("choice", draft.choices, 2);
      question = { ...base, type: draft.type, labels };
      key = labels ? picked(labels) : mathKey();
      break;
    }
  }
  return { problems, result: problems.length > 0 ? null : { question, key } };
}

/**
 * One student's numbers, as a test with made-up numbers would give them (shared/variation.ts): the question and key
 * with every [[a]] filled.
 */
export function preview(question: Question, key: Key | undefined, seed: number) {
  const settings = { ...DEFAULT_SETTINGS, test: { shuffle: false, numbers: true, minutes: null } };
  const out = variation([question], key ? { [question.id]: key } : {}, settings, seed);
  return { question: out.questions[0]!, key: out.keys[question.id] };
}
