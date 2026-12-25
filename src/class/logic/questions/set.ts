/**
 * The questions of the assignment in hand, on this device: the content of each question box by its id, the keys kept
 * apart, and the answers given. The board holds only the boxes (src/doc/types.ts); nothing here is ever written into
 * it. No server calls: Q2b connects this to them.
 *
 * Content is kept when its box is removed from the board, so undoing brings the box back with it. What is saved is what
 * has a box (saving.ts), or the list's own order for an assignment with no board.
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import { checkAnswer, type Checked } from "../../../../shared/checking";
import { parseQuestions, type Answer, type Key, type Keys, type Question } from "../../../../shared/questions";
import { newId } from "../../../doc/factories";

/** Being made (the teacher), being answered, or being looked at afterwards. */
export type Mode = "make" | "answer" | "look";

export interface QuestionSetStart {
  mode: Mode;
  questions?: readonly Question[];
  /** A student's copy holds none while they are held back (shared/questions.ts, `heldBack`). */
  keys?: Keys;
  answers?: Readonly<Record<string, Answer>>;
  results?: Readonly<Record<string, Checked>>;
  /** The student may check an answer right away (practice). */
  check?: boolean;
  /** Part of the points for right lines, cells, points or pairs. */
  partial?: boolean;
  /** Checks a student gets for each question; null: as many as they like. */
  tries?: number | null;
  /** Checks already used for each question, from before. */
  used?: Readonly<Record<string, number>>;
  /** Whether points are shown (an assignment without points shows none). */
  showPoints?: boolean;
  /** Told of each question made, changed or deleted here: how it was, and how it is now (null: not there). */
  onEdit?(id: string, was: Held | null, now: Held | null): void;
}

export interface Held {
  question: Question;
  key?: Key;
}

export interface QuestionSet {
  readonly mode: Mode;
  readonly questions: Readonly<Record<string, Question>>;
  readonly keys: Readonly<Keys>;
  /** The questions' own order, for an assignment made as a form. */
  readonly order: readonly string[];
  readonly answers: Readonly<Record<string, Answer>>;
  readonly results: Readonly<Record<string, Checked>>;
  readonly check: boolean;
  readonly partial: boolean;
  readonly tries: number | null;
  readonly used: Readonly<Record<string, number>>;
  readonly showPoints: boolean;

  /** Adds a question; false if it or its key doesn't hold (shared/questions.ts). */
  add(question: Question, key?: Key): boolean;
  /**
   * Replaces the question with this id, and its key. False if there is none, or they don't hold. `from`: how it was
   * when the change was begun, if that was a while ago.
   */
  change(question: Question, key?: Key, from?: Held): boolean;
  /** A copy with a new id, for a box that is copied; null for one that isn't here, or a student's set. */
  copy(id: string): string | null;
  /** Takes it out of the list. Its content stays until the set goes, for an undone delete. */
  remove(id: string): void;
  /** Deletes it, for good: it is no part of the assignment any more. */
  drop(id: string): void;
  /** What is saved, taken in again (a change made elsewhere). Content of others stays, for an undone delete. */
  replace(items: readonly Held[], showPoints: boolean): void;
  /** Moves it to this place (from 0) in the list. */
  reorder(id: string, to: number): void;
  answer(id: string, answer: Answer): void;
  /** Checks the answer to this question now, where that is allowed and the key is here. */
  checkNow(id: string): void;
  /**
   * Takes in what the server now says (results, tries used, released keys, the mode, whether checking is allowed)
   * without touching any answer, so what the student is typing stays. Tries used never go down. Only for a student's
   * set; a set being made takes nothing in.
   */
  takeIn(news: TakeIn): void;
}

/** What a student's set takes from a new view of their work (see `QuestionSet.takeIn`). */
export interface TakeIn {
  mode?: Mode;
  /** Keys that have been released. Never takes any away: what was shown stays shown. */
  keys?: Keys;
  results?: Readonly<Record<string, Checked>>;
  used?: Readonly<Record<string, number>>;
  check?: boolean;
  /** Questions whose answer the student has changed since: their results are about an older answer, so they stay. */
  except?: Iterable<string>;
}

export type QuestionSetStore = StoreApi<QuestionSet>;

/** The question and key as they would be accepted by the server, or null. */
function holds(question: Question, key: Key | undefined): { question: Question; key: Key | undefined } | null {
  try {
    const read = parseQuestions([question], key ? { [question.id]: key } : {});
    return { question: read.questions[0]!, key: read.keys[question.id] };
  } catch {
    return null;
  }
}

const withKey = (keys: Readonly<Keys>, id: string, key: Key | undefined): Keys => {
  const { [id]: _was, ...rest } = keys;
  return key ? { ...rest, [id]: key } : rest;
};

export function canCheck(set: QuestionSet, id: string): boolean {
  const question = set.questions[id];
  if (set.mode !== "answer" || !set.check || !question || question.type === "open" || !set.keys[id]) return false;
  // Once right it stays right, and there are only so many tries.
  return set.results[id]?.verdict !== "right" && (set.tries === null || (set.used[id] ?? 0) < set.tries);
}

export function createQuestionSet(start: QuestionSetStart): QuestionSetStore {
  const questions = start.questions ?? [];
  const held = (set: QuestionSet, id: string): Held | null => {
    const question = set.questions[id];
    const key = set.keys[id];
    return question ? { question, ...(key && { key }) } : null;
  };
  return createStore<QuestionSet>((set, get) => ({
    mode: start.mode,
    questions: Object.fromEntries(questions.map((q) => [q.id, q])),
    keys: start.keys ?? {},
    order: questions.map((q) => q.id),
    answers: start.answers ?? {},
    results: start.results ?? {},
    check: start.check ?? false,
    partial: start.partial ?? false,
    tries: start.tries ?? null,
    used: start.used ?? {},
    showPoints: start.showPoints ?? true,

    add(question, key) {
      const read = holds(question, key);
      const state = get();
      if (!read || state.mode !== "make" || Object.hasOwn(state.questions, question.id)) return false;
      set({
        questions: { ...state.questions, [question.id]: read.question },
        keys: withKey(state.keys, question.id, read.key),
        order: [...state.order, question.id],
      });
      start.onEdit?.(question.id, null, held(get(), question.id));
      return true;
    },

    change(question, key, from) {
      const read = holds(question, key);
      const state = get();
      if (!read || state.mode !== "make" || !Object.hasOwn(state.questions, question.id)) return false;
      set({
        questions: { ...state.questions, [question.id]: read.question },
        keys: withKey(state.keys, question.id, read.key),
      });
      start.onEdit?.(question.id, from ?? held(state, question.id), held(get(), question.id));
      return true;
    },

    copy(id) {
      const state = get();
      if (state.mode !== "make" || !Object.hasOwn(state.questions, id)) return null;
      const copyId = newId();
      const key = state.keys[id];
      return get().add({ ...structuredClone(state.questions[id]!), id: copyId }, key && structuredClone(key))
        ? copyId
        : null;
    },

    remove(id) {
      set((state) => ({ order: state.order.filter((other) => other !== id) }));
    },

    drop(id) {
      const was = held(get(), id);
      if (!was || get().mode !== "make") return;
      set((state) => {
        const { [id]: _question, ...questions } = state.questions;
        return { questions, keys: withKey(state.keys, id, undefined), order: state.order.filter((o) => o !== id) };
      });
      start.onEdit?.(id, was, null);
    },

    replace(items, showPoints) {
      set((state) => ({
        questions: { ...state.questions, ...Object.fromEntries(items.map((i) => [i.question.id, i.question])) },
        keys: items.reduce((keys, i) => withKey(keys, i.question.id, i.key), state.keys as Keys),
        order: items.map((i) => i.question.id),
        showPoints,
      }));
    },

    reorder(id, to) {
      set((state) => {
        if (!state.order.includes(id)) return state;
        const rest = state.order.filter((other) => other !== id);
        rest.splice(Math.max(0, Math.min(to, rest.length)), 0, id);
        return { order: rest };
      });
    },

    answer(id, answer) {
      set((state) => {
        if (state.mode !== "answer" || !Object.hasOwn(state.questions, id)) return state;
        // A changed answer hasn't been checked; a right one stays right.
        const { [id]: was, ...results } = state.results;
        return {
          answers: { ...state.answers, [id]: answer },
          results: was?.verdict === "right" ? state.results : results,
        };
      });
    },

    takeIn(news) {
      if (get().mode === "make") return;
      const except = new Set(news.except ?? []);
      set((state) => {
        const results = { ...state.results };
        for (const [id, result] of Object.entries(news.results ?? {}))
          if (!except.has(id) && Object.hasOwn(state.questions, id)) results[id] = result;
        const used = { ...state.used };
        for (const [id, n] of Object.entries(news.used ?? {})) used[id] = Math.max(used[id] ?? 0, n);
        return {
          results,
          used,
          keys: { ...state.keys, ...news.keys },
          mode: news.mode && news.mode !== "make" ? news.mode : state.mode,
          check: news.check ?? state.check,
        };
      });
    },

    checkNow(id) {
      const state = get();
      const answer = state.answers[id];
      if (!canCheck(state, id) || !answer) return;
      const result = checkAnswer(state.questions[id]!, state.keys[id], answer, state.partial);
      // Nothing written is no try.
      set({
        results: { ...state.results, [id]: result },
        used: result.verdict === "none" ? state.used : { ...state.used, [id]: (state.used[id] ?? 0) + 1 },
      });
    },
  }));
}
