import { describe, expect, it, vi } from "vitest";
import { createStore } from "zustand/vanilla";
import type { StudentState } from "../../../../shared/live";
import type { LiveStore } from "./live";
import { createStudentRooms, pausedIn, showingIn, stuckOf, viewingShown, type Memory } from "./rooms";
import { allowedTools } from "./tools";

const state = (over: Partial<StudentState> = {}): StudentState => ({
  type: "state",
  role: "student",
  paused: false,
  words: "",
  tools: { calculator: true, hints: true },
  question: null,
  shown: null,
  shownKind: null,
  stuck: false,
  ...over,
});

const question = { asked: 7, question: { id: "q-quick-0001", type: "number" as const, prompt: "2+3?", points: null } };

function fake() {
  const lives = new Map<string, ReturnType<typeof one>>();
  const one = () => {
    const store = createStore<LiveStore>(() => ({
      connected: false,
      joined: 0,
      room: null,
      pokes: {},
      answered: {},
      helped: {},
      shownSeq: null,
    }));
    let joined = 0;
    return {
      store,
      stop: vi.fn(),
      setStuck: vi.fn(async (_: boolean) => {}),
      answer: vi.fn(async (..._: unknown[]) => {}),
      /** The room says this; `again`: on a new socket. */
      say(room: StudentState, again = false) {
        if (again || !joined) joined += 1;
        store.setState({ connected: true, joined, room });
      },
    };
  };
  const open = ({ classId }: { classId: string }) => {
    const live = one();
    lives.set(classId, live);
    return live;
  };
  return { lives, open };
}

const memory = (): Memory & { all: Map<string, string> } => {
  const all = new Map<string, string>();
  return {
    all,
    getItem: (k) => all.get(k) ?? null,
    setItem: (k, v) => void all.set(k, v),
    removeItem: (k) => void all.delete(k),
  };
};

describe("tools: a test's supports and the class's, off if either says off", () => {
  const all = { extraTime: 1, hints: true, calculator: true };
  const none = { extraTime: 1, hints: false, calculator: false };
  const room = (calculator: boolean, hints: boolean) => [{ calculator, hints }];

  it("practice has everything unless the class turned it off", () => {
    expect(allowedTools(false, none, [])).toEqual({ calculator: true, hints: true });
    expect(allowedTools(false, null, room(false, true))).toEqual({ calculator: false, hints: true });
    expect(allowedTools(false, all, room(true, false))).toEqual({ calculator: true, hints: false });
  });

  it("a test has what the supports give, less what the class turned off", () => {
    expect(allowedTools(true, null, room(true, true))).toEqual({ calculator: false, hints: false });
    expect(allowedTools(true, all, room(true, true))).toEqual({ calculator: true, hints: true });
    expect(allowedTools(true, all, room(false, false))).toEqual({ calculator: false, hints: false });
    expect(allowedTools(true, none, room(true, true))).toEqual({ calculator: false, hints: false });
  });

  it("any one of several classes can turn a tool off", () => {
    expect(allowedTools(false, all, [...room(true, true), ...room(false, true)]).calculator).toBe(false);
  });
});

describe("a student's rooms", () => {
  it("is in exactly the classes asked for, and leaves all on leaving", () => {
    const f = fake();
    const rooms = createStudentRooms(f.open, memory());
    rooms.join("s1", ["a", "b"]);
    const a = f.lives.get("a")!;
    rooms.join("s1", ["a"]);
    expect(f.lives.get("b")!.stop).toHaveBeenCalled();
    expect(a.stop).not.toHaveBeenCalled();
    expect(Object.keys(rooms.store.getState().classes)).toEqual(["a"]);
    rooms.leave();
    expect(a.stop).toHaveBeenCalled();
    expect(rooms.store.getState().classes).toEqual({});
  });

  it("tells a pause and its words", () => {
    const f = fake();
    const rooms = createStudentRooms(f.open, memory());
    rooms.join("s1", ["a"]);
    f.lives.get("a")!.say(state({ paused: true, words: "Eyes up." }));
    expect(pausedIn(rooms.store.getState())).toEqual({ words: "Eyes up." });
    f.lives.get("a")!.say(state());
    expect(pausedIn(rooms.store.getState())).toBeNull();
  });

  it("goes to what is shown, lets the student step back, and comes back for a new show", () => {
    const f = fake();
    const rooms = createStudentRooms(f.open, memory());
    rooms.join("s1", ["a"]);
    const a = f.lives.get("a")!;
    a.say(state({ shown: 1, shownKind: "work" }));
    expect(viewingShown(rooms.store.getState())).toMatchObject({ classId: "a", since: 1, kind: "work" });
    rooms.stepAway();
    expect(viewingShown(rooms.store.getState())).toBeNull();
    expect(showingIn(rooms.store.getState())).not.toBeNull();
    rooms.lookAgain();
    expect(viewingShown(rooms.store.getState())).not.toBeNull();
    rooms.stepAway();
    a.say(state({ shown: 2, shownKind: "board" }));
    expect(viewingShown(rooms.store.getState())).toMatchObject({ since: 2 });
    a.say(state());
    expect(rooms.store.getState().ended?.what).toBe("show");
  });

  it("keeps what was asked while the room doesn't say it, and takes the teacher's clearing", async () => {
    const f = fake();
    const m = memory();
    const rooms = createStudentRooms(f.open, m);
    rooms.join("s1", ["a"]);
    const a = f.lives.get("a")!;
    const now = () => rooms.store.getState().classes.a!;
    a.say(state());
    a.setStuck.mockRejectedValueOnce(new Error("offline"));
    rooms.setStuck("a", true);
    await Promise.resolve();
    expect(stuckOf(now())).toBe(true);
    a.say(state({ stuck: true }));
    expect(now().wanted).toBeNull();
    // A new socket starts with nothing: not the teacher's doing.
    a.say(state({ stuck: false }), true);
    expect(m.all.size).toBe(1);
    a.say(state({ stuck: true }));
    a.say(state({ stuck: false }));
    expect(stuckOf(now())).toBe(false);
    expect(m.all.size).toBe(0);
  });

  it("says stuck and the answer again from a new page of the same tab", async () => {
    const f = fake();
    const m = memory();
    const first = createStudentRooms(f.open, m);
    first.join("s1", ["a"]);
    f.lives.get("a")!.say(state({ question }));
    first.setStuck("a", true);
    first.answer("a", 7, { text: "5" });
    await Promise.resolve();
    expect(first.store.getState().classes.a!.answered).toMatchObject({ sending: "sent" });
    first.leave();

    const g = fake();
    const next = createStudentRooms(g.open, m);
    next.join("s1", ["a"]);
    g.lives.get("a")!.say(state({ question }));
    expect(g.lives.get("a")!.setStuck).toHaveBeenCalledWith(true);
    expect(g.lives.get("a")!.answer).toHaveBeenCalledWith(7, { text: "5" });
  });

  it("drops the answer when the question is closed, and tells so", () => {
    const f = fake();
    const rooms = createStudentRooms(f.open, memory());
    rooms.join("s1", ["a"]);
    const a = f.lives.get("a")!;
    a.say(state({ question }));
    rooms.answer("a", 7, { text: "4" });
    a.say(state());
    expect(rooms.store.getState().classes.a!.answered).toBeNull();
    expect(rooms.store.getState().ended?.what).toBe("question");
  });
});
