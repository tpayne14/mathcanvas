/** What is typed into the goal and data point forms, checked and turned into what the server takes. Logic only. */
import {
  HELP_LEVELS,
  parseGoalBody,
  parsePointBody,
  valueMax,
  type GoalBody,
  type GoalPoint,
  type HelpLevel,
  type MeasureKind,
  type PointBody,
  type PointWrite,
} from "../../../../shared/goals";
import { localDay } from "../reports/fromGoals";

export interface GoalForm {
  text: string;
  kind: MeasureKind;
  max: string;
  /** A rubric's rows, one a line. */
  rows: string;
  startValue: string;
  startAt: string;
  targetValue: string;
  targetBy: string;
  notes: string;
}

export function emptyGoal(today: string): GoalForm {
  return {
    text: "",
    kind: "percent",
    max: "10",
    rows: "",
    startValue: "",
    startAt: today,
    targetValue: "",
    targetBy: "",
    notes: "",
  };
}

export function goalForm({ text, measure, start, target, notes }: GoalBody): GoalForm {
  return {
    text,
    kind: measure.kind,
    max: String(measure.max ?? 10),
    rows: measure.rubric?.rows.join("\n") ?? "",
    startValue: String(start.value),
    startAt: start.at,
    targetValue: String(target.value),
    targetBy: target.by,
    notes,
  };
}

export type GoalProblem = "text" | "max" | "startValue" | "startAt" | "targetValue" | "targetBy" | "order" | "rows";

/** A number typed in, or NaN for anything else (an empty box too). */
const number = (text: string) => (/^\s*\d+(\.\d+)?\s*$/.test(text) ? Number(text) : NaN);

const fails = (run: () => unknown): boolean => {
  try {
    run();
    return false;
  } catch {
    return true;
  }
};

export function checkGoal(form: GoalForm): { body: GoalBody } | { problem: GoalProblem } {
  if (!form.text.trim()) return { problem: "text" };
  const rows = form.rows
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  const needsMax = form.kind === "count" || form.kind === "rubric";
  const max = number(form.max);
  if (needsMax && !(max > 0 && max <= 1000)) return { problem: "max" };
  const measure = {
    kind: form.kind,
    ...(needsMax && { max }),
    ...(form.kind === "rubric" && rows.length && { rubric: { rows } }),
  };
  const top = valueMax(measure);
  const ok = (v: number) => Number.isFinite(v) && v >= 0 && v <= top && (form.kind !== "help" || Number.isInteger(v));
  const start = number(form.startValue);
  const target = number(form.targetValue);
  if (!ok(start)) return { problem: "startValue" };
  if (!form.startAt) return { problem: "startAt" };
  if (!ok(target)) return { problem: "targetValue" };
  if (!form.targetBy) return { problem: "targetBy" };
  if (form.targetBy < form.startAt) return { problem: "order" };
  const body = {
    text: form.text,
    measure,
    start: { value: start, at: form.startAt },
    target: { value: target, by: form.targetBy },
    notes: form.notes,
  };
  // The same checks the server makes: lengths of words and rows.
  if (fails(() => parseGoalBody(body))) return { problem: rows.length ? "rows" : "text" };
  return { body: parseGoalBody(body) };
}

export interface PointForm {
  date: string;
  value: string;
  outOf: string;
  help: HelpLevel | "";
  /** Seconds taken. */
  seconds: string;
  note: string;
}

export function emptyPoint(today: string, body: GoalBody): PointForm {
  const { kind, max } = body.measure;
  return {
    date: today,
    value: "",
    outOf: kind === "count" || kind === "rubric" ? String(max) : "",
    help: "",
    seconds: "",
    note: "",
  };
}

export function pointForm(point: GoalPoint): PointForm {
  const { value, outOf, help, seconds, note } = point.body;
  return {
    date: localDay(point.at),
    value: String(value),
    outOf: outOf === undefined ? "" : String(outOf),
    help: help ?? (point.source === "typed" ? (HELP_LEVELS[value] ?? "") : ""),
    seconds: seconds === undefined ? "" : String(seconds),
    note: note ?? "",
  };
}

export type PointProblem = "date" | "value" | "outOf" | "help" | "seconds" | "note";

/** Noon on that day, on this device; a point changed without changing its day keeps its own time. */
function timeOf(date: string, before?: GoalPoint): number {
  if (before && localDay(before.at) === date) return before.at;
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, month! - 1, day, 12).getTime();
}

/** `before`: the point being changed; one from a question keeps its result and takes only the help and the note. */
export function checkPoint(
  form: PointForm,
  goal: GoalBody,
  before?: GoalPoint,
): { write: PointWrite } | { problem: PointProblem } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return { problem: "date" };
  const at = timeOf(form.date, before);
  const note = form.note.trim();
  if (before?.source === "question") {
    const { help: _help, note: _note, ...kept } = before.body;
    return {
      write: { at: before.at, body: { ...kept, ...(form.help && { help: form.help }), ...(note && { note }) } },
    };
  }
  const { kind } = goal.measure;
  const seconds = form.seconds.trim() ? number(form.seconds) : undefined;
  if (seconds !== undefined && !(seconds <= 86_400)) return { problem: "seconds" };
  if (kind === "help" && !form.help) return { problem: "help" };
  if (kind === "time" && !Number.isFinite(number(form.value))) return { problem: "value" };
  const scored = kind === "percent" || kind === "count" || kind === "rubric";
  const value = number(form.value);
  const outOf = number(form.outOf);
  if (scored && !(value >= 0)) return { problem: "value" };
  if (scored && !(outOf > 0)) return { problem: "outOf" };
  if (scored && value > outOf) return { problem: "value" };
  const raw: Partial<PointBody> = {
    ...(scored && { value, outOf }),
    ...(kind === "time" && { value }),
    ...(form.help && { help: form.help }),
    ...(kind !== "time" && seconds !== undefined && { seconds }),
    ...(note && { note }),
  };
  if (fails(() => parsePointBody(raw, goal.measure))) return { problem: note.length > 1000 ? "note" : "value" };
  return { write: { at, body: parsePointBody(raw, goal.measure) } };
}
