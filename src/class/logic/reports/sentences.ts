/**
 * The fixed wording of a report, filled in from the numbers (no AI). One function for each kind of sentence; each
 * gives the sentence with an id, so a teacher's own words can take its place. `iep` words it for an IEP progress
 * report; it is asked for each time and kept nowhere.
 */
import { dayNumber, formatDate, formatRange } from "./dates";
import { duration, formatValue, lowerIsBetter, type Numbers } from "./numbers";
import type { DateRange, ReportInput } from "./types";

export type SentenceId = "start" | "now" | "target" | "trend" | "track" | "data" | "supports";

export interface Sentence {
  id: SentenceId;
  text: string;
}

export interface SentenceContext {
  input: ReportInput;
  numbers: Numbers;
  range: DateRange;
}

export interface Wording {
  iep: boolean;
}

/** What the student did, with the value written as everywhere else. */
function did({ input }: SentenceContext, value: number): string {
  const { measure } = input.goal;
  const v = formatValue(measure, value);
  if (measure.kind === "percent" || measure.kind === "count") return `got ${v}`;
  if (measure.kind === "help") return `did the work ${v}`;
  return measure.kind === "rubric" ? `scored ${v}` : `took ${v}`;
}

export function startSentence(context: SentenceContext, { iep }: Wording): Sentence {
  const { goal, student } = context.input;
  const lead = iep ? "Baseline: on" : "At the start, on";
  return { id: "start", text: `${lead} ${formatDate(goal.start.at)}, ${student} ${did(context, goal.start.value)}.` };
}

export function nowSentence(context: SentenceContext, { iep }: Wording): Sentence {
  const { now } = context.numbers;
  const { student } = context.input;
  const lead = iep ? "Present level: " : "";
  let text: string;
  if (!now)
    text = `${lead}There are no results between ${formatDate(context.range.from)} and ${formatDate(context.range.to)}.`;
  else {
    const when =
      now.method === "latest" || now.used === 1
        ? `In the latest check, on ${formatDate(now.at)}`
        : `On average over the last ${now.used} checks, up to ${formatDate(now.at)}`;
    text = `${lead}${lead ? when.charAt(0).toLowerCase() + when.slice(1) : when}, ${student} ${did(context, now.value)}.`;
  }
  return { id: "now", text };
}

export function targetSentence(context: SentenceContext, { iep }: Wording): Sentence {
  const { measure, target } = context.input.goal;
  const lead = iep ? "Goal criterion" : "Target";
  return { id: "target", text: `${lead}: ${formatValue(measure, target.value)}, by ${formatDate(target.by)}.` };
}

/** How fast the trend line moves in a week, in the measure's units. */
export function trendSentence(context: SentenceContext, _wording: Wording): Sentence | null {
  const { trend } = context.numbers;
  if (!trend) return null;
  const { goal } = context.input;
  const week = trend.perDay * 7;
  const size = Math.round(Math.abs(week) * 10) / 10;
  if (size === 0) return { id: "trend", text: "Over this time the results are holding steady." };
  const better = week < 0 === lowerIsBetter(goal);
  const [one, many] = {
    percent: ["percentage point", "percentage points"],
    count: ["correct answer", "correct answers"],
    rubric: ["point", "points"],
    help: ["step on the help scale", "steps on the help scale"],
    time: ["second", "seconds"],
  }[goal.measure.kind];
  const amount = goal.measure.kind === "time" && size >= 1 ? duration(size) : `${size} ${size === 1 ? one : many}`;
  return {
    id: "trend",
    text: `Over this time the results are getting ${better ? "better" : "worse"}, by about ${amount} a week.`,
  };
}

/** The progress codes of an IEP report. */
export const PROGRESS_CODES = {
  met: { code: "M", words: "goal met" },
  onTrack: { code: "SP", words: "sufficient progress to meet the goal" },
  notOnTrack: { code: "IP", words: "insufficient progress to meet the goal" },
  noData: { code: "ND", words: "not enough data to say" },
} as const;

export function trackSentence(context: SentenceContext, { iep }: Wording): Sentence {
  const { status, projected, now } = context.numbers;
  const { goal, student } = context.input;
  const by = formatDate(goal.target.by);
  const passed = now !== null && dayNumber(now.at) >= dayNumber(goal.target.by);
  const ahead =
    projected === null || passed
      ? ""
      : ` At this rate the result on ${by} would be about ${formatValue(goal.measure, projected)}.`;
  let body: string;
  if (status === "met") body = `${student} has reached the target.`;
  else if (status === "onTrack") body = `${student} is on track to reach the target.${ahead}`;
  else if (status === "noData") body = `There isn't enough data yet to say whether ${student} is on track.`;
  else if (passed) body = `${student} had not reached the target by ${by}.`;
  else body = `${student} is not on track to reach the target yet.${ahead}`;
  if (!iep) return { id: "track", text: body };
  const { code, words } = PROGRESS_CODES[status];
  return { id: "track", text: `Progress code ${code} (${words}). ${body}` };
}

export function dataSentence(context: SentenceContext, { iep }: Wording): Sentence {
  const n = context.numbers.data.length;
  const count = `${n} ${n === 1 ? "result" : "results"}`;
  return {
    id: "data",
    text: `${iep ? "Reporting period:" : "This report covers"} ${formatRange(context.range)}, with ${count}.`,
  };
}

export function supportsSentence(context: SentenceContext, { iep }: Wording): Sentence {
  const { supports } = context.input;
  const lead = iep ? "Accommodations used" : "Supports used";
  return {
    id: "supports",
    text: supports.length ? `${lead}: ${supports.join(", ")}.` : `${lead}: none recorded.`,
  };
}

/** The summary's sentences in order. */
export function summarySentences(context: SentenceContext, wording: Wording): Sentence[] {
  return [
    startSentence(context, wording),
    nowSentence(context, wording),
    targetSentence(context, wording),
    trendSentence(context, wording),
    trackSentence(context, wording),
    dataSentence(context, wording),
  ].filter((s): s is Sentence => s !== null);
}
