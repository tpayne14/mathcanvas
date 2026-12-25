/**
 * A student's answers to one piece of work, kept on the device until the server has them (docs/pm/phase3-handoff.md,
 * step Q3a). Nothing a student answers may be lost to a closed tab, a week offline, or a shared device being cleared.
 *
 * What it does
 * - `add` makes an entry for each answer (`{id, questionId, answer, check, deviceAt, n}`) and writes it to the device
 *   before returning it, so "kept" is true when the caller says it. `n` only goes up on this device, so the order of
 *   what one device made is total (the server uses it to count tries). `check` is true when the student asked for the
 *   answer to be checked.
 * - `handIn(round)` queues a hand-in. It has its own id, so sending it twice hands in once.
 * - Sending is in order, one request at a time. An entry leaves the device only after the server says it has it: a 200
 *   to `answers` or `hand-in`. A reply that is lost sends the same entries again, and the server, which keeps entries
 *   by id, adds nothing the second time. A hand-in carries every entry not yet confirmed (up to what one request
 *   takes; the rest go first, in requests of their own), so what it hands in is complete.
 * - After a failure that may pass (no internet, a server fault, too many requests) it tries again later, waiting
 *   longer each time up to a minute. `signed_out` stops it until `flush()` is called again, as does anything that
 *   means this work isn't reachable now (`not_found`, `forbidden`, `notice_needed`, `locked`): none of these drops an
 *   entry.
 *
 * What a lock and a limit mean (what the server really does, server/src/routes/work.ts)
 * - `answers` and `hand-in` never answer `locked`. After a hand-in, a test's time or a due date, the server still
 *   keeps what arrives and marks it "not counted" (`notCounted` in the view), for the teacher to see or accept. So a
 *   late answer is a normal 200 here, and leaves the outbox like any other. (`locked` belongs to the board's
 *   `updates`, which the queue in sync/ handles.) If a server ever did answer it, this stops and keeps everything.
 * - `409 limit` (too many entries for the work or the question, or 200 hand-ins), and `400`/`413` for an entry the
 *   server won't read, can't be cured by trying again, and one such entry must not hold up the rest or loop. The
 *   request is cut in halves until the one that is refused stands alone. That one moves to `refused()`: still on the
 *   device (never silently lost), never sent again. A hand-in that is refused on its own is kept the same way.
 * - Entries for a question that isn't in the work come back named in the reply's `unknown`: the server kept nothing,
 *   so they too move to `refused()`.
 *
 * Several tabs may have the same work open. Each notes what another wrote to the device before it writes or sends,
 * and the server's keeping by id makes a doubled send harmless.
 */
import { failureOf, type Failure } from "../api";
import { newId } from "../../../doc/factories";
import {
  ENTRIES_PER_REQUEST,
  parseEntries,
  parseHandIn,
  type NewEntry,
  type StudentWorkBody,
} from "../../../../shared/work";
import type { Answer } from "../../../../shared/questions";
import { studentStorageName, UNSENT } from "../../../persistence/studentDevice";
import { api as endpoints } from "../endpoints";

/** What reaches the server. `answers` and `handIn` are the endpoints of the same names. */
export interface Senders {
  answers(entries: NewEntry[], sentAt: number): Promise<StudentWorkBody & { unknown?: string[] }>;
  handIn(body: {
    id: string;
    round: number;
    deviceAt: number;
    sentAt: number;
    answers: NewEntry[];
  }): Promise<StudentWorkBody & { unknown?: string[] }>;
}

/** The part of localStorage this uses, so tests can give a plain one. */
export type OutboxStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export interface HandInWaiting {
  id: string;
  round: number;
  deviceAt: number;
}

export interface Pending {
  /** Entries the server hasn't confirmed. */
  entries: number;
  /** A hand-in the server hasn't confirmed. */
  handIn: boolean;
  /** Entries (and a hand-in) the server won't take, kept on the device. */
  refused: number;
}

export type Status =
  /** Nothing is being sent now, and nothing is wrong. */
  | "idle"
  | "sending"
  /** The last try failed for a reason that may pass; the next is already planned. */
  | "offline"
  /** Stopped: the sign-in is over. `flush()` tries again. */
  | "signed_out"
  /** Stopped: the work can't be reached now (not open, taken back, a notice to confirm). `flush()` tries again. */
  | "unreachable";

export interface Snapshot {
  pending: Pending;
  status: Status;
  /** The latest view the server sent, for results, tries, `locked` and the hand-in. Null before the first reply. */
  view: StudentWorkBody | null;
  /** False when the device wouldn't take the last write (storage full or blocked): entries are held in memory only. */
  onDevice: boolean;
}

/** `sent`: nothing waits (entries may be in `refused()`). The others: what is left is kept. */
export type FlushResult = "sent" | "offline" | "signed_out" | "unreachable" | "closed";

export interface AnswersOptions {
  studentId: string;
  workId: string;
  send: Senders;
  /** Defaults to localStorage. */
  storage?: OutboxStorage;
  now?: () => number;
  /** Sends by itself after `add` and `handIn`, and tries again after a failure. Off in tests that flush by hand. */
  auto?: boolean;
  /** Runs `run` after `ms` and returns a way to cancel. Defaults to setTimeout. */
  schedule?: (run: () => void, ms: number) => () => void;
  makeId?: () => string;
}

export interface Answers {
  /** Keeps an answer on the device, then returns its entry. Throws nothing: see `Snapshot.onDevice`. */
  add(questionId: string, answer: Answer, check: boolean): NewEntry;
  /** Queues the hand-in of this round (the view's `round`). Asking again for the same round changes nothing. */
  handIn(round: number): void;
  /** Entries not confirmed, in the order they were made. */
  unconfirmed(): NewEntry[];
  refused(): NewEntry[];
  pending(): Pending;
  /** Sends now, ignoring any wait, until nothing is left or something stops it. Several calls share one run. */
  flush(): Promise<FlushResult>;
  /** Calls `listener` with the new snapshot whenever pending, status or view change. Returns how to stop. */
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
  state(): Snapshot;
  lastView(): StudentWorkBody | null;
  /** Stops sending and planned tries. What is on the device stays. */
  close(): void;
}

interface Saved {
  entries: NewEntry[];
  handIn: (HandInWaiting & { refused?: true }) | null;
  refused: NewEntry[];
  /** The latest round whose hand-in the server has confirmed (0: none), so handing in again changes nothing. */
  handedIn: number;
  /** The next `n`. Kept so that it still goes up after everything is confirmed and a new page starts. */
  next: number;
  /** The latest `deviceAt` given, so that a clock set back doesn't make a later answer look earlier. */
  lastAt: number;
}

const START: Saved = { entries: [], handIn: null, refused: [], handedIn: 0, next: 0, lastAt: 0 };

const PREFIX = `${UNSENT}:answers:`;

export const answersKey = (studentId: string, workId: string) => studentStorageName(studentId, `${PREFIX}${workId}`);

export const WAIT_MIN = 1000;
export const WAIT_MAX = 60_000;

const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0);

function readSaved(storage: OutboxStorage, key: string): Saved {
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
    if (raw === null) return structuredClone(START);
    const found = JSON.parse(raw) as Record<string, unknown>;
    const handIn = found.handIn === null || found.handIn === undefined ? null : readHandIn(found.handIn);
    return {
      entries: parseEntries({ entries: found.entries, sentAt: 0 }).entries,
      handIn,
      refused: found.refused === undefined ? [] : parseEntries({ entries: found.refused, sentAt: 0 }).entries,
      handedIn: count(found.handedIn),
      next: count(found.next),
      lastAt: count(found.lastAt),
    };
  } catch {
    // Not ours to throw away: kept under another name, and a fresh outbox begins.
    try {
      if (raw !== null) storage.setItem(`${key}:unreadable:${Date.now()}`, raw);
    } catch {
      // Nothing more to do.
    }
    return structuredClone(START);
  }
}

function readHandIn(value: unknown): HandInWaiting & { refused?: true } {
  const found = value as Record<string, unknown>;
  const { id, round, deviceAt } = parseHandIn({ ...found, sentAt: 0, answers: [] });
  return { id, round, deviceAt, ...(found.refused === true && { refused: true as const }) };
}

const order = (a: NewEntry, b: NewEntry) => a.deviceAt - b.deviceAt || a.n - b.n || (a.id < b.id ? -1 : 1);

export function createAnswers(options: AnswersOptions): Answers {
  const { studentId, workId, send } = options;
  const storage = options.storage ?? localStorage;
  const now = options.now ?? Date.now;
  const makeId = options.makeId ?? newId;
  const auto = options.auto ?? true;
  const schedule =
    options.schedule ??
    ((run, ms) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    });
  const key = answersKey(studentId, workId);

  const saved = readSaved(storage, key);
  /** Ids the server has confirmed in this run, so that another tab's older copy doesn't bring them back. */
  const confirmed = new Set<string>();
  let confirmedHandIn: string | null = null;
  let onDevice = true;
  let view: StudentWorkBody | null = null;
  let status: Status = "idle";
  let closed = false;
  let running: Promise<FlushResult> | null = null;
  let again = false;
  let waited = 0;
  let cancelRetry: (() => void) | null = null;
  const listeners = new Set<(snapshot: Snapshot) => void>();

  const pending = (): Pending => ({
    entries: saved.entries.length,
    handIn: saved.handIn !== null && !saved.handIn.refused,
    refused: saved.refused.length + (saved.handIn?.refused ? 1 : 0),
  });
  const state = (): Snapshot => ({ pending: pending(), status, view, onDevice });
  const tell = () => {
    const snapshot = state();
    for (const listener of [...listeners]) listener(snapshot);
  };

  function write() {
    try {
      storage.setItem(key, JSON.stringify(saved));
      onDevice = true;
    } catch {
      onDevice = false;
    }
  }

  /** Takes in what another tab wrote since, without bringing back what the server has confirmed. */
  function adopt() {
    const other = readSaved(storage, key);
    const have = new Set([...saved.entries, ...saved.refused].map((e) => e.id));
    const fresh = other.entries.filter((e) => !have.has(e.id) && !confirmed.has(e.id));
    if (fresh.length) saved.entries = [...saved.entries, ...fresh].sort(order);
    const hadRefused = new Set(other.refused.map((e) => e.id));
    saved.entries = saved.entries.filter((e) => !hadRefused.has(e.id));
    for (const e of other.refused) if (!have.has(e.id)) saved.refused.push(e);
    if (!saved.handIn && other.handIn && other.handIn.id !== confirmedHandIn) saved.handIn = other.handIn;
    saved.handedIn = Math.max(saved.handedIn, other.handedIn);
    if (saved.handIn && saved.handIn.round <= saved.handedIn) saved.handIn = null;
    saved.next = Math.max(saved.next, other.next);
    saved.lastAt = Math.max(saved.lastAt, other.lastAt);
  }

  function setStatus(next: Status) {
    if (next === status) return;
    status = next;
  }

  function retryLater() {
    cancelRetry?.();
    cancelRetry = null;
    if (!auto || closed) return;
    waited = Math.min(WAIT_MAX, waited === 0 ? WAIT_MIN : waited * 2);
    cancelRetry = schedule(() => {
      cancelRetry = null;
      void flush();
    }, waited);
  }

  function take(reply: StudentWorkBody & { unknown?: string[] }, sent: NewEntry[]) {
    const { unknown, ...body } = reply;
    view = body;
    const named = new Set(unknown ?? []);
    for (const e of sent) confirmed.add(e.id);
    const gone = new Set(sent.map((e) => e.id));
    // The server kept nothing for these: no question to answer. Kept here so the loss is never silent.
    saved.refused.push(...sent.filter((e) => named.has(e.id)));
    saved.entries = saved.entries.filter((e) => !gone.has(e.id));
  }

  function refuse(entry: NewEntry) {
    saved.refused.push(entry);
    saved.entries = saved.entries.filter((e) => e.id !== entry.id);
  }

  /** What kind of failure it is, for deciding what to do next. */
  function kind(failure: Failure): "stop-out" | "stop" | "refusal" | "later" {
    switch (failure) {
      case "signed_out":
        return "stop-out";
      case "not_found":
      case "forbidden":
      case "notice_needed":
      case "locked":
        return "stop";
      case "limit":
      case "bad_request":
      case "too_large":
        return "refusal";
      default:
        return "later";
    }
  }

  /** One pass: until nothing waits or something stops it. */
  async function pass(): Promise<FlushResult> {
    /** The most one request carries, cut down when a request is refused for what it holds. */
    let room = ENTRIES_PER_REQUEST;
    /** A hand-in that has been refused with entries aboard is sent bare, its entries having gone first. */
    let bare = false;
    for (;;) {
      if (closed) return "closed";
      adopt();
      const handIn = saved.handIn && !saved.handIn.refused ? saved.handIn : null;
      if (saved.entries.length === 0 && !handIn) {
        write();
        return "sent";
      }
      setStatus("sending");
      tell();
      const sentAt = Math.max(now(), saved.lastAt);
      // Answers first, while more wait than a hand-in carries; the hand-in takes the rest.
      const toHandIn = handIn !== null && saved.entries.length <= room && !bare;
      const asBare = handIn !== null && saved.entries.length === 0;
      const batch = saved.entries.slice(0, room);
      let reply: StudentWorkBody & { unknown?: string[] };
      let carried: NewEntry[] = [];
      try {
        if (handIn && (toHandIn || asBare)) {
          carried = asBare ? [] : batch;
          reply = await send.handIn({
            id: handIn.id,
            round: handIn.round,
            deviceAt: handIn.deviceAt,
            sentAt,
            answers: carried,
          });
          confirmedHandIn = handIn.id;
          saved.handedIn = Math.max(saved.handedIn, handIn.round);
          if (saved.handIn?.id === handIn.id) saved.handIn = null;
        } else {
          carried = batch;
          reply = await send.answers(batch, sentAt);
        }
      } catch (caught) {
        const failure = failureOf(caught);
        const what = kind(failure);
        adopt();
        if (what === "refusal") {
          if (handIn && (toHandIn || asBare) && carried.length > 0) {
            // Don't know whether it is an entry or the hand-in: send the entries alone first.
            bare = true;
            room = Math.max(1, Math.ceil(carried.length / 2));
            continue;
          }
          if (carried.length > 1) {
            room = Math.ceil(carried.length / 2);
            continue;
          }
          if (carried.length === 1) {
            refuse(carried[0]!);
            room = ENTRIES_PER_REQUEST;
          } else if (saved.handIn) {
            saved.handIn = { ...saved.handIn, refused: true };
          }
          write();
          continue;
        }
        write();
        if (what === "later") {
          setStatus("offline");
          tell();
          retryLater();
          return "offline";
        }
        setStatus(what === "stop-out" ? "signed_out" : "unreachable");
        tell();
        return what === "stop-out" ? "signed_out" : "unreachable";
      }
      take(reply, carried);
      write();
      waited = 0;
      if (toHandIn || asBare) bare = false;
      room = ENTRIES_PER_REQUEST;
      tell();
    }
  }

  function flush(): Promise<FlushResult> {
    if (closed) return Promise.resolve("closed");
    if (running) {
      again = true;
      return running;
    }
    cancelRetry?.();
    cancelRetry = null;
    running = (async () => {
      try {
        let result: FlushResult;
        do {
          again = false;
          result = await pass();
        } while (again && result === "sent");
        if (result === "sent") {
          setStatus("idle");
          tell();
        }
        return result;
      } finally {
        running = null;
      }
    })();
    return running;
  }

  const sendSoon = () => {
    if (auto && !closed && !running && status !== "signed_out" && cancelRetry === null) void flush();
    else if (running) again = true;
  };

  return {
    add(questionId, answer, check) {
      adopt();
      const deviceAt = Math.max(now(), saved.lastAt);
      const entry: NewEntry = { id: makeId(), questionId, answer, check, deviceAt, n: saved.next };
      saved.next += 1;
      saved.lastAt = deviceAt;
      saved.entries.push(entry);
      write();
      tell();
      sendSoon();
      return entry;
    },
    handIn(round) {
      adopt();
      if (round <= saved.handedIn || (saved.handIn && saved.handIn.round >= round)) return;
      const deviceAt = Math.max(now(), saved.lastAt);
      saved.lastAt = deviceAt;
      saved.handIn = { id: makeId(), round, deviceAt };
      write();
      tell();
      sendSoon();
    },
    unconfirmed: () => [...saved.entries],
    refused: () => [...saved.refused],
    pending,
    flush,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    state,
    lastView: () => view,
    close() {
      closed = true;
      cancelRetry?.();
      cancelRetry = null;
      listeners.clear();
    },
  };
}

/** The server's endpoints for one student's one work. */
export const sendersFor = (studentId: string, workId: string, api = endpoints): Senders => ({
  answers: (entries, sentAt) => api.sendAnswers(studentId, workId, entries, sentAt),
  handIn: (body) => api.handIn(studentId, workId, body),
});

/**
 * Sends what waits on this device for this student, for every work, one after another. For when a student signs in
 * again: nothing waits until the work happens to be opened. Failures are fine: the work's own outbox tries again.
 */
export async function sendWaitingAnswers(
  studentId: string,
  api: Pick<typeof endpoints, "sendAnswers" | "handIn"> = endpoints,
  parts: { storage?: OutboxStorage; now?: () => number } = {},
): Promise<void> {
  const storage = parts.storage ?? localStorage;
  const start = answersKey(studentId, "");
  const works: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i);
    if (name?.startsWith(start) && !name.slice(start.length).includes(":")) works.push(name.slice(start.length));
  }
  for (const workId of works) {
    const outbox = createAnswers({
      studentId,
      workId,
      storage,
      auto: false,
      ...(parts.now && { now: parts.now }),
      send: sendersFor(studentId, workId, api as typeof endpoints),
    });
    try {
      if (outbox.pending().entries > 0 || outbox.pending().handIn) {
        const result = await outbox.flush();
        // Signed out: the rest would fail the same way.
        if (result === "signed_out") return;
      }
    } finally {
      outbox.close();
    }
  }
}
