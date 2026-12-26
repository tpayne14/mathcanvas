/**
 * A student's goals, their data points and the questions linked to them, as they cross the network and as the report
 * builder reads them (docs/phase3-plan.md, "Goals and reports"). Both sides check what arrives here, by hand.
 *
 * What is readable about a goal or a point is in its `body` alone, so end-to-end encryption can later replace that one
 * field. Times (`madeAt`, `endedAt`, a point's `at`) are milliseconds since 1970; a goal's `start.at` and `target.by`
 * are calendar dates (YYYY-MM-DD).
 *
 * A number in a goal (start, target) or a point (value) means, by the measure's kind:
 *   percent  start and target: percent correct, 0 to 100. A point: `value` right out of `outOf` (so 4 of 5 is 80%).
 *   count    "so many out of `measure.max`". A point: `value` right out of `outOf`.
 *   help     how much help, an index into HELP_LEVELS: 0 on their own … 4 with an adult. Lower is better.
 *   rubric   points out of `measure.max`. A point: `value` out of `outOf`.
 *   time     seconds. Lower is better.
 */
import { ApiFormatError, record } from "./api";
import { clientId } from "./questions";

export const MEASURE_KINDS = ["percent", "count", "help", "rubric", "time"] as const;
export type MeasureKind = (typeof MEASURE_KINDS)[number];

/** From least help to most: on their own, with a reminder, with a hint, with a worked example, with an adult. */
export const HELP_LEVELS = ["own", "reminder", "hint", "example", "adult"] as const;
export type HelpLevel = (typeof HELP_LEVELS)[number];

export const GOALS_PER_STUDENT = 50;
export const POINTS_PER_GOAL = 2000;
export const LINKS_PER_GOAL = 200;
export const GOAL_TEXT_MAX = 1000;
export const GOAL_NOTES_MAX = 4000;
export const POINT_NOTE_MAX = 1000;
export const RUBRIC_ROWS_MAX = 20;
export const RUBRIC_ROW_MAX = 200;
export const MEASURE_MAX = 1000;
export const SECONDS_MAX = 86_400;

export interface Measure {
  kind: MeasureKind;
  /** The "out of" of count and rubric; not there for the other kinds. */
  max?: number;
  /** A rubric's rows, in words. */
  rubric?: { rows: string[] };
}

export interface GoalBody {
  /** What the goal is, in words. */
  text: string;
  measure: Measure;
  /** Where the student started. */
  start: { value: number; at: string };
  target: { value: number; by: string };
  notes: string;
}

export interface Goal {
  id: string;
  studentId: string;
  /** The user id of who made it. */
  madeBy: string;
  madeAt: number;
  endedAt: number | null;
  /** Goes up with every change; a change sends the one it read. */
  version: number;
  body: GoalBody;
}

export interface PointBody {
  value: number;
  outOf?: number;
  /** For a help goal, what `value` says in words; on another kind, help that was given. */
  help?: HelpLevel;
  /** Time taken. */
  seconds?: number;
  note?: string;
}

export type PointSource = "typed" | "question";

export interface GoalPoint {
  id: string;
  goalId: string;
  /** When the student did it. */
  at: number;
  /** The user id of who recorded it, or who marked the question; null when the computer's check made it. */
  by: string | null;
  source: PointSource;
  /**
   * For a point from a question. Gone (`givenId`, `workId`) once what was given has been taken back: the point stays
   * and nothing changes it any more.
   */
  givenId?: string;
  questionId?: string;
  workId?: string;
  body: PointBody;
}

/** A question of something given to a class, whose answers give the goal points. */
export interface GoalLink {
  givenId: string;
  questionId: string;
}

export interface GoalWithData extends Goal {
  /** Oldest first; only those in the range asked for. */
  points: GoalPoint[];
  links: GoalLink[];
}

export interface GoalsBody {
  goals: GoalWithData[];
}

export interface PointWrite {
  at: number;
  body: PointBody;
}

export interface LinksWrite {
  givenId: string;
  questionIds: string[];
}

const bad = (message: string): never => {
  throw new ApiFormatError(message);
};

function words(value: unknown, what: string, max: number, required = false): string {
  if (typeof value !== "string") return bad(`${what} is not text.`);
  const trimmed = value.trim();
  if (trimmed.length > max || (required && !trimmed)) return bad(`${what} should be up to ${max} characters.`);
  return trimmed;
}

function amount(value: unknown, what: string, max: number, whole = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max)
    return bad(`${what} should be a number from 0 to ${max}.`);
  if (whole && !Number.isInteger(value)) return bad(`${what} should be a whole number.`);
  return value;
}

function day(value: unknown, what: string): string {
  const real =
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value);
  return real ? (value as string) : bad(`${what} should be a date (YYYY-MM-DD).`);
}

function time(value: unknown, what: string): number {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : bad(`${what} is not a time.`);
}

const text = (value: unknown): string => (typeof value === "string" ? value : bad("should be text."));

function among<T extends string>(value: unknown, choices: readonly T[], what: string): T {
  return choices.find((c) => c === value) ?? bad(`${what} should be one of ${choices.join(", ")}.`);
}

function list<T>(value: unknown, what: string, read: (entry: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(read) : bad(`${what} is not a list.`);
}

export function parseMeasure(value: unknown): Measure {
  const o = record(value);
  const kind = among(o.kind, MEASURE_KINDS, "measure.kind");
  const measure: Measure = { kind };
  if (kind === "count" || kind === "rubric") {
    const max = amount(o.max, "measure.max", MEASURE_MAX);
    measure.max = max > 0 ? max : bad("measure.max should be more than 0.");
  }
  if (kind === "rubric" && o.rubric !== undefined) {
    const rows = list(record(o.rubric).rows, "measure.rubric.rows", (row) =>
      words(row, "a rubric row", RUBRIC_ROW_MAX, true),
    );
    if (rows.length > RUBRIC_ROWS_MAX) bad("too many rubric rows.");
    measure.rubric = { rows };
  }
  return measure;
}

/** The largest start or target a measure can have. */
export function valueMax({ kind, max }: Measure): number {
  if (kind === "percent") return 100;
  if (kind === "help") return HELP_LEVELS.length - 1;
  if (kind === "time") return SECONDS_MAX;
  return max!;
}

export function parseGoalBody(value: unknown): GoalBody {
  const o = record(value);
  const measure = parseMeasure(o.measure);
  const start = record(o.start);
  const target = record(o.target);
  const reading = (v: unknown, what: string) => amount(v, what, valueMax(measure), measure.kind === "help");
  const body: GoalBody = {
    text: words(o.text, "text", GOAL_TEXT_MAX, true),
    measure,
    start: { value: reading(start.value, "start.value"), at: day(start.at, "start.at") },
    target: { value: reading(target.value, "target.value"), by: day(target.by, "target.by") },
    notes: words(o.notes ?? "", "notes", GOAL_NOTES_MAX),
  };
  if (body.target.by < body.start.at) bad("target.by is before start.at.");
  return body;
}

/** A point's body as typed for a goal with this measure; what the measure fixes (`value` for help) is filled in. */
export function parsePointBody(value: unknown, measure: Measure): PointBody {
  const o = record(value);
  const help = o.help === undefined ? undefined : among(o.help, HELP_LEVELS, "help");
  const seconds = o.seconds === undefined ? undefined : amount(o.seconds, "seconds", SECONDS_MAX);
  const note = o.note === undefined ? undefined : words(o.note, "note", POINT_NOTE_MAX);
  const extras = { ...(help && { help }), ...(seconds !== undefined && { seconds }), ...(note && { note }) };
  if (measure.kind === "help") {
    if (!help) return bad("help is missing.");
    return { value: HELP_LEVELS.indexOf(help), ...extras };
  }
  if (measure.kind === "time") return { value: amount(o.value, "value", SECONDS_MAX), ...extras };
  const outOf = amount(
    o.outOf ?? (measure.kind === "rubric" ? measure.max : undefined),
    "outOf",
    MEASURE_MAX * MEASURE_MAX,
  );
  if (outOf <= 0) bad("outOf should be more than 0.");
  return { value: amount(o.value, "value", outOf), outOf, ...extras };
}

/** A point as sent to be kept; the body is checked against the goal's measure, which only the server has. */
export function parsePointWrite(value: unknown): { at: number; body: unknown } {
  const o = record(value);
  return { at: time(o.at, "at"), body: record(o.body) };
}

export function parseLinksWrite(value: unknown): LinksWrite {
  const o = record(value);
  const questionIds = list(o.questionIds, "questionIds", (q) => clientId(q, "questionIds"));
  if (questionIds.length === 0 || questionIds.length > LINKS_PER_GOAL) bad("questionIds should have 1 or more.");
  return { givenId: id(o.givenId, "givenId"), questionIds: [...new Set(questionIds)] };
}

function id(value: unknown, what: string): string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : bad(`${what} is not an id.`);
}

// What the server answers, checked as it arrives in the app.

export function parseStoredPointBody(value: unknown): PointBody {
  const o = record(value);
  const number = (v: unknown) => amount(v, "a point's number", Number.MAX_SAFE_INTEGER);
  return {
    value: number(o.value),
    ...(o.outOf !== undefined && { outOf: number(o.outOf) }),
    ...(o.help !== undefined && { help: among(o.help, HELP_LEVELS, "help") }),
    ...(o.seconds !== undefined && { seconds: number(o.seconds) }),
    ...(o.note !== undefined && { note: text(o.note) }),
  };
}

export function parsePoint(value: unknown): GoalPoint {
  const o = record(value);
  return {
    id: id(o.id, "id"),
    goalId: id(o.goalId, "goalId"),
    at: time(o.at, "at"),
    by: o.by === null ? null : id(o.by, "by"),
    source: among(o.source, ["typed", "question"] as const, "source"),
    ...(o.givenId !== undefined && { givenId: id(o.givenId, "givenId") }),
    ...(o.questionId !== undefined && { questionId: id(o.questionId, "questionId") }),
    ...(o.workId !== undefined && { workId: id(o.workId, "workId") }),
    body: parseStoredPointBody(o.body),
  };
}

export function parseGoal(value: unknown): Goal {
  const o = record(value);
  return {
    id: id(o.id, "id"),
    studentId: id(o.studentId, "studentId"),
    madeBy: id(o.madeBy, "madeBy"),
    madeAt: time(o.madeAt, "madeAt"),
    endedAt: o.endedAt === null ? null : time(o.endedAt, "endedAt"),
    version: time(o.version, "version"),
    body: parseGoalBody(o.body),
  };
}

export function parseGoals(value: unknown): GoalsBody {
  return {
    goals: list(record(value).goals, "goals", (entry) => {
      const o = record(entry);
      return {
        ...parseGoal(o),
        points: list(o.points, "points", parsePoint),
        links: list(o.links, "links", (l) => {
          const link = record(l);
          return { givenId: id(link.givenId, "givenId"), questionId: id(link.questionId, "questionId") };
        }),
      };
    }),
  };
}
