/**
 * From what the server says about a student's work (and the answers not yet confirmed) to what the screen needs:
 * how the question set starts, which questions are on the board and in what order, which one is shown, and what the
 * student may do. Pure functions, no screen and no words.
 */
import type { Checked } from "../../../../shared/checking";
import { changesLocked } from "../../../../shared/marking";
import { type Answer, type Settings } from "../../../../shared/questions";
import type { StudentWorkBody, WorkStatus } from "../../../../shared/work";
import type { WorkspaceDocument } from "../../../doc/types";
import type { QuestionSetStart } from "../questions/set";
import { boardQuestions } from "../questions/saving";

/** An answer kept on this device that the server hasn't confirmed yet. */
export interface UnconfirmedAnswer {
  questionId: string;
  answer: Answer;
  deviceAt: number;
  n: number;
}

/** Whether the student can no longer change answers: the server says locked, or handing in locks and they did. */
export function isFrozen(view: StudentWorkBody): boolean {
  return view.locked || (view.status === "handed_in" && changesLocked(view.settings));
}

/** The newest of the unconfirmed answers for each question: by when it was made on the device, then its number. */
function newest(unconfirmed: readonly UnconfirmedAnswer[]): Record<string, Answer> {
  const best = new Map<string, UnconfirmedAnswer>();
  for (const entry of unconfirmed) {
    const was = best.get(entry.questionId);
    if (!was || entry.deviceAt > was.deviceAt || (entry.deviceAt === was.deviceAt && entry.n > was.n))
      best.set(entry.questionId, entry);
  }
  return Object.fromEntries([...best].map(([id, entry]) => [id, entry.answer]));
}

/** How the question set starts for this work. */
export function setStart(view: StudentWorkBody, unconfirmed: readonly UnconfirmedAnswer[] = []): QuestionSetStart {
  const { settings } = view;
  const key = view.key === "held" ? null : view.key;
  return {
    mode: isFrozen(view) ? "look" : "answer",
    questions: view.questions,
    // While the key is held back, nothing in the start says what is right.
    ...(key && {
      keys: key.keys,
      // Just the verdict part: the rest of a result is the server's bookkeeping.
      results: Object.fromEntries(
        Object.entries(key.results).map(([id, r]): [string, Checked] => [
          id,
          {
            verdict: r.verdict,
            share: r.share,
            ...(r.parts && { parts: r.parts }),
            ...(r.form !== undefined && { form: r.form }),
          },
        ]),
      ),
    }),
    check: settings.check === "now" && settings.test === null && key !== null,
    partial: settings.partial,
    tries: settings.tries,
    used: view.triesUsed,
    showPoints: settings.points,
    // What was made here and isn't confirmed yet is newer than what the server shows.
    answers: { ...view.answers, ...newest(unconfirmed) },
  };
}

/** The question ids in the board's reading order; those with no box on it come last, in the view's order. */
export function inReadingOrder(doc: WorkspaceDocument, questions: readonly { id: string }[]): string[] {
  const known = new Set(questions.map((q) => q.id));
  const onBoard = boardQuestions(doc).filter((id) => known.has(id));
  const seen = new Set(onBoard);
  return [...onBoard, ...questions.map((q) => q.id).filter((id) => !seen.has(id))];
}

/** Whether the questions are shown one at a time. */
export const oneAtATime = (settings: Settings): boolean => settings.oneAtATime;

/** The question `delta` steps from the current one, stopping at the first and the last. Null: there are none. */
export function step(order: readonly string[], current: string | null, delta: number): string | null {
  if (!order.length) return null;
  const at = current === null ? -1 : order.indexOf(current);
  // One that isn't in the order starts at the first.
  if (at < 0) return order[0]!;
  return order[Math.min(order.length - 1, Math.max(0, at + delta))]!;
}

/** "Place n of the total": n counts from 1, and is 0 for one that isn't in the order. */
export function position(order: readonly string[], id: string | null): { n: number; of: number } {
  return { n: id === null ? 0 : order.indexOf(id) + 1, of: order.length };
}

const progress: Record<WorkStatus, number> = { not_started: 0, started: 1, handed_in: 2, returned: 0 };

/**
 * Whether a view just fetched replaces the one held. A later round always does, an earlier never; in the same round
 * one that is further along stays (an answer to an older request that arrives late must not undo a hand-in).
 */
export function mergeView(previous: StudentWorkBody | null, next: StudentWorkBody): StudentWorkBody {
  if (!previous || next.round > previous.round) return next;
  if (next.round < previous.round) return previous;
  return progress[next.status] < progress[previous.status] ? previous : next;
}

export interface WhatShows {
  status: WorkStatus;
  locked: boolean;
  /** Past its due date, by the device's clock. */
  late: boolean;
  /** "Hand in" applies: not handed in yet and still open. */
  handIn: boolean;
  /** "Hand in again" applies: sent back by the teacher and still open. */
  handInAgain: boolean;
  /** A mark may be shown (the server sends none while the key is held). */
  mark: boolean;
}

export function whatShows(view: StudentWorkBody, now: number = Date.now()): WhatShows {
  const frozen = isFrozen(view);
  const { due } = view.settings;
  return {
    status: view.status,
    locked: frozen,
    late: due !== null && now > due,
    handIn: !frozen && (view.status === "not_started" || view.status === "started"),
    handInAgain: !frozen && view.status === "returned",
    mark: view.mark !== null && view.key !== "held",
  };
}

/** The board object that holds this question's box, or null when it has none on the board. */
export function objectOfQuestion(doc: WorkspaceDocument, questionId: string): string | null {
  for (const id of doc.order) {
    const obj = doc.objects[id];
    if (obj?.type === "question" && obj.questionId === questionId) return id;
  }
  return null;
}
