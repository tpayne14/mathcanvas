/**
 * The boards behind the wall's tiles: each student's work, with the help written on it over it, read (never written)
 * through the same reader as a marking board. Only a tile that can be seen is kept up: a poke about one that can't is remembered and read when it comes into
 * view, and a poked board is read at most every `gap` ms. Logic only.
 */
import { mergeDocs } from "../../../doc/pages";
import type { WorkspaceDocument } from "../../../doc/types";
import type { StaffWork } from "../../../../shared/replies";
import type { QuestionSetStore } from "../questions/set";
import { lookSet } from "../marking/open";
import { latestOf } from "./latest";
import { createReader } from "../sync/reader";
import { pokedFetches } from "../sync/live";
import type { Transport } from "../sync/transport";

export const THUMB_GAP = 2000;
/** How many are read at once, so a full wall doesn't ask for everything together. */
const AT_ONCE = 4;

/** A student's answers: the set their question boxes are drawn from, and the work they came in. */
export interface Answered {
  set: QuestionSetStore;
  work: StaffWork;
}

export interface Thumbs {
  /** What is read of this work now; null when nothing is, or nothing has been written. */
  doc(workId: string): WorkspaceDocument | null;
  /** The answers as last read; null until then, or with no way to read them. */
  answered(workId: string): Answered | null;
  subscribe(workId: string, listener: () => void): () => void;
  /** Whether its tile can be seen. */
  seen(workId: string, on: boolean): void;
  /** The room says this work has a change. */
  poke(workId: string, seq: number): void;
  /** The room says this work has new help on it. */
  helped(workId: string, n: number): void;
  /** The room says this work has new answers. */
  answersIn(workId: string, n: number): void;
  /** Reads again what can be seen (back from being away, pokes may have been missed). */
  again(): void;
  close(): void;
}

export function createThumbs(
  transport: (workId: string) => Pick<Transport, "pull">,
  gap = THUMB_GAP,
  work?: (workId: string) => Promise<StaffWork>,
  help?: (workId: string) => Pick<Transport, "pull">,
): Thumbs {
  let closed = false;
  let running = 0;
  const queue: (() => void)[] = [];
  /** At most AT_ONCE reads at a time. */
  async function turn<T>(run: () => Promise<T>): Promise<T> {
    if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
    running++;
    try {
      return await run();
    } finally {
      running--;
      queue.shift()?.();
    }
  }

  function entry(workId: string) {
    const reader = createReader(transport(workId));
    const helpReader = help ? createReader(help(workId)) : null;
    let readWork: WorkspaceDocument | null = null;
    let readHelp: WorkspaceDocument | null = null;
    let heardHelp = 0;
    const listeners = new Set<() => void>();
    let shown: WorkspaceDocument | null = null;
    let visible = false;
    /** Something may be newer than what was read, and the tile wasn't in view to read it. */
    let stale = true;
    let latest = -1;
    const fetches = pokedFetches(
      () =>
        turn(async () => {
          if (closed || !visible) {
            stale = true;
            return;
          }
          const [read, readToo] = await Promise.all([reader.pull(), helpReader ? helpReader.pull() : true]);
          if (!read || !readToo) stale = true;
          const theirs = reader.doc();
          const added = helpReader?.doc() ?? null;
          if (theirs !== readWork || added !== readHelp) {
            readWork = theirs;
            readHelp = added;
            shown = mergeDocs(theirs, added);
            listeners.forEach((listener) => listener());
          }
        }),
      gap,
    );
    let answers: Answered | null = null;
    /** As `stale`, for the answers. */
    let oldAnswers = true;
    let heardAnswers = 0;
    const answerFetches = pokedFetches(
      () =>
        turn(async () => {
          if (closed || !visible || !work) {
            oldAnswers = true;
            return;
          }
          let now: StaffWork;
          try {
            now = await work(workId);
          } catch (error) {
            oldAnswers = true;
            throw error;
          }
          if (closed || (answers && JSON.stringify(now) === JSON.stringify(answers.work))) return;
          const latest = latestOf(now);
          const set = answers?.set ?? lookSet(now);
          set.setState(latest);
          answers = { set, work: now };
          listeners.forEach((listener) => listener());
        }),
      gap,
    );
    const readAnswers = () => {
      oldAnswers = false;
      answerFetches.poke(null);
    };
    const read = () => {
      stale = false;
      fetches.poke(null);
    };
    return {
      listeners,
      doc: () => shown,
      answered: () => answers,
      seen(on: boolean) {
        visible = on;
        if (on && stale) read();
        if (on && oldAnswers) readAnswers();
      },
      helped(n: number) {
        if (n <= heardHelp) return;
        heardHelp = n;
        if (visible) read();
        else stale = true;
      },
      answersIn(n: number) {
        if (n <= heardAnswers) return;
        heardAnswers = n;
        if (visible) readAnswers();
        else oldAnswers = true;
      },
      poke(seq: number) {
        if (seq <= latest) return;
        latest = seq;
        if (visible) read();
        else stale = true;
      },
      again() {
        if (visible) {
          read();
          readAnswers();
        } else stale = oldAnswers = true;
      },
      stop() {
        fetches.stop();
        answerFetches.stop();
      },
    };
  }

  const entries = new Map<string, ReturnType<typeof entry>>();
  const of = (workId: string) => {
    let found = entries.get(workId);
    if (!found) entries.set(workId, (found = entry(workId)));
    return found;
  };

  return {
    doc: (workId) => entries.get(workId)?.doc() ?? null,
    answered: (workId) => entries.get(workId)?.answered() ?? null,
    answersIn: (workId, n) => of(workId).answersIn(n),
    helped: (workId, n) => of(workId).helped(n),
    subscribe(workId, listener) {
      const { listeners } = of(workId);
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    seen: (workId, on) => of(workId).seen(on),
    poke: (workId, seq) => of(workId).poke(seq),
    again: () => entries.forEach((e) => e.again()),
    close() {
      closed = true;
      entries.forEach((e) => e.stop());
      entries.clear();
    },
  };
}
