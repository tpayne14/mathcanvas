/**
 * What a report is made from (docs/phase3-plan.md, "Goals and reports"). The goals and points data (`shared/goals.ts`)
 * is adapted to this in one place by the screens, so a change there doesn't reach the engine.
 *
 * Dates are calendar dates, "YYYY-MM-DD". Values are numbers in the goal's own units: percent 0 to 100; "count" and
 * "rubric" out of `measure.max`; "help" the position in HELP_LEVELS (0 is on their own); "time" seconds.
 */

export const HELP_LEVELS = ["own", "reminder", "hint", "example", "adult"] as const;
export type HelpLevel = (typeof HELP_LEVELS)[number];

export const HELP_WORDS: Record<HelpLevel, string> = {
  own: "on their own",
  reminder: "with a reminder",
  hint: "with a hint",
  example: "with a worked example",
  adult: "with an adult",
};

export type MeasureKind = "percent" | "count" | "help" | "rubric" | "time";

export interface Measure {
  kind: MeasureKind;
  /** "count": the "out of" number. "rubric": the most points. */
  max?: number;
  /** The rubric's rows, in words. */
  rows?: string[];
}

export interface GoalInput {
  text: string;
  measure: Measure;
  start: { value: number; at: string };
  target: { value: number; by: string };
}

export interface PointInput {
  at: string;
  /** In the goal's units, or out of `outOf` where that is given (a marked question: 2 out of 3). */
  value: number | null;
  outOf?: number;
  help?: HelpLevel;
  seconds?: number;
  note?: string;
  source: "typed" | "question";
}

export interface SampleInput {
  id: string;
  title: string;
  /** SVG markup. It is only ever shown as a picture, never put into the page as markup. */
  svg?: string;
  /** A `data:image/…;base64,` address. Anything else is left out. */
  picture?: string;
  /** The picture's size in pixels, for Word. */
  width?: number;
  height?: number;
}

export interface MistakeInput {
  answer: string;
  count: number;
}

export interface ReportInput {
  goal: GoalInput;
  points: PointInput[];
  /** The student's display name. */
  student: string;
  /** The supports used, by name. */
  supports: string[];
  comments: string[];
  samples: SampleInput[];
  mistakes: MistakeInput[];
}

export interface DateRange {
  from: string;
  to: string;
}
