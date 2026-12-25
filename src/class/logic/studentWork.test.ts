import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudentWorkItem } from "../../../shared/work";
import { studentStorageName } from "../../persistence/studentDevice";
import { loadWork, savedList, useStudentWork, watchStudentWork } from "./studentWork";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const item = (id: string, title: string): StudentWorkItem => ({
  id,
  title,
  due: null,
  test: null,
  status: "not_started",
  mark: null,
});

beforeEach(() => useStudentWork.setState({ status: "loading", items: [], offline: false, failure: null }));
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const answer = (reply: () => Response | Promise<Response>) => {
  const fetchMock = vi.fn(async () => reply());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("the student's work list", () => {
  it("keeps what the server sent on the device, under the student's own name", async () => {
    answer(() => json({ work: [item("w1", "Fractions")] }));
    await loadWork("stu-1");
    expect(useStudentWork.getState()).toMatchObject({ status: "ready", offline: false, failure: null });
    expect(useStudentWork.getState().items.map((i) => i.id)).toEqual(["w1"]);
    expect(localStorage.getItem(studentStorageName("stu-1", "work-list"))).not.toBeNull();
    expect(savedList("stu-2")).toBeNull();
  });

  it("shows the kept list when there is no internet, and says so", async () => {
    localStorage.setItem(studentStorageName("stu-1", "work-list"), JSON.stringify([item("w1", "Fractions")]));
    answer(() => {
      throw new TypeError("offline");
    });
    await loadWork("stu-1");
    const state = useStudentWork.getState();
    expect(state).toMatchObject({ status: "ready", offline: true, failure: "offline" });
    expect(state.items.map((i) => i.id)).toEqual(["w1"]);
  });

  it("fails when there is nothing kept and no answer", async () => {
    answer(() => {
      throw new TypeError("offline");
    });
    await loadWork("stu-1");
    expect(useStudentWork.getState()).toMatchObject({ status: "failed", offline: true, items: [] });
  });

  it("ignores a kept list that isn't a list", () => {
    localStorage.setItem(studentStorageName("stu-1", "work-list"), "{oops");
    expect(savedList("stu-1")).toBeNull();
    localStorage.setItem(studentStorageName("stu-1", "work-list"), '{"a":1}');
    expect(savedList("stu-1")).toBeNull();
  });

  it("shows the kept list at once, asks again every 30 seconds and when the internet is back, and stops", async () => {
    vi.useFakeTimers();
    localStorage.setItem(studentStorageName("stu-1", "work-list"), JSON.stringify([item("w1", "Fractions")]));
    const fetchMock = answer(() => json({ work: [item("w1", "Fractions"), item("w2", "Slope")] }));
    const stop = watchStudentWork("stu-1");
    expect(useStudentWork.getState()).toMatchObject({ status: "ready" });
    expect(useStudentWork.getState().items).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useStudentWork.getState().items).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    window.dispatchEvent(new Event("online"));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
