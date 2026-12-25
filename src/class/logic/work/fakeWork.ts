/** A stand-in for the work routes of the server, for the tests of the answers' outbox. Not in the app. */
import { ApiFailure, type Failure } from "../api";
import { ENTRIES_PER_REQUEST, type NewEntry, type StudentWorkBody } from "../../../../shared/work";
import { DEFAULT_SETTINGS } from "../../../../shared/questions";
import type { Senders } from "./answers";
import type { OutboxStorage } from "./answers";

/** A plain localStorage. */
export function memoryStorage(): OutboxStorage & { data: Map<string, string>; failWrites: boolean } {
  const data = new Map<string, string>();
  const storage = {
    data,
    failWrites: false,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (storage.failWrites) throw new Error("full");
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
  return storage;
}

export type Trouble =
  /** The request never arrives. */
  | "lost"
  /** The server keeps it, then the answer is lost. */
  | "reply-lost"
  | Failure
  | null;

/** What the real routes do (server/src/routes/work.ts): entries kept by id, a hand-in by id, a lock that keeps and marks. */
export class FakeWork {
  entries = new Map<string, NewEntry>();
  handIns = new Map<string, { round: number; entries: string[] }>();
  /** Questions this work has. Entries for others come back as `unknown`. */
  questions = new Set(["question-one-1234", "question-two-1234", "question-three-123"]);
  /** The next requests' trouble, one each; then none. */
  trouble: Trouble[] = [];
  /** More entries than this are refused with `limit` (for the whole work). */
  limit = Infinity;
  /** A question whose entries the server won't take, as an oversized one. */
  poisoned = new Set<string>();
  round = 1;
  requests = 0;
  /** What each request carried, in order. */
  log: { kind: "answers" | "hand-in"; ids: string[] }[] = [];

  private view(unknown: string[]): StudentWorkBody & { unknown?: string[] } {
    const answers: StudentWorkBody["answers"] = {};
    for (const e of [...this.entries.values()].sort((a, b) => a.deviceAt - b.deviceAt || a.n - b.n))
      answers[e.questionId] = e.answer;
    return {
      id: "w1",
      title: "Lines",
      status: this.handIns.size ? "handed_in" : "started",
      settings: DEFAULT_SETTINGS,
      questions: [],
      answers,
      triesUsed: {},
      notCounted: {},
      round: this.round,
      handedInAt: this.handIns.size ? 1 : null,
      locked: this.handIns.size > 0,
      timeLeft: null,
      key: "held",
      mark: null,
      teacher: {},
      ...(unknown.length && { unknown }),
    };
  }

  private keep(entries: NewEntry[]): string[] {
    if (entries.length > ENTRIES_PER_REQUEST) throw new ApiFailure("bad_request");
    if (entries.some((e) => this.poisoned.has(e.questionId))) throw new ApiFailure("bad_request");
    const unknown = entries.filter((e) => !this.questions.has(e.questionId)).map((e) => e.id);
    const fresh = entries.filter((e) => this.questions.has(e.questionId) && !this.entries.has(e.id));
    if (this.entries.size + new Set(fresh.map((e) => e.id)).size > this.limit) throw new ApiFailure("limit");
    for (const e of fresh) this.entries.set(e.id, e);
    return unknown;
  }

  private async arrive<T>(kind: "answers" | "hand-in", ids: string[], run: () => T): Promise<T> {
    this.requests++;
    this.log.push({ kind, ids });
    const trouble = this.trouble.shift() ?? null;
    if (trouble === "lost") throw new ApiFailure("offline");
    if (trouble && trouble !== "reply-lost") throw new ApiFailure(trouble);
    const result = run();
    if (trouble === "reply-lost") throw new ApiFailure("offline");
    await Promise.resolve();
    return result;
  }

  senders: Senders = {
    answers: (entries) =>
      this.arrive(
        "answers",
        entries.map((e) => e.id),
        () => this.view(this.keep(entries)),
      ),
    handIn: (body) =>
      this.arrive(
        "hand-in",
        body.answers.map((e) => e.id),
        () => {
          const unknown = this.keep(body.answers);
          if (body.round === this.round && !this.handIns.has(body.id) && this.handIns.size >= 200)
            throw new ApiFailure("limit");
          if (body.round === this.round)
            this.handIns.set(body.id, { round: body.round, entries: [...this.entries.keys()] });
          return this.view(unknown);
        },
      ),
  };
}
