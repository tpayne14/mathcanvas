/**
 * Marking one student's work: what the teacher types for each question and for the whole (done or not yet, points, a
 * comment), saved to the server by itself a moment after they stop typing; sending it back to fix; counting what came
 * after a test's time. What the server doesn't have yet is held in the page's memory only (nothing about a student is
 * kept on the device): with no internet it is tried again by itself.
 */
import { createStore } from "zustand/vanilla";
import type { TeacherMark } from "../../../../shared/marking";
import type { StaffWork } from "../../../../shared/replies";
import { COMMENT_MAX, type NewMark } from "../../../../shared/work";
import { ApiFailure, failureOf, type Failure } from "../api";

/** What is on the screen for one question, or for the whole. */
export interface Draft {
  done: boolean | null;
  /** As typed. */
  points: string;
  comment: string;
}

export type Drafts = Record<string, Draft>;

/** The work as a whole, among the question ids (the server's own name for it). */
export const WHOLE = "";

export const RETRY_EVERY = 10_000;
/** How long after the last change it is saved. */
export const SETTLE = 1000;
const POINTS_LIMIT = 100_000;

export type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  /** Held in the page, and tried again by itself. */
  | { kind: "offline" }
  /** Held in the page for when they sign in again. */
  | { kind: "signed_out" }
  | { kind: "refused"; failure: Failure }
  /** Points that aren't a number in range (`problems`): those marks weren't sent, the others were. */
  | { kind: "invalid" };

export interface MarkingState {
  work: StaffWork;
  drafts: Drafts;
  /** Something typed isn't on the server yet. */
  dirty: boolean;
  /** Where the points typed can't be saved. */
  problems: string[];
  save: SaveState;
}

export interface MarkingApi {
  load(): Promise<StaffWork>;
  save(marks: NewMark[]): Promise<unknown>;
  sendBack(): Promise<unknown>;
  acceptLate(accept: boolean): Promise<unknown>;
}

export interface MarkingOptions {
  api: MarkingApi;
  work: StaffWork;
  userId: string;
  settle?: number;
  retryEvery?: number;
  /** Told when the internet is back; returns what stops it. */
  onOnline?(listener: () => void): () => void;
}

const browserOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  return () => window.removeEventListener("online", listener);
};

export function draftOf(mark: TeacherMark | undefined): Draft {
  return { done: mark?.done ?? null, points: mark?.points?.toString() ?? "", comment: mark?.comment ?? "" };
}

/** Whether points can be typed here: the assignment has points, and the question (not the whole) carries some. */
export function hasPoints(work: StaffWork, id: string): boolean {
  return work.settings.points && (id === WHOLE || !!work.questions.find((q) => q.id === id)?.points);
}

/** The most that can be typed; null: any number (the whole). */
export const pointsMax = (work: StaffWork, id: string): number | null =>
  id === WHOLE ? null : (work.questions.find((q) => q.id === id)?.points ?? null);

/** Empty is no points; undefined is not a number that can be saved. */
export function readPoints(text: string, max: number | null): number | null | undefined {
  const typed = text.trim();
  if (!typed) return null;
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(typed)) return undefined;
  const points = Number(typed);
  return points <= (max ?? POINTS_LIMIT) ? points : undefined;
}

export interface Offers {
  /** Type marks and comments. */
  mark: boolean;
  /** Sent back to fix: not a test, and only work that is handed in. */
  sendBack: boolean;
  /** What came after a test's time ran out: count it, or stop counting it. */
  late: "count" | "stop" | null;
}

/** What to offer this viewer about this work (the server decides; `may` is permissions.ts). */
export function offers(work: StaffWork, may: { mark: boolean; change: boolean }): Offers {
  return {
    mark: may.mark,
    sendBack: may.change && !work.settings.test && work.handedInAt !== null,
    late: may.change && work.settings.test && work.afterTime ? (work.acceptLate ? "stop" : "count") : null,
  };
}

const idsOf = (work: StaffWork) => [...work.questions.map((q) => q.id), WHOLE];

/** What would be sent for a draft; undefined when its points can't be read. */
function read(work: StaffWork, id: string, draft: Draft): Omit<NewMark, "questionId"> | undefined {
  // Where no points can be typed, any there already stay as they are.
  const points = hasPoints(work, id) ? readPoints(draft.points, pointsMax(work, id)) : (work.marks[id]?.points ?? null);
  if (points === undefined) return undefined;
  const comment = draft.comment.trim() ? draft.comment.slice(0, COMMENT_MAX) : null;
  return { done: draft.done, points, comment };
}

/** Whether the server already has what a draft says. What is typed is never rewritten ("1." stays "1."). */
function onServer(work: StaffWork, id: string, draft: Draft): boolean {
  const typed = read(work, id, draft);
  const mark = work.marks[id];
  return (
    !!typed &&
    typed.done === (mark?.done ?? null) &&
    typed.points === (mark?.points ?? null) &&
    typed.comment === (mark?.comment ?? null)
  );
}

export function createMarking(options: MarkingOptions) {
  const { api, userId, settle = SETTLE, retryEvery = RETRY_EVERY, onOnline = browserOnline } = options;

  /** The ids whose drafts the server doesn't have. */
  const unsaved = (work: StaffWork, drafts: Drafts) => idsOf(work).filter((id) => !onServer(work, id, drafts[id]!));

  const first: Drafts = Object.fromEntries(idsOf(options.work).map((id) => [id, draftOf(options.work.marks[id])]));
  const store = createStore<MarkingState>(() => ({
    work: options.work,
    drafts: first,
    dirty: false,
    problems: [],
    save: { kind: "idle" },
  }));

  const put = (work: StaffWork, drafts: Drafts, more: Partial<MarkingState> = {}) =>
    store.setState({ work, drafts, dirty: unsaved(work, drafts).length > 0, ...more });

  /** A newer copy of the work: what hasn't been touched follows it, what has stays as typed. */
  const take = (fresh: StaffWork) => {
    const { work, drafts } = store.getState();
    const next = idsOf(fresh).map((id) => {
      const draft = drafts[id];
      const follows = !draft || (onServer(work, id, draft) && !onServer(fresh, id, draft));
      return [id, follows ? draftOf(fresh.marks[id]) : draft];
    });
    put(fresh, Object.fromEntries(next) as Drafts);
  };

  /** Saves once the teacher pauses. */
  let pause: ReturnType<typeof setTimeout> | undefined;
  /** Tries again with no internet. */
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopListening: (() => void) | undefined;
  let stopped = false;
  const noRetry = () => {
    clearTimeout(retry);
    stopListening?.();
    stopListening = undefined;
  };

  let saving: Promise<Failure | null> | null = null;
  /** Goes up with each write and each look, so that a look they have overtaken is dropped. */
  let version = 0;
  let writing = 0;

  /** A write to the server: nothing read while it is going is taken. */
  async function write<T>(run: () => Promise<T>): Promise<T> {
    writing++;
    try {
      return await run();
    } finally {
      writing--;
      version++;
    }
  }

  async function send(): Promise<Failure | null> {
    clearTimeout(pause);
    noRetry();
    const { work, drafts, save: before } = store.getState();
    const problems: string[] = [];
    const marks: NewMark[] = [];
    const sent: Record<string, TeacherMark> = {};
    for (const id of unsaved(work, drafts)) {
      const typed = read(work, id, drafts[id]!);
      if (!typed) {
        problems.push(id);
        continue;
      }
      marks.push({ questionId: id || null, ...typed });
      sent[id] = { ...typed, by: userId, at: 0 };
    }
    const invalid = problems.length > 0;
    if (!marks.length) {
      store.setState({ problems, save: { kind: invalid ? "invalid" : "saved" } });
      return invalid ? "bad_request" : null;
    }
    // What is already said to be wrong stays said until this attempt has an answer: it isn't read out again each try.
    const stillSaid = before.kind === "offline" || before.kind === "signed_out" || before.kind === "refused";
    store.setState({ problems, save: invalid ? { kind: "invalid" } : stillSaid ? before : { kind: "saving" } });
    try {
      await api.save(marks);
    } catch (caught) {
      const failure = failureOf(caught);
      const state: SaveState =
        failure === "offline" || failure === "signed_out" ? { kind: failure } : { kind: "refused", failure };
      store.setState({ save: state });
      if (failure === "offline" && !stopped) {
        retry = setTimeout(() => void save(), retryEvery);
        stopListening = onOnline(() => void save());
      }
      return failure;
    }
    // The server has what was sent. What was typed since is still to go, so it isn't "saved" yet.
    const now = store.getState();
    const merged = { ...now.work, marks: { ...now.work.marks, ...sent } };
    const left = unsaved(merged, now.drafts).length > 0;
    put(merged, now.drafts, {
      save: { kind: now.problems.length ? "invalid" : left ? "saving" : "saved" },
    });
    // The totals, worked out again. A failure here loses nothing: it is saved.
    await api.load().then(take, () => {});
    return invalid ? "bad_request" : null;
  }

  /** One save at a time; asked again while one is going, it goes after it. */
  function save(): Promise<Failure | null> {
    const next: Promise<Failure | null> = (saving ?? Promise.resolve(null)).then(() => write(send));
    saving = next;
    void next.finally(() => {
      if (saving === next) saving = null;
    });
    return next;
  }

  /** Saves now, and keeps trying if there is no internet. */
  const saveNow = () => {
    stopped = false;
    return save();
  };

  return {
    store,
    edit(id: string, patch: Partial<Draft>) {
      const { work, drafts, problems, save: state } = store.getState();
      const left = patch.points === undefined ? problems : problems.filter((p) => p !== id);
      // What went wrong is still so until a save says otherwise; anything else is about to be saved.
      const stands =
        state.kind === "offline" ||
        state.kind === "signed_out" ||
        state.kind === "refused" ||
        (state.kind === "invalid" && left.length > 0);
      put(
        work,
        { ...drafts, [id]: { ...drafts[id]!, ...patch } },
        { problems: left, save: stands ? state : { kind: "saving" } },
      );
      stopped = false;
      clearTimeout(pause);
      pause = setTimeout(() => void save(), settle);
    },
    /** Resolves to what went wrong, or null once the server has everything typed. */
    save: saveNow,
    /** Saves what is typed first, so the student reads it with the work sent back. Throws an ApiFailure. */
    async sendBack() {
      if (store.getState().dirty) {
        const failure = await saveNow();
        if (failure) throw new ApiFailure(failure);
      }
      await write(async () => {
        await api.sendBack();
        await api.load().then(take, () => {});
      });
    },
    /** Counts (or stops counting) what came after a test's time. Throws an ApiFailure. */
    async acceptLate(accept: boolean) {
      await write(async () => {
        await api.acceptLate(accept);
        await api.load().then(take, () => {});
      });
    },
    /**
     * Looks for what has changed since (answers, a hand-in, another's marks). What is typed and not on the server
     * stays. Dropped if a save overtakes it: its answer could be older than what was just saved.
     */
    async refresh() {
      if (writing) return;
      const mine = ++version;
      const fresh = await api.load();
      if (writing || mine !== version || JSON.stringify(fresh) === JSON.stringify(store.getState().work)) return;
      take(fresh);
    },
    /** The page is being left: what is left is sent once, and nothing is tried after that. */
    stop() {
      stopped = true;
      clearTimeout(pause);
      noRetry();
      if (store.getState().dirty) void save();
    },
  };
}

export type Marking = ReturnType<typeof createMarking>;
