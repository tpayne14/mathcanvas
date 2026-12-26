/**
 * What the server answers to sign-in, classes and people, checked as it arrives in the app, by hand like the rest of
 * shared/. The types are those the server's routes use.
 */
import { LOG_ACTIONS, LOG_ACTORS, LOG_REASONS, LOG_TARGETS, type AccessLogBody } from "./accessLog";
import { ApiFormatError, record } from "./api";
import type { LicenseBody, LicensedOrganization, LicenseState, OrganizationLicensesBody } from "./license";
import type { BoardBody, BoardList } from "./boards";
import type { InvitationBody, InvitationsBody, MeBody, ProvidersBody } from "./auth";
import type { ClassBody, StaffBody, StudentBody } from "./classes";
import type { Part, Verdict } from "./checking";
import type { Entry, Mark, NotCounted, QuestionResult, TeacherMark } from "./marking";
import {
  parseAnswerValue,
  parseQuestion,
  parseQuestions,
  parseSettings,
  type Answer,
  type Keys,
  type Question,
  type Settings,
} from "./questions";
import {
  EXTRA_TIME_MAX,
  isTime,
  type AssignmentBody,
  type StudentWorkBody,
  type StudentWorkItem,
  type Supports,
  type WorkStatus,
} from "./work";

function text(value: unknown): string {
  if (typeof value !== "string") throw new ApiFormatError("should be text.");
  return value;
}

function number(value: unknown): number {
  if (!Number.isFinite(value)) throw new ApiFormatError("should be a number.");
  return value as number;
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new ApiFormatError("should be a boolean.");
  return value;
}

const maybe = <T>(value: unknown, read: (value: unknown) => T): T | null => (value === null ? null : read(value));

function among<T extends string>(value: unknown, choices: readonly T[]): T {
  const found = choices.find((choice) => choice === value);
  if (found === undefined) throw new ApiFormatError(`should be one of ${choices.join(", ")}.`);
  return found;
}

function list<T>(value: unknown, read: (entry: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ApiFormatError("should be a list.");
  return value.map(read);
}

export const parseStatus = (value: unknown): { status: "ok" } => ({
  status: among(record(value).status, ["ok"] as const),
});

export function parseProviders(value: unknown): ProvidersBody {
  const body = record(value);
  return {
    providers: list(body.providers, (entry) => {
      const item = record(entry);
      return { id: text(item.id), name: text(item.name) };
    }),
    ...(body.testSite === true && { testSite: true as const }),
  };
}

export function parseMe(value: unknown): MeBody {
  const body = record(value);
  const user = record(body.user);
  return {
    user: { id: text(user.id), name: text(user.name), email: text(user.email), owner: flag(user.owner) },
    organizations: list(body.organizations, (entry) => {
      const item = record(entry);
      return {
        id: text(item.id),
        name: text(item.name),
        kind: among(item.kind, ["school", "individual"] as const),
        admin: flag(item.admin),
        // Absent in what a device remembered before these were sent (logic/boards/identity.ts).
        ...(item.license !== undefined && { license: parseLicenseState(item.license) }),
      };
    }),
    ...(body.deletions !== undefined && {
      deletions: list(body.deletions, (entry) => {
        const item = record(entry);
        return { classId: text(item.classId), name: text(item.name), deleteOn: text(item.deleteOn) };
      }),
    }),
  };
}

function parseLicenseState(value: unknown): LicenseState {
  const item = record(value);
  return { live: flag(item.live), until: maybe(item.until, text) };
}

export function parseLicense(value: unknown): LicenseBody {
  const item = record(value);
  return {
    id: text(item.id),
    startsOn: text(item.startsOn),
    endsOn: text(item.endsOn),
    endedAt: maybe(item.endedAt, number),
    ...(item.note !== undefined && { note: text(item.note) }),
  };
}

export function parseOrganizationLicenses(value: unknown): OrganizationLicensesBody {
  return { ...parseLicenseState(value), licenses: list(record(value).licenses, parseLicense) };
}

export const parseAllLicenses = (value: unknown): { organizations: LicensedOrganization[] } => ({
  organizations: list(record(value).organizations, (entry) => {
    const item = record(entry);
    return {
      id: text(item.id),
      name: text(item.name),
      kind: among(item.kind, ["school", "individual"] as const),
      ...parseOrganizationLicenses(entry),
    };
  }),
});

export function parseAccessLog(value: unknown): AccessLogBody {
  const body = record(value);
  return {
    lines: list(body.lines, (entry) => {
      const item = record(entry);
      const actor = record(item.actor);
      const target = record(item.target);
      return {
        id: text(item.id),
        at: number(item.at),
        actor: { kind: among(actor.kind, LOG_ACTORS), name: maybe(actor.name, text) },
        action: among(item.action, LOG_ACTIONS),
        target: { kind: among(target.kind, LOG_TARGETS), name: maybe(target.name, text) },
        classId: maybe(item.classId, text),
        ...(item.reason !== undefined && { reason: among(item.reason, LOG_REASONS) }),
      };
    }),
    next: maybe(body.next, text),
  };
}

export function parseClass(value: unknown): ClassBody {
  const item = record(value);
  return {
    id: text(item.id),
    organizationId: text(item.organizationId),
    name: text(item.name),
    status: among(item.status, ["active", "ended"] as const),
    startsOn: maybe(item.startsOn, text),
    endsOn: maybe(item.endsOn, text),
    deleteOn: text(item.deleteOn),
    role: maybe(item.role, (role) => among(role, ["teacher", "co-teacher", "aide"] as const)),
    version: number(item.version),
  };
}

export const parseClasses = (value: unknown) => ({ classes: list(record(value).classes, parseClass) });

export function parseStudent(value: unknown): StudentBody {
  const item = record(value);
  return { id: text(item.id), name: text(item.name), version: number(item.version) };
}

export const parseStudents = (value: unknown) => ({ students: list(record(value).students, parseStudent) });

/** Names that may be students one already teaches. */
export function parseMatches(value: unknown): { matches: { name: string; students: { id: string }[] }[] } {
  return {
    matches: list(record(value).matches, (entry) => {
      const item = record(entry);
      return { name: text(item.name), students: list(item.students, (s) => ({ id: text(record(s).id) })) };
    }),
  };
}

function person(value: unknown): { userId: string; name: string; email: string } {
  const item = record(value);
  return { userId: text(item.userId), name: text(item.name), email: text(item.email) };
}

export function parseStaffList(value: unknown): { staff: StaffBody[] } {
  return {
    staff: list(record(value).staff, (entry) => ({
      ...person(entry),
      role: among(record(entry).role, ["teacher", "co-teacher", "aide"] as const),
    })),
  };
}

export const parseStaffAdded = (value: unknown) => ({
  userId: text(record(value).userId),
  role: among(record(value).role, ["co-teacher", "aide"] as const),
});

export const parseCaseManagers = (value: unknown) => ({ caseManagers: list(record(value).caseManagers, person) });

export const parseUserId = (value: unknown) => ({ userId: text(record(value).userId) });

export const parseMembers = (value: unknown) => ({
  members: list(record(value).members, (entry) => ({ ...person(entry), admin: flag(record(entry).admin) })),
});

export function parseInvitation(value: unknown): InvitationBody {
  const item = record(value);
  return {
    id: text(item.id),
    email: text(item.email),
    organizationId: maybe(item.organizationId, text),
    admin: flag(item.admin),
    expiresAt: number(item.expiresAt),
  };
}

export const parseInvitations = (value: unknown): InvitationsBody => ({
  invitations: list(record(value).invitations, parseInvitation),
});

// Joining (shared/join.ts).

export const parseCard = (value: unknown) => ({ secret: text(record(value).secret) });

export const parseCards = (value: unknown) => ({
  cards: list(record(value).cards, (entry) => {
    const item = record(entry);
    return { studentId: text(item.studentId), name: text(item.name), secret: text(item.secret) };
  }),
});

export const parsePersonalCodeMade = (value: unknown) => ({ code: text(record(value).code) });

const openCode = (value: unknown) => ({ code: text(record(value).code), closesAt: number(record(value).closesAt) });
export const parseClassCodeMade = openCode;
export const parseClassCodeOpen = (value: unknown) => ({ open: maybe(record(value).open, openCode) });

export const parseWaiting = (value: unknown) => ({
  waiting: list(record(value).waiting, (entry) => {
    const item = record(entry);
    return {
      id: text(item.id),
      name: text(item.name),
      studentId: maybe(item.studentId, text),
      askedAt: number(item.askedAt),
    };
  }),
});

export const parseJoins = (value: unknown) => ({
  joins: list(record(value).joins, (entry) => {
    const item = record(entry);
    return {
      studentId: text(item.studentId),
      name: text(item.name),
      joinedAt: maybe(item.joinedAt, number),
      way: maybe(item.way, (way) => among(way, ["card", "shared-card", "code", "class-code"] as const)),
    };
  }),
});

export const parseAsked = (value: unknown) => ({ status: among(record(value).status, ["waiting"] as const) });

export const parseWaitingAnswer = (value: unknown) => ({
  status: among(record(value).status, ["waiting", "refused", "admitted"] as const),
});

export function parseStudentMe(value: unknown) {
  const body = record(value);
  const student = record(body.student);
  const notice = record(body.notice);
  return {
    student: { id: text(student.id), name: text(student.name) },
    classes: list(body.classes, (entry) => ({ id: text(record(entry).id), name: text(record(entry).name) })),
    sharedDevice: flag(body.sharedDevice),
    notice: { needed: flag(notice.needed), version: text(notice.version) },
  };
}
export type StudentMe = ReturnType<typeof parseStudentMe>;

export function parseBoard(value: unknown): BoardBody {
  const o = record(value);
  return {
    id: text(o.id),
    organizationId: text(o.organizationId),
    name: text(o.name),
    version: number(o.version),
    used: number(o.used),
    createdAt: number(o.createdAt),
    updatedAt: number(o.updatedAt),
  };
}

export function parseBoards(value: unknown): BoardList {
  const o = record(value);
  return {
    boards: list(o.boards, parseBoard),
    used: number(o.used),
    limit: number(o.limit),
    boardLimit: number(o.boardLimit),
  };
}

export interface AssignmentListed {
  id: string;
  boardId: string;
  title: string;
  version: number;
  updatedAt: number;
}

export function parseAssignments(value: unknown): { assignments: AssignmentListed[] } {
  return {
    assignments: list(record(value).assignments, (entry) => {
      const item = record(entry);
      return {
        id: text(item.id),
        boardId: text(item.boardId),
        title: text(item.title),
        version: number(item.version),
        updatedAt: number(item.updatedAt),
      };
    }),
  };
}

/** Questions as sent, checked as the server checks them. Their keys come from their own endpoint. */
function questionsOnly(value: unknown): Question[] {
  return list(value, parseQuestion);
}

export interface GivenNote {
  id: string;
  classId: string;
  givenAt: number;
}

/** `shared`: a share link to it works (only answers to reading one say). */
export function parseAssignment(value: unknown): AssignmentBody & { given: GivenNote[]; shared: boolean } {
  const item = record(value);
  return {
    id: text(item.id),
    organizationId: text(item.organizationId),
    boardId: text(item.boardId),
    title: text(item.title),
    settings: parseSettings(item.settings),
    questions: questionsOnly(item.questions),
    version: number(item.version),
    createdAt: number(item.createdAt),
    updatedAt: number(item.updatedAt),
    given:
      item.given === undefined
        ? []
        : list(item.given, (entry) => {
            const given = record(entry);
            return { id: text(given.id), classId: text(given.classId), givenAt: number(given.givenAt) };
          }),
    shared: item.shared === true,
  };
}

/** A new share link's token, told this once. */
export const parseShareToken = (value: unknown) => ({ token: text(record(value).token) });

/** The copy made from a share link. */
export const parseCopied = (value: unknown) => ({ id: text(record(value).id) });

/** The keys, checked against the questions they answer (parseQuestions throws where one is missing or wrong). */
export function parseKeys(questions: readonly Question[], value: unknown): Keys {
  return parseQuestions(questions, record(value).keys).keys;
}

export const parseGiveResult = (value: unknown): { id: string; students: number } => {
  const item = record(value);
  return { id: text(item.id), students: number(item.students) };
};

export interface GivenSummary {
  id: string;
  classId: string;
  title: string;
  due: number | null;
  test: boolean;
  givenAt: number;
  releasedAt: number | null;
}

const time = (value: unknown): number => {
  if (!isTime(value)) throw new ApiFormatError("should be a time.");
  return value;
};

function givenSummary(value: unknown): GivenSummary {
  const item = record(value);
  return {
    id: text(item.id),
    classId: text(item.classId),
    title: text(item.title),
    due: maybe(item.due, time),
    test: flag(item.test),
    givenAt: time(item.givenAt),
    releasedAt: maybe(item.releasedAt, time),
  };
}

export const parseGivenList = (value: unknown): { given: GivenSummary[] } => ({
  given: list(record(value).given, givenSummary),
});

/** One student in what was given, with where they have got to. `mark` has the teacher's marks in it already. */
export interface GivenStudent {
  workId: string;
  studentId: string;
  name: string;
  status: WorkStatus;
  mark: Mark;
  late: boolean;
  offline: boolean;
  /** Something arrived after a test's time ran out. */
  afterTime: boolean;
}

export interface GivenDetail extends GivenSummary {
  settings: Settings;
  questions: Question[];
  students: GivenStudent[];
}

export function parseGivenDetail(value: unknown): GivenDetail {
  const item = record(value);
  return {
    ...givenSummary(value),
    settings: parseSettings(item.settings),
    questions: questionsOnly(item.questions),
    students: list(item.students, (entry) => {
      const student = record(entry);
      return {
        workId: text(student.workId),
        studentId: text(student.studentId),
        name: text(student.name),
        status: among(student.status, STATUSES),
        mark: parseMark(student.mark),
        late: flag(student.late),
        offline: flag(student.offline),
        afterTime: flag(student.afterTime),
      };
    }),
  };
}

/** One student's work as their teachers, aides and case managers see it. */
export interface StaffWork {
  id: string;
  studentId: string;
  title: string;
  status: WorkStatus;
  /** Nothing more is taken from the student or anyone else (handed in and locked, or out of time). */
  locked: boolean;
  settings: Settings;
  /** This student's own: their numbers, and without the questions left out for them. */
  questions: Question[];
  /** Null for those who may not have the key (a case manager). */
  keys: Keys | null;
  /** Every answer that arrived, with who typed it (null: the student). */
  entries: (Entry & { by: string | null })[];
  results: Record<string, QuestionResult>;
  mark: Mark;
  /** The teacher's and aides' marks by question id; "" for the work as a whole. */
  marks: Record<string, TeacherMark>;
  late: boolean;
  offline: boolean;
  afterTime: boolean;
  /** What arrived after a test's time is counted. */
  acceptLate: boolean;
  openedAt: number | null;
  handedInAt: number | null;
  handedInDeviceAt: number | null;
  round: number;
  returnedAt: number | null;
}

function parseEntry(value: unknown): StaffWork["entries"][number] {
  const item = record(value);
  return {
    id: text(item.id),
    questionId: text(item.questionId),
    answer: parseAnswerValue(item.answer),
    check: flag(item.check),
    deviceAt: time(item.deviceAt),
    n: count(item.n),
    madeAt: time(item.madeAt),
    receivedAt: time(item.receivedAt),
    by: maybe(item.by, text),
  };
}

export function parseStaffWork(value: unknown): StaffWork {
  const item = record(value);
  const questions = questionsOnly(item.questions);
  return {
    id: text(item.id),
    studentId: text(item.studentId),
    title: text(item.title),
    status: among(item.status, STATUSES),
    locked: flag(item.locked),
    settings: parseSettings(item.settings),
    questions,
    keys: item.keys === null ? null : parseKeys(questions, item),
    entries: list(item.entries, parseEntry),
    results: byName(item.results, parseQuestionResult),
    mark: parseMark(item.mark),
    marks: byName(item.marks, parseTeacherMark),
    late: flag(item.late),
    offline: flag(item.offline),
    afterTime: flag(item.afterTime),
    acceptLate: flag(item.acceptLate),
    openedAt: maybe(item.openedAt, time),
    handedInAt: maybe(item.handedInAt, time),
    handedInDeviceAt: maybe(item.handedInDeviceAt, time),
    round: count(item.round),
    returnedAt: maybe(item.returnedAt, time),
  };
}

const STATUSES = ["not_started", "started", "handed_in", "returned"] as const;
const VERDICTS = ["right", "wrong", "partly", "look", "none"] as const satisfies readonly Verdict[];
const PARTS = ["right", "wrong", "look", "form", "none"] as const satisfies readonly Part[];
const NOT_COUNTED = [
  "after_hand_in",
  "after_time",
  "after_due",
  "after_release",
  "no_tries",
] as const satisfies readonly NotCounted[];

/** An object whose values are each read, by name. */
function byName<T>(value: unknown, read: (entry: unknown) => T): Record<string, T> {
  return Object.fromEntries(Object.entries(record(value)).map(([name, entry]) => [name, read(entry)]));
}

const count = (value: unknown): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new ApiFormatError("should be a count.");
  return value as number;
};

function parseMark(value: unknown): Mark {
  const item = record(value);
  return {
    done: flag(item.done),
    points: maybe(item.points, number),
    outOf: maybe(item.outOf, number),
    needsLook: flag(item.needsLook),
  };
}

function parseQuestionResult(value: unknown): QuestionResult {
  const item = record(value);
  return {
    verdict: among(item.verdict, VERDICTS),
    share: number(item.share),
    ...(item.parts !== undefined && { parts: byName(item.parts, (part) => among(part, PARTS)) }),
    ...(item.form !== undefined && { form: flag(item.form) }),
    answer: maybe(item.answer, parseAnswerValue),
    entryId: maybe(item.entryId, text),
    triesUsed: count(item.triesUsed),
    notCounted: byName(item.notCounted, (why) => among(why, NOT_COUNTED)),
  };
}

function parseTeacherMark(value: unknown): TeacherMark {
  const item = record(value);
  return {
    done: maybe(item.done, flag),
    points: maybe(item.points, number),
    comment: maybe(item.comment, text),
    by: text(item.by),
    at: time(item.at),
  };
}

/** A student's list of work: titles and where each stands, never the questions. */
export function parseStudentWorkList(value: unknown): StudentWorkItem[] {
  return list(record(value).work, (entry) => {
    const item = record(entry);
    const test = maybe(item.test, (t) => ({ minutes: maybe(record(t).minutes, number) }));
    return {
      id: text(item.id),
      title: text(item.title),
      due: maybe(item.due, time),
      test,
      status: among(item.status, STATUSES),
      mark: maybe(item.mark, parseMark),
    };
  });
}

/**
 * A student's view of one piece of work. After `answers` and `hand-in` the server adds `unknown`: the ids of the
 * entries it did not keep because their question isn't in this work (so asking again would change nothing).
 */
export function parseStudentWork(value: unknown): StudentWorkBody & { unknown?: string[] } {
  const item = record(value);
  const questions = list(item.questions, parseQuestion);
  const key = item.key === "held" ? ("held" as const) : record(item.key);
  return {
    id: text(item.id),
    ...(item.classId !== undefined && { classId: text(item.classId) }),
    title: text(item.title),
    status: among(item.status, STATUSES),
    settings: parseSettings(item.settings),
    questions,
    answers: byName(item.answers, (answer): Answer => parseAnswerValue(answer)),
    triesUsed: byName(item.triesUsed, count),
    notCounted: byName(item.notCounted, (why) => among(why, NOT_COUNTED)),
    round: count(item.round),
    handedInAt: maybe(item.handedInAt, time),
    locked: flag(item.locked),
    timeLeft: maybe(item.timeLeft, count),
    key: key === "held" ? key : { keys: parseKeys(questions, key), results: byName(key.results, parseQuestionResult) },
    mark: maybe(item.mark, parseMark),
    teacher: byName(item.teacher, parseTeacherMark),
    ...(item.unknown !== undefined && { unknown: list(item.unknown, text) }),
  };
}

/** The questions and answers that go with a student's work shown to the class. Nothing else is read. */
export function parseShownAnswers(value: unknown): Pick<StudentWorkBody, "questions" | "answers"> {
  const item = record(value);
  return {
    questions: list(item.questions, parseQuestion),
    answers: byName(item.answers, (answer): Answer => parseAnswerValue(answer)),
  };
}

export function parseSupports(value: unknown): Supports {
  const item = record(value);
  const extraTime = number(item.extraTime);
  if (extraTime < 1 || extraTime > EXTRA_TIME_MAX) throw new ApiFormatError("extraTime is out of range.");
  return { extraTime, hints: flag(item.hints), calculator: flag(item.calculator) };
}

/** One change kept in the history of a student's board (server/README.md, "History"). */
export interface HistoryChange {
  seq: number;
  /** The first and last arrival (server's clock) and the same by the device's, of what is joined here. */
  at: number;
  until: number;
  deviceAt: number;
  deviceUntil: number;
  /** A user's id, the student's id, or "start" for what the board began with. */
  by: string;
  /** Made after the work was locked. */
  late: boolean;
  /** The Yjs update, base64url. */
  update: string;
}

export interface HistoryPage {
  latest: number;
  more: boolean;
  entries: HistoryChange[];
}

export function parseHistory(value: unknown): HistoryPage {
  const body = record(value);
  return {
    latest: count(body.latest),
    more: flag(body.more),
    entries: list(body.entries, (entry) => {
      const item = record(entry);
      const update = text(item.update);
      if (!/^[A-Za-z0-9_-]*$/.test(update)) throw new ApiFormatError("should be base64url.");
      return {
        seq: count(item.seq),
        at: time(item.at),
        until: time(item.until),
        deviceAt: time(item.deviceAt),
        deviceUntil: time(item.deviceUntil),
        by: text(item.by),
        late: flag(item.late),
        update,
      };
    }),
  };
}
