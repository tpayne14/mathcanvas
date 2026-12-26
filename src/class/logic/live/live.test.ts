// The device's side of the class's room, with a stand-in socket and a stand-in clock.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseServerMessage, parseShow, parseTools, type StaffState, type StudentState } from "../../../../shared/live";
import { api } from "../endpoints";
import { liveConnection, PING_EVERY, socketUrl, type SocketLike } from "./connection";
import { openLive } from "./live";

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  sent: string[] = [];
  closed = false;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
    this.sent.push(data as string);
  }
  close() {
    this.closed = true;
  }
  opens() {
    this.onopen?.call(this as never, new Event("open"));
  }
  says(message: unknown) {
    this.onmessage?.call(this as never, new MessageEvent("message", { data: JSON.stringify(message) }));
  }
  drops() {
    this.onclose?.call(this as never, new CloseEvent("close"));
  }
}

const connect = (url: string) => new FakeSocket(url);
const last = () => FakeSocket.all.at(-1)!;

let visible: DocumentVisibilityState;
let online: boolean;
const look = (state: DocumentVisibilityState) => {
  visible = state;
  document.dispatchEvent(new Event("visibilitychange"));
};
const net = (on: boolean) => {
  online = on;
  window.dispatchEvent(new Event(on ? "online" : "offline"));
};

const stops: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  visible = "visible";
  online = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visible);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
});

const STUDENT: StudentState = {
  type: "state",
  role: "student",
  paused: false,
  words: "",
  tools: { calculator: true, hints: true },
  question: null,
  shown: null,
  shownKind: null,
  stuck: false,
};
const STAFF: StaffState = {
  type: "state",
  role: "staff",
  paused: false,
  words: "",
  tools: { calculator: true, hints: true },
  question: null,
  shown: null,
  students: [],
};
const QUESTION = { asked: 5, question: { id: "question-1", type: "number" as const, prompt: "?", points: null } };

const plain = () => {
  const connected: boolean[] = [];
  const messages: unknown[] = [];
  const stop = liveConnection({
    url: "wss://app.test/api/classes/c/live",
    connect,
    onConnected: (c) => connected.push(c),
    onMessage: (m) => messages.push(m),
  });
  stops.push(stop);
  return { stop, connected, messages };
};

describe("the socket", () => {
  it("is opened at the site's own address, as wss", () => {
    expect(socketUrl("classes/c/live?as=u", "https://app.test/class/x")).toBe("wss://app.test/api/classes/c/live?as=u");
    expect(socketUrl("x", "http://localhost:5173/")).toBe("ws://localhost:5173/api/x");
  });

  it("says whether the page shows, on opening and when that changes", () => {
    plain();
    last().opens();
    look("hidden");
    look("visible");
    expect(last().sent.map((s) => JSON.parse(s))).toEqual([
      { type: "visible", here: true },
      { type: "visible", here: false },
      { type: "visible", here: true },
    ]);
  });

  it("opens again after it closes, waiting twice as long each time, up to thirty seconds", () => {
    plain();
    for (const wait of [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]) {
      const before = FakeSocket.all.length;
      last().drops();
      vi.advanceTimersByTime(wait - 1);
      expect(FakeSocket.all).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(before + 1);
    }
    // Once the room answers, it starts over. Opening alone doesn't.
    last().opens();
    last().says(STUDENT);
    last().drops();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(9);
    last().opens();
    last().drops();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(9);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(10);
  });

  it("rests while offline and opens at once when back, or when the page is looked at", () => {
    const { connected } = plain();
    last().opens();
    last().says(STUDENT);
    net(false);
    expect(last().closed).toBe(true);
    expect(connected).toEqual([true, false]);
    vi.advanceTimersByTime(120_000);
    expect(FakeSocket.all).toHaveLength(1);
    net(true);
    expect(FakeSocket.all).toHaveLength(2);
    for (let i = 0; i < 5; i++) {
      last().drops();
      vi.advanceTimersByTime(30_000);
    }
    last().drops();
    look("hidden");
    look("visible");
    expect(FakeSocket.all).toHaveLength(8);
  });

  it("drops a socket that has gone quiet, and one that says something that isn't ours", () => {
    plain();
    last().opens();
    last().says(STUDENT);
    vi.advanceTimersByTime(PING_EVERY);
    expect(last().sent.at(-1)).toBe('{"type":"ping"}');
    last().says({ type: "pong" });
    vi.advanceTimersByTime(PING_EVERY);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(PING_EVERY + 1000);
    expect(FakeSocket.all).toHaveLength(2);
    last().says({ type: "state", role: "student", extra: true });
    expect(FakeSocket.all[1]!.closed).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it("stays closed once stopped", () => {
    const { stop } = plain();
    stop();
    expect(last().closed).toBe(true);
    look("visible");
    net(true);
    vi.advanceTimersByTime(120_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});

describe("the class's room on this device", () => {
  const open = () => {
    const calls = {
      liveStuck: vi.fn(async () => ({ status: "ok" as const })),
      liveAnswer: vi.fn(async () => ({ status: "ok" as const })),
    } as unknown as Pick<typeof api, "liveStuck" | "liveAnswer">;
    const live = openLive({ classId: "class-000000001", as: "person-00000001", calls, connect });
    stops.push(live.stop);
    return { live, calls: calls as unknown as Record<"liveStuck" | "liveAnswer", ReturnType<typeof vi.fn>> };
  };
  const reconnect = () => {
    last().drops();
    vi.advanceTimersByTime(30_000);
    last().opens();
  };

  it("holds the state, students as they change and pokes", () => {
    const { live } = open();
    expect(last().url).toContain("/api/classes/class-000000001/live?as=person-00000001");
    last().opens();
    last().says(STAFF);
    const them = { id: "student-0000001", here: true, stuck: false, answer: null };
    last().says({ type: "student", id: them.id, student: them });
    last().says({ type: "student", id: them.id, student: { ...them, stuck: true } });
    last().says({ type: "poke", workId: "work-000000001", seq: 3 });
    last().says({ type: "answers", workId: "work-000000001" });
    last().says({ type: "answers", workId: "work-000000001" });
    expect(live.store.getState()).toMatchObject({
      connected: true,
      joined: 1,
      room: { students: [{ ...them, stuck: true }] },
      pokes: { "work-000000001": 3 },
      answered: { "work-000000001": 2 },
    });
    last().says({ type: "student", id: them.id, student: null });
    expect((live.store.getState().room as StaffState).students).toEqual([]);
    reconnect();
    expect(live.store.getState()).toMatchObject({ connected: false, room: { role: "staff" } });
    last().says(STAFF);
    expect(live.store.getState().joined).toBe(2);
  });

  it("keeps the latest change to what is shown, until something else is shown", () => {
    const { live } = open();
    last().opens();
    last().says({ ...STUDENT, shown: 7 });
    last().says({ type: "shown", seq: 3 });
    last().says({ ...STUDENT, shown: 7, paused: true });
    expect(live.store.getState().shownSeq).toBe(3);
    last().says({ ...STUDENT, shown: 8 });
    expect(live.store.getState().shownSeq).toBeNull();
  });

  it("says stuck and the answer again after a reconnect, the answer only to the same question", async () => {
    const { live, calls } = open();
    last().opens();
    last().says({ ...STUDENT, question: QUESTION });
    await live.setStuck(true);
    await live.answer(5, { text: "4" });
    expect(live.store.getState().room).toMatchObject({ stuck: true });
    calls.liveStuck.mockClear();
    calls.liveAnswer.mockClear();
    reconnect();
    last().says({ ...STUDENT, question: QUESTION });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.liveStuck).toHaveBeenCalledWith("person-00000001", "class-000000001", true);
    expect(calls.liveAnswer).toHaveBeenCalledWith("person-00000001", "class-000000001", 5, { text: "4" });
    calls.liveAnswer.mockClear();
    reconnect();
    last().says({ ...STUDENT, question: { ...QUESTION, asked: 9 } });
    expect(calls.liveAnswer).not.toHaveBeenCalled();
  });

  it("doesn't say stuck again once the teacher has cleared it", async () => {
    const { live, calls } = open();
    last().opens();
    last().says(STUDENT);
    await live.setStuck(true);
    last().says({ ...STUDENT, stuck: false });
    calls.liveStuck.mockClear();
    reconnect();
    last().says(STUDENT);
    expect(calls.liveStuck).not.toHaveBeenCalled();
  });

  it("forgets everything when stopped, and stops when the server says signed out", async () => {
    const { live } = open();
    last().opens();
    last().says(STAFF);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response('{"error":{"code":"signed_out"}}', {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    await expect(api.liveStuck("x", "class-000000001", true)).rejects.toThrow();
    vi.unstubAllGlobals();
    expect(last().closed).toBe(true);
    expect(live.store.getState()).toMatchObject({ connected: false, room: null, pokes: {} });
  });
});

describe("what arrives", () => {
  it("is refused when it holds anything it doesn't name", () => {
    expect(() => parseTools({ calculator: true, hints: true, readAloud: false })).toThrow();
    expect(() => parseShow({ shown: { kind: "work", workId: "work-000000001", studentId: "s" } })).toThrow();
    expect(() => parseServerMessage(JSON.stringify({ ...STUDENT, students: [] }))).toThrow();
    expect(parseServerMessage(JSON.stringify(STUDENT))).toEqual(STUDENT);
    const shown = { kind: "work", workId: "work-000000001", since: 4 };
    expect(parseServerMessage(JSON.stringify({ ...STAFF, shown }))).toMatchObject({ shown });
  });
});
