/** The numbers of a report: each point in the goal's units, where the student started and is now, and the trend. */
import { dayNumber, inRange } from "./dates";
import { HELP_LEVELS, HELP_WORDS, type DateRange, type GoalInput, type Measure, type PointInput } from "./types";

const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** The most a value can be. Time has no top. */
export function measureMax(measure: Measure): number | null {
  if (measure.kind === "percent") return 100;
  if (measure.kind === "help") return HELP_LEVELS.length - 1;
  if (measure.kind === "time") return null;
  return finite(measure.max) && measure.max > 0 ? measure.max : null;
}

/** A point's value in the goal's units, or null where the point doesn't say (a marked question and a help goal). */
export function measured(point: PointInput, measure: Measure): number | null {
  const { value, outOf, help, seconds } = point;
  const scaled = finite(outOf) && outOf > 0;
  let result: number | null;
  if (measure.kind === "help") result = help ? HELP_LEVELS.indexOf(help) : !scaled ? value : null;
  else if (measure.kind === "time") result = finite(seconds) ? seconds : !scaled ? value : null;
  else if (!finite(value)) return null;
  else if (measure.kind === "percent") result = scaled ? (value / outOf) * 100 : value;
  else {
    const max = measureMax(measure);
    result = scaled && max !== null ? (value * max) / outOf : value;
  }
  return finite(result) ? result : null;
}

/** As it is shown, and as it is compared: whole percents, levels and seconds; counts and points to one place. */
export function roundValue(measure: Measure, value: number): number {
  const places = measure.kind === "count" || measure.kind === "rubric" ? 10 : 1;
  return Math.round(value * places) / places + 0;
}

export function duration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  const s = `${rest} ${rest === 1 ? "second" : "seconds"}`;
  if (minutes === 0) return s;
  const m = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return rest === 0 ? m : `${m} ${s}`;
}

/** The one way a value is written, in the sentences and in the tables. */
export function formatValue(measure: Measure, value: number): string {
  const n = roundValue(measure, value);
  if (measure.kind === "percent") return `${n}% correct`;
  if (measure.kind === "time") return duration(n);
  if (measure.kind === "help") {
    return HELP_WORDS[HELP_LEVELS[Math.min(HELP_LEVELS.length - 1, Math.max(0, n))]!];
  }
  const max = measureMax(measure);
  const of = max === null ? "" : ` out of ${max}`;
  return measure.kind === "count" ? `${n}${of} correct` : `${n}${of} points`;
}

/** Whether a smaller number is better: the way from the start to the target, else by the kind of measure. */
export function lowerIsBetter(goal: GoalInput): boolean {
  if (goal.target.value !== goal.start.value) return goal.target.value < goal.start.value;
  return goal.measure.kind === "help" || goal.measure.kind === "time";
}

export interface Datum {
  at: string;
  value: number;
  source: PointInput["source"];
}

/** The measured points of a range, oldest first; points of one day keep the order given. */
export function series(points: PointInput[], measure: Measure, range: DateRange): Datum[] {
  return points
    .filter((p) => inRange(p.at, range))
    .flatMap((p) => {
      const value = measured(p, measure);
      return value === null ? [] : [{ at: p.at, value, source: p.source }];
    })
    .sort((a, b) => dayNumber(a.at) - dayNumber(b.at));
}

export type NowMethod = "latest" | "meanLast3";

export interface Now {
  method: NowMethod;
  value: number;
  /** How many points it was worked out from. */
  used: number;
  /** The date of the newest of them. */
  at: string;
}

export function nowOf(data: Datum[], method: NowMethod): Now | null {
  const used = data.slice(method === "latest" ? -1 : -3);
  const last = used[used.length - 1];
  if (!last) return null;
  return { method, value: used.reduce((sum, d) => sum + d.value, 0) / used.length, used: used.length, at: last.at };
}

export interface Trend {
  /** By least squares. */
  perDay: number;
  /** The line's value on this day. */
  valueAt(date: string): number;
}

/** Null with fewer than two different days. */
export function trendOf(data: Datum[]): Trend | null {
  if (data.length === 0) return null;
  const xs = data.map((d) => dayNumber(d.at));
  const mx = xs.reduce((a, b) => a + b, 0) / data.length;
  const my = data.reduce((a, d) => a + d.value, 0) / data.length;
  const spread = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (spread === 0) return null;
  const perDay = data.reduce((a, d, i) => a + (xs[i]! - mx) * (d.value - my), 0) / spread;
  return { perDay, valueAt: (date) => my + perDay * (dayNumber(date) - mx) };
}

export type Status = "met" | "onTrack" | "notOnTrack" | "noData";

export interface Numbers {
  data: Datum[];
  now: Now | null;
  trend: Trend | null;
  /** Where the trend line is on the target date, held within what the measure allows. */
  projected: number | null;
  status: Status;
}

export function numbersOf(
  goal: GoalInput,
  points: PointInput[],
  range: DateRange,
  method: NowMethod = "latest",
): Numbers {
  const { measure, target } = goal;
  const data = series(points, measure, range);
  const now = nowOf(data, method);
  const trend = trendOf(data);
  const line = trend ? trend.valueAt(target.by) : NaN;
  const projected = finite(line) ? Math.max(0, Math.min(measureMax(measure) ?? Infinity, line)) : null;
  const down = lowerIsBetter(goal);
  const reaches = (value: number) => {
    const a = roundValue(measure, value);
    const b = roundValue(measure, target.value);
    return down ? a <= b : a >= b;
  };
  let status: Status = "noData";
  if (now && reaches(now.value)) status = "met";
  // Once the target date has passed, a projection to it says nothing.
  else if (now && dayNumber(now.at) >= dayNumber(target.by)) status = "notOnTrack";
  else if (projected !== null) status = reaches(projected) ? "onTrack" : "notOnTrack";
  return { data, now, trend, projected, status };
}
