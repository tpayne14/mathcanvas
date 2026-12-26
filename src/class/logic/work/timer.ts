/**
 * A test's time left. The server says it (`timeLeft`, extra time already in); between its answers the device's own
 * clock carries it on, offline too. It stops while the class is paused. Pure logic: the clock and the scheduler are passed in, so tests run it on fake ones.
 */

export interface TimeLeft {
  /** Milliseconds left (rounded down to what the screen shows by the caller as it likes). Null: no limit. */
  ms: number | null;
  /** Whole minutes and the seconds past them, of the time left, rounded up so "0:00" only shows once it is over. */
  minutes: number;
  seconds: number;
  /** Whole seconds left, rounded up. */
  total: number;
}

export interface TimerOptions {
  /** A clock that never goes back or jumps with the date, such as `performance.now` (ms). */
  now: () => number;
  /** Like `setTimeout` and `clearTimeout`. */
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface Timer {
  /**
   * The server's word about the time left, which wins over what the device counted, longer or shorter. `at` is
   * the moment on `now`'s clock the request was sent (the answer came later, so the time is no longer than that;
   * it defaults to now). Null: no limit. After the time ran out, more time from the server starts it again.
   */
  setFromServer(timeLeft: number | null, at?: number): void;
  /**
   * The class is paused, or no longer: what is left stays as it is until it lifts. The server's word still counts
   * meanwhile.
   */
  setPaused(on: boolean): void;
  /** Milliseconds left now; null: no limit, or not set yet. */
  left(): number | null;
  /** Whether a limit is set. */
  limited(): boolean;
  /** Called at the start and then each whole second while time runs; returns the way to stop. */
  subscribe(listener: (time: TimeLeft) => void): () => void;
  /** Called once when the time reaches 0 (and again only if the server gave more time and it ran out again). */
  onRunOut(listener: () => void): () => void;
  /** Stops all ticking (the work is handed in, or the page is closing). */
  stop(): void;
}

export const timeOf = (ms: number | null): TimeLeft => {
  const total = ms === null ? 0 : Math.ceil(Math.max(0, ms) / 1000);
  return { ms: ms === null ? null : Math.max(0, ms), minutes: Math.floor(total / 60), seconds: total % 60, total };
};

/**
 * Whether a screen reader should be told at this many seconds left: each whole minute, then at 30, 10 and 5 seconds
 * left. (The screen decides how often it speaks; this only keeps it from saying every second.)
 */
export const worthSaying = (total: number): boolean =>
  total > 0 && (total % 60 === 0 || total === 30 || total === 10 || total === 5);

export function createTimer(options: TimerOptions): Timer {
  const { now } = options;
  const setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  /** When it runs out, on `now`'s clock. Null: no limit. */
  let end: number | null = null;
  let over = false;
  /** What is left, held while the class is paused. */
  let held: number | null = null;
  let paused = false;
  /** When the last pause lifted, on `now`'s clock. */
  let resumedAt = -Infinity;
  let stopped = false;
  let handle: unknown;
  const listeners = new Set<(time: TimeLeft) => void>();
  const runOuts = new Set<() => void>();

  const left = () => (end === null ? null : Math.max(0, paused ? held! : end - now()));

  function tell() {
    const time = timeOf(left());
    listeners.forEach((listener) => listener(time));
  }

  function plan() {
    clearTimer(handle);
    handle = undefined;
    if (stopped || end === null || over) return;
    const ms = left()!;
    if (ms <= 0) {
      over = true;
      tell();
      runOuts.forEach((listener) => listener());
      return;
    }
    if (paused) return;
    // To the moment the whole seconds shown go down by one.
    const wait = ms - (Math.ceil(ms / 1000) - 1) * 1000;
    handle = setTimer(
      () => {
        handle = undefined;
        // At 0, `plan` tells (once) before it runs out.
        if (left()! > 0) tell();
        plan();
      },
      Math.max(1, wait),
    );
  }

  return {
    setFromServer(timeLeft, at) {
      if (stopped) return;
      if (timeLeft === null) {
        end = null;
        held = null;
        over = false;
        clearTimer(handle);
        handle = undefined;
        return;
      }
      // Asked before a pause lifted: none of the time until then was counted.
      end = Math.max(at ?? now(), resumedAt) + Math.max(0, timeLeft);
      held = paused ? Math.max(0, timeLeft) : null;
      if (left()! > 0) over = false;
      tell();
      plan();
    },
    setPaused(on) {
      if (stopped || on === paused) return;
      clearTimer(handle);
      handle = undefined;
      if (on) held = left();
      else {
        resumedAt = now();
        if (end !== null) end = resumedAt + held!;
        held = null;
      }
      paused = on;
      if (end === null) return;
      tell();
      plan();
    },
    left,
    limited: () => end !== null,
    subscribe(listener) {
      listeners.add(listener);
      if (end !== null) listener(timeOf(left()));
      return () => void listeners.delete(listener);
    },
    onRunOut(listener) {
      runOuts.add(listener);
      return () => void runOuts.delete(listener);
    },
    stop() {
      stopped = true;
      clearTimer(handle);
      handle = undefined;
      listeners.clear();
      runOuts.clear();
    },
  };
}
