/** The piece of work a screen is about, opened for as long as the screen is there. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { failureOf, type Failure } from "../../logic/api";
import type { TimeLeft } from "../../logic/work/timer";
import { openWork, type OpenWork, type WorkState } from "../../logic/work/open";

export function useWork(studentId: string, workId: string) {
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState<{ open: OpenWork | null; failure: Failure | null }>({
    open: null,
    failure: null,
  });
  useEffect(() => {
    let left = false;
    const opening = openWork(studentId, workId);
    opening.then(
      (open) => !left && setFound({ open, failure: null }),
      (caught) => !left && setFound({ open: null, failure: failureOf(caught) }),
    );
    return () => {
      left = true;
      setFound({ open: null, failure: null });
      void opening.then((open) => open.close()).catch(() => {});
    };
  }, [studentId, workId, tries]);
  return { ...found, retry: () => setTries((n) => n + 1) };
}

export function useWorkState(open: OpenWork): WorkState {
  return useSyncExternalStore(open.subscribe, open.state);
}

/** The time left on a test's clock, or null without a limit; and whether it has run out. */
export function useTimeLeft(open: OpenWork): { time: TimeLeft | null; ranOut: boolean } {
  const [time, setTime] = useState<TimeLeft | null>(null);
  const [ranOut, setRanOut] = useState(false);
  useEffect(() => {
    const stop = open.timer.subscribe(setTime);
    const out = open.timer.onRunOut(() => setRanOut(true));
    return () => {
      stop();
      out();
    };
  }, [open]);
  return { time: open.timer.limited() ? time : null, ranOut };
}
