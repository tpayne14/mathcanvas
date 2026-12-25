import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../api";
import { answersKey, createAnswers, sendWaitingAnswers, WAIT_MAX, WAIT_MIN } from "./answers";
import { FakeWork, memoryStorage } from "./fakeWork";
import { studentStorageName, UNSENT } from "../../../persistence/studentDevice";

const Q1 = "question-one-1234";
const Q2 = "question-two-1234";

let clock = 1_000_000;
const now = () => (clock += 10);
let counter = 0;
const makeId = () => `entry-${String(++counter).padStart(6, "0")}`;

function setup(over: Partial<Parameters<typeof createAnswers>[0]> = {}) {
  const server = new FakeWork();
  const storage = memoryStorage();
  const outbox = createAnswers({
    studentId: "stu-1",
    workId: "work-1",
    send: server.senders,
    storage,
    now,
    makeId,
    auto: false,
    ...over,
  });
  return { server, storage, outbox };
}

describe("a student's answers, kept until the server has them", () => {
  it("writes an entry to the device before returning it, with an order that only goes up", () => {
    const { outbox, storage } = setup();
    const a = outbox.add(Q1, { text: "4" }, false);
    expect(JSON.parse(storage.getItem(answersKey("stu-1", "work-1"))!).entries).toEqual([a]);
    const b = outbox.add(Q1, { text: "5" }, true);
    expect(b.n).toBeGreaterThan(a.n);
    expect(b.deviceAt).toBeGreaterThanOrEqual(a.deviceAt);
    expect(b.check).toBe(true);
    expect(outbox.pending()).toEqual({ entries: 2, handIn: false, refused: 0 });
  });

  it("keeps entries under the name that stays when a shared device is cleared", () => {
    expect(answersKey("stu-1", "work-1")).toBe(studentStorageName("stu-1", `${UNSENT}:answers:work-1`));
  });

  it("removes an entry only after the server's reply, and sends in order", async () => {
    const { outbox, server } = setup();
    const a = outbox.add(Q1, { text: "4" }, false);
    const b = outbox.add(Q2, { text: "x" }, false);
    server.trouble = ["lost"];
    expect(await outbox.flush()).toBe("offline");
    expect(outbox.unconfirmed()).toEqual([a, b]);
    expect(await outbox.flush()).toBe("sent");
    expect(outbox.unconfirmed()).toEqual([]);
    expect(server.log.at(-1)!.ids).toEqual([a.id, b.id]);
    expect(outbox.lastView()?.answers[Q2]).toEqual({ text: "x" });
  });

  it("sends again after a reply was lost, and the server holds each entry once", async () => {
    const { outbox, server } = setup();
    outbox.add(Q1, { text: "4" }, false);
    server.trouble = ["reply-lost"];
    expect(await outbox.flush()).toBe("offline");
    expect(server.entries.size).toBe(1);
    expect(outbox.pending().entries).toBe(1);
    expect(await outbox.flush()).toBe("sent");
    expect(server.entries.size).toBe(1);
  });

  it("carries the rest in the hand-in, after sending the first requests' worth on their own", async () => {
    const { outbox, server } = setup();
    for (let i = 0; i < 620; i++) outbox.add(Q1, { text: String(i) }, false);
    outbox.handIn(1);
    expect(await outbox.flush()).toBe("sent");
    expect(server.log.map((r) => [r.kind, r.ids.length])).toEqual([
      ["answers", 500],
      ["hand-in", 120],
    ]);
    expect(server.entries.size).toBe(620);
    expect(server.handIns.size).toBe(1);
    expect(outbox.pending()).toEqual({ entries: 0, handIn: false, refused: 0 });
  });

  it("hands in again, bare, for the same hand-in id, and queues once per round", async () => {
    const { outbox, server } = setup();
    outbox.handIn(1);
    outbox.handIn(1);
    server.trouble = ["reply-lost"];
    await outbox.flush();
    await outbox.flush();
    expect(server.handIns.size).toBe(1);
    // Sent back by the teacher: the next round is a new hand-in.
    outbox.handIn(2);
    server.round = 2;
    await outbox.flush();
    expect(server.handIns.size).toBe(2);
  });

  it("stops at signed_out until told to try again, and loses nothing", async () => {
    const { outbox, server } = setup();
    const a = outbox.add(Q1, { text: "4" }, false);
    server.trouble = ["signed_out"];
    expect(await outbox.flush()).toBe("signed_out");
    expect(outbox.state().status).toBe("signed_out");
    expect(outbox.unconfirmed()).toEqual([a]);
    expect(await outbox.flush()).toBe("sent");
  });

  it("keeps everything when the work can't be reached", async () => {
    const { outbox, server } = setup();
    outbox.add(Q1, { text: "4" }, false);
    for (const code of ["not_found", "forbidden", "notice_needed", "locked"] as const) {
      server.trouble = [code];
      expect(await outbox.flush()).toBe("unreachable");
      expect(outbox.pending().entries).toBe(1);
    }
  });

  it("takes an answer after a lock as any other: the server keeps it and says so with a 200", async () => {
    const { outbox, server } = setup();
    outbox.handIn(1);
    await outbox.flush();
    expect(outbox.lastView()?.locked).toBe(true);
    outbox.add(Q1, { text: "late" }, false);
    expect(await outbox.flush()).toBe("sent");
    expect(server.entries.size).toBe(1);
    expect(outbox.pending().entries).toBe(0);
  });

  it("cuts a refused request down to the one entry, keeps it apart and sends the rest", async () => {
    const { outbox, server, storage } = setup();
    const ok = [outbox.add(Q1, { text: "1" }, false)];
    const bad = outbox.add("question-bad-12345", { text: "2" }, false);
    server.poisoned.add("question-bad-12345");
    ok.push(outbox.add(Q2, { text: "3" }, false));
    expect(await outbox.flush()).toBe("sent");
    expect([...server.entries.keys()].sort()).toEqual(ok.map((e) => e.id).sort());
    expect(outbox.refused()).toEqual([bad]);
    expect(outbox.pending()).toEqual({ entries: 0, handIn: false, refused: 1 });
    // Still on the device.
    expect(JSON.parse(storage.getItem(answersKey("stu-1", "work-1"))!).refused).toHaveLength(1);
  });

  it("does not loop on a limit: what doesn't fit is kept apart, what fits is sent", async () => {
    const { outbox, server } = setup();
    server.limit = 2;
    for (let i = 0; i < 4; i++) outbox.add(Q1, { text: String(i) }, false);
    expect(await outbox.flush()).toBe("sent");
    expect(server.entries.size).toBe(2);
    expect(outbox.refused()).toHaveLength(2);
    expect(server.requests).toBeLessThan(15);
  });

  it("hands in even when its entries are what the server refuses", async () => {
    const { outbox, server } = setup();
    server.poisoned.add("question-bad-12345");
    const bad = outbox.add("question-bad-12345", { text: "x" }, false);
    const ok = outbox.add(Q1, { text: "y" }, false);
    outbox.handIn(1);
    expect(await outbox.flush()).toBe("sent");
    expect(server.handIns.size).toBe(1);
    expect([...server.entries.keys()]).toEqual([ok.id]);
    expect(outbox.refused()).toEqual([bad]);
  });

  it("keeps a hand-in the server won't take, and doesn't send it again", async () => {
    const { outbox, server } = setup();
    for (let i = 0; i < 200; i++) server.handIns.set(`other-${i}-xxxxx`, { round: 1, entries: [] });
    outbox.handIn(1);
    expect(await outbox.flush()).toBe("sent");
    expect(outbox.pending()).toEqual({ entries: 0, handIn: false, refused: 1 });
    const before = server.requests;
    await outbox.flush();
    expect(server.requests).toBe(before);
  });

  it("moves entries for a question not in the work to the refused, as the server names them", async () => {
    const { outbox } = setup();
    const gone = outbox.add("question-gone-1234", { text: "x" }, false);
    outbox.add(Q1, { text: "y" }, false);
    await outbox.flush();
    expect(outbox.refused()).toEqual([gone]);
    expect(outbox.pending().entries).toBe(0);
  });

  it("survives a restart, and a clock set back doesn't reorder answers", async () => {
    const { outbox, storage, server } = setup();
    outbox.add(Q1, { text: "1" }, false);
    outbox.add(Q1, { text: "2" }, false);
    outbox.close();
    const again = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: server.senders,
      storage,
      now: () => 5,
      makeId,
      auto: false,
    });
    const third = again.add(Q1, { text: "3" }, false);
    expect(again.unconfirmed().map((e) => e.n)).toEqual([0, 1, 2]);
    expect(third.deviceAt).toBeGreaterThanOrEqual(again.unconfirmed()[1]!.deviceAt);
    await again.flush();
    expect(server.entries.size).toBe(3);
    // After everything is confirmed, a new page still counts on.
    const later = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: server.senders,
      storage,
      now,
      makeId,
      auto: false,
    });
    expect(later.add(Q1, { text: "4" }, false).n).toBe(3);
  });

  it("notes what another tab wrote, and sends it too", async () => {
    const { outbox, storage, server } = setup();
    const other = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: server.senders,
      storage,
      now,
      makeId,
      auto: false,
    });
    outbox.add(Q1, { text: "a" }, false);
    other.add(Q2, { text: "b" }, false);
    await outbox.flush();
    expect(server.entries.size).toBe(2);
  });

  it("holds entries in memory when the device won't take a write, and says so", async () => {
    const { outbox, storage, server } = setup();
    storage.failWrites = true;
    outbox.add(Q1, { text: "a" }, false);
    expect(outbox.state().onDevice).toBe(false);
    await outbox.flush();
    expect(server.entries.size).toBe(1);
  });

  it("starts afresh over damaged storage, keeping what it found", () => {
    const { storage } = setup();
    storage.setItem(answersKey("stu-1", "work-1"), "{not json");
    const outbox = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: new FakeWork().senders,
      storage,
      auto: false,
    });
    expect(outbox.pending().entries).toBe(0);
    expect([...storage.data.keys()].some((k) => k.includes(":unreadable:"))).toBe(true);
  });

  it("tells listeners the view, the state and what is pending", async () => {
    const { outbox } = setup();
    const seen: string[] = [];
    const stop = outbox.subscribe((s) => seen.push(`${s.status}:${s.pending.entries}:${s.view ? "view" : "none"}`));
    outbox.add(Q1, { text: "a" }, false);
    await outbox.flush();
    stop();
    expect(seen[0]).toBe("idle:1:none");
    expect(seen.at(-1)).toBe("idle:0:view");
  });
});

describe("sending by itself", () => {
  it("sends after an answer, tries again with growing waits, and begins again once it works", async () => {
    vi.useFakeTimers();
    try {
      const waits: number[] = [];
      const { outbox, server } = setup({
        auto: true,
        schedule: (run, ms) => {
          waits.push(ms);
          const timer = setTimeout(run, ms);
          return () => clearTimeout(timer);
        },
      });
      server.trouble = ["lost", "lost", "internal", "lost", "lost", "lost", "lost", "lost", "lost", "lost", "lost"];
      outbox.add(Q1, { text: "a" }, false);
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(200_000);
      expect(waits.slice(0, 5)).toEqual([WAIT_MIN, WAIT_MIN * 2, WAIT_MIN * 4, WAIT_MIN * 8, WAIT_MIN * 16]);
      expect(Math.max(...waits)).toBe(WAIT_MAX);
      await vi.advanceTimersByTimeAsync(400_000);
      expect(outbox.pending().entries).toBe(0);
      outbox.add(Q1, { text: "b" }, false);
      await vi.advanceTimersByTimeAsync(0);
      expect(outbox.pending().entries).toBe(0);
      expect(server.entries.size).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not try again by itself after signed_out, and stops for good when closed", async () => {
    vi.useFakeTimers();
    try {
      const { outbox, server } = setup({ auto: true });
      server.trouble = ["signed_out"];
      outbox.add(Q1, { text: "a" }, false);
      await vi.advanceTimersByTimeAsync(300_000);
      expect(server.requests).toBe(1);
      outbox.close();
      expect(await outbox.flush()).toBe("closed");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("another student on the same device", () => {
  it("sees and sends none of the first student's entries", async () => {
    const storage = memoryStorage();
    const server = new FakeWork();
    const first = createAnswers({ studentId: "stu-1", workId: "work-1", send: server.senders, storage, auto: false });
    first.add(Q1, { text: "mine" }, false);
    const second = createAnswers({ studentId: "stu-2", workId: "work-1", send: server.senders, storage, auto: false });
    expect(second.unconfirmed()).toEqual([]);
    await second.flush();
    expect(server.requests).toBe(0);
    // And when the second signs in, only their own waiting work is sent.
    const sent: string[] = [];
    await sendWaitingAnswers(
      "stu-2",
      {
        sendAnswers: async (as, _work, entries) => {
          sent.push(as, ...entries.map((e) => e.id));
          return Promise.reject(new ApiFailure("offline"));
        },
        handIn: () => Promise.reject(new ApiFailure("offline")),
      },
      { storage },
    );
    expect(sent).toEqual([]);
  });

  it("is kept through the clearing of a shared device, which removes only what isn't unsent", async () => {
    const { wipeStudent } = await import("../../../persistence/studentDevice");
    const outbox = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: new FakeWork().senders,
      auto: false,
    });
    outbox.add(Q1, { text: "kept" }, false);
    localStorage.setItem(studentStorageName("stu-1", "boards-copy"), "x");
    await wipeStudent({ id: "stu-1", shared: true, until: null, settingsBefore: null });
    expect(localStorage.getItem(studentStorageName("stu-1", "boards-copy"))).toBeNull();
    const after = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: new FakeWork().senders,
      auto: false,
    });
    expect(after.unconfirmed().map((e) => e.answer)).toEqual([{ text: "kept" }]);
    localStorage.clear();
  });
});

describe("sending what waits when a student signs in again", () => {
  it("sends every waiting work of that student, one after another", async () => {
    const storage = memoryStorage();
    const servers = { "work-1": new FakeWork(), "work-2": new FakeWork() };
    for (const workId of ["work-1", "work-2"] as const) {
      const o = createAnswers({ studentId: "stu-1", workId, send: servers[workId].senders, storage, auto: false });
      o.add(Q1, { text: workId }, false);
      if (workId === "work-2") o.handIn(1);
    }
    await sendWaitingAnswers(
      "stu-1",
      {
        sendAnswers: (_as, workId, entries, sentAt) =>
          servers[workId as keyof typeof servers].senders.answers(entries, sentAt),
        handIn: (_as, workId, body) => servers[workId as keyof typeof servers].senders.handIn(body),
      },
      { storage },
    );
    expect(servers["work-1"].entries.size).toBe(1);
    expect(servers["work-2"].entries.size).toBe(1);
    expect(servers["work-2"].handIns.size).toBe(1);
  });

  it("stops at the first signed_out", async () => {
    const storage = memoryStorage();
    for (const workId of ["work-1", "work-2"])
      createAnswers({ studentId: "stu-1", workId, send: new FakeWork().senders, storage, auto: false }).add(
        Q1,
        { text: "x" },
        false,
      );
    let calls = 0;
    await sendWaitingAnswers(
      "stu-1",
      {
        sendAnswers: () => {
          calls++;
          return Promise.reject(new ApiFailure("signed_out"));
        },
        handIn: () => Promise.reject(new ApiFailure("signed_out")),
      },
      { storage },
    );
    expect(calls).toBe(1);
  });
});
