/** Loading what a screen shows, and doing what its buttons ask. */
import { useCallback, useEffect, useRef, useState } from "react";
import { failureOf, type Failure } from "../logic/api";

export interface Loaded<T> {
  data: T | null;
  failure: Failure | null;
  /** Loads again, keeping what is shown until the new answer is there. Resolves to it, or null. */
  reload(): Promise<T | null>;
}

/** `load` is asked again when `key` changes. Screens are remounted when the address changes. */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; failure: Failure | null }>({ data: null, failure: null });
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  const reload = useCallback(async () => {
    try {
      const data = await latest.current();
      setState({ data, failure: null });
      return data;
    } catch (caught) {
      setState((now) => ({ data: now.data, failure: failureOf(caught) }));
      return null;
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [key, reload]);
  return { ...state, reload };
}

/** While `unsaved`, the browser asks before the page is closed, reloaded or left for another site. */
export function useLeaveWarning(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);
}

/** One thing at a time: while it runs the button says so, and a failure is kept to show. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const running = useRef(false);
  const run = useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setFailure(failureOf(caught));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, failure, run, clear: () => setFailure(null) };
}
