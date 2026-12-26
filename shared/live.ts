/**
 * The class's live room as it crosses the network (docs/pm/phase3-handoff.md, step L1b): what a socket carries, both
 * ways, and the bodies of the HTTP changes. Checked by hand on arrival, like everything here. Each object must have
 * exactly the fields it names: nothing extra rides along, and a tool that isn't one of these can't be switched off.
 */
import { ApiFormatError, record } from "./api";
import { isClientId } from "./boards";
import { parseAnswerValue, parseQuestion, type Answer, type Question } from "./questions";

export const PAUSE_WORDS_MAX = 200;
/** An answer to a quick question, as JSON. */
export const QUICK_ANSWER_MAX = 8000;

/** Whether everyone may use them, on top of each student's own supports. Access supports are not here. */
export interface Tools {
  calculator: boolean;
  hints: boolean;
}

/** What is shown to the class: the teacher's own board, or one student's work (without a name). */
export type Shown = { kind: "board"; boardId: string } | { kind: "work"; workId: string };

/** A quick question; `asked` says which asking an answer is to. */
export interface Asked {
  asked: number;
  question: Question;
}

/** A student as staff are told of them. One who isn't listed has no page open and has answered nothing. */
export interface LiveStudent {
  id: string;
  here: boolean;
  stuck: boolean;
  answer: Answer | null;
}

interface Common {
  type: "state";
  paused: boolean;
  words: string;
  tools: Tools;
  question: Asked | null;
}

export type StaffState = Common & {
  role: "staff";
  shown: (Shown & { since: number }) | null;
  students: LiveStudent[];
};

/**
 * `shown` says since when something has been shown and `shownKind` whether it is a teacher's board or a student's work,
 * never which or whose. `stuck` is the student's own.
 */
export type StudentState = Common & {
  role: "student";
  shown: number | null;
  shownKind: Shown["kind"] | null;
  stuck: boolean;
};

export type ServerMessage =
  | StaffState
  | StudentState
  /** To staff: one student has changed; null: gone, with nothing to show. */
  | { type: "student"; id: string; student: LiveStudent | null }
  /** To staff: a student's work has a new change. It is fetched over HTTP. */
  | { type: "poke"; workId: string; seq: number }
  /** To staff: a student's work has new answers. They are fetched over HTTP. */
  | { type: "answers"; workId: string }
  /** To staff: a student's work has new help written on it. It is fetched over HTTP. */
  | { type: "helped"; workId: string }
  /** To everyone: what is shown has a change. It is read at `shown/updates`. */
  | { type: "shown"; seq: number }
  | { type: "pong" };

/** All that a socket may send. */
export type ClientMessage = { type: "ping" } | { type: "visible"; here: boolean };

export const PING = JSON.stringify({ type: "ping" } satisfies ClientMessage);
export const PONG = JSON.stringify({ type: "pong" } satisfies ServerMessage);

const bad = (what: string): never => {
  throw new ApiFormatError(what);
};

/** The object, if it has these fields and no others. */
function exactly(value: unknown, ...names: string[]): Record<string, unknown> {
  const o = record(value);
  const given = Object.keys(o);
  if (given.length !== names.length || !names.every((name) => given.includes(name))) bad(`should hold ${names}.`);
  return o;
}

const flag = (value: unknown): boolean => (typeof value === "boolean" ? value : bad("should be true or false."));

const liveId = (value: unknown): string =>
  typeof value === "string" && isClientId(value) ? value : bad("is not an id.");

const count = (value: unknown): number =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : bad("is not a count.");

/** Plain text on a few lines: no control characters, nor those that turn the reading direction around. */
function words(value: unknown): string {
  if (typeof value !== "string" || value.length > PAUSE_WORDS_MAX) return bad("words are too long.");
  if (/(?!\n)[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)) return bad("words.");
  return value.trim();
}

export function parsePause(value: unknown): { paused: boolean; words: string } {
  const o = exactly(value, "paused", "words");
  return { paused: flag(o.paused), words: words(o.words) };
}

export function parseTools(value: unknown): Tools {
  const o = exactly(value, "calculator", "hints");
  return { calculator: flag(o.calculator), hints: flag(o.hints) };
}

function shownThing(value: unknown): Shown {
  const kind = record(value).kind;
  if (kind === "board") return { kind, boardId: liveId(exactly(value, "kind", "boardId").boardId) };
  if (kind === "work") return { kind, workId: liveId(exactly(value, "kind", "workId").workId) };
  return bad("is not something to show.");
}

export function parseShow(value: unknown): { shown: Shown | null } {
  const o = exactly(value, "shown");
  return { shown: o.shown === null ? null : shownThing(o.shown) };
}

/** A quick question has no key, and no made-up numbers (there is no copy for each student to hold them). */
function quickQuestion(value: unknown): Question {
  const question = parseQuestion(value);
  return question.variables?.length ? bad("a quick question has no variables.") : question;
}

export function parseAsk(value: unknown): { question: Question | null } {
  const o = exactly(value, "question");
  return { question: o.question === null ? null : quickQuestion(o.question) };
}

export function parseStuck(value: unknown): { stuck: boolean } {
  return { stuck: flag(exactly(value, "stuck").stuck) };
}

export function parseClearStuck(value: unknown): { studentId: string } {
  return { studentId: liveId(exactly(value, "studentId").studentId) };
}

function quickAnswer(value: unknown): Answer {
  const answer = parseAnswerValue(value);
  return JSON.stringify(answer).length > QUICK_ANSWER_MAX ? bad("the answer is too long.") : answer;
}

export function parseQuickAnswer(value: unknown): { asked: number; answer: Answer } {
  const o = exactly(value, "asked", "answer");
  return { asked: count(o.asked), answer: quickAnswer(o.answer) };
}

function fromJson(text: unknown): unknown {
  if (typeof text !== "string") return bad("is not text.");
  try {
    return JSON.parse(text);
  } catch {
    return bad("is not JSON.");
  }
}

export function parseClientMessage(text: unknown): ClientMessage {
  const value = fromJson(text);
  const type = record(value).type;
  if (type === "ping") {
    exactly(value, "type");
    return { type };
  }
  if (type === "visible") return { type, here: flag(exactly(value, "type", "here").here) };
  return bad("is not a message.");
}

function liveStudent(value: unknown): LiveStudent {
  const o = exactly(value, "id", "here", "stuck", "answer");
  return {
    id: liveId(o.id),
    here: flag(o.here),
    stuck: flag(o.stuck),
    answer: o.answer === null ? null : parseAnswerValue(o.answer),
  };
}

function asked(value: unknown): Asked | null {
  if (value === null) return null;
  const o = exactly(value, "asked", "question");
  return { asked: count(o.asked), question: parseQuestion(o.question) };
}

function state(value: unknown): StaffState | StudentState {
  const role = record(value).role;
  const common = ["type", "role", "paused", "words", "tools", "question", "shown"];
  if (role !== "staff" && role !== "student") return bad("role.");
  const o = exactly(value, ...common, ...(role === "staff" ? ["students"] : ["stuck", "shownKind"]));
  const shared = {
    type: "state" as const,
    paused: flag(o.paused),
    words: words(o.words),
    tools: parseTools(o.tools),
    question: asked(o.question),
  };
  if (role === "student") {
    const kind = o.shownKind;
    if (kind !== null && kind !== "board" && kind !== "work") return bad("shownKind.");
    return { ...shared, role, shown: o.shown === null ? null : count(o.shown), shownKind: kind, stuck: flag(o.stuck) };
  }
  let shown: StaffState["shown"] = null;
  if (o.shown !== null) {
    const { since, ...thing } = record(o.shown);
    shown = { ...shownThing(thing), since: count(since) };
  }
  if (!Array.isArray(o.students)) return bad("students.");
  return { ...shared, role, shown, students: o.students.map(liveStudent) };
}

export function parseServerMessage(text: unknown): ServerMessage {
  const value = fromJson(text);
  const type = record(value).type;
  switch (type) {
    case "state":
      return state(value);
    case "student": {
      const o = exactly(value, "type", "id", "student");
      return { type, id: liveId(o.id), student: o.student === null ? null : liveStudent(o.student) };
    }
    case "poke": {
      const o = exactly(value, "type", "workId", "seq");
      return { type, workId: liveId(o.workId), seq: count(o.seq) };
    }
    case "answers":
    case "helped":
      return { type, workId: liveId(exactly(value, "type", "workId").workId) };
    case "shown": {
      const o = exactly(value, "type", "seq");
      return { type, seq: count(o.seq) };
    }
    case "pong":
      exactly(value, "type");
      return { type };
    default:
      return bad("is not a message.");
  }
}
