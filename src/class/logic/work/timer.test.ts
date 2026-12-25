import { afterEach, describe, expect, it, vi } from "vitest";
import { createTimer, timeOf, worthSaying } from "./timer";

afterEach(() => vi.useRealTimers());

function start() {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const timer = createTimer({ now: () => performance.now() });
  const seen: number[] = [];
  const over = vi.fn();
  timer.subscribe((t) => seen.push(t.total));
  timer.onRunOut(over);
  return { timer, seen, over };
}

describe("the clock", () => {
  it("says nothing without a limit", () => {
    const { timer, seen, over } = start();
    timer.setFromServer(null);
    vi.advanceTimersByTime(60_000);
    expect(timer.left()).toBeNull();
    expect(timer.limited()).toBe(false);
    expect(seen).toEqual([]);
    expect(over).not.toHaveBeenCalled();
  });

  it("counts down by the device's own clock, a tick each second, and runs out once", () => {
    const { timer, seen, over } = start();
    timer.setFromServer(3000);
    vi.advanceTimersByTime(10_000);
    expect(seen).toEqual([3, 2, 1, 0]);
    expect(timer.left()).toBe(0);
    expect(over).toHaveBeenCalledTimes(1);
  });

  it("ticks on the second even from a part second", () => {
    const { timer, seen } = start();
    timer.setFromServer(2500);
    vi.advanceTimersByTime(500);
    expect(seen).toEqual([3, 2]);
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([3, 2, 1]);
  });

  it("takes the server's word, shorter or longer", () => {
    const { timer } = start();
    timer.setFromServer(60_000);
    vi.advanceTimersByTime(10_000);
    expect(timer.left()).toBe(50_000);
    timer.setFromServer(20_000);
    expect(timer.left()).toBe(20_000);
    timer.setFromServer(120_000);
    expect(timer.left()).toBe(120_000);
  });

  it("counts from when the request was sent when told", () => {
    const { timer } = start();
    vi.advanceTimersByTime(5000);
    timer.setFromServer(60_000, 3000);
    expect(timer.left()).toBe(58_000);
  });

  it("a server view of 0 runs it out at once, and more time starts it again", () => {
    const { timer, over } = start();
    timer.setFromServer(0);
    expect(over).toHaveBeenCalledTimes(1);
    timer.setFromServer(2000);
    vi.advanceTimersByTime(3000);
    expect(over).toHaveBeenCalledTimes(2);
  });

  it("stop ends ticking", () => {
    const { timer, seen } = start();
    timer.setFromServer(5000);
    timer.stop();
    const n = seen.length;
    vi.advanceTimersByTime(10_000);
    expect(seen).toHaveLength(n);
  });

  it("gives minutes and seconds, rounded up", () => {
    expect(timeOf(61_000)).toMatchObject({ minutes: 1, seconds: 1, total: 61 });
    expect(timeOf(59_001)).toMatchObject({ minutes: 1, seconds: 0, total: 60 });
    expect(timeOf(0)).toMatchObject({ minutes: 0, seconds: 0, total: 0 });
  });

  it("says out loud only now and then", () => {
    const said = Array.from({ length: 181 }, (_, i) => 180 - i).filter(worthSaying);
    expect(said).toEqual([180, 120, 60, 30, 10, 5]);
  });
});
