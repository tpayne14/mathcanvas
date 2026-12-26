/**
 * A student's piece of work, opened (docs/pm/phase3-handoff.md, step Q3c): the view of the work, the questions, the
 * board, the clock, the answers' outbox, and handing in, put together. Logic only: a screen shows `state()` and calls
 * what is returned here.
 *
 * Things worth knowing
 * - The view (what the server says about this work) comes from the server. Work not opened yet is "not found" to
 *   a student until it is opened, so a "not found" for the view is followed by opening it. With no internet, the last one is read
 *   from a copy kept on the device under `studentStorageName(studentId, "work:<id>")`: not under UNSENT, so it goes
 *   when a shared device is cleared (it holds the questions; the answers' outbox is what must stay). With neither, the
 *   opening fails with the failure.
 * - A test that has not started needs the server to start its clock (`openWork`). With no internet that can't be, so
 *   the device counts the test's minutes (times the student's extra time) from now, and asks the server again when it
 *   can; the server marks what arrives as made offline and decides what counts. Kept simple on purpose.
 * - The board is the student's own copy on `work/<id>`: the queue's board id is exactly the work's id, which is what
 *   `student.ts` `sendWhatWaits` uses when it sends what waited on a device. It never uses the teacher's calls.
 * - The set of questions is kept in step with the views: answers are only ever changed by the student here, so a new
 *   view brings results, tries, keys (once released) and the mode, and leaves the answers alone.
 * - Read-only: handed-in work that locks, a locked work, and a test whose time ran out make the board read-only
 *   (`actions.setReadOnly`), and the set goes to "look". Changes from the server still arrive. So does a pause of the
 *   class (`setPaused`), which lifts again. While it lasts a test's clock stands still.
 * - The teacher's marks on the board are another layer (`marks`), read with every look and drawn over the student's
 *   board, never written by the student. The server alone says when they may be seen: until then it has nothing.
 * - Live sockets (L1a) say when the board, or the marks once they may be seen, have something new.
 */
import { failureOf, type Failure } from "../api";
import { api as endpoints } from "../endpoints";
import { parseStudentWork, parseSupports } from "../../../../shared/replies";
import { changesLocked } from "../../../../shared/marking";
import { ENTRIES_PER_QUESTION, type StudentWorkBody, type Supports } from "../../../../shared/work";
import type { Answer } from "../../../../shared/questions";
import type { WorkspaceDocument } from "../../../doc/types";
import { createWorkspace, type Workspace } from "../../../doc/workspace";
import { studentStorageName } from "../../../persistence/studentDevice";
import { studentNames, browserParts, workAddress, workTransport } from "../boards/device";
import { LOOK_EVERY } from "../boards/open";
import { createQuestionSet, type QuestionSetStore } from "../questions/set";
import { onNews, watchLive, type Watch } from "../sync/live";
import { createSync, type Sync, type SyncOptions } from "../sync/sync";
import { createReader } from "../sync/reader";
import type { Transport } from "../sync/transport";
import {
  createAnswers,
  sendersFor,
  type Answers,
  type FlushResult,
  type OutboxStorage,
  type Pending,
  type Senders,
  type Status,
} from "./answers";
import { createTimer, type Timer } from "./timer";
import { inReadingOrder, isFrozen, mergeView, position, setStart, step, whatShows, type WhatShows } from "./view";

/** How long an answer must stay as it is before it is kept as an entry (ms). */
export const SETTLE = 1000;

export interface WorkState {
  view: StudentWorkBody;
  shows: WhatShows;
  /** The question ids in the board's reading order. */
  order: string[];
  /** Shown one at a time. */
  one: boolean;
  /** The question in front when one at a time (or last visited), or null. */
  at: string | null;
  /** Where in the order `at` stands, from 1. */
  place: { n: number; of: number };
  sending: { status: Status; pending: Pending };
  /** The last try to reach the server (or an answer's) failed for want of a connection. */
  offline: boolean;
  /** A hand-in is waiting to be confirmed by the server. */
  handingIn: boolean;
  /** Null while unknown (and offline with no copy). */
  supports: Supports | null;
  /** The teacher's marks on the board, once the student may see them and there are some; else null. */
  marks: WorkspaceDocument | null;
  /** What a teacher or aide wrote on the board to help, shown at once; else null. */
  help: WorkspaceDocument | null;
  /** The student put the teacher's help and marks out of view (for this work, in this tab). */
  teacherHidden: boolean;
  /** Something arrived in them while they were out of view. */
  teacherNew: boolean;
}

export interface OpenWork {
  readonly board: { workspace: Workspace; sync: Sync };
  readonly set: QuestionSetStore;
  readonly timer: Timer;
  state(): WorkState;
  subscribe(listener: () => void): () => void;
  setOne(on: boolean): void;
  /** Shows or hides the teacher's help and marks on this work. Nothing is sent. */
  setTeacherHidden(hidden: boolean): void;
  /**
   * The class is paused: the board and the questions can't be changed until it lifts, and a test's clock stops. Nothing
   * is lost.
   */
  setPaused(on: boolean): void;
  go(delta: number): void;
  goTo(id: string): void;
  /** Keeps settled answers, queues the hand-in of the view's round and, where it locks, stops answering. */
  handIn(): Promise<FlushResult>;
  /** Looks for a new view now. */
  refresh(): Promise<void>;
  close(): Promise<void>;
}

export interface WorkParts {
  api?: Pick<typeof endpoints, "work" | "openWork" | "studentSupports">;
  senders?: Senders;
  /** Where the answers' outbox and the device's copies are kept. Defaults to localStorage. */
  storage?: OutboxStorage;
  /** A clock that never goes back, in ms. Defaults to `performance.now`. */
  now?: () => number;
  transport?: Transport;
  /** Where the teacher's marks are read. Missing with `transport` given: there are none. */
  marksTransport?: Transport;
  /** Where the teacher's help is read. Missing with `transport` given: there is none. */
  helpTransport?: Transport;
  /** Where this tab remembers that the teacher's layers are hidden. Defaults to sessionStorage. */
  tabStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** The live sockets. Missing with `transport` given: none. */
  live?: Watch | null;
  workspace?: Workspace;
  /** What the queue is given besides the board and the transport (tests pass `auto: false` and the like). */
  sync?: Partial<SyncOptions>;
  /** Passed to the answers' outbox. */
  answersAuto?: boolean;
  /** Runs `run` after `ms`; returns how to cancel. Defaults to setTimeout. */
  schedule?: (run: () => void, ms: number) => () => void;
  settle?: number;
  lookEvery?: number;
}

/** What it means that the work can't be had at all, so a kept copy mustn't stand in for it. */
const NOT_THIS_WORK: Failure[] = ["signed_out", "forbidden", "not_found", "notice_needed"];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface Copy<T> {
  savedAt: number;
  value: T;
}

export async function openWork(studentId: string, workId: string, parts: WorkParts = {}): Promise<OpenWork> {
  const api = parts.api ?? endpoints;
  const storage = parts.storage ?? localStorage;
  const now = parts.now ?? (() => performance.now());
  const settle = parts.settle ?? SETTLE;
  const schedule =
    parts.schedule ??
    ((run, ms) => {
      const handle = setTimeout(run, ms);
      return () => clearTimeout(handle);
    });
  const copyKey = studentStorageName(studentId, `work:${workId}`);
  const supportsKey = studentStorageName(studentId, "supports");
  // Under the student's name, so signing out clears it with the rest.
  const hiddenKey = studentStorageName(studentId, `teacher-hidden:${workId}`);

  // The device's copies. Reading one that isn't ours or is broken is the same as none.
  const keep = (key: string, value: unknown) => {
    try {
      storage.setItem(key, JSON.stringify({ savedAt: Date.now(), value }));
    } catch {
      // The device won't take it: the next opening needs the internet, nothing more.
    }
  };
  const read = <T>(key: string, parse: (value: unknown) => T): Copy<T> | null => {
    try {
      const found = JSON.parse(storage.getItem(key) ?? "null") as { savedAt: unknown; value: unknown } | null;
      if (!found || typeof found.savedAt !== "number") return null;
      return { savedAt: found.savedAt, value: parse(found.value) };
    } catch {
      return null;
    }
  };

  // 1. The view.
  let offline = false;
  const fetchedAt = now();
  let view: StudentWorkBody;
  let fromServer = true;
  try {
    try {
      view = await api.work(studentId, workId);
    } catch (caught) {
      // The server shows a student the inside of a piece of work only once it has been opened (which also starts a
      // test's clock): "not found" before that means "open it first". If it still isn't found, it isn't theirs.
      if (failureOf(caught) !== "not_found") throw caught;
      view = await api.openWork(studentId, workId);
    }
    keep(copyKey, view);
  } catch (caught) {
    const failure = failureOf(caught);
    const copy = NOT_THIS_WORK.includes(failure) ? null : read(copyKey, parseStudentWork);
    if (!copy) throw caught;
    // The time that passed since it was kept is gone from what a test has left.
    const gone = Math.max(0, Date.now() - copy.savedAt);
    view =
      copy.value.timeLeft === null ? copy.value : { ...copy.value, timeLeft: Math.max(0, copy.value.timeLeft - gone) };
    fromServer = false;
    offline = true;
  }
  if (fromServer && view.status === "not_started") {
    try {
      view = await api.openWork(studentId, workId);
      keep(copyKey, view);
    } catch (caught) {
      const failure = failureOf(caught);
      if (NOT_THIS_WORK.includes(failure)) throw caught;
      fromServer = false;
      offline = true;
    }
  }

  // Supports: asked once; the device's copy stands in.
  let supports: Supports | null = null;
  const supportsDone = (async () => {
    try {
      supports = await api.studentSupports(studentId);
      keep(supportsKey, supports);
    } catch {
      supports = read(supportsKey, parseSupports)?.value ?? null;
    }
  })();

  // 2. The answers' outbox.
  const answers: Answers = createAnswers({
    studentId,
    workId,
    send: parts.senders ?? sendersFor(studentId, workId, api as typeof endpoints),
    storage,
    ...(parts.answersAuto !== undefined && { auto: parts.answersAuto }),
  });

  let held = view;
  const inView = () => typeof document === "undefined" || document.visibilityState === "visible";

  // 3. The question set.
  const set = createQuestionSet(setStart(view, answers.unconfirmed()));

  // 4. The board.
  const workspace = parts.workspace ?? createWorkspace();
  const sync = createSync({
    ...browserParts(),
    board: workId,
    names: studentNames(studentId),
    doc: workspace.store.getState().ydoc,
    transport: parts.transport ?? workTransport(studentId, workId),
    ...parts.sync,
  });

  // The teacher's marks. The server rebuilds the whole layer for a student, so each answer replaces the last.
  const marksFrom = parts.marksTransport ?? (parts.transport ? null : workTransport(studentId, workId, "marks"));
  const marks = marksFrom && createReader(marksFrom, { whole: true });
  let shownMarks: WorkspaceDocument | null = null;
  // The teacher's help, rebuilt by the server like the marks.
  const helpFrom = parts.helpTransport ?? (parts.transport ? null : workTransport(studentId, workId, "help"));
  const help = helpFrom && createReader(helpFrom, { whole: true });
  let shownHelp: WorkspaceDocument | null = null;
  const watch = parts.live !== undefined ? parts.live : parts.transport ? null : watchLive;
  let stopMarksNews: (() => void) | null = null;

  // 5. The clock.
  const timer = createTimer({ now });
  const startedHere = () => {
    // The server couldn't be asked to start a test: the device counts, with the student's extra time.
    const minutes = held.settings.test?.minutes ?? null;
    if (held.status === "not_started" && minutes !== null)
      timer.setFromServer(Math.round(minutes * 60_000 * (supports?.extraTime ?? 1)));
  };

  // The teacher's layers out of view, remembered for this work in this tab.
  const tab = () => parts.tabStorage ?? sessionStorage;
  let teacherHidden = false;
  try {
    teacherHidden = tab().getItem(hiddenKey) !== null;
  } catch {
    // Blocked: shown, as at first.
  }
  let teacherNew = false;
  /** The layers that have been read once: only what comes after that is new. */
  const seenLayers = new Set<"marks" | "help">();
  function noteTeacher(
    layer: "marks" | "help",
    read: boolean,
    before: WorkspaceDocument | null,
    next: WorkspaceDocument | null,
  ) {
    const added = next?.order.some((id) => !same(before?.objects[id], next.objects[id]));
    if (teacherHidden && added && seenLayers.has(layer)) teacherNew = true;
    if (read) seenLayers.add(layer);
  }

  // State kept here.
  let one = held.settings.oneAtATime;
  let at: string | null = null;
  let ranOut = false;
  let paused = false;
  let handedRound: number | null = null;
  let applying = false;
  let closed = false;
  let seenAnswersView: StudentWorkBody | null = null;
  /** How many replies to what was sent have come in: a look that began before one of them is older than it. */
  let replies = 0;
  const listeners = new Set<() => void>();
  let cached: WorkState | null = null;
  const emit = () => {
    cached = null;
    listeners.forEach((listener) => listener());
  };

  // Answers: settling, checks, the cap.
  const settling = new Map<string, () => void>();
  const kept = new Map<string, Answer>(Object.entries(set.getState().answers));
  const counts = new Map<string, number>();
  for (const entry of answers.unconfirmed()) counts.set(entry.questionId, (counts.get(entry.questionId) ?? 0) + 1);

  function record(id: string, answer: Answer, check: boolean) {
    const n = counts.get(id) ?? 0;
    // A runaway can't fill the work: past the cap the answer stays on screen but makes no more entries.
    if (n >= ENTRIES_PER_QUESTION) return;
    counts.set(id, n + 1);
    kept.set(id, answer);
    answers.add(id, answer, check);
  }

  function settled(id: string) {
    settling.get(id)?.();
    settling.delete(id);
    const answer = set.getState().answers[id];
    if (answer === undefined || same(kept.get(id), answer)) return;
    record(id, answer, false);
  }

  const flushSettled = () => [...settling.keys()].forEach(settled);

  const unsubscribeSet = set.subscribe((state, before) => {
    if (applying) return;
    for (const [id, answer] of Object.entries(state.answers)) {
      if (answer === before.answers[id]) continue;
      settling.get(id)?.();
      settling.set(
        id,
        schedule(() => settled(id), settle),
      );
    }
    for (const [id, used] of Object.entries(state.used)) {
      // A try used here is a check the student asked for: it goes at once, with the answer it checked.
      if (used <= (before.used[id] ?? 0)) continue;
      settling.get(id)?.();
      settling.delete(id);
      const answer = state.answers[id];
      if (answer !== undefined) record(id, answer, true);
    }
  });

  /** The marks' socket is open only while the server would let it be: once they may be seen. */
  function watchMarks() {
    if (!watch || !marks || closed) return;
    const may = held.key !== "held" || held.status === "returned" || held.round > 1;
    if (may && !stopMarksNews) stopMarksNews = onNews(watch, workAddress(studentId, workId, "marks"), readMarks);
    else if (!may) {
      stopMarksNews?.();
      stopMarksNews = null;
    }
  }

  // Views.
  const frozen = () =>
    paused || ranOut || isFrozen(held) || (handedRound === held.round && changesLocked(held.settings));

  function apply() {
    const start = setStart(held, answers.unconfirmed());
    const except = [...settling.keys(), ...answers.unconfirmed().map((e) => e.questionId)];
    applying = true;
    try {
      set.getState().takeIn({
        mode: frozen() ? "look" : "answer",
        keys: start.keys,
        results: start.results,
        used: start.used,
        check: start.check,
        except,
      });
    } finally {
      applying = false;
    }
    workspace.actions.setReadOnly(frozen());
    // Work sent back is open again: what the queue held back because of the lock goes now.
    if (!held.locked && sync.status().server === "locked") void sync.unlock();
  }

  /** Takes a view in unless the one held is further along. */
  function take(next: StudentWorkBody, server: { at: number } | null) {
    const merged = mergeView(held, next);
    if (merged !== next) return;
    held = next;
    if (server) {
      keep(copyKey, next);
      timer.setFromServer(next.timeLeft, server.at);
      // After the time ran out the server's word counts: more time opens it again.
      if (ranOut && (next.timeLeft === null || next.timeLeft > 0)) ranOut = false;
    }
    if (handedRound !== null && next.round > handedRound) handedRound = null;
    watchMarks();
    apply();
    emit();
  }

  async function readMarks() {
    if (!marks) return;
    const read = await marks.pull();
    if (closed) return;
    const next = marks.doc();
    noteTeacher("marks", read, shownMarks, next);
    if (next === shownMarks) return;
    shownMarks = next;
    emit();
  }

  async function readHelp() {
    if (!help) return;
    const read = await help.pull();
    if (closed) return;
    const next = help.doc();
    noteTeacher("help", read, shownHelp, next);
    if (next === shownHelp) return;
    shownHelp = next;
    emit();
  }

  async function refresh() {
    if (closed) return;
    void readMarks();
    void readHelp();
    const at = now();
    const seen = replies;
    try {
      let next = await api.work(studentId, workId);
      // A test that couldn't be started while offline.
      if (next.status === "not_started") next = await api.openWork(studentId, workId);
      offline = false;
      // A reply that came in meanwhile may hold answers checked that this look doesn't know: the next look will.
      if (seen !== replies) return emit();
      take(next, { at });
    } catch (caught) {
      if (["offline", "unavailable", "bad_response"].includes(failureOf(caught))) offline = true;
      emit();
    }
  }

  // The first view and the device. The extra time must be known before a clock is started on the device.
  await supportsDone;
  seenAnswersView = answers.lastView();
  if (fromServer) timer.setFromServer(view.timeLeft, fetchedAt);
  else if (view.timeLeft !== null) timer.setFromServer(view.timeLeft);
  else startedHere();
  const unsubscribeAnswers = answers.subscribe((snapshot) => {
    if (snapshot.view && snapshot.view !== seenAnswersView) {
      seenAnswersView = snapshot.view;
      replies++;
      // A reply to what was sent: it brings results, but its clock is not the time of a request of ours.
      take(snapshot.view, null);
      keep(copyKey, held);
    } else emit();
  });
  void answers.flush();

  const hadCopy = await sync.ready;
  let arrived = hadCopy;
  if (!hadCopy) {
    await sync.pull();
    const { server } = sync.status();
    arrived = server === "synced" || server === "waiting";
  } else void sync.pull().then(() => sync.send());
  workspace.actions.lockTeachersWork(true);
  apply();
  void readMarks();
  void readHelp();
  // Help is never held back: its socket is open with the board's.
  const stopHelpNews = watch && help && onNews(watch, workAddress(studentId, workId, "help"), readHelp);
  const stopWorkNews =
    watch && onNews(watch, workAddress(studentId, workId), () => sync.pull().then(() => sync.send()));
  watchMarks();

  const unsubscribeBoard = workspace.store.subscribe((state, before) => {
    if (state.doc !== before.doc) emit();
  });
  const unsubscribeSync = sync.subscribe(emit);

  // The page's own comings and goings, as for a teacher's board.
  const leaving = () => {
    flushSettled();
    sync.backup();
  };
  const onVisibility = () => {
    if (inView()) {
      sync.wake();
      void answers.flush();
      void refresh();
    } else {
      leaving();
      void sync.send();
    }
  };
  const onOnline = () => {
    sync.wake();
    void answers.flush();
    void refresh();
  };
  const onUnload = (event: BeforeUnloadEvent) => {
    leaving();
    // Asks first only when leaving could lose something: what this device couldn't write.
    if (sync.status().device === "failed" || !answers.state().onDevice) event.preventDefault();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);
  window.addEventListener("pagehide", leaving);
  window.addEventListener("beforeunload", onUnload);
  const look = setInterval(() => {
    if (!inView()) return;
    void refresh();
    void sync.pull().then(() => sync.send());
    // The board came late (nothing of it was here at first): the teacher's pages are locked once it is.
    if (!arrived && ["synced", "waiting"].includes(sync.status().server)) {
      arrived = true;
      workspace.actions.lockTeachersWork(false);
      workspace.actions.lockTeachersWork(true);
    }
  }, parts.lookEvery ?? LOOK_EVERY);

  // The time runs out: what the student wrote is handed in by itself, and the work stops here.
  timer.onRunOut(() => {
    flushSettled();
    if (held.status === "not_started" || held.status === "started") answers.handIn(held.round);
    ranOut = true;
    apply();
    emit();
    void refresh();
  });

  const order = () => inReadingOrder(workspace.store.getState().doc, held.questions);
  const keepAt = () => {
    const ids = order();
    if (at !== null && ids.includes(at)) return;
    at = ids[0] ?? null;
  };
  keepAt();

  const build = (): WorkState => {
    keepAt();
    const ids = order();
    const snapshot = answers.state();
    return {
      view: held,
      shows: whatShows(held),
      order: ids,
      one,
      at,
      place: position(ids, at),
      sending: { status: snapshot.status, pending: snapshot.pending },
      offline: offline || snapshot.status === "offline",
      handingIn: snapshot.pending.handIn,
      supports,
      marks: shownMarks?.order.length ? shownMarks : null,
      help: shownHelp?.order.length ? shownHelp : null,
      teacherHidden,
      teacherNew,
    };
  };

  return {
    board: { workspace, sync },
    set,
    timer,
    state: () => (cached ??= build()),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    setTeacherHidden(hidden) {
      teacherHidden = hidden;
      teacherNew = false;
      try {
        if (hidden) tab().setItem(hiddenKey, "1");
        else tab().removeItem(hiddenKey);
      } catch {
        // Not remembered past this page.
      }
      emit();
    },
    setPaused(on) {
      if (on === paused) return;
      // What was typed just before is kept as an answer first.
      if (on) flushSettled();
      paused = on;
      timer.setPaused(on);
      apply();
      emit();
      // A test's end has moved by the server's clock: what is left is asked again.
      if (held.settings.test?.minutes) void refresh();
    },
    setOne(on) {
      one = on;
      emit();
    },
    go(delta) {
      at = step(order(), at, delta);
      emit();
    },
    goTo(id) {
      if (!order().includes(id)) return;
      at = id;
      emit();
    },
    async handIn() {
      flushSettled();
      answers.handIn(held.round);
      handedRound = held.round;
      apply();
      emit();
      return answers.flush();
    },
    refresh,
    async close() {
      if (closed) return;
      closed = true;
      clearInterval(look);
      stopWorkNews?.();
      if (stopHelpNews) stopHelpNews();
      stopMarksNews?.();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("beforeunload", onUnload);
      unsubscribeSet();
      flushSettled();
      timer.stop();
      await answers.flush();
      unsubscribeAnswers();
      answers.close();
      unsubscribeBoard();
      unsubscribeSync();
      listeners.clear();
      await sync.close();
    },
  };
}
