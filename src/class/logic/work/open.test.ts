// A student's work opened: the view, the questions, the board, the clock and the outbox working together.
import "fake-indexeddb/auto";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAnswer } from "../../../../shared/checking";
import { changesLocked } from "../../../../shared/marking";
import { DEFAULT_SETTINGS, type Answer, type Settings } from "../../../../shared/questions";
import type { NewEntry, StudentWorkBody } from "../../../../shared/work";
import { createNote, createShape } from "../../../doc/factories";
import { createWorkspace } from "../../../doc/workspace";
import { noteStudent, studentRecord, studentStorageName, wipeStudent } from "../../../persistence/studentDevice";
import { ApiFailure } from "../api";
import { studentNames } from "../boards/device";
import { waitingBoards } from "../boards/outbox";
import { EXAMPLES } from "../questions/examples";
import { FakeServer } from "../sync/fake";
import type { Senders } from "./answers";
import { openWork, type OpenWork, type WorkParts } from "./open";

const STUDENT = "student-ana";
const WORK = "work-lines-1";
const [numberQ, choiceQ] = EXAMPLES.questions;
const Q1 = numberQ!.id;
const Q2 = choiceQ!.id;
const KEYS = { [Q1]: EXAMPLES.keys[Q1]!, [Q2]: EXAMPLES.keys[Q2]! };

/** The server's part for one piece of work, as far as these tests look. */
class StudentServer {
  online = true;
  entries = new Map<string, NewEntry>();
  handIns: { id: string; round: number }[] = [];
  status: StudentWorkBody["status"] = "started";
  round = 1;
  locked = false;
  timeLeft: number | null = null;
  keyReleased = true;
  settings: Settings = DEFAULT_SETTINGS;
  opened = 0;
  supports = { extraTime: 1.5, hints: true, calculator: false };

  view(): StudentWorkBody {
    const answers: Record<string, Answer> = {};
    const results: Record<string, never> = {};
    const used: Record<string, number> = {};
    for (const e of [...this.entries.values()].sort((a, b) => a.n - b.n)) {
      answers[e.questionId] = e.answer;
      if (e.check && this.keyReleased) {
        const question = EXAMPLES.questions.find((q) => q.id === e.questionId)!;
        const checked = checkAnswer(question, EXAMPLES.keys[e.questionId], e.answer, false);
        Object.assign(results, {
          [e.questionId]: { ...checked, answer: e.answer, entryId: e.id, triesUsed: 1, notCounted: {} },
        });
        used[e.questionId] = (used[e.questionId] ?? 0) + 1;
      }
    }
    return {
      id: WORK,
      title: "Lines",
      status: this.status,
      settings: this.settings,
      questions: [numberQ!, choiceQ!],
      answers,
      triesUsed: used,
      notCounted: {},
      round: this.round,
      handedInAt: this.status === "handed_in" ? 1 : null,
      locked: this.locked,
      timeLeft: this.timeLeft,
      key: this.keyReleased ? { keys: KEYS, results } : "held",
      mark: null,
      teacher: {},
    };
  }

  /** The real server's rule: nothing of the work is read before it is opened. */
  hiddenUntilOpened = true;

  private need() {
    if (!this.online) throw new ApiFailure("offline");
  }

  api: NonNullable<WorkParts["api"]> = {
    work: async () => {
      this.need();
      // As the server does: a student reaches the inside of the work once it has been opened.
      if (this.hiddenUntilOpened && this.opened === 0) throw new ApiFailure("not_found");
      return this.view();
    },
    openWork: async () => {
      this.need();
      this.opened++;
      if (this.status === "not_started") this.status = "started";
      return this.view();
    },
    studentSupports: async () => (this.need(), this.supports),
  };

  senders: Senders = {
    answers: async (entries) => {
      this.need();
      for (const e of entries) this.entries.set(e.id, e);
      return this.view();
    },
    handIn: async (body) => {
      this.need();
      for (const e of body.answers) this.entries.set(e.id, e);
      if (body.round === this.round && !this.handIns.some((h) => h.id === body.id)) {
        this.handIns.push({ id: body.id, round: body.round });
        this.status = "handed_in";
        this.locked = changesLocked(this.settings);
      }
      return this.view();
    },
  };
}

const open: OpenWork[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((w) => w.close()));
  localStorage.clear();
});

/** Opens with the server's stand-ins, and no timers of its own to wait for. */
async function start(server: StudentServer, board = new FakeServer(STUDENT), parts: WorkParts = {}) {
  const later: (() => void)[] = [];
  const work = await openWork(STUDENT, WORK, {
    api: server.api,
    senders: server.senders,
    transport: board.transport(STUDENT),
    sync: { auto: false },
    schedule: (run) => {
      later.push(run);
      return () => void later.splice(later.indexOf(run), 1);
    },
    lookEvery: 1e9,
    ...parts,
  });
  open.push(work);
  // What waits to settle, run now.
  return { work, board, settleNow: () => [...later].forEach((run) => run()), waiting: () => later.length };
}

const text = (value: string): Answer => ({ text: value }) as Answer;

describe("opening a work", () => {
  it("shows the view, the answers, the order, the supports, and starts a not-started one", async () => {
    const server = new StudentServer();
    server.status = "not_started";
    server.entries.set("e1", { id: "e1", questionId: Q1, answer: text("5"), check: false, deviceAt: 1, n: 1 });
    const { work } = await start(server);
    expect(server.opened).toBe(1);
    const state = work.state();
    expect(state.view.status).toBe("started");
    expect(work.set.getState().answers[Q1]).toEqual(text("5"));
    expect(state.order).toEqual([Q1, Q2]);
    expect(state.at).toBe(Q1);
    expect(state.supports).toEqual({ extraTime: 1.5, hints: true, calculator: false });
    expect(state.shows.handIn).toBe(true);
    expect(state.offline).toBe(false);
  });

  it("goes through the questions one at a time and stops at the ends", async () => {
    const { work } = await start(new StudentServer());
    work.setOne(true);
    expect(work.state().one).toBe(true);
    work.go(1);
    expect(work.state().at).toBe(Q2);
    work.go(1);
    expect(work.state()).toMatchObject({ at: Q2, place: { n: 2, of: 2 } });
    work.goTo(Q1);
    expect(work.state().at).toBe(Q1);
    work.goTo("nothing");
    expect(work.state().at).toBe(Q1);
  });

  it("locks what the teacher put on the board, every time", async () => {
    const workspace = createWorkspace(() => false);
    const [mine] = workspace.actions.addObjects([createShape({ kind: "rectangle", position: { x: 0, y: 0 } })]);
    await start(new StudentServer(), new FakeServer(STUDENT), { workspace });
    expect(workspace.actions.remove([mine!.id])).toBe(false);
    expect(workspace.store.getState().doc.objects[mine!.id]).toBeDefined();
  });
});

describe("answers", () => {
  it("settle into one entry after a pause, which is sent", async () => {
    const server = new StudentServer();
    const { work, settleNow, waiting } = await start(server);
    work.set.getState().answer(Q1, text("4"));
    work.set.getState().answer(Q1, text("5"));
    // One wait for the question, started again by the second change.
    expect(waiting()).toBe(1);
    expect(server.entries.size).toBe(0);
    settleNow();
    await vi.waitFor(() => expect(server.entries.size).toBe(1));
    expect([...server.entries.values()][0]).toMatchObject({ questionId: Q1, answer: text("5"), check: false });
    // The same answer again is no new entry.
    work.set.getState().answer(Q1, text("5"));
    settleNow();
    expect(server.entries.size).toBe(1);
  });

  it("are kept at once when the student leaves", async () => {
    const server = new StudentServer();
    const { work } = await start(server);
    work.set.getState().answer(Q1, text("7"));
    await work.close();
    expect([...server.entries.values()].map((e) => e.answer)).toEqual([text("7")]);
  });

  it("are checked at once, with the result taken in and sent as a check", async () => {
    const server = new StudentServer();
    const { work, waiting } = await start(server);
    work.set.getState().answer(Q1, text("5"));
    work.set.getState().checkNow(Q1);
    expect(work.set.getState().results[Q1]?.verdict).toBe("right");
    expect(waiting()).toBe(0);
    await vi.waitFor(() => expect(server.entries.size).toBe(1));
    expect([...server.entries.values()][0]).toMatchObject({ answer: text("5"), check: true });
    expect(work.set.getState().used[Q1]).toBe(1);
  });

  it("don't lose what the student is typing when a new view arrives, and bring results in", async () => {
    const server = new StudentServer();
    const { work } = await start(server);
    server.entries.set("e9", { id: "e9", questionId: Q2, answer: { chosen: ["p1"] }, check: true, deviceAt: 1, n: 1 });
    work.set.getState().answer(Q1, text("typing"));
    await work.refresh();
    expect(work.set.getState().answers[Q1]).toEqual(text("typing"));
    expect(work.set.getState().results[Q2]?.verdict).toBe("right");
    expect(work.set.getState().used[Q2]).toBe(1);
  });

  it("keep a check's result when a look that began before it arrives after it", async () => {
    const server = new StudentServer();
    const { work } = await start(server);
    work.set.getState().answer(Q1, text("4"));
    work.set.getState().checkNow(Q1);
    await vi.waitFor(() => expect(work.state().sending.pending.entries).toBe(0));
    // The look's answer is made now, and delivered only after the next check's reply.
    const old = server.view();
    let deliver = () => {};
    const look = server.api.work;
    server.api.work = () => new Promise((resolve) => (deliver = () => resolve(old)));
    const looking = work.refresh();
    work.set.getState().answer(Q1, text("5"));
    work.set.getState().checkNow(Q1);
    await vi.waitFor(() => expect(work.state().sending.pending.entries).toBe(0));
    deliver();
    await looking;
    server.api.work = look;
    expect(work.set.getState().results[Q1]?.verdict).toBe("right");
  });

  it("show no keys or results while the key is held", async () => {
    const server = new StudentServer();
    server.keyReleased = false;
    server.settings = { ...DEFAULT_SETTINGS, check: "later" };
    const { work } = await start(server);
    work.set.getState().answer(Q1, text("5"));
    work.set.getState().checkNow(Q1);
    await work.refresh();
    const state = work.set.getState();
    expect(state.keys).toEqual({});
    expect(state.results).toEqual({});
    expect(state.check).toBe(false);
  });
});

describe("no internet", () => {
  it("opens from the copy on the device, says it is offline, and catches up when it can", async () => {
    const server = new StudentServer();
    const first = await start(server);
    await first.work.close();
    server.online = false;
    const { work } = await start(server);
    expect(work.state().offline).toBe(true);
    expect(work.set.getState().questions[Q1]).toBeDefined();
    expect(work.state().supports?.extraTime).toBe(1.5);
    server.entries.set("e1", { id: "e1", questionId: Q1, answer: text("5"), check: false, deviceAt: 1, n: 1 });
    server.online = true;
    await work.refresh();
    expect(work.state().offline).toBe(false);
  });

  it("keeps the copy where a cleared device loses it, not with what waits to be sent", async () => {
    await start(new StudentServer());
    const names = Object.keys(localStorage);
    expect(names.some((n) => n.includes(`work:${WORK}`) && !n.includes(":unsent:"))).toBe(true);
  });

  it("opens work the server hides until it is opened, and fails when it isn't theirs", async () => {
    const server = new StudentServer();
    const { work } = await start(server);
    expect(server.opened).toBeGreaterThan(0);
    expect(work.state().view.questions.length).toBeGreaterThan(0);
    const other = {
      ...server.api,
      work: async () => Promise.reject(new ApiFailure("not_found")),
      openWork: async () => Promise.reject(new ApiFailure("not_found")),
    };
    await expect(openWork(STUDENT, WORK, { api: other, senders: server.senders })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("fails when there is neither the server nor a copy", async () => {
    const server = new StudentServer();
    server.online = false;
    await expect(openWork(STUDENT, WORK, { api: server.api, senders: server.senders })).rejects.toMatchObject({
      code: "offline",
    });
  });

  it("starts a test's own clock from its minutes and extra time when the server can't be asked", async () => {
    const server = new StudentServer();
    server.status = "not_started";
    server.hiddenUntilOpened = false;
    server.settings = { ...DEFAULT_SETTINGS, test: { shuffle: false, numbers: false, minutes: 10 } };
    // The copy of the view is there, but the server can't be asked to start the clock.
    const api = { ...server.api, openWork: async () => Promise.reject(new ApiFailure("offline")) };
    const { work } = await start(server, new FakeServer(STUDENT), { api });
    expect(work.state().offline).toBe(true);
    expect(work.timer.left()).toBeGreaterThan(10 * 60_000 * 1.5 - 5_000);
    expect(work.timer.left()).toBeLessThanOrEqual(10 * 60_000 * 1.5);
  });
});

describe("a test's clock", () => {
  it("running out hands in by itself, freezes the work and looks at the server", async () => {
    const server = new StudentServer();
    server.settings = { ...DEFAULT_SETTINGS, test: { shuffle: false, numbers: false, minutes: 1 } };
    server.timeLeft = 40;
    server.keyReleased = false;
    const { work } = await start(server);
    work.set.getState().answer(Q1, text("9"));
    await vi.waitFor(() => expect(server.handIns).toHaveLength(1));
    await vi.waitFor(() => expect(work.state().shows.locked).toBe(true));
    expect(work.set.getState().mode).toBe("look");
    expect(work.board.workspace.store.getState().readOnly).toBe(true);
    // What was typed just before the end went in with the hand-in.
    expect([...server.entries.values()].map((e) => e.answer)).toEqual([text("9")]);
    // And it can't be changed any more.
    work.set.getState().answer(Q1, text("10"));
    expect(work.set.getState().answers[Q1]).toEqual(text("9"));
  });
});

describe("a pause of the class", () => {
  it("freezes the board and the questions, keeps what was typed, and lifts", async () => {
    const { work } = await start(new StudentServer());
    work.set.getState().answer(Q1, text("9"));
    work.setPaused(true);
    expect(work.board.workspace.store.getState().readOnly).toBe(true);
    expect(work.set.getState().mode).toBe("look");
    work.setPaused(false);
    expect(work.board.workspace.store.getState().readOnly).toBe(false);
    expect(work.set.getState().mode).toBe("answer");
    expect(work.set.getState().answers[Q1]).toEqual(text("9"));
  });
});

describe("a test while the class is paused", () => {
  it("stops the clock, asks the server again, and goes on with what it says", async () => {
    const server = new StudentServer();
    server.settings = { ...DEFAULT_SETTINGS, check: "later", test: { shuffle: false, numbers: false, minutes: 10 } };
    server.timeLeft = 600_000;
    let clock = 0;
    const { work } = await start(server, undefined, { now: () => clock });
    server.timeLeft = 500_000;
    work.setPaused(true);
    await vi.waitFor(() => expect(work.timer.left()).toBe(500_000));
    clock += 60_000;
    expect(work.timer.left()).toBe(500_000);
    server.timeLeft = 480_000;
    work.setPaused(false);
    await vi.waitFor(() => expect(work.timer.left()).toBe(480_000));
    clock += 1000;
    expect(work.timer.left()).toBe(479_000);
  });
});

describe("handing in", () => {
  it("keeps settled answers, hands in the round, and stops answering where it locks", async () => {
    const server = new StudentServer();
    server.settings = { ...DEFAULT_SETTINGS, changeAfterHandIn: false };
    const { work } = await start(server);
    work.set.getState().answer(Q1, text("5"));
    expect(await work.handIn()).toBe("sent");
    expect(server.handIns).toEqual([expect.objectContaining({ round: 1 })]);
    expect(server.entries.size).toBe(1);
    expect(work.set.getState().mode).toBe("look");
    expect(work.state().shows).toMatchObject({ status: "handed_in", locked: true });
    expect(work.board.workspace.store.getState().readOnly).toBe(true);
  });

  it("keeps answering where changes after handing in are allowed", async () => {
    const server = new StudentServer();
    const { work } = await start(server);
    await work.handIn();
    expect(work.set.getState().mode).toBe("answer");
    expect(work.board.workspace.store.getState().readOnly).toBe(false);
  });

  it("works again after the teacher sends it back: the queue sends what it held, and it can be handed in again", async () => {
    const server = new StudentServer();
    server.settings = { ...DEFAULT_SETTINGS, changeAfterHandIn: false };
    const board = new FakeServer(STUDENT);
    const { work } = await start(server, board);
    await work.handIn();
    expect(work.board.workspace.store.getState().readOnly).toBe(true);

    // The server won't take board changes now (here: from before the lock reached this tab).
    board.locked = true;
    work.board.workspace.actions.setReadOnly(false);
    work.board.workspace.actions.addObjects([createShape({ kind: "rectangle", position: { x: 5, y: 5 } })]);
    await work.board.sync.kept();
    await work.board.sync.send();
    expect(work.board.sync.status().server).toBe("locked");
    expect(board.kept.size).toBe(0);

    // Sent back: a new round, not locked.
    board.locked = false;
    server.round = 2;
    server.status = "started";
    server.locked = false;
    server.entries.clear();
    await work.refresh();
    expect(work.state().shows.handInAgain).toBe(false);
    expect(work.state().view.round).toBe(2);
    expect(work.set.getState().mode).toBe("answer");
    expect(work.board.workspace.store.getState().readOnly).toBe(false);
    await vi.waitFor(() => expect(board.kept.size).toBe(1));

    expect(await work.handIn()).toBe("sent");
    expect(server.handIns.map((h) => h.round)).toEqual([1, 2]);
  });
});

describe("the board's unsent changes", () => {
  it("are kept under the student's names and survive clearing a shared device", async () => {
    await noteStudent(STUDENT, true, null);
    const board = new FakeServer(STUDENT);
    board.offline = true;
    const { work } = await start(new StudentServer(), board);
    work.board.workspace.actions.addObjects([createShape({ kind: "rectangle", position: { x: 1, y: 1 } })]);
    expect(await work.board.sync.kept()).toBe(true);
    await work.close();
    open.length = 0;
    await wipeStudent(studentRecord()!);
    expect((await waitingBoards(studentNames(STUDENT))).has(WORK)).toBe(true);
  });
});

describe("the teacher's marks", () => {
  /** A layer as a student reads it: the whole of it, rebuilt, at its latest number; nothing while it is held back. */
  function marksLayer() {
    const workspace = createWorkspace(() => false);
    const layer = {
      held: true,
      latest: 1,
      transport: {
        send: () => Promise.reject(new Error("a student never writes marks")),
        pull: async (after: number) => ({
          kind: "updates" as const,
          updates: {
            latest: layer.held ? 0 : layer.latest,
            more: false,
            updates:
              layer.held || after >= layer.latest
                ? []
                : [{ seq: layer.latest, data: Y.encodeStateAsUpdate(workspace.store.getState().ydoc) }],
          },
        }),
      },
    };
    return { layer, workspace };
  }

  it("are none until the server has some to give, then are shown and follow it", async () => {
    const { layer, workspace } = marksLayer();
    const [note] = workspace.actions.addObjects([createNote({ text: "Check line 2", position: { x: 0, y: 0 } })]);
    const { work, board } = await start(new StudentServer(), new FakeServer(STUDENT), {
      marksTransport: layer.transport,
    });
    await work.refresh();
    expect(work.state().marks).toBeNull();

    layer.held = false;
    await work.refresh();
    await vi.waitFor(() => expect(work.state().marks?.order).toEqual([note!.id]));
    // The student's own board doesn't have it, and nothing of it is sent.
    expect(work.board.workspace.store.getState().doc.objects[note!.id]).toBeUndefined();
    await work.board.sync.send();
    expect([...board.doc().getMap("objects").keys()]).not.toContain(note!.id);

    // Erased by the teacher: the rebuilt layer is empty, and so are the marks.
    workspace.actions.remove([note!.id]);
    layer.latest = 2;
    await work.refresh();
    await vi.waitFor(() => expect(work.state().marks).toBeNull());
  });
});

describe("the teacher's layers, shown or hidden", () => {
  /** A help layer as a student reads it, with what the teacher has written so far. */
  function helpLayer() {
    const teacher = createWorkspace(() => false);
    let latest = 0;
    return {
      write(words: string) {
        teacher.actions.addObjects([createNote({ text: words, position: { x: 0, y: latest * 100 } })]);
        latest++;
      },
      transport: {
        send: () => Promise.reject(new Error("a student never writes help")),
        pull: async (after: number) => ({
          kind: "updates" as const,
          updates: {
            latest,
            more: false,
            updates:
              after >= latest ? [] : [{ seq: latest, data: Y.encodeStateAsUpdate(teacher.store.getState().ydoc) }],
          },
        }),
      },
    };
  }
  const tab = () => {
    const kept = new Map<string, string>();
    return {
      kept,
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    };
  };

  it("are shown at first, are remembered for this work when hidden, and say when more arrives", async () => {
    const layer = helpLayer();
    layer.write("Start with the 3");
    const storage = tab();
    const parts = { helpTransport: layer.transport, tabStorage: storage };
    const { work } = await start(new StudentServer(), new FakeServer(STUDENT), parts);
    await vi.waitFor(() => expect(work.state().help?.order).toHaveLength(1));
    expect(work.state()).toMatchObject({ teacherHidden: false, teacherNew: false });

    work.setTeacherHidden(true);
    expect(work.state().teacherHidden).toBe(true);
    // Under the student's name, so signing out clears it.
    expect([...storage.kept.keys()]).toEqual([studentStorageName(STUDENT, `teacher-hidden:${WORK}`)]);
    await work.refresh();
    expect(work.state().teacherNew).toBe(false);

    layer.write("Then add 2");
    await work.refresh();
    await vi.waitFor(() => expect(work.state().teacherNew).toBe(true));
    // It is not put back in view by itself.
    expect(work.state().teacherHidden).toBe(true);
    work.setTeacherHidden(false);
    expect(work.state()).toMatchObject({ teacherHidden: false, teacherNew: false });
    expect(storage.kept.size).toBe(0);

    // Opened again in the same tab: as it was left, and what was already there isn't news.
    work.setTeacherHidden(true);
    const again = await start(new StudentServer(), new FakeServer(STUDENT), parts);
    await vi.waitFor(() => expect(again.work.state().help?.order).toHaveLength(2));
    expect(again.work.state()).toMatchObject({ teacherHidden: true, teacherNew: false });
  });
});
