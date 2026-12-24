/**
 * Asking again every few seconds, only while the page can be seen, and less often while asking fails. Stopped by the
 * function it returns.
 */
export interface PollOptions {
  /** Milliseconds between asks while all is well. */
  every: number;
  /** The longest wait after failures. */
  atMost?: number;
  /** Ask straight away too, not only after the first wait. */
  atOnce?: boolean;
}

export function poll(ask: () => Promise<unknown>, { every, atMost = 60_000, atOnce = false }: PollOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = every;
  let stopped = false;
  let asking = false;

  const hidden = () => document.visibilityState === "hidden";
  const later = () => {
    clearTimeout(timer);
    if (!stopped && !hidden()) timer = setTimeout(() => void run(), wait);
  };
  const run = async () => {
    if (stopped || asking || hidden()) return;
    asking = true;
    try {
      await ask();
      wait = every;
    } catch {
      wait = Math.min(wait * 2, atMost);
    }
    asking = false;
    later();
  };
  // Back on the screen: ask at once rather than at the end of the old wait.
  const seen = () => {
    clearTimeout(timer);
    if (!hidden()) void run();
  };
  document.addEventListener("visibilitychange", seen);
  if (atOnce) void run();
  else later();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
  };
}
