/**
 * A student's work, loaded from D1 and worked out: their own variation of the given assignment, what their answers come
 * to (shared/marking.ts, cached until something changes), and the two views of it, the student's and the teacher's.
 *
 * The one rule that matters most: while a key is held back, nothing built for a student says what is right. studentView
 * is the only place a student's view is made.
 */
import {
  changesLocked,
  knownSince,
  mark,
  withTeacherMarks,
  type Entry,
  type Facts,
  type HandIn,
  type Result,
  type TeacherMark,
} from "../../shared/marking";
import { heldBack, type Answer, type Keys, type Question, type Settings } from "../../shared/questions";
import { variation } from "../../shared/variation";
import { TIME_GRACE, type StudentWorkBody, type WorkStatus } from "../../shared/work";
import { endAfterPauses, type Pause } from "./pauses";

export interface WorkRow {
  id: string;
  given_id: string;
  class_id: string;
  organization_id: string;
  student_id: string;
  title: string;
  settings: string;
  questions: string;
  released_at: number | null;
  seed: number;
  left_out: string;
  opened_at: number | null;
  time_factor: number;
  round: number;
  returned_at: number | null;
  first_handed_at: number | null;
  accept_late: number;
  rev: number;
  result: string | null;
  result_rev: number;
  board_bytes: number;
  given_bytes: number;
  /** The student's extra time on their profile now. */
  extra_time: number;
}

export const WORK_SELECT = `SELECT w.id, w.given_id, g.class_id, w.organization_id, w.student_id, g.title, g.settings,
  g.questions, g.released_at, w.seed, w.left_out, w.opened_at, w.time_factor, w.round, w.returned_at,
  w.first_handed_at, w.accept_late, w.rev, w.result, w.result_rev, w.board_bytes, g.board_bytes AS given_bytes,
  COALESCE((SELECT extra_time FROM student_profiles p WHERE p.student_id = w.student_id), 1) AS extra_time
  FROM works w JOIN givens g ON g.id = w.given_id`;

export const findWork = (db: D1Database, workId: string) =>
  db.prepare(`${WORK_SELECT} WHERE w.id = ?1`).bind(workId).first<WorkRow>();

export interface Loaded {
  row: WorkRow;
  settings: Settings;
  questions: Question[];
  keys: Keys;
  entries: (Entry & { by: string | null })[];
  handIn: HandIn | null;
  marks: Record<string, TeacherMark>;
  /** When a test's time is up (`deadlineOf`), as it stood when this was loaded. */
  deadline: number | null;
}

interface AnswerRow {
  work_id: string;
  id: string;
  question_id: string;
  answer: string;
  checked: number;
  device_at: number;
  n: number;
  made_at: number;
  received_at: number;
  by_user: string | null;
}

/** Whether the result kept with the work is still what its answers come to. */
const fresh = (row: WorkRow) => row.result !== null && row.result_rev === row.rev;

/**
 * Several students' work at once, in one batch. `answers: "stale"` reads the answers only of work whose kept result
 * is out of date (for lists, which need nothing else from them): the others have no `entries`.
 */
export async function loadWorks(
  db: D1Database,
  rows: WorkRow[],
  { answers: which = "all", now = Date.now() }: { answers?: "all" | "stale"; now?: number } = {},
): Promise<Loaded[]> {
  if (rows.length === 0) return [];
  const wanted = JSON.stringify(rows.map((r) => r.id));
  const givens = JSON.stringify([...new Set(rows.map((r) => r.given_id))]);
  const among = "work_id IN (SELECT value FROM json_each(?1))";
  const read = which === "all" ? wanted : JSON.stringify(rows.filter((r) => !fresh(r)).map((r) => r.id));
  const [keys, answers, handIns, marks, pauses] = await db.batch([
    db
      .prepare("SELECT given_id, keys FROM given_keys WHERE given_id IN (SELECT value FROM json_each(?1))")
      .bind(givens),
    db.prepare(`SELECT * FROM work_answers WHERE ${among} ORDER BY work_id, id`).bind(read),
    db
      .prepare(`SELECT h.* FROM work_handins h JOIN works w ON w.id = h.work_id AND w.round = h.round WHERE h.${among}`)
      .bind(wanted),
    db.prepare(`SELECT * FROM work_marks WHERE ${among}`).bind(wanted),
    db
      .prepare(
        "SELECT * FROM class_pauses WHERE class_id IN (SELECT value FROM json_each(?1)) ORDER BY class_id, started_at",
      )
      .bind(JSON.stringify([...new Set(rows.map((r) => r.class_id))])),
  ]);
  const pausesOf = (classId: string): Pause[] =>
    (pauses!.results as { class_id: string; started_at: number; ended_at: number | null }[])
      .filter((p) => p.class_id === classId)
      .map((p) => ({ from: p.started_at, to: p.ended_at }));
  const keyOf = new Map((keys!.results as { given_id: string; keys: string }[]).map((k) => [k.given_id, k.keys]));
  return rows.map((row) => {
    const settings = JSON.parse(row.settings) as Settings;
    const own = variation(
      JSON.parse(row.questions) as Question[],
      JSON.parse(keyOf.get(row.given_id) ?? "{}") as Keys,
      settings,
      row.seed,
      JSON.parse(row.left_out) as string[],
    );
    const hands = (
      handIns!.results as { work_id: string; made_at: number; received_at: number; entries: string }[]
    ).filter((h) => h.work_id === row.id);
    return {
      row,
      settings,
      ...own,
      deadline: deadlineOf(row, settings, pausesOf(row.class_id), now),
      entries: (answers!.results as unknown as AnswerRow[])
        .filter((a) => a.work_id === row.id)
        .map((a) => ({
          id: a.id,
          questionId: a.question_id,
          answer: JSON.parse(a.answer) as Answer,
          check: a.checked === 1,
          deviceAt: a.device_at,
          n: a.n,
          madeAt: a.made_at,
          receivedAt: a.received_at,
          by: a.by_user,
        })),
      // Handed in twice (two tabs): everything either handed in, from the first of them.
      handIn: hands.length
        ? {
            madeAt: Math.min(...hands.map((h) => h.made_at)),
            receivedAt: Math.min(...hands.map((h) => h.received_at)),
            entries: hands.flatMap((h) => JSON.parse(h.entries) as string[]),
          }
        : null,
      marks: Object.fromEntries(
        (marks!.results as Record<string, unknown>[])
          .filter((m) => m.work_id === row.id)
          .map((m) => [
            m.question_id as string,
            {
              done: m.done === null ? null : m.done === 1,
              points: m.points as number | null,
              comment: m.comment as string | null,
              by: m.by_user as string,
              at: m.at as number,
            },
          ]),
      ),
    };
  });
}

/**
 * When a test's time is up, by the server's clock, from the first open and not counting the time the class was paused;
 * null without a limit. Every check of a test's time goes by this.
 */
export function deadlineOf(row: WorkRow, settings: Settings, pauses: readonly Pause[], now: number): number | null {
  const minutes = settings.test?.minutes;
  if (!minutes || row.opened_at === null) return null;
  // More extra time given while it runs counts; less doesn't take any away.
  const length = minutes * 60_000 * Math.max(row.time_factor, row.extra_time);
  return endAfterPauses(row.opened_at, length, pauses, now) + TIME_GRACE;
}

/** Once sent back, the due date no longer locks it. */
const effective = (work: Loaded): Settings =>
  work.row.returned_at === null ? work.settings : { ...work.settings, lockAfterDue: false };

export function factsOf(work: Loaded): Facts {
  return {
    settings: effective(work),
    questions: work.questions,
    keys: work.keys,
    entries: work.entries,
    handIn: work.handIn,
    deadline: work.deadline,
    acceptLate: work.row.accept_late === 1,
    releasedAt: work.row.released_at,
    firstHandedAt: work.row.first_handed_at,
    returnedAt: work.row.returned_at,
  };
}

/**
 * What the answers come to, kept with the work until its `rev` moves. Written only if nothing changed meanwhile, so an
 * older result never replaces a newer one.
 */
export async function resultOf(db: D1Database, work: Loaded): Promise<Result> {
  const { row } = work;
  if (fresh(row)) return JSON.parse(row.result!) as Result;
  const result = mark(factsOf(work));
  // Late is by the first time it was handed in, even after being sent back.
  result.late = row.first_handed_at !== null && work.settings.due !== null && row.first_handed_at > work.settings.due;
  await db
    .prepare("UPDATE works SET result = ?2, result_rev = ?3 WHERE id = ?1 AND rev = ?3")
    .bind(row.id, JSON.stringify(result), row.rev)
    .run();
  return result;
}

export function statusOf(work: Loaded): WorkStatus {
  if (work.handIn) return "handed_in";
  if (work.row.returned_at !== null) return "returned";
  return work.row.opened_at === null ? "not_started" : "started";
}

/** When changes by the student stopped being taken, or null while they are. Compared with when a change was made. */
export function lockedSince(work: Loaded, now: number): number | null {
  const { settings, handIn, row } = work;
  const times: number[] = [];
  if (handIn && changesLocked(settings)) times.push(handIn.madeAt);
  const { deadline } = work;
  if (deadline !== null && now > deadline) times.push(deadline);
  if (effective(work).lockAfterDue && settings.due !== null && now > settings.due) times.push(settings.due);
  return times.length ? Math.min(...times) : null;
}

/**
 * The student may see what is right: practice checked right away; held-back work once the teacher has released the key
 * and this student has handed in or their test's time has run out. Everything that says what is right asks this.
 */
export function mayKnow(work: Loaded, now: number): boolean {
  if (!heldBack(work.settings)) return true;
  const since = knownSince(factsOf(work));
  return since !== null && since <= now;
}

/** The latest answer to each question, by the order the student made them in. */
export function latestAnswers(entries: Loaded["entries"]): Record<string, Answer> {
  const sorted = [...entries].sort((a, b) => a.deviceAt - b.deviceAt || a.n - b.n || (a.id < b.id ? -1 : 1));
  return Object.fromEntries(sorted.map((e) => [e.questionId, e.answer]));
}

/** The teacher's marks and pen: with the answers, or on work sent back. */
export const maySeeMarks = (work: Loaded, now: number): boolean => mayKnow(work, now) || work.row.returned_at !== null;

export async function studentView(db: D1Database, work: Loaded, now: number): Promise<StudentWorkBody> {
  const { row, settings, questions, entries } = work;
  const result = await resultOf(db, work);
  const { deadline } = work;
  const known = mayKnow(work, now);
  return {
    id: row.id,
    classId: row.class_id,
    title: row.title,
    status: statusOf(work),
    settings,
    questions,
    answers: latestAnswers(entries),
    triesUsed: Object.fromEntries(Object.entries(result.questions).map(([id, q]) => [id, q.triesUsed])),
    notCounted: Object.assign({}, ...Object.values(result.questions).map((q) => q.notCounted)),
    round: row.round,
    handedInAt: work.handIn?.receivedAt ?? null,
    locked: lockedSince(work, now) !== null,
    timeLeft: deadline === null ? null : Math.max(0, deadline - TIME_GRACE - now),
    key: known ? { keys: work.keys, results: result.questions } : "held",
    mark: known ? withTeacherMarks(result, questions, work.marks) : null,
    teacher: maySeeMarks(work, now) ? work.marks : {},
  };
}
