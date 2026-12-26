import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffWork } from "../../../../shared/replies";
import type { NewMark } from "../../../../shared/work";
import { ApiFailure, type Failure } from "../api";
import { createMarking, hasPoints, offers, readPoints, WHOLE, type MarkingApi } from "./editor";

const work = (over: Partial<StaffWork> = {}) =>
  ({
    id: "w1",
    settings: { points: true, test: null },
    questions: [
      { id: "q1", type: "number", prompt: "1", points: 2 },
      { id: "q2", type: "open", prompt: "2", points: null },
    ],
    marks: {},
    ...over,
  }) as unknown as StaffWork;

/** A server that keeps marks as the real one does. */
function server(start = work()) {
  let marks = { ...start.marks };
  const state: { fail: Failure | null; sent: NewMark[][]; loads: number; did: string[] } = {
    fail: null,
    sent: [],
    loads: 0,
    did: [],
  };
  const fail = () => {
    if (state.fail) throw new ApiFailure(state.fail);
  };
  const api: MarkingApi = {
    async load() {
      fail();
      state.loads++;
      return { ...start, marks: { ...marks } };
    },
    async save(sent) {
      fail();
      state.sent.push(sent);
      for (const m of sent) {
        const id = m.questionId ?? "";
        if (m.done === null && m.points === null && m.comment === null) delete marks[id];
        else marks = { ...marks, [id]: { done: m.done, points: m.points, comment: m.comment, by: "u", at: 1 } };
      }
    },
    async sendBack() {
      fail();
      state.did.push("back");
    },
    async acceptLate(accept) {
      fail();
      state.did.push(`late ${accept}`);
    },
  };
  return { api, state };
}

const make = (s = server(), online: (listener: () => void) => () => void = () => () => {}) => ({
  marking: createMarking({ api: s.api, work: work(), userId: "u", onOnline: online }),
  ...s,
});

/** Lets the pause after typing go by, and what it starts finish. */
const settled = () => vi.advanceTimersByTimeAsync(1000);

/** Nothing about a student may be written to the device, whatever a test does. */
let written: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  written = vi.fn();
  for (const name of ["localStorage", "sessionStorage"])
    vi.stubGlobal(name, { getItem: () => null, setItem: written, removeItem: () => {}, key: () => null, length: 0 });
});
afterEach(() => {
  expect(written).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("points", () => {
  it("are a number from 0 to the most, or none", () => {
    expect(readPoints("", 2)).toBeNull();
    expect(readPoints(" 1.5 ", 2)).toBe(1.5);
    expect(readPoints("0", 2)).toBe(0);
    expect(readPoints("7", null)).toBe(7);
    for (const bad of ["3", "-1", "two", "1,5", "Infinity", "1e1"]) expect(readPoints(bad, 2), bad).toBeUndefined();
    expect(readPoints("200000", null)).toBeUndefined();
  });

  it("are offered only where the assignment and the question carry them", () => {
    expect(hasPoints(work(), "q1")).toBe(true);
    expect(hasPoints(work(), "q2")).toBe(false);
    expect(hasPoints(work(), WHOLE)).toBe(true);
    expect(hasPoints(work({ settings: { points: false } as StaffWork["settings"] }), "q1")).toBe(false);
  });
});

describe("what is offered about a work", () => {
  const teacher = { mark: true, change: true };
  const handed = work({ handedInAt: 5 });

  it("is sending back only for handed-in work that isn't a test, and only to who may", () => {
    expect(offers(handed, teacher)).toEqual({ mark: true, sendBack: true, late: null });
    expect(offers(work({ handedInAt: null }), teacher).sendBack).toBe(false);
    expect(offers(handed, { mark: true, change: false }).sendBack).toBe(false);
    expect(offers(handed, { mark: false, change: false }).mark).toBe(false);
  });

  it("is counting what came late only for a test that has some", () => {
    const test = { points: true, test: { minutes: 5 } } as unknown as StaffWork["settings"];
    const late = work({ settings: test, afterTime: true, acceptLate: false, handedInAt: 1 });
    expect(offers(late, teacher)).toMatchObject({ sendBack: false, late: "count" });
    expect(offers({ ...late, acceptLate: true }, teacher).late).toBe("stop");
    expect(offers({ ...late, afterTime: false }, teacher).late).toBeNull();
    expect(offers(late, { mark: true, change: false }).late).toBeNull();
  });
});

describe("marking one work", () => {
  it("is sent a moment after typing stops, and not before", async () => {
    const { marking, state } = make();
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "idle" } });
    marking.edit("q1", { done: true });
    expect(marking.store.getState()).toMatchObject({ dirty: true, save: { kind: "saving" } });
    await vi.advanceTimersByTimeAsync(999);
    expect(state.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.sent).toEqual([[{ questionId: "q1", done: true, points: null, comment: null }]]);
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "saved" } });
  });

  it("makes one save of several quick changes, of only what changed", async () => {
    const { marking, state } = make();
    for (const comment of ["S", "Say", "Say why"]) {
      marking.edit("q1", { comment });
      await vi.advanceTimersByTimeAsync(600);
    }
    marking.edit("q1", { done: false });
    marking.edit(WHOLE, { points: "7" });
    expect(state.sent).toEqual([]);
    await settled();
    expect(state.sent).toEqual([
      [
        { questionId: "q1", done: false, points: null, comment: "Say why" },
        { questionId: null, done: null, points: 7, comment: null },
      ],
    ]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.sent).toHaveLength(1);

    // Emptied: the mark is taken away.
    marking.edit(WHOLE, { points: "" });
    await settled();
    expect(state.sent[1]).toEqual([{ questionId: null, done: null, points: null, comment: null }]);
  });

  it("never rewrites what is being typed", async () => {
    const { marking, state } = make();
    marking.edit("q1", { points: "1.", comment: "Good " });
    marking.edit(WHOLE, { comment: "   " });
    await settled();
    expect(state.sent).toEqual([[{ questionId: "q1", done: null, points: 1, comment: "Good " }]]);
    expect(marking.store.getState()).toMatchObject({
      dirty: false,
      save: { kind: "saved" },
      drafts: { q1: { points: "1.", comment: "Good " }, [WHOLE]: { comment: "   " } },
    });
  });

  it("holds back only the marks whose points can't be read, and says where", async () => {
    const { marking, state } = make();
    marking.edit("q1", { points: "3", comment: "Close" });
    marking.edit("q2", { done: true });
    await settled();
    expect(state.sent).toEqual([[{ questionId: "q2", done: true, points: null, comment: null }]]);
    expect(marking.store.getState()).toMatchObject({ dirty: true, problems: ["q1"], save: { kind: "invalid" } });

    marking.edit(WHOLE, { points: "seven" });
    await settled();
    expect(state.sent).toHaveLength(1);
    expect(marking.store.getState()).toMatchObject({ problems: ["q1", WHOLE], save: { kind: "invalid" } });

    marking.edit("q1", { points: "2" });
    expect(marking.store.getState()).toMatchObject({ problems: [WHOLE], save: { kind: "invalid" } });
    await settled();
    expect(state.sent[1]).toEqual([{ questionId: "q1", done: null, points: 2, comment: "Close" }]);
    marking.edit(WHOLE, { points: "7" });
    expect(marking.store.getState()).toMatchObject({ problems: [], save: { kind: "saving" } });
    await settled();
    expect(state.sent[2]).toEqual([{ questionId: null, done: null, points: 7, comment: null }]);
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "saved" } });
  });

  it("with no internet holds it in memory and sends it when it is back", async () => {
    let online = () => {};
    const s = server();
    const { marking } = make(s, (listener) => ((online = listener), () => {}));
    s.state.fail = "offline";
    marking.edit("q1", { done: true });
    await settled();
    expect(marking.store.getState()).toMatchObject({ dirty: true, save: { kind: "offline" } });
    // Typing and trying again don't change what is said.
    const said: string[] = [];
    const unsubscribe = marking.store.subscribe((now) => said.push(now.save.kind));
    marking.edit("q1", { comment: "Yes" });
    await vi.advanceTimersByTimeAsync(10_000);
    unsubscribe();
    expect(new Set(said)).toEqual(new Set(["offline"]));
    expect(s.state.sent).toEqual([]);
    s.state.fail = null;
    online();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state.sent).toEqual([[{ questionId: "q1", done: true, points: null, comment: "Yes" }]]);
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "saved" } });
  });

  it("tries again every while with no word that the internet is back", async () => {
    const s = server();
    const { marking } = make(s);
    s.state.fail = "offline";
    marking.edit("q1", { done: true });
    await settled();
    s.state.fail = null;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(s.state.sent).toHaveLength(1);
  });

  it("says when they have been signed out, and sends it when asked again", async () => {
    const s = server();
    const { marking } = make(s);
    s.state.fail = "signed_out";
    marking.edit("q1", { comment: "Nearly" });
    await settled();
    expect(marking.store.getState()).toMatchObject({ dirty: true, save: { kind: "signed_out" } });
    s.state.fail = null;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.state.sent).toEqual([]);
    expect(await marking.save()).toBeNull();
    expect(s.state.sent).toHaveLength(1);
  });

  it("says why it was refused", async () => {
    const s = server();
    const { marking } = make(s);
    s.state.fail = "not_found";
    marking.edit("q1", { done: true });
    await settled();
    expect(marking.store.getState().save).toEqual({ kind: "refused", failure: "not_found" });
  });

  it("keeps what was typed while a save was on its way, and saves it after", async () => {
    const s = server();
    let release = () => {};
    const save = s.api.save;
    s.api.save = async (marks) => {
      await new Promise<void>((resolve) => (release = resolve));
      return save(marks);
    };
    const { marking } = make(s);
    marking.edit("q1", { comment: "One" });
    await settled();
    marking.edit("q1", { comment: "One two" });
    await settled();
    // One save at a time.
    expect(s.state.sent).toEqual([]);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state.sent).toHaveLength(1);
    expect(marking.store.getState()).toMatchObject({
      dirty: true,
      save: { kind: "saving" },
      drafts: { q1: { comment: "One two" } },
    });
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state.sent[1]).toEqual([{ questionId: "q1", done: null, points: null, comment: "One two" }]);
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "saved" } });
  });

  it("sends what is left once when the page is left, and tries no more", async () => {
    const s = server();
    const listening = vi.fn(() => () => {});
    const { marking } = make(s, listening);
    marking.edit("q1", { done: true });
    marking.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state.sent).toHaveLength(1);
    marking.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.state.sent).toHaveLength(1);

    s.state.fail = "offline";
    const save = vi.spyOn(s.api, "save");
    marking.edit("q1", { done: false });
    marking.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(listening).not.toHaveBeenCalled();
  });

  it("saves before sending back, and doesn't send back what couldn't be saved", async () => {
    const s = server();
    const { marking } = make(s);
    marking.edit("q1", { comment: "Fix this" });
    s.state.fail = "offline";
    await expect(marking.sendBack()).rejects.toThrow("offline");
    expect(s.state.did).toEqual([]);
    s.state.fail = null;
    await marking.sendBack();
    expect(s.state.sent).toHaveLength(1);
    expect(s.state.did).toEqual(["back"]);
    marking.edit("q1", { points: "9" });
    await expect(marking.sendBack()).rejects.toThrow("bad_request");
    expect(s.state.did).toEqual(["back"]);
    marking.edit("q1", { points: "" });
    await marking.acceptLate(true);
    expect(s.state.did).toEqual(["back", "late true"]);
    s.state.fail = "conflict";
    await expect(marking.sendBack()).rejects.toThrow("conflict");
    marking.stop();
  });
});

describe("looking again while marking", () => {
  const answered = { verdict: "right" } as never;

  it("takes in what is new, and keeps what is typed and not yet saved", async () => {
    const s = server();
    const { marking } = make(s);
    marking.edit("q1", { comment: "Say wh" });
    const fresh = work({
      status: "handed_in",
      results: { q1: answered },
      marks: { q2: { done: true, points: null, comment: null, by: "other", at: 2 } },
    });
    s.api.load = async () => fresh;
    await marking.refresh();
    const now = marking.store.getState();
    expect(now.work.status).toBe("handed_in");
    expect(now.drafts.q1!.comment).toBe("Say wh");
    expect(now.drafts.q2!.done).toBe(true);
    expect(now.dirty).toBe(true);
    await settled();
    expect(s.state.sent).toEqual([[{ questionId: "q1", done: null, points: null, comment: "Say wh" }]]);
  });

  it("is dropped when a save overtakes it, so an older answer doesn't undo a mark", async () => {
    const s = server();
    const { marking } = make(s);
    const load = s.api.load;
    let release!: (old: StaffWork) => void;
    s.api.load = () => new Promise<StaffWork>((resolve) => (release = resolve));
    const looking = marking.refresh();
    const old = release;
    s.api.load = load;
    marking.edit("q1", { done: true });
    await settled();
    old(work());
    await looking;
    expect(marking.store.getState().drafts.q1!.done).toBe(true);
    expect(marking.store.getState().dirty).toBe(false);
  });
});
