/**
 * What a student's answers come to. A pure function of the set of entries, the hand-in and the settings, so the
 * result is the same in whatever order they arrived and however often each was sent.
 *
 * What doesn't count (but is kept and shown to the teacher): an answer not in the hand-in, when the work can't be
 * changed after it; an answer that reached the server after a test's time ran out, unless the teacher accepts it; an
 * answer made after a due date that locks; while a key is held back, an answer that reached the server after the
 * student could see the key; and, checked right away, checks past the number of tries.
 */
import { checkAnswer, type Checked } from "./checking";
import { COMPARE_BUDGET, type Budget } from "./mathCompare";
import { heldBack, type Answer, type Keys, type Question, type Settings } from "./questions";

/** An answer sent from this long after it was made counts as made offline. */
export const OFFLINE_AFTER = 120_000;

export interface Entry {
  /** Made by the device, so sending it again adds nothing. */
  id: string;
  questionId: string;
  answer: Answer;
  /** The student asked for it to be checked (a try). */
  check: boolean;
  /** The device's clock and count, for the order the student made them in. */
  deviceAt: number;
  n: number;
  /** When it was made, by the server's clock: arrival less how long the device held it. */
  madeAt: number;
  receivedAt: number;
}

export interface HandIn {
  madeAt: number;
  receivedAt: number;
  /** The entries handed in. */
  entries: string[];
}

export interface Facts {
  settings: Settings;
  questions: readonly Question[];
  keys: Keys;
  entries: readonly Entry[];
  handIn: HandIn | null;
  /** When a test's time ran out (grace included), or null. */
  deadline: number | null;
  /** The teacher counts what arrived after the time ran out. */
  acceptLate: boolean;
  /** When the teacher released the key, the work was first handed in, and it was last sent back; or null. */
  releasedAt: number | null;
  firstHandedAt: number | null;
  returnedAt: number | null;
}

export type NotCounted = "after_hand_in" | "after_time" | "after_due" | "after_release" | "no_tries";

export interface QuestionResult extends Checked {
  /** The answer the verdict is about, or else the latest one that counts. */
  answer: Answer | null;
  entryId: string | null;
  triesUsed: number;
  /** Entries that don't count, and why. */
  notCounted: Record<string, NotCounted>;
}

export interface Result {
  questions: Record<string, QuestionResult>;
  /** Points the computer gives, of `outOf`; both null when the assignment has no points. */
  points: number | null;
  outOf: number | null;
  needsLook: boolean;
  handedIn: boolean;
  late: boolean;
  offline: boolean;
  /** Something arrived after a test's time ran out. */
  afterTime: boolean;
}

export const changesLocked = (settings: Settings) => settings.test !== null || !settings.changeAfterHandIn;

const order = (a: Entry, b: Entry) => a.deviceAt - b.deviceAt || a.n - b.n || (a.id < b.id ? -1 : 1);

/**
 * For held-back work, the moment from which the student can see the key: once it is released and they have handed in
 * or their test's time has run out, whichever of the two releases and endings is later. Null while that hasn't been
 * settled. A moment still to come (a test running) is given as it is.
 */
export function knownSince(
  facts: Pick<Facts, "settings" | "releasedAt" | "firstHandedAt" | "deadline">,
): number | null {
  if (!heldBack(facts.settings) || facts.releasedAt === null) return null;
  const ends = [facts.firstHandedAt, facts.deadline].filter((at): at is number => at !== null);
  return ends.length ? Math.max(facts.releasedAt, Math.min(...ends)) : null;
}

/**
 * The moment after which what arrives was perhaps copied from the key: none if the teacher has since sent the work back
 * or counts what arrived late.
 */
export function copyableSince(facts: Facts): number | null {
  const known = knownSince(facts);
  if (known === null || facts.acceptLate) return null;
  return facts.returnedAt !== null && facts.returnedAt >= known ? null : known;
}

function excluded(entry: Entry, facts: Facts): NotCounted | null {
  const { settings, handIn, deadline } = facts;
  if (handIn && changesLocked(settings) && !handIn.entries.includes(entry.id)) return "after_hand_in";
  if (deadline !== null && entry.receivedAt > deadline && !facts.acceptLate) return "after_time";
  if (settings.lockAfterDue && settings.due !== null && entry.madeAt > settings.due) return "after_due";
  const copyable = copyableSince(facts);
  if (copyable !== null && entry.receivedAt > copyable) return "after_release";
  return null;
}

/**
 * One student's work spends at most this much on comparing: about a second of a computer's time at the very worst. An
 * ordinary assignment uses a small part; past it, what is left is for the teacher to look at.
 */
export function mark(facts: Facts, budget: Budget = { left: COMPARE_BUDGET * 5 }): Result {
  const { settings, questions, keys, handIn } = facts;
  const held = heldBack(settings);
  const result: Result = {
    questions: {},
    points: settings.points ? 0 : null,
    outOf: settings.points ? 0 : null,
    needsLook: false,
    handedIn: handIn !== null,
    late: handIn !== null && settings.due !== null && handIn.receivedAt > settings.due,
    offline:
      facts.entries.some((e) => e.receivedAt - e.madeAt > OFFLINE_AFTER) ||
      (handIn !== null && handIn.receivedAt - handIn.madeAt > OFFLINE_AFTER),
    afterTime: facts.deadline !== null && facts.entries.some((e) => e.receivedAt > facts.deadline!),
  };

  for (const question of questions) {
    const notCounted: QuestionResult["notCounted"] = {};
    const counted = facts.entries
      .filter((e) => e.questionId === question.id)
      .sort(order)
      .filter((e) => {
        const why = excluded(e, facts);
        if (why) notCounted[e.id] = why;
        return !why;
      });
    const known = new Map<string, Checked>();
    const check = (entry: Entry) => {
      const same = JSON.stringify(entry.answer);
      const found = known.get(same) ?? checkAnswer(question, keys[question.id], entry.answer, settings.partial, budget);
      known.set(same, found);
      return found;
    };

    let candidates: Entry[];
    let triesUsed = 0;
    if (held) candidates = counted.slice(-1);
    else {
      const asked = counted.filter((e) => e.check);
      candidates = asked.slice(0, settings.tries ?? asked.length);
      triesUsed = candidates.length;
      for (const e of asked.slice(candidates.length)) notCounted[e.id] = "no_tries";
      // Handing in checks what is there, while a try is left.
      const last = counted.at(-1);
      const left = settings.tries === null || asked.length < settings.tries;
      if (handIn && left && last && !last.check) candidates.push(last);
    }

    // The best of the tries: once right, it stays right.
    let chosen = candidates.at(-1);
    let checked: Checked = chosen ? check(chosen) : { verdict: "none", share: 0 };
    let unread = checked.verdict === "look" ? { entry: chosen!, checked } : undefined;
    for (let i = candidates.length - 2; i >= 0 && checked.verdict !== "right"; i--) {
      const earlier = check(candidates[i]!);
      if (earlier.verdict === "look") unread ??= { entry: candidates[i]!, checked: earlier };
      if (earlier.verdict === "right" || earlier.share > checked.share) [chosen, checked] = [candidates[i], earlier];
    }
    // Unless one is right, an answer that couldn't be read still waits for the teacher, with the best share so far.
    if (unread && checked.verdict !== "right") {
      chosen = unread.entry;
      checked = { ...unread.checked, share: Math.max(checked.share, unread.checked.share) };
    }
    const shown = chosen ?? counted.at(-1);
    result.questions[question.id] = {
      ...checked,
      answer: shown?.answer ?? null,
      entryId: shown?.id ?? null,
      triesUsed,
      notCounted,
    };
    if (checked.verdict === "look") result.needsLook = true;
    if (settings.points) {
      result.outOf! += question.points ?? 0;
      result.points! += checked.share * (question.points ?? 0);
    }
  }
  if (result.points !== null) result.points = Math.round(result.points * 100) / 100;
  return result;
}

export interface TeacherMark {
  done: boolean | null;
  points: number | null;
  comment: string | null;
  /** Who wrote it (an aide's is theirs). */
  by: string;
  at: number;
}

export interface Mark {
  done: boolean;
  points: number | null;
  outOf: number | null;
  needsLook: boolean;
}

/** The teacher's mark wins over the computer's, question by question and for the whole. */
export function withTeacherMarks(
  result: Result,
  questions: readonly Question[],
  marks: Readonly<Record<string, TeacherMark>>,
): Mark {
  const whole = marks[""];
  const points =
    result.points === null
      ? null
      : (whole?.points ??
        Math.round(
          questions.reduce(
            (sum, q) => sum + (marks[q.id]?.points ?? result.questions[q.id]!.share * (q.points ?? 0)),
            0,
          ) * 100,
        ) / 100);
  return {
    done: whole?.done ?? result.handedIn,
    points,
    outOf: result.outOf,
    needsLook:
      whole?.done == null &&
      whole?.points == null &&
      questions.some(
        (q) => result.questions[q.id]!.verdict === "look" && marks[q.id]?.done == null && marks[q.id]?.points == null,
      ),
  };
}
