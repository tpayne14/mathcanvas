import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { HistoryChange } from "../../../../shared/replies";
import { createShape } from "../../../doc/factories";
import { createWorkspace } from "../../../doc/workspace";
import { fromYDoc, toYDoc } from "../../../doc/ydoc";
import { emptyDocument } from "../../../doc/types";
import { toBase64 } from "../../../persistence/bytes";
import { answerSteps, createReplay, loadHistory, showOn, STEP_MS, toSteps } from "./replay";

const base64url = (data: Uint8Array) => toBase64(data).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

const entry = (seq: number, data: Uint8Array, over: Partial<HistoryChange> = {}): HistoryChange => ({
  seq,
  at: seq * 1000,
  until: seq * 1000,
  deviceAt: seq * 1000,
  deviceUntil: seq * 1000,
  by: "s1",
  late: false,
  update: base64url(data),
  ...over,
});

const box = (i: number) =>
  createShape({ kind: "rectangle", position: { x: i * 10, y: 0 }, size: { width: 5, height: 5 } });

/**
 * A board as a student's device makes it: the given copy, then `changes` edits (adds, moves and deletes, the same
 * each run), each kept as one entry. Returns the entries, and the board after each of them.
 */
function recorded(changes: number) {
  const device = createWorkspace(() => true);
  const { ydoc } = device.store.getState();
  const entries: HistoryChange[] = [];
  // What the board began with, as the server copies it.
  const given = Y.encodeStateAsUpdate(ydoc);
  entries.push(entry(1, given, { by: "start" }));
  const boards = [fromYDoc(ydoc)];
  let updates: Uint8Array[] = [];
  ydoc.on("update", (update: Uint8Array) => updates.push(update));
  for (let i = 0; i < changes; i++) {
    const { order } = device.store.getState().doc;
    if (i % 7 === 6) device.actions.remove([order[i % order.length]!]);
    else if (i % 3 === 2)
      device.actions.applyChanges([
        { kind: "update", id: order[i % order.length]!, patch: { position: { x: i, y: i } } as never },
      ]);
    else device.actions.addObjects([box(i)]);
    entries.push(entry(i + 2, Y.mergeUpdates(updates)));
    updates = [];
    boards.push(fromYDoc(ydoc));
  }
  return { entries, boards };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the history of a board", () => {
  it("is read a page at a time until there is no more", async () => {
    const all = [1, 2, 3, 4, 5].map((seq) => entry(seq, new Uint8Array([0, 0])));
    const asked: number[] = [];
    const got = await loadHistory((after) => {
      asked.push(after);
      const entries = all.filter((e) => e.seq > after).slice(0, 2);
      return Promise.resolve({ latest: 5, more: (entries.at(-1)?.seq ?? after) < 5, entries });
    });
    expect(got).toEqual(all);
    expect(asked).toEqual([0, 2, 4]);
  });

  it("keeps the start apart, and puts together an entry that came again after gaining a change", () => {
    const update = Y.encodeStateAsUpdate(toYDoc(emptyDocument()));
    const { start, steps } = toSteps([
      entry(1, update, { by: "start" }),
      entry(2, update, { at: 50, deviceAt: 50 }),
      entry(3, update, { by: "aide" }),
      entry(4, update, { at: 50, deviceAt: 50, until: 90 }),
    ]);
    expect(start).toHaveLength(1);
    expect(steps.map((s) => [s.by, s.at])).toEqual([
      ["aide", 3000],
      ["s1", 90],
    ]);
  });

  it("says a change was made offline when the two clocks are far apart", () => {
    const update = new Uint8Array([0, 0]);
    const { steps } = toSteps([
      entry(1, update, { until: 10_000_000, deviceUntil: 10_000_000 - 60_000 }),
      entry(2, update, { until: 10_000_000, deviceUntil: 1_000_000 }),
    ]);
    expect(steps.map((s) => s.offline)).toEqual([false, true]);
  });
});

describe("replaying", () => {
  it("gives the board as it was after any step, ending as the board is", () => {
    const { entries, boards } = recorded(130);
    const replay = createReplay(entries);
    expect(replay.store.getState().total).toBe(130);
    // Forward, back, far ahead and back past the kept copies, and beyond both ends.
    for (const n of [130, 0, 1, 49, 50, 51, 120, 3, 99, 100, 101, 130])
      expect(replay.at(n), `step ${n}`).toEqual(boards[n]);
    expect(replay.at(999)).toEqual(boards[130]);
    expect(replay.at(-1)).toEqual(boards[0]);
  });

  it("says what a step did", () => {
    const replay = createReplay(recorded(10).entries);
    expect([1, 3, 7].map((n) => replay.kind(n))).toEqual(["added", "changed", "removed"]);
  });

  it("opens a board with nothing done to it, with or without a start", () => {
    expect(createReplay([]).at(0)).toEqual(emptyDocument());
    const replay = createReplay([]);
    replay.play();
    expect(replay.store.getState().playing).toBe(false);
  });

  it("plays at a steady pace, faster at 2x and 4x, stops at the end and starts over from there", () => {
    const replay = createReplay(recorded(6).entries);
    const n = () => replay.store.getState().n;
    const seen: number[] = [];
    replay.store.subscribe((s) => seen.push(s.n));
    replay.play();
    vi.advanceTimersByTime(STEP_MS * 2);
    expect(n()).toBe(2);
    replay.setSpeed(2);
    vi.advanceTimersByTime(STEP_MS);
    expect(n()).toBe(4);
    replay.setSpeed(4);
    vi.advanceTimersByTime(STEP_MS);
    expect(n()).toBe(6);
    expect(replay.store.getState().playing).toBe(false);
    expect(seen).toContain(5);
    replay.play();
    expect(n()).toBe(0);
    replay.stop();
  });

  it("stops where it is when paused or when a step is chosen", () => {
    const replay = createReplay(recorded(6).entries);
    replay.play();
    vi.advanceTimersByTime(STEP_MS);
    replay.pause();
    vi.advanceTimersByTime(STEP_MS * 3);
    expect(replay.store.getState()).toMatchObject({ n: 1, playing: false });
    replay.play();
    replay.seek(40);
    vi.advanceTimersByTime(STEP_MS * 3);
    expect(replay.store.getState()).toMatchObject({ n: 6, playing: false });
  });

  it("puts a step on a board to look at, keeping what didn't change", () => {
    const replay = createReplay(recorded(3).entries);
    const workspace = createWorkspace(() => false);
    workspace.store.getState().setReadOnly(true);
    showOn(workspace, replay.at(1));
    const [first] = workspace.store.getState().doc.order;
    const kept = workspace.store.getState().doc.objects[first!];
    showOn(workspace, replay.at(2));
    expect(workspace.store.getState().doc.order).toHaveLength(2);
    expect(workspace.store.getState().doc.objects[first!]).toBe(kept);
    expect(workspace.store.getState().lastEvent).toBeNull();
  });
});

describe("answers in a replay", () => {
  const answered = (id: string, questionId: string, text: string, madeAt: number, by: string | null = null) => ({
    id,
    questionId,
    answer: { text },
    check: false,
    deviceAt: madeAt,
    n: 1,
    madeAt,
    receivedAt: madeAt,
    by,
  });
  const work = (entries: ReturnType<typeof answered>[]) => ({
    studentId: "s1",
    entries,
    results: { q1: { notCounted: { c: "after_hand_in" } } } as never,
  });

  it("are steps among the board's changes by when they were made, and each step has the answers of its time", () => {
    const { entries, boards } = recorded(2);
    // The board changes are kept at 2000 and 3000.
    const answers = answerSteps(
      work([answered("c", "q1", "7", 3500), answered("a", "q1", "5", 1500), answered("b", "q2", "x", 2500, "aide")]),
    );
    const replay = createReplay(entries, answers);
    expect(replay.store.getState().total).toBe(5);
    expect([1, 2, 3, 4, 5].map((n) => replay.kind(n))).toEqual(["answered", "added", "answered", "added", "answered"]);
    expect(replay.answersAt(0)).toEqual({});
    expect(replay.answersAt(2)).toEqual({ q1: { text: "5" } });
    expect(replay.answersAt(4)).toEqual({ q1: { text: "5" }, q2: { text: "x" } });
    expect(replay.answersAt(5)).toEqual({ q1: { text: "7" }, q2: { text: "x" } });
    expect(replay.steps[2]!.by).toBe("aide");
    expect(replay.steps[4]!.answer?.notCounted).toBe("after_hand_in");
    // An answer changes nothing on the board, going forwards or back.
    expect(replay.at(1)).toEqual(boards[0]);
    expect(replay.at(5)).toEqual(boards[2]);
    expect(replay.at(3)).toEqual(boards[1]);
  });

  it("are all there is when nothing was done on the board", () => {
    const replay = createReplay([], answerSteps(work([answered("a", "q1", "5", 1500)])));
    expect(replay.store.getState().total).toBe(1);
    expect(replay.at(1).order).toEqual([]);
    expect(replay.answersAt(1)).toEqual({ q1: { text: "5" } });
  });
});

describe("a replay with a teacher's help", () => {
  it("shows the help's changes as steps of their own, by time, over the work", () => {
    const work = recorded(2);
    const teacher = createWorkspace(() => false);
    const { ydoc } = teacher.store.getState();
    teacher.actions.addObjects([box(50)]);
    const added = teacher.store.getState().doc.order.at(-1)!;
    // Between the student's first change (at 2000) and their second (at 3000).
    const help = [entry(1, Y.encodeStateAsUpdate(ydoc), { by: "t1", at: 2500, until: 2500, deviceUntil: 2500 })];
    const replay = createReplay(work.entries, [], help);
    expect(replay.steps.map((s) => s.by)).toEqual(["s1", "t1", "s1"]);
    expect(replay.at(1).objects[added]).toBeUndefined();
    expect(replay.at(2).order).toEqual([...work.boards[1]!.order, added]);
    expect(replay.kind(2)).toBe("added");
    expect(replay.at(3).order).toEqual([...work.boards[2]!.order, added]);
    // And back.
    expect(replay.at(1).objects[added]).toBeUndefined();
  });
});
