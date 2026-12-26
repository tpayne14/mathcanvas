/** The goal screens' words. Plain and short (docs/design-system.md, section 8). Only the report's switch says "IEP". */
import { HELP_LEVELS, type MeasureKind } from "../../../../shared/goals";
import type { GoalProblem, PointProblem } from "../../logic/goals/form";
import type { Status } from "../../logic/reports/numbers";
import type { SectionKey } from "../../logic/reports/layout";
import type { SentenceId } from "../../logic/reports/sentences";
import { HELP_WORDS } from "../../logic/reports/types";

export const MEASURES: Record<MeasureKind, string> = {
  percent: "Percent correct",
  count: "So many out of so many",
  help: "Help needed",
  rubric: "Rubric points",
  time: "Time taken",
};

export const HELP_OPTIONS = HELP_LEVELS.map((level) => ({ value: level, label: HELP_WORDS[level] }));
export const HELP_VALUES = HELP_LEVELS.map((level, i) => ({ value: String(i), label: HELP_WORDS[level] }));

export const STATUS_WORDS: Record<Status, string> = {
  met: "Goal met",
  onTrack: "On track",
  notOnTrack: "Not on track yet",
  noData: "Not enough data yet",
};

export const GOAL_PROBLEMS: Record<GoalProblem, string> = {
  text: "Say what the goal is, in up to 1,000 characters.",
  max: "Type the “out of” number, from 1 to 1,000.",
  startValue: "Type the starting point, within what this measure allows.",
  startAt: "Choose the start date.",
  targetValue: "Type the target, within what this measure allows.",
  targetBy: "Choose the date to reach the target by.",
  order: "The target date is before the start date.",
  rows: "A rubric takes up to 20 rows of up to 200 characters.",
};

export const POINT_PROBLEMS: Record<PointProblem, string> = {
  date: "Choose the date.",
  value: "Type the result. It can't be more than the “out of” number.",
  outOf: "Type the “out of” number.",
  help: "Choose how much help was given.",
  seconds: "Type the seconds as a number.",
  note: "A note takes up to 1,000 characters.",
};

export const SECTION_WORDS: Record<SectionKey, string> = {
  levels: "Start, now and target",
  summary: "Progress in words",
  graph: "Graph with the goal line",
  supports: "Supports used",
  comments: "Comments",
  samples: "Samples of work",
  table: "Every data point",
  mistakes: "Common mistakes",
};

export const SENTENCE_WORDS: Record<SentenceId, string> = {
  start: "Start",
  now: "Latest",
  target: "Target",
  trend: "Trend",
  track: "On track or not",
  data: "Dates and data",
  supports: "Supports",
};

export const IEP_SWITCH = "Format as an IEP report";
export const IEP_NOTE = "Only for this report. The switch isn't saved.";
