/**
 * An assignment in hand (step Q2b): its board, opened like any board saved online (../boards/open), and its questions,
 * kept and saved beside it (record.ts, save.ts). The board's screen, the form and the give screen all work through
 * this. Questions, keys and settings never go into the board.
 */
import type { Keys, Question, Settings } from "../../../../shared/questions";
import { createWorkspace } from "../../../doc/workspace";
import { createQuestionBox } from "../../../doc/factories";
import { currentPageId } from "../../../doc/pages";
import { openBoard, type OpenBoard } from "../boards/open";
import { api } from "../endpoints";
import { createQuestionSet, type Held, type QuestionSetStore } from "../questions/set";
import { audit, freeSpot, savingOrder, withoutStudentMarks, type Audit } from "./board";
import { equal, type Choice, type Content } from "./content";
import { records, unsaved, type Records, type Saved } from "./record";
import { consistent, save, takeIn, type Outcome, type Server } from "./save";

/** How long after a change to save it, so that changes close together go as one (ms). */
const SETTLE = 1000;
/** How often what others saved is looked for while open (ms). */
const LOOK_EVERY = 30_000;

export function serverFor(userId: string, assignmentId: string): Server {
  return {
    fetch: () =>
      consistent(
        () => api.assignment(userId, assignmentId),
        (questions) => api.assignmentKeys(userId, assignmentId, questions),
      ),
    save: async (body, version) => (await api.saveAssignment(userId, assignmentId, { ...body, version })).version,
  };
}

export interface AssignmentState {
  saved: Saved;
  /** What became of the last save: "saved", or why not. Null while one is wanted or running. */
  outcome: Outcome | null;
  /** This device couldn't write it: only this page holds it. */
  notKept: boolean;
}

export interface OpenAssignment {
  readonly board: OpenBoard;
  readonly set: QuestionSetStore;
  state(): AssignmentState;
  subscribe(listener: () => void): () => void;
  audit(): Audit;
  setTitle(title: string): void;
  setSettings(change: Partial<Settings>): void;
  /** Settles the first clash. */
  settle(choice: Choice): void;
  /** Adds a question and its box, below what is on the board. False if it doesn't hold. */
  addQuestion(question: Question, key: Keys[string] | undefined, at?: { x: number; y: number }): boolean;
  /** Puts a box for a question that has none. */
  place(questionId: string): void;
  /** Saves now. Resolves to what became of it. */
  flush(): Promise<Outcome>;
  close(): Promise<void>;
}

const items = (content: Content): Held[] => content.order.flatMap((id) => content.items[id] ?? []);

/**
 * Opens one. Rejects (ApiFailure) when it isn't on this device and can't be fetched. `userId` is whose it is.
 */
export async function openAssignment(
  userId: string,
  assignmentId: string,
  server: Server = serverFor(userId, assignmentId),
): Promise<OpenAssignment> {
  const kept: Records = records(userId, assignmentId);
  let saved = kept.read();
  if (!saved) saved = takeIn(kept, await server.fetch());

  const board = openBoard(
    userId,
    saved.boardId,
    createWorkspace(() => false),
  );
  if (!(await board.arrive())) {
    await board.close();
    throw new Error("The board couldn't be opened.");
  }
  const { store, actions } = board.workspace;

  const listeners = new Set<() => void>();
  let outcome: Outcome | null = unsaved(saved) ? null : "saved";
  let now: AssignmentState = { saved, outcome, notKept: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<Outcome> | null = null;
  let closed = false;

  const set = createQuestionSet({
    mode: "make",
    questions: items(saved.mine).map((i) => i.question),
    keys: Object.fromEntries(items(saved.mine).flatMap((i) => (i.key ? [[i.question.id, i.key]] : []))),
    showPoints: saved.mine.settings.points,
    onEdit: (id, was, to) => {
      kept.change({ kind: "question", id, was, now: to });
      changed();
    },
  });

  /** Reads what is kept and shows it. */
  function refresh() {
    const read = kept.read();
    if (!read) return;
    saved = read;
    const held = items(read.mine);
    const shown = set.getState();
    const same =
      shown.showPoints === read.mine.settings.points &&
      equal(
        shown.order.map((id) => ({ question: shown.questions[id], ...(shown.keys[id] && { key: shown.keys[id] }) })),
        held,
      );
    if (!same) set.getState().replace(held, read.mine.settings.points);
    emit();
  }

  function emit() {
    const next = { saved: saved!, outcome, notKept: kept.failed() };
    if (equal(next, now)) return;
    now = next;
    listeners.forEach((listener) => listener());
  }

  /** The order they are saved in follows the board. */
  function order() {
    const read = kept.read();
    if (!read) return;
    const wanted = savingOrder(store.getState().doc, read.mine);
    if (!equal(wanted, read.mine.order)) kept.write({ ...read, mine: { ...read.mine, order: wanted } });
  }

  function flush(): Promise<Outcome> {
    clearTimeout(timer);
    const run = async (): Promise<Outcome> => {
      order();
      const result = await save(kept, server);
      outcome = result;
      refresh();
      emit();
      return result;
    };
    saving = (saving ?? Promise.resolve("saved" as Outcome)).then(run);
    return saving;
  }

  function changed() {
    outcome = null;
    refresh();
    clearTimeout(timer);
    if (!closed) timer = setTimeout(() => void flush(), SETTLE);
  }

  /** Takes in what was saved elsewhere, then saves what is waiting here. */
  async function look() {
    try {
      takeIn(kept, await server.fetch());
    } catch {
      // Told by the save, when there is something to save.
    }
    refresh();
    if (!closed) await flush();
  }

  const unsubscribeDoc = store.subscribe((state, before) => {
    if (state.doc === before.doc) return;
    const read = kept.read();
    if (read && !equal(savingOrder(state.doc, read.mine), read.mine.order)) changed();
    else emit();
  });
  const onStorage = () => refresh();
  const onOnline = () => void look();
  window.addEventListener("storage", onStorage);
  window.addEventListener("online", onOnline);
  const looking = setInterval(() => {
    if (document.visibilityState === "visible") void look();
  }, LOOK_EVERY);

  // A teacher's board: nothing on it is marked as a student's.
  const marks = withoutStudentMarks(store.getState().doc);
  if (marks.length) actions.applyChanges(marks);
  void look();

  return {
    board,
    set,
    state: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    audit: () => audit(store.getState().doc, kept.read()!.mine),
    setTitle(title) {
      const read = kept.read();
      if (!read || !title.trim() || title === read.mine.title) return;
      kept.change({ kind: "title", was: read.mine.title, now: title });
      changed();
    },
    setSettings(change) {
      for (const [field, value] of Object.entries(change) as [keyof Settings, unknown][]) {
        const read = kept.read();
        if (!read || equal(read.mine.settings[field], value)) continue;
        kept.change({ kind: "setting", field, was: read.mine.settings[field], now: value });
      }
      changed();
    },
    settle(choice) {
      kept.settle(0, choice);
      changed();
    },
    addQuestion(question, key, at) {
      // Its content is kept before its box is on the board, so a box never waits for one.
      if (!set.getState().add(question, key)) return false;
      place(question.id, at);
      return true;
    },
    place,
    flush,
    async close() {
      closed = true;
      clearTimeout(timer);
      clearInterval(looking);
      unsubscribeDoc();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onOnline);
      // What is left is kept here, and saved when it is next opened.
      await flush();
      await board.close();
    },
  };

  function place(questionId: string, at?: { x: number; y: number }) {
    const doc = store.getState().doc;
    const position = at ?? freeSpot(doc, currentPageId(doc, store.getState().page));
    actions.addObjects([createQuestionBox({ position, questionId })], "Added a question");
  }
}
