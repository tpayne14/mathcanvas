/**
 * Replay of one student's board (docs/phase3-plan.md, C10): every change the server kept (`…/history`), applied in
 * order to a fresh Yjs document, so the board can be shown as it was after any of them. Logic only, nothing is sent
 * anywhere and the student's work is not changed.
 *
 * A step is one kept entry (changes made within seconds of each other are one entry) or one answer (the server keeps
 * every answer sent, with when it was made). What the board began with (the entries by "start", the copy of the
 * assignment's board) is not a step: it is `at(0)`.
 *
 * The teacher's help has a layer of its own (a second document): its changes are steps among the others, by time, and
 * the board is shown with it over the work.
 */
import * as Y from "yjs";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { Answer } from "../../../../shared/questions";
import type { HistoryChange, HistoryPage, StaffWork } from "../../../../shared/replies";
import { deepEqual } from "../../../doc/equality";
import { mergeDocs } from "../../../doc/pages";
import { emptyDocument, type WorkspaceDocument } from "../../../doc/types";
import type { Workspace } from "../../../doc/workspace";
import { fromYDoc, metaOf } from "../../../doc/ydoc";
import { fromBase64 } from "../../../persistence/bytes";

/** One step every this long at 1x. */
export const STEP_MS = 400;
export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];
/** A copy of the board is kept this often, so going back doesn't start from the beginning. */
export const SNAPSHOT_EVERY = 50;
/** The server's time and the device's this far apart mean the change was made offline (or the clock is wrong). */
export const OFFLINE_AFTER = 2 * 60_000;

export interface Step {
  /** When the server had it all, and by the device's own clock. */
  at: number;
  deviceAt: number;
  /** The user's id (the student's, or a staff member's). */
  by: string;
  late: boolean;
  offline: boolean;
  /** The change to the board; empty for an answer. */
  data: Uint8Array;
  /** A change to the teacher's help, not to the student's board. */
  help?: boolean;
  /** An answer given at this step, and why it doesn't count, when it doesn't. */
  answer?: { questionId: string; value: Answer; notCounted?: NonNullable<NotCounted> };
}

type NotCounted = StaffWork["results"][string]["notCounted"][string] | undefined;

/** What a step did to the board, as far as can be told from the objects on it. */
export type StepKind = "added" | "removed" | "changed" | "answered" | "other";

function bytes(update: string): Uint8Array {
  return fromBase64(update.replaceAll("-", "+").replaceAll("_", "/"));
}

/** Every page of the history, from the beginning. */
export async function loadHistory(page: (after: number) => Promise<HistoryPage>): Promise<HistoryChange[]> {
  const entries: HistoryChange[] = [];
  let after = 0;
  for (;;) {
    const got = await page(after);
    entries.push(...got.entries);
    const last = got.entries.at(-1)?.seq ?? after;
    if (!got.more || last <= after) return entries;
    after = last;
  }
}

/**
 * The entries as the start and the steps. An entry that gained a change while the pages were being read appears again
 * with a higher number: the two are put together where the later one is (applying a change twice changes nothing).
 */
export function toSteps(entries: readonly HistoryChange[]): { start: Uint8Array[]; steps: Step[] } {
  const start: Uint8Array[] = [];
  const found = new Map<string, Step>();
  for (const entry of [...entries].sort((a, b) => a.seq - b.seq)) {
    const data = bytes(entry.update);
    if (entry.by === "start") {
      start.push(data);
      continue;
    }
    const key = JSON.stringify([entry.by, entry.at, entry.deviceAt]);
    const before = found.get(key);
    found.delete(key);
    found.set(key, {
      at: entry.until,
      deviceAt: entry.deviceUntil,
      by: entry.by,
      late: entry.late,
      offline: Math.abs(entry.until - entry.deviceUntil) > OFFLINE_AFTER,
      data: before ? Y.mergeUpdates([before.data, data]) : data,
    });
  }
  return { start, steps: [...found.values()] };
}

/** Every answer that arrived, as steps, in the order the student made them. */
export function answerSteps(work: Pick<StaffWork, "entries" | "results" | "studentId">): Step[] {
  return [...work.entries]
    .sort((a, b) => a.deviceAt - b.deviceAt || a.n - b.n || (a.id < b.id ? -1 : 1))
    .map((entry) => {
      const notCounted = work.results[entry.questionId]?.notCounted[entry.id];
      return {
        at: entry.madeAt,
        deviceAt: entry.deviceAt,
        by: entry.by ?? work.studentId,
        late: false,
        offline: entry.receivedAt - entry.madeAt > OFFLINE_AFTER,
        data: new Uint8Array(),
        answer: { questionId: entry.questionId, value: entry.answer, ...(notCounted && { notCounted }) },
      };
    });
}

/** Both kinds by time, each kind staying in its own order. */
function inTurn(board: readonly Step[], answers: readonly Step[]): Step[] {
  const all: Step[] = [];
  let next = 0;
  for (const step of board) {
    while (next < answers.length && answers[next]!.at <= step.at) all.push(answers[next++]!);
    all.push(step);
  }
  return [...all, ...answers.slice(next)];
}

function read(ydoc: Y.Doc): WorkspaceDocument {
  // A board that began empty may not say its format yet.
  if (metaOf(ydoc).get("schemaVersion") === undefined) metaOf(ydoc).set("schemaVersion", 1);
  return fromYDoc(ydoc);
}

function kindOf(before: WorkspaceDocument, after: WorkspaceDocument): StepKind {
  if (after.order.some((id) => !Object.hasOwn(before.objects, id))) return "added";
  if (before.order.some((id) => !Object.hasOwn(after.objects, id))) return "removed";
  return deepEqual(before, after) ? "other" : "changed";
}

export interface ReplayState {
  /** How many steps have been applied: 0 is the board as it was given. */
  n: number;
  total: number;
  playing: boolean;
  speed: Speed;
}

export interface Replay {
  readonly store: StoreApi<ReplayState>;
  readonly steps: readonly Step[];
  /** The board after the first `n` steps. */
  at(n: number): WorkspaceDocument;
  kind(n: number): StepKind;
  /** Each question's answer as it was after the first `n` steps; none for a question not yet answered. */
  answersAt(n: number): Record<string, Answer>;
  /** Plays from here, or from the start when at the end. */
  play(): void;
  pause(): void;
  /** Goes to step `n` (kept within range). Stops playing. */
  seek(n: number): void;
  setSpeed(speed: Speed): void;
  /** Stops the clock. */
  stop(): void;
}

export function createReplay(
  entries: readonly HistoryChange[],
  answers: readonly Step[] = [],
  help: readonly HistoryChange[] = [],
): Replay {
  const { start, steps: board } = toSteps(entries);
  const added = toSteps(help).steps.map((step) => ({ ...step, help: true }));
  const steps = inTurn(inTurn(added, board), answers);
  const total = steps.length;

  let ydoc = new Y.Doc();
  let helpDoc = new Y.Doc();
  let position = 0;
  for (const update of start) Y.applyUpdate(ydoc, update);
  const kept = () => [Y.encodeStateAsUpdate(ydoc), Y.encodeStateAsUpdate(helpDoc)] as const;
  const snapshots = new Map([[0, kept()]]);

  const at = (wanted: number): WorkspaceDocument => {
    const n = Math.min(Math.max(Math.trunc(wanted), 0), total);
    let from = n - (n % SNAPSHOT_EVERY);
    while (!snapshots.has(from)) from -= SNAPSHOT_EVERY;
    // Back, or far enough ahead that a kept copy is closer than where we are.
    if (n < position || from > position) {
      ydoc.destroy();
      helpDoc.destroy();
      ydoc = new Y.Doc();
      helpDoc = new Y.Doc();
      const [work, helped] = snapshots.get(from)!;
      Y.applyUpdate(ydoc, work);
      Y.applyUpdate(helpDoc, helped);
      position = from;
    }
    while (position < n) {
      const { data, answer, help } = steps[position]!;
      if (!answer) Y.applyUpdate(help ? helpDoc : ydoc, data);
      position++;
      if (position % SNAPSHOT_EVERY === 0 && !snapshots.has(position)) snapshots.set(position, kept());
    }
    const work = n === 0 && start.length === 0 ? emptyDocument() : read(ydoc);
    const helped = steps.slice(0, n).some((step) => step.help) ? read(helpDoc) : null;
    return mergeDocs(work, helped)!;
  };

  const store = createStore<ReplayState>(() => ({ n: 0, total, playing: false, speed: 1 }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const halt = () => clearTimeout(timer);
  const tick = () => {
    halt();
    timer = setTimeout(() => {
      const n = store.getState().n + 1;
      store.setState({ n, playing: n < total });
      if (n < total) tick();
    }, STEP_MS / store.getState().speed);
  };
  const pause = () => {
    halt();
    store.setState({ playing: false });
  };

  return {
    store,
    steps,
    at,
    kind: (n) => (n < 1 || n > total ? "other" : steps[n - 1]!.answer ? "answered" : kindOf(at(n - 1), at(n))),
    answersAt: (n) =>
      Object.fromEntries(
        steps.slice(0, Math.max(0, n)).flatMap(({ answer }) => (answer ? [[answer.questionId, answer.value]] : [])),
      ),
    play() {
      if (!total) return;
      if (store.getState().n >= total) store.setState({ n: 0 });
      store.setState({ playing: true });
      tick();
    },
    pause,
    seek(n) {
      pause();
      store.setState({ n: Math.min(Math.max(Math.trunc(n), 0), total) });
    },
    setSpeed(speed) {
      store.setState({ speed });
      if (store.getState().playing) tick();
    },
    stop: pause,
  };
}

/**
 * Puts `doc` on a board that is only looked at: the view is replaced, without history, sounds or a message, and
 * nothing is written to the board's Yjs document (which nobody reads). Objects that didn't change keep their
 * references, so the canvas skips them.
 */
export function showOn(workspace: Workspace, doc: WorkspaceDocument): void {
  const before = workspace.store.getState().doc;
  const objects = Object.fromEntries(
    Object.entries(doc.objects).map(([id, obj]) => {
      const had = Object.hasOwn(before.objects, id) ? before.objects[id] : undefined;
      return [id, had && deepEqual(had, obj) ? had : obj];
    }),
  );
  workspace.store.setState({ doc: { ...doc, objects }, selection: [] });
}
