/**
 * The eight kinds of question, their keys, answers and an assignment's settings (docs/phase3-plan.md, sections 1
 * and 5, C1 to C5), as they cross the network and are stored. Checked by hand on arrival, like everything here.
 *
 * A question holds only what a student may see. What is right is in its key, kept apart under the question's id.
 */
import { ApiFormatError, record } from "./api";
import { isClientId } from "./boards";
import { MATH_TEXT_MAX } from "./mathRead";

export const QUESTION_TYPES = ["number", "choice", "graph", "steps", "table", "match", "geometry", "open"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTIONS_MAX = 50;
export const PROMPT_MAX = 2000;
export const LABEL_MAX = 200;
export const CHOICES_MAX = 20;
export const ITEMS_MAX = 30;
export const ROWS_MAX = 20;
export const COLUMNS_MAX = 6;
export const POINTS_MAX = 50;
export const LINES_MAX = 30;
export const VARIABLES_MAX = 8;
export const OPEN_TEXT_MAX = 5000;
export const MINUTES_MAX = 600;

export interface Labelled {
  id: string;
  text: string;
}

/**
 * A number made up for each student (a test with different numbers): picked from `min` to `max` in steps of `step`,
 * never one of `not`; or worked out from the ones before it (`from`). Written "[[a]]" in the question and its key.
 */
export type Variable =
  { name: string; min: number; max: number; step: number; not: number[] } | { name: string; from: string };

interface Base {
  /** Made by the app, and stays for the life of the question: the board's object carries it. */
  id: string;
  prompt: string;
  points: number | null;
  variables?: Variable[];
}

export type Question = Base &
  (
    | { type: "number" | "open" }
    | { type: "choice"; choices: Labelled[]; several: boolean }
    | { type: "graph"; window: { xMin: number; xMax: number; yMin: number; yMax: number } }
    | { type: "steps"; given: string }
    /** A null cell is one the student fills. */
    | { type: "table"; columns: string[]; rows: (string | null)[][] }
    | { type: "match"; items: Labelled[]; targets: Labelled[] }
    /** Pick among labelled parts, or (no labels) give a measure. */
    | { type: "geometry"; labels: Labelled[] | null }
  );

export interface Key {
  /** number, steps, a geometry measure: the right answer. */
  answer?: string;
  form?: "equal" | "exact";
  tolerance?: number;
  /** choice and a geometry pick: the ids that are right. */
  correct?: string[];
  /** graph: these points, or any two or more on this line. */
  points?: [number, number][];
  line?: string;
  /** table: "row,column" (from 0) to the right value. */
  cells?: Record<string, string>;
  /** match: each item's target. */
  pairs?: Record<string, string>;
}

export type Keys = Record<string, Key>;

export type Answer =
  | { text: string }
  | { lines: string[] }
  | { chosen: string[] }
  | { points: [number, number][] }
  | { cells: Record<string, string> }
  | { pairs: Record<string, string> };

export interface Settings {
  /** When the computer's check is shown to the student. */
  check: "now" | "later";
  /** Checks a student gets for each question; null: as many as they like. */
  tries: number | null;
  /** Whether marks carry points. */
  points: boolean;
  /** Part of the points for right lines, cells, points or pairs. */
  partial: boolean;
  /** When it is due (milliseconds), or null. */
  due: number | null;
  lockAfterDue: boolean;
  changeAfterHandIn: boolean;
  oneAtATime: boolean;
  test: { shuffle: boolean; numbers: boolean; minutes: number | null } | null;
}

export const DEFAULT_SETTINGS: Settings = {
  check: "now",
  tries: null,
  points: false,
  partial: false,
  due: null,
  lockAfterDue: false,
  changeAfterHandIn: true,
  oneAtATime: false,
  test: null,
};

/** The key stays on the server until the teacher releases it: every test, and anything checked later. */
export const heldBack = (settings: Settings): boolean => settings.test !== null || settings.check === "later";

const bad = (what: string): never => {
  throw new ApiFormatError(what);
};

function text(value: unknown, what: string, max: number, empty = false): string {
  if (typeof value !== "string" || value.length > max || (!empty && !value.trim())) return bad(`${what} is not text.`);
  return value;
}

function number(value: unknown, what: string, min = -1e9, max = 1e9): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) return bad(`${what}.`);
  return value;
}

const whole = (value: unknown, what: string, min: number, max: number) =>
  Number.isSafeInteger(value) ? number(value, what, min, max) : bad(`${what} is not a whole number.`);

function flag(value: unknown, otherwise: boolean): boolean {
  if (value === undefined) return otherwise;
  return typeof value === "boolean" ? value : bad("should be true or false.");
}

function list<T>(value: unknown, what: string, max: number, item: (v: unknown, i: number) => T, min = 0): T[] {
  if (!Array.isArray(value) || value.length > max || value.length < min) return bad(`${what} is not a list.`);
  return value.map(item);
}

export function clientId(value: unknown, what: string): string {
  return typeof value === "string" && isClientId(value) ? value : bad(`${what} is not an id.`);
}

/** A short name the app gives a choice, item or target. */
const part = (value: unknown, what: string): string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) && !(value in Object.prototype)
    ? value
    : bad(`${what} is not an id.`);

const distinct = (ids: string[], what: string) => (new Set(ids).size === ids.length ? ids : bad(`${what} repeats.`));

function labelled(value: unknown, what: string, max: number, min: number): Labelled[] {
  const all = list(
    value,
    what,
    max,
    (v) => {
      const o = record(v);
      return { id: part(o.id, what), text: text(o.text, what, LABEL_MAX) };
    },
    min,
  );
  distinct(
    all.map((l) => l.id),
    what,
  );
  return all;
}

const pointList = (value: unknown, min: number): [number, number][] =>
  list(
    value,
    "points",
    POINTS_MAX,
    (v) => {
      const pair = list(v, "a point", 2, (n) => number(n, "a point"), 2);
      return [pair[0]!, pair[1]!];
    },
    min,
  );

/** An object of short strings, keyed by short ids or cells. */
function strings(value: unknown, what: string, max: number, keys: RegExp, length: number): Record<string, string> {
  const entries = Object.entries(record(value));
  if (entries.length > max) return bad(`${what} is too long.`);
  return Object.fromEntries(
    entries.map(([key, v]) => {
      if (!keys.test(key) || key in Object.prototype) return bad(`${what} has a wrong key.`);
      return [key, text(v, what, length, true)];
    }),
  );
}

const CELL = /^\d{1,2},\d$/;
const PART = /^[A-Za-z0-9_-]{1,64}$/;

function variables(value: unknown): Variable[] {
  const all = list(value, "variables", VARIABLES_MAX, (v): Variable => {
    const o = record(v);
    const name = typeof o.name === "string" && /^[a-z]$/.test(o.name) ? o.name : bad("a variable's name is a letter.");
    if (o.from !== undefined) return { name, from: text(o.from, "from", LABEL_MAX) };
    const min = number(o.min, "min", -1000, 1000);
    const max = number(o.max, "max", min, 1000);
    const step = o.step === undefined ? 1 : number(o.step, "step", 0.01, 1000);
    const not = o.not === undefined ? [] : list(o.not, "not", 20, (n) => number(n, "not"));
    return { name, min, max, step, not };
  });
  distinct(
    all.map((v) => v.name),
    "variables",
  );
  return all;
}

export function parseQuestion(value: unknown): Question {
  const o = record(value);
  const base: Base = {
    id: clientId(o.id, "a question's id"),
    prompt: text(o.prompt, "prompt", PROMPT_MAX),
    points: o.points === null || o.points === undefined ? null : number(o.points, "points", 0, 1000),
    ...(o.variables !== undefined && { variables: variables(o.variables) }),
  };
  switch (o.type) {
    case "number":
    case "open":
      return { ...base, type: o.type };
    case "choice":
      return {
        ...base,
        type: o.type,
        choices: labelled(o.choices, "choices", CHOICES_MAX, 2),
        several: flag(o.several, false),
      };
    case "graph": {
      const w = record(o.window ?? { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
      const xMin = number(w.xMin, "window", -1e6, 1e6);
      const yMin = number(w.yMin, "window", -1e6, 1e6);
      const window = {
        xMin,
        xMax: number(w.xMax, "window", xMin, 1e6),
        yMin,
        yMax: number(w.yMax, "window", yMin, 1e6),
      };
      return { ...base, type: o.type, window };
    }
    case "steps":
      return { ...base, type: o.type, given: text(o.given, "given", MATH_TEXT_MAX) };
    case "table": {
      const columns = list(o.columns, "columns", COLUMNS_MAX, (c) => text(c, "a column", LABEL_MAX, true), 1);
      const rows = list(
        o.rows,
        "rows",
        ROWS_MAX,
        (r) =>
          list(
            r,
            "a row",
            columns.length,
            (c) => (c === null ? null : text(c, "a cell", LABEL_MAX, true)),
            columns.length,
          ),
        1,
      );
      return { ...base, type: o.type, columns, rows };
    }
    case "match":
      return {
        ...base,
        type: o.type,
        items: labelled(o.items, "items", ITEMS_MAX, 1),
        targets: labelled(o.targets, "targets", ITEMS_MAX, 1),
      };
    case "geometry":
      return {
        ...base,
        type: o.type,
        labels: o.labels === null || o.labels === undefined ? null : labelled(o.labels, "labels", CHOICES_MAX, 2),
      };
    default:
      return bad("is not a kind of question.");
  }
}

function parseKeyFor(question: Question, value: unknown): Key {
  const o = record(value);
  const math = (): Key => ({
    answer: text(o.answer, "answer", MATH_TEXT_MAX),
    form: o.form === undefined || o.form === "equal" ? "equal" : o.form === "exact" ? "exact" : bad("form."),
    tolerance: o.tolerance === undefined ? 0 : number(o.tolerance, "tolerance", 0, 1e6),
  });
  const picks = (from: Labelled[], several: boolean): Key => {
    const correct = distinct(
      list(o.correct, "correct", several ? from.length : 1, (v) => part(v, "correct"), 1),
      "correct",
    );
    return correct.every((id) => from.some((c) => c.id === id)) ? { correct } : bad("correct is not a choice.");
  };
  switch (question.type) {
    case "open":
      return {};
    case "number":
    case "steps":
      return math();
    case "choice":
      return picks(question.choices, question.several);
    case "geometry":
      return question.labels ? picks(question.labels, true) : math();
    case "graph": {
      const tolerance = o.tolerance === undefined ? 0.25 : number(o.tolerance, "tolerance", 0, 1000);
      if (o.line !== undefined) return { line: text(o.line, "line", MATH_TEXT_MAX), tolerance };
      return { points: pointList(o.points, 1), tolerance };
    }
    case "table": {
      const cells = strings(o.cells, "cells", ROWS_MAX * COLUMNS_MAX, CELL, MATH_TEXT_MAX);
      const open = question.rows.flatMap((row, r) => row.flatMap((c, i) => (c === null ? [`${r},${i}`] : [])));
      if (!open.length || open.some((cell) => !cells[cell]?.trim()) || Object.keys(cells).length !== open.length) {
        return bad("cells should answer each empty cell.");
      }
      return { cells, tolerance: o.tolerance === undefined ? 0 : number(o.tolerance, "tolerance", 0, 1e6) };
    }
    case "match": {
      const pairs = strings(o.pairs, "pairs", ITEMS_MAX, PART, 64);
      const fits =
        Object.keys(pairs).length === question.items.length &&
        question.items.every((i) => question.targets.some((t) => t.id === pairs[i.id]));
      return fits ? { pairs } : bad("pairs should give each item a target.");
    }
  }
}

/** A list of questions and a key for each (none for an open answer). */
export function parseQuestions(questions: unknown, keys: unknown): { questions: Question[]; keys: Keys } {
  const all = list(questions, "questions", QUESTIONS_MAX, parseQuestion);
  distinct(
    all.map((q) => q.id),
    "questions",
  );
  const given = record(keys ?? {});
  if (Object.keys(given).some((id) => !all.some((q) => q.id === id))) bad("a key has no question.");
  return {
    questions: all,
    keys: Object.fromEntries(
      all.filter((q) => q.type !== "open").map((q) => [q.id, parseKeyFor(q, given[q.id] ?? bad("a key is missing."))]),
    ),
  };
}

export function parseSettings(value: unknown): Settings {
  const o = record(value ?? {});
  const test =
    o.test === null || o.test === undefined
      ? null
      : {
          shuffle: flag(record(o.test).shuffle, true),
          numbers: flag(record(o.test).numbers, false),
          minutes:
            record(o.test).minutes === null || record(o.test).minutes === undefined
              ? null
              : whole(record(o.test).minutes, "minutes", 1, MINUTES_MAX),
        };
  const check = o.check === undefined || o.check === "now" ? "now" : o.check === "later" ? "later" : bad("check.");
  return {
    // A test is checked after handing in, and can't be changed once handed in (section 1).
    check: test ? "later" : check,
    tries: o.tries === null || o.tries === undefined ? null : whole(o.tries, "tries", 1, 20),
    points: flag(o.points, false),
    partial: flag(o.partial, false),
    due: o.due === null || o.due === undefined ? null : whole(o.due, "due", 0, 4102444800000),
    lockAfterDue: flag(o.lockAfterDue, false),
    changeAfterHandIn: test ? false : flag(o.changeAfterHandIn, true),
    oneAtATime: flag(o.oneAtATime, false),
    test,
  };
}

export function parseAnswerValue(value: unknown): Answer {
  const o = record(value);
  const names = Object.keys(o);
  if (names.length !== 1) return bad("an answer holds one thing.");
  switch (names[0]) {
    case "text":
      return { text: text(o.text, "text", OPEN_TEXT_MAX, true) };
    case "lines":
      return { lines: list(o.lines, "lines", LINES_MAX, (l) => text(l, "a line", MATH_TEXT_MAX, true)) };
    case "chosen":
      return {
        chosen: distinct(
          list(o.chosen, "chosen", CHOICES_MAX, (v) => part(v, "chosen")),
          "chosen",
        ),
      };
    case "points":
      return { points: pointList(o.points, 0) };
    case "cells":
      return { cells: strings(o.cells, "cells", ROWS_MAX * COLUMNS_MAX, CELL, MATH_TEXT_MAX) };
    case "pairs":
      return { pairs: strings(o.pairs, "pairs", ITEMS_MAX, PART, 64) };
    default:
      return bad("is not an answer.");
  }
}
