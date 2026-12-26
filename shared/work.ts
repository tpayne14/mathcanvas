/**
 * Assignments, what is given out, students' work and supports, as they cross the network. Requests are checked here by
 * hand on arrival.
 */
import { ApiFormatError, record, textField } from "./api";
import type { Mark, NotCounted, QuestionResult, TeacherMark } from "./marking";
import {
  clientId,
  parseAnswerValue,
  parseQuestions,
  parseSettings,
  QUESTIONS_MAX,
  type Answer,
  type Keys,
  type Question,
  type Settings,
} from "./questions";
import { ROSTER_MAX } from "./roster";

export const ENTRIES_PER_REQUEST = 500;
export const ENTRIES_PER_QUESTION = 500;
export const ENTRIES_PER_WORK = 5000;
export const HAND_INS_PER_WORK = 200;
export const COMMENT_MAX = 2000;
export const EXTRA_TIME_MAX = 4;
/** Added to a test's time for the network. */
export const TIME_GRACE = 30_000;

export interface AssignmentBody {
  id: string;
  organizationId: string;
  /** Its board, saved and read with the boards' own endpoints. */
  boardId: string;
  title: string;
  settings: Settings;
  questions: Question[];
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface Supports {
  extraTime: number;
  hints: boolean;
  calculator: boolean;
}

export interface ProfileBody extends Supports {
  fewerQuestions: boolean;
  /** 0 until a teacher has set something. */
  version: number;
}

export type WorkStatus = "not_started" | "started" | "handed_in" | "returned";

export interface StudentWorkItem {
  id: string;
  title: string;
  due: number | null;
  /** A test, with this student's time in minutes (null: no limit). */
  test: { minutes: number | null } | null;
  status: WorkStatus;
  mark: Mark | null;
}

/** What a student is sent about their own work. While the key is held, nothing says what is right. */
export interface StudentWorkBody {
  id: string;
  /** The class it was given to (its live screens). Missing from a copy kept by an older version. */
  classId?: string;
  title: string;
  status: WorkStatus;
  settings: Settings;
  questions: Question[];
  /** The latest answer to each question, to show again. */
  answers: Record<string, Answer>;
  triesUsed: Record<string, number>;
  notCounted: Record<string, NotCounted>;
  round: number;
  handedInAt: number | null;
  locked: boolean;
  /** Milliseconds of a test's time left, by the server's clock. */
  timeLeft: number | null;
  key: "held" | { keys: Keys; results: Record<string, QuestionResult> };
  /** The computer's and teacher's marks together; null while the key is held. */
  mark: Mark | null;
  /** The teacher's comments and marks, once the student may see them. */
  teacher: Record<string, TeacherMark>;
}

const bad = (what: string): never => {
  throw new ApiFormatError(what);
};

/** A time in milliseconds: a whole number up to the year 2100. */
export const isTime = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 4102444800000;

const time = (value: unknown, what: string) => (isTime(value) ? value : bad(`${what} is not a time.`));

const flag = (value: unknown, what: string) => (typeof value === "boolean" ? value : bad(`${what}.`));

const anId = (value: unknown, what: string) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : bad(`${what} is not an id.`);

function ids(value: unknown, what: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max) return bad(`${what} is not a list.`);
  return [...new Set(value.map((v) => anId(v, what)))];
}

export interface AssignmentContent {
  title: string;
  settings: Settings;
  questions: Question[];
  keys: Keys;
}

export function parseNewAssignment(value: unknown): AssignmentContent & { organizationId: string } {
  const body = record(value);
  return {
    organizationId: anId(body.organizationId, "organizationId"),
    title: textField(body, "title", 200),
    settings: parseSettings(body.settings),
    ...parseQuestions(body.questions ?? [], body.keys),
  };
}

export function parseAssignmentEdit(value: unknown): AssignmentContent {
  const body = record(value);
  return {
    title: textField(body, "title", 200),
    settings: parseSettings(body.settings),
    ...parseQuestions(body.questions, body.keys),
  };
}

/**
 * Taking a copy by a share link: the link's token, and where the copy goes. The token's form isn't checked here: a
 * wrong one is answered as not found.
 */
export function parseShareCopy(value: unknown): { token: string; organizationId: string } {
  const body = record(value);
  return {
    token: textField(body, "token", 200),
    organizationId: anId(body.organizationId, "organizationId"),
  };
}

export type LeaveOut = Record<string, string[]>;

function leaveOut(value: unknown): LeaveOut {
  const entries = Object.entries(record(value ?? {}));
  if (entries.length > ROSTER_MAX) return bad("leaveOut is too long.");
  return Object.fromEntries(
    entries.map(([student, questions]) => [anId(student, "a student"), ids(questions, "leaveOut", QUESTIONS_MAX)]),
  );
}

export interface Give {
  classId: string;
  /** Null: everyone in the class. */
  studentIds: string[] | null;
  leaveOut: LeaveOut;
  /** Undefined: the assignment's own. */
  due: number | null | undefined;
}

export function parseGive(value: unknown): Give {
  const body = record(value);
  return {
    classId: anId(body.classId, "classId"),
    studentIds: body.studentIds === undefined ? null : ids(body.studentIds, "studentIds", ROSTER_MAX),
    leaveOut: leaveOut(body.leaveOut),
    due: body.due === undefined ? undefined : body.due === null ? null : time(body.due, "due"),
  };
}

export function parseAddStudents(value: unknown): { studentIds: string[]; leaveOut: LeaveOut } {
  const body = record(value);
  return { studentIds: ids(body.studentIds, "studentIds", ROSTER_MAX), leaveOut: leaveOut(body.leaveOut) };
}

export interface GivenChange {
  due?: number | null;
  lockAfterDue?: boolean;
  released?: true;
}

export function parseGivenChange(value: unknown): GivenChange {
  const body = record(value);
  return {
    ...(body.due !== undefined && { due: body.due === null ? null : time(body.due, "due") }),
    ...(body.lockAfterDue !== undefined && { lockAfterDue: flag(body.lockAfterDue, "lockAfterDue") }),
    ...(body.released !== undefined && { released: body.released === true ? true : bad("released.") }),
  };
}

export interface NewEntry {
  id: string;
  questionId: string;
  answer: Answer;
  check: boolean;
  deviceAt: number;
  n: number;
}

function entries(value: unknown): NewEntry[] {
  if (!Array.isArray(value) || value.length > ENTRIES_PER_REQUEST) return bad("entries is not a list.");
  return value.map((v) => {
    const o = record(v);
    return {
      id: clientId(o.id, "an entry's id"),
      questionId: clientId(o.questionId, "questionId"),
      answer: parseAnswerValue(o.answer),
      check: flag(o.check ?? false, "check"),
      deviceAt: time(o.deviceAt, "deviceAt"),
      n: Number.isSafeInteger(o.n) && (o.n as number) >= 0 ? (o.n as number) : bad("n."),
    };
  });
}

/** `sentAt`: the device's clock as it sends, which says how long it held what it sends. */
export function parseEntries(value: unknown): { entries: NewEntry[]; sentAt: number } {
  const body = record(value);
  return { entries: entries(body.entries), sentAt: time(body.sentAt, "sentAt") };
}

export function parseHandIn(value: unknown) {
  const body = record(value);
  return {
    id: clientId(body.id, "a hand-in's id"),
    round: Number.isSafeInteger(body.round) && (body.round as number) >= 1 ? (body.round as number) : bad("round."),
    deviceAt: time(body.deviceAt, "deviceAt"),
    sentAt: time(body.sentAt, "sentAt"),
    /** Every answer the device hasn't had confirmed. */
    answers: entries(body.answers ?? []),
  };
}

export interface NewMark {
  /** Null: the work as a whole. */
  questionId: string | null;
  done: boolean | null;
  points: number | null;
  comment: string | null;
}

export function parseMarks(value: unknown): NewMark[] {
  const marks = record(value).marks;
  if (!Array.isArray(marks) || marks.length > QUESTIONS_MAX + 1) return bad("marks is not a list.");
  return marks.map((v) => {
    const o = record(v);
    const points = o.points ?? null;
    if (points !== null && !(typeof points === "number" && points >= 0 && points <= 100000)) return bad("points.");
    const comment = o.comment ?? null;
    if (comment !== null && (typeof comment !== "string" || comment.length > COMMENT_MAX)) return bad("comment.");
    const done = o.done ?? null;
    return {
      questionId: o.questionId === null || o.questionId === undefined ? null : clientId(o.questionId, "questionId"),
      done: done === null ? null : flag(done, "done"),
      points,
      comment: comment?.trim() ? comment : null,
    };
  });
}

export function parseProfile(value: unknown): ProfileBody {
  const body = record(value);
  const extraTime = body.extraTime;
  if (!(typeof extraTime === "number" && extraTime >= 1 && extraTime <= EXTRA_TIME_MAX)) return bad("extraTime.");
  const version = body.version;
  if (!Number.isSafeInteger(version) || (version as number) < 0) return bad("version is missing.");
  return {
    extraTime,
    hints: flag(body.hints, "hints"),
    calculator: flag(body.calculator, "calculator"),
    fewerQuestions: flag(body.fewerQuestions, "fewerQuestions"),
    version: version as number,
  };
}
