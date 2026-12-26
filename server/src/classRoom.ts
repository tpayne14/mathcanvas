/**
 * One Durable Object for each class: its live screens (docs/pm/phase3-handoff.md, step L1b). Reached only through the
 * Worker, after the access rules have said yes. Sockets hibernate (`acceptWebSocket`).
 *
 * In storage, only what the teacher set: the pause and its words, the tools, what is shown, the quick question.
 * Never in storage: who is here, away or stuck (on their socket, so it goes when the socket goes) and the answers to the
 * quick question (in memory). Ids only, never names; nothing here is logged.
 */
import { DurableObject } from "cloudflare:workers";
import {
  parseClientMessage,
  PING,
  PONG,
  type Asked,
  type LiveStudent,
  type ServerMessage,
  type Shown,
  type StaffState,
  type StudentState,
  type Tools,
} from "../../shared/live";
import type { Answer, Question } from "../../shared/questions";
import type { Env } from "./env";
import { recordPause } from "./pauses";
import { WHO_HEADER, type Who } from "./rooms";

/** A socket is closed this long after it opened, so the device opens a new one and the checks run again. */
export const SOCKET_LIFETIME = 60 * 60 * 1000;
/** One person's pages at once; opening another closes the oldest. */
const SOCKETS_EACH = 5;
/** While answers are held, the room stays awake: hibernating would forget them. */
const AWAKE_EVERY = 20_000;
/** What each socket carries while the room sleeps. It goes with the socket. */
type Attached = Who & { until: number; here: boolean; stuck: boolean };
/** Who is connecting, and when their sign-in ends. */
type Arriving = Who & { expiresAt: number };

interface Saved {
  paused: boolean;
  words: string;
  tools: Tools;
  shown: (Shown & { since: number }) | null;
  question: Asked | null;
}

const FRESH: Saved = {
  paused: false,
  words: "",
  tools: { calculator: true, hints: true },
  shown: null,
  question: null,
};

const OPEN = 1;
const tagOf = (id: string) => `id:${id}`;

export class ClassRoom extends DurableObject<Env> {
  private readonly answers = new Map<string, Answer>();
  private awake: ReturnType<typeof setInterval> | null = null;
  /** The end of the line of pauses and resumes, which go one at a time. */
  private pausing: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  override async fetch(request: Request): Promise<Response> {
    const who = JSON.parse(request.headers.get(WHO_HEADER)!) as Arriving;
    const before = this.sockets(tagOf(who.id)).filter((s) => s.data.role === who.role);
    before.sort((a, b) => a.data.until - b.data.until);
    for (const old of before.slice(0, Math.max(0, before.length - SOCKETS_EACH + 1))) old.ws.close(1008);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [who.role, tagOf(who.id)]);
    server.serializeAttachment({
      role: who.role,
      id: who.id,
      // The sign-in's end, if that comes first.
      until: Math.min(Date.now() + SOCKET_LIFETIME, who.expiresAt),
      here: true,
      stuck: before.some((s) => s.data.stuck),
    } satisfies Attached);
    await this.schedule();
    const saved = await this.saved();
    this.send(server, who.role === "staff" ? this.staffState(saved) : this.studentState(saved, who.id));
    if (who.role === "student") this.tellStaffOf(who.id);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (ws.readyState !== OPEN) return;
    const data = ws.deserializeAttachment() as Attached;
    let parsed;
    try {
      parsed = parseClientMessage(typeof message === "string" && message.length <= 100 ? message : null);
    } catch {
      ws.close(1008);
      return this.gone(data);
    }
    if (parsed.type === "ping") return ws.send(PONG);
    if (data.here === parsed.here) return;
    ws.serializeAttachment({ ...data, here: parsed.here } satisfies Attached);
    if (data.role === "student") this.tellStaffOf(data.id);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.gone(ws.deserializeAttachment() as Attached);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.gone(ws.deserializeAttachment() as Attached);
  }

  override async alarm(): Promise<void> {
    await this.closeExpired(Date.now());
  }

  /** Closes the sockets whose hour is over. */
  async closeExpired(now: number): Promise<void> {
    const over = this.sockets().filter((s) => s.data.until <= now);
    for (const { ws } of over) ws.close(1000, "again");
    for (const { data } of over) await this.gone(data);
    await this.schedule();
  }

  // The changes, each already allowed by the access rules.

  /**
   * D1 is the record (a test's clock goes by it, pauses.ts) and is written first; the screens follow. One at a time, so
   * two at once can't leave the two saying different things.
   */
  async pause(classId: string, paused: boolean, words: string): Promise<void> {
    const turn = this.pausing.then(async () => {
      await recordPause(this.env.DB, classId, paused, Date.now());
      await this.change((saved) => ({ ...saved, paused, words: paused ? words : "" }));
    });
    this.pausing = turn.catch(() => {});
    await turn;
  }

  async setTools(tools: Tools): Promise<void> {
    await this.change((saved) => ({ ...saved, tools: { calculator: tools.calculator, hints: tools.hints } }));
  }

  /** Returns since when, for the list of boards being shown. */
  async show(shown: Shown | null): Promise<number | null> {
    const saved = await this.change((saved) => ({
      ...saved,
      // Later than any before, so a device can tell that what is shown has changed.
      shown: shown && { ...shown, since: Math.max(Date.now(), (saved.shown?.since ?? 0) + 1) },
    }));
    return saved.shown?.since ?? null;
  }

  async ask(question: Question | null): Promise<void> {
    await this.change((saved) => {
      this.forgetAnswers();
      const asked = Math.max(Date.now(), (saved.question?.asked ?? 0) + 1);
      return { ...saved, question: question && { asked, question } };
    });
  }

  async shownNow(): Promise<Saved["shown"]> {
    return (await this.saved()).shown;
  }

  /**
   * By the student, or cleared by the teacher; the student's own pages are told either way. False: the student has no
   * socket open, so there is nothing to mark.
   */
  async setStuck(studentId: string, stuck: boolean): Promise<boolean> {
    const saved = await this.saved();
    const theirs = this.students(studentId);
    for (const { ws, data } of theirs) ws.serializeAttachment({ ...data, stuck } satisfies Attached);
    if (!theirs.length) return false;
    const state = this.studentState(saved, studentId);
    for (const { ws } of theirs) this.send(ws, state);
    this.tellStaffOf(studentId);
    return true;
  }

  async answer(studentId: string, asked: number, answer: Answer): Promise<"ok" | "changed" | "away"> {
    const { question } = await this.saved();
    if (question?.asked !== asked) return "changed";
    if (!this.students(studentId).length) return "away";
    this.answers.set(studentId, answer);
    this.awake ??= setInterval(() => {}, AWAKE_EVERY);
    this.tellStaffOf(studentId);
    return "ok";
  }

  /** A student's work has a change: the wall is told; and if it is the one shown, everyone that what is shown is new. */
  async poke(workId: string, seq: number): Promise<void> {
    this.tellStaff({ type: "poke", workId, seq });
    const { shown } = await this.saved();
    if (shown?.kind === "work" && shown.workId === workId) this.tellAll({ type: "shown", seq });
  }

  /** A student's answers have arrived: the wall is told, and everyone if it is their work that is shown. */
  async answersIn(workId: string): Promise<void> {
    this.tellStaff({ type: "answers", workId });
    const { shown } = await this.saved();
    // The number only has to differ from the last one told, which may have been a change to the board.
    if (shown?.kind === "work" && shown.workId === workId) this.tellAll({ type: "shown", seq: Date.now() });
  }

  /** A teacher or aide wrote on a student's work, on the help layer: the wall is told. */
  helped(workId: string): void {
    this.tellStaff({ type: "helped", workId });
  }

  async shownBoardChanged(boardId: string, seq: number): Promise<void> {
    const { shown } = await this.saved();
    if (shown?.kind === "board" && shown.boardId === boardId) this.tellAll({ type: "shown", seq });
  }

  /** Someone's right to this room has ended: their pages are closed, and hear nothing more. */
  async disconnect(who: Who): Promise<void> {
    const theirs = this.sockets(tagOf(who.id)).filter((s) => s.data.role === who.role);
    for (const { ws } of theirs) ws.close(1008);
    if (who.role === "student") {
      this.answers.delete(who.id);
    }
    await this.gone(who);
    await this.schedule();
  }

  /** The class has ended. */
  async disconnectAll(): Promise<void> {
    for (const { ws } of this.sockets()) ws.close(1008);
    this.forgetAnswers();
    await this.schedule();
  }

  async destroy(): Promise<void> {
    for (const { ws } of this.sockets()) ws.close(1008);
    this.forgetAnswers();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private async saved(): Promise<Saved> {
    return (await this.ctx.storage.get<Saved>("state")) ?? FRESH;
  }

  private async change(next: (saved: Saved) => Saved): Promise<Saved> {
    const saved = next(await this.saved());
    await this.ctx.storage.put("state", saved);
    const staff = this.staffState(saved);
    for (const { ws, data } of this.sockets()) {
      this.send(ws, data.role === "staff" ? staff : this.studentState(saved, data.id));
    }
    return saved;
  }

  private sockets(tag?: string): { ws: WebSocket; data: Attached }[] {
    return this.ctx
      .getWebSockets(tag)
      .filter((ws) => ws.readyState === OPEN)
      .map((ws) => ({ ws, data: ws.deserializeAttachment() as Attached }));
  }

  private students(id: string) {
    return this.sockets(tagOf(id)).filter((s) => s.data.role === "student");
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Closing as we speak: its close handler follows.
    }
  }

  private tellStaff(message: ServerMessage): void {
    for (const { ws } of this.sockets("staff")) this.send(ws, message);
  }

  private tellAll(message: ServerMessage): void {
    for (const { ws } of this.sockets()) this.send(ws, message);
  }

  private studentNow(id: string): LiveStudent | null {
    const theirs = this.students(id);
    const answer = this.answers.get(id) ?? null;
    if (!theirs.length && !answer) return null;
    return { id, here: theirs.some((s) => s.data.here), stuck: theirs.some((s) => s.data.stuck), answer };
  }

  private tellStaffOf(id: string): void {
    this.tellStaff({ type: "student", id, student: this.studentNow(id) });
  }

  private staffState(saved: Saved): StaffState {
    const ids = new Set([...this.sockets("student").map((s) => s.data.id), ...this.answers.keys()]);
    const students = [...ids].flatMap((id) => this.studentNow(id) ?? []);
    return { type: "state", role: "staff", ...saved, students };
  }

  /** Nothing about anyone else, and not whose work is shown: only whether it is a board or someone's work. */
  private studentState(saved: Saved, id: string): StudentState {
    return {
      type: "state",
      role: "student",
      paused: saved.paused,
      words: saved.words,
      tools: saved.tools,
      question: saved.question,
      shown: saved.shown?.since ?? null,
      shownKind: saved.shown?.kind ?? null,
      stuck: this.students(id).some((s) => s.data.stuck),
    };
  }

  private forgetAnswers(): void {
    this.answers.clear();
    if (this.awake !== null) clearInterval(this.awake);
    this.awake = null;
  }

  private async gone(data: Who): Promise<void> {
    if (data.role === "student") this.tellStaffOf(data.id);
    // Nobody left: nothing about anyone is kept.
    if (!this.sockets().length) this.forgetAnswers();
  }

  private async schedule(): Promise<void> {
    const times = this.sockets().map((s) => s.data.until);
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }
}
