/**
 * Marking one student's work: what the teacher types for each question and for the whole (done or not yet, points, a
 * comment), saved to the server; sending it back to fix; counting what came after a test's time. What is typed is kept
 * until the server has it (drafts.ts): with no internet it is tried again by itself.
 */
import { createStore } from "zustand/vanilla";
import type { TeacherMark } from "../../../../shared/marking";
import type { StaffWork } from "../../../../shared/replies";
import { COMMENT_MAX, type NewMark } from "../../../../shared/work";
import { ApiFailure, failureOf, type Failure } from "../api";
import { readDrafts, tabStorage, writeDrafts, type Draft, type Drafts, type DraftStorage } from "./drafts";

export type { Draft, Drafts };

/** The work as a whole, among the question ids (the server's own name for it). */
export const WHOLE = "";

export const RETRY_EVERY = 10_000;
const POINTS_LIMIT = 100_000;

export type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  /** Kept, and tried again by itself. */
  | { kind: "offline" }
  /** Kept in this tab for when they sign in again. */
  | { kind: "signed_out" }
  | { kind: "refused"; failure: Failure }
  /** Points that aren't a number in range: nothing was sent. */
  | { kind: "invalid" };

export interface MarkingState {
  work: StaffWork;
  drafts: Drafts;
  /** Something typed isn't on the server yet. */
  dirty: boolean;
  /** Where the points typed can't be saved. */
  problems: string[];
  save: SaveState;
  /** Changes typed before this page was opened were put back. */
  restored: boolean;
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
  storage?: DraftStorage | null;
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

const same = (a: Draft, b: Draft) => a.done === b.done && a.points === b.points && a.comment === b.comment;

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

export function createMarking(options: MarkingOptions) {
  const { api, userId, retryEvery = RETRY_EVERY, onOnline = browserOnline } = options;
  const storage = options.storage === undefined ? tabStorage() : options.storage;

  /** What of the drafts differs from what the server has. */
  const unsaved = (work: StaffWork, drafts: Drafts): Drafts =>
    Object.fromEntries(
      idsOf(work)
        .filter((id) => !same(drafts[id]!, draftOf(work.marks[id])))
        .map((id) => [id, drafts[id]!]),
    );

  const draftsFor = (work: StaffWork, kept: Drafts): Drafts =>
    Object.fromEntries(idsOf(work).map((id) => [id, kept[id] ?? draftOf(work.marks[id])]));

  const kept = readDrafts(storage, userId, options.work.id);
  const first = draftsFor(options.work, kept);
  const store = createStore<MarkingState>(() => ({
    work: options.work,
    drafts: first,
    dirty: Object.keys(unsaved(options.work, first)).length > 0,
    problems: [],
    save: { kind: "idle" },
    restored: Object.keys(unsaved(options.work, first)).length > 0,
  }));

  const put = (work: StaffWork, drafts: Drafts, more: Partial<MarkingState> = {}) => {
    const changed = unsaved(work, drafts);
    writeDrafts(storage, userId, work.id, changed);
    store.setState({ work, drafts, dirty: Object.keys(changed).length > 0, ...more });
  };

  /** A newer copy of the work: what hasn't been touched follows it, what has stays as typed. */
  const take = (fresh: StaffWork) => {
    const { work, drafts } = store.getState();
    put(fresh, draftsFor(fresh, unsaved(work, drafts)));
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopListening: (() => void) | undefined;
  let stopped = false;
  const noRetry = () => {
    clearTimeout(timer);
    stopListening?.();
    stopListening = undefined;
  };

  let saving: Promise<Failure | null> | null = null;

  async function send(): Promise<Failure | null> {
    noRetry();
    const { work, drafts } = store.getState();
    const changed = unsaved(work, drafts);
    const problems: string[] = [];
    const marks: NewMark[] = [];
    const sent: Record<string, TeacherMark> = {};
    for (const [id, draft] of Object.entries(changed)) {
      // Where no points can be typed, any there already stay as they are.
      const points = hasPoints(work, id)
        ? readPoints(draft.points, pointsMax(work, id))
        : (work.marks[id]?.points ?? null);
      if (points === undefined) {
        problems.push(id);
        continue;
      }
      const comment = draft.comment.trim() ? draft.comment.slice(0, COMMENT_MAX) : null;
      marks.push({ questionId: id || null, done: draft.done, points, comment });
      sent[id] = { done: draft.done, points, comment, by: userId, at: 0 };
    }
    if (problems.length) {
      store.setState({ problems, save: { kind: "invalid" } });
      return "bad_request";
    }
    if (!marks.length) {
      store.setState({ problems: [], save: { kind: "saved" } });
      return null;
    }
    store.setState({ problems: [], save: { kind: "saving" } });
    try {
      await api.save(marks);
    } catch (caught) {
      const failure = failureOf(caught);
      const state: SaveState =
        failure === "offline" || failure === "signed_out" ? { kind: failure } : { kind: "refused", failure };
      store.setState({ save: state });
      if (failure === "offline" && !stopped) {
        timer = setTimeout(() => void save(), retryEvery);
        stopListening = onOnline(() => void save());
      }
      return failure;
    }
    // The server has what was sent: the drafts that haven't moved since now match it.
    const now = store.getState();
    const merged = { ...now.work, marks: { ...now.work.marks, ...sent } };
    const settled = Object.fromEntries(
      Object.entries(now.drafts).map(([id, d]) => [id, sent[id] && same(d, drafts[id]!) ? draftOf(sent[id]) : d]),
    );
    put(merged, settled, { save: { kind: "saved" }, restored: false });
    // The totals, worked out again. A failure here loses nothing: it is saved.
    await api.load().then(take, () => {});
    return null;
  }

  /** One save at a time; asked again while one is going, it goes after it. */
  function save(): Promise<Failure | null> {
    const next: Promise<Failure | null> = (saving ?? Promise.resolve(null)).then(send);
    saving = next;
    void next.finally(() => {
      if (saving === next) saving = null;
    });
    return next;
  }

  return {
    store,
    edit(id: string, patch: Partial<Draft>) {
      const { work, drafts, problems, save: state } = store.getState();
      put(
        work,
        { ...drafts, [id]: { ...drafts[id]!, ...patch } },
        {
          problems: patch.points === undefined ? problems : problems.filter((p) => p !== id),
          // "Saved" is no longer true of what is on the screen.
          save: state.kind === "saved" || state.kind === "invalid" ? { kind: "idle" } : state,
        },
      );
    },
    /** Resolves to what went wrong, or null once the server has everything typed. */
    save() {
      stopped = false;
      return save();
    },
    /** Saves what is typed first, so the student reads it with the work sent back. Throws an ApiFailure. */
    async sendBack() {
      if (store.getState().dirty) {
        const failure = await save();
        if (failure) throw new ApiFailure(failure);
      }
      await api.sendBack();
      await api.load().then(take, () => {});
    },
    /** Counts (or stops counting) what came after a test's time. Throws an ApiFailure. */
    async acceptLate(accept: boolean) {
      await api.acceptLate(accept);
      await api.load().then(take, () => {});
    },
    /** No more trying by itself (the page is left; what is typed stays in the tab). */
    stop() {
      stopped = true;
      noRetry();
    },
  };
}

export type Marking = ReturnType<typeof createMarking>;
