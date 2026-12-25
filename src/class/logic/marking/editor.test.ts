import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffWork } from "../../../../shared/replies";
import type { NewMark } from "../../../../shared/work";
import { ApiFailure, type Failure } from "../api";
import { clearDrafts, type DraftStorage } from "./drafts";
import { createMarking, hasPoints, offers, readPoints, WHOLE, type MarkingApi } from "./editor";

function memory(): DraftStorage {
  const kept = new Map<string, string>();
  return {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
    key: (i) => [...kept.keys()][i] ?? null,
    get length() {
      return kept.size;
    },
  };
}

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

const make = (s = server(), storage = memory(), online: (listener: () => void) => () => void = () => () => {}) => ({
  marking: createMarking({ api: s.api, work: work(), userId: "u", storage, onOnline: online }),
  storage,
  ...s,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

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
  it("sends only what changed, and takes a mark away when it is emptied", async () => {
    const { marking, state, storage } = make();
    expect(marking.store.getState().dirty).toBe(false);
    marking.edit("q1", { done: false, comment: "Say why" });
    marking.edit(WHOLE, { points: "7" });
    expect(marking.store.getState().dirty).toBe(true);
    expect(await marking.save()).toBeNull();
    expect(state.sent[0]).toEqual([
      { questionId: "q1", done: false, points: null, comment: "Say why" },
      { questionId: null, done: null, points: 7, comment: null },
    ]);
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "saved" } });
    expect(storage.length).toBe(0);

    marking.edit(WHOLE, { points: "" });
    expect(marking.store.getState().save.kind).toBe("idle");
    await marking.save();
    expect(state.sent[1]).toEqual([{ questionId: null, done: null, points: null, comment: null }]);
  });

  it("sends nothing while points can't be read, and says where", async () => {
    const { marking, state } = make();
    marking.edit("q1", { points: "3" });
    expect(await marking.save()).toBe("bad_request");
    expect(state.sent).toEqual([]);
    expect(marking.store.getState()).toMatchObject({ problems: ["q1"], save: { kind: "invalid" } });
    marking.edit("q1", { points: "2" });
    expect(marking.store.getState().problems).toEqual([]);
  });

  it("with no internet keeps it and sends it by itself", async () => {
    let online = () => {};
    const s = server();
    const { marking, storage } = make(s, memory(), (listener) => ((online = listener), () => {}));
    s.state.fail = "offline";
    marking.edit("q1", { done: true });
    expect(await marking.save()).toBe("offline");
    expect(marking.store.getState()).toMatchObject({ dirty: true, save: { kind: "offline" } });
    expect(storage.length).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(s.state.sent).toEqual([]);
    s.state.fail = null;
    online();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state.sent).toHaveLength(1);
    expect(marking.store.getState()).toMatchObject({ dirty: false, save: { kind: "saved" } });
    expect(storage.length).toBe(0);
  });

  it("keeps what is typed for the next time the page is opened, until it is saved or they sign out", async () => {
    const s = server();
    const { marking, storage } = make(s);
    s.state.fail = "signed_out";
    marking.edit("q1", { comment: "Nearly" });
    await marking.save();
    expect(marking.store.getState().save.kind).toBe("signed_out");
    marking.stop();
    const again = make(s, storage).marking.store.getState();
    expect(again).toMatchObject({ restored: true, dirty: true });
    expect(again.drafts.q1!.comment).toBe("Nearly");
    // Someone else's sign-in sees none of it.
    const other = createMarking({ api: s.api, work: work(), userId: "v", storage, onOnline: () => () => {} });
    expect(other.store.getState().restored).toBe(false);
    clearDrafts("u", storage);
    expect(make(s, storage).marking.store.getState().restored).toBe(false);
  });

  it("says why it was refused", async () => {
    const s = server();
    const { marking } = make(s);
    s.state.fail = "not_found";
    marking.edit("q1", { done: true });
    expect(await marking.save()).toBe("not_found");
    expect(marking.store.getState().save).toEqual({ kind: "refused", failure: "not_found" });
  });

  it("keeps what was typed while the save was on its way", async () => {
    const s = server();
    let release = () => {};
    const save = s.api.save;
    s.api.save = async (marks) => {
      await new Promise<void>((resolve) => (release = resolve));
      return save(marks);
    };
    const { marking } = make(s);
    marking.edit("q1", { comment: "One" });
    const first = marking.save();
    await vi.advanceTimersByTimeAsync(0);
    marking.edit("q1", { comment: "One two" });
    release();
    await first;
    expect(marking.store.getState()).toMatchObject({ dirty: true, drafts: { q1: { comment: "One two" } } });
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
    await marking.acceptLate(true);
    expect(s.state.did).toEqual(["back", "late true"]);
    s.state.fail = "conflict";
    await expect(marking.sendBack()).rejects.toThrow("conflict");
    marking.stop();
  });
});
