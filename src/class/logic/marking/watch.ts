/**
 * Keeps what a teacher is looking at up to date: the grid (asked at once, then every 30 seconds while the page can be
 * seen), and one student's work (again when the page is come back to, and every 30 seconds).
 */
import { createStore } from "zustand/vanilla";
import type { StudentBody } from "../../../../shared/classes";
import type { GivenDetail, GivenSummary } from "../../../../shared/replies";
import { failureOf, type Failure } from "../api";
import { poll } from "../poll";
import { buildGrid, type Grid } from "./grid";

export const GRID_EVERY = 30_000;
/** Details of this many asked for at once. */
const AT_ONCE = 4;

export interface GridSource {
  students(): Promise<{ students: StudentBody[] }>;
  given(): Promise<{ given: GivenSummary[] }>;
  detail(givenId: string): Promise<GivenDetail>;
}

export interface GridState {
  /** The last good one stays while asking fails. */
  grid: Grid | null;
  failure: Failure | null;
}

export async function loadGrid(source: GridSource): Promise<Grid> {
  const [{ students }, { given }] = await Promise.all([source.students(), source.given()]);
  const details: GivenDetail[] = [];
  for (let i = 0; i < given.length; i += AT_ONCE)
    details.push(...(await Promise.all(given.slice(i, i + AT_ONCE).map((g) => source.detail(g.id)))));
  return buildGrid(students, details);
}

export function watchGrid(source: GridSource, every = GRID_EVERY) {
  const store = createStore<GridState>(() => ({ grid: null, failure: null }));
  let asked = 0;
  const ask = async () => {
    const mine = ++asked;
    try {
      const grid = await loadGrid(source);
      // An older answer never replaces a newer one.
      if (mine === asked) store.setState({ grid, failure: null });
    } catch (caught) {
      if (mine === asked) store.setState({ failure: failureOf(caught) });
      throw caught;
    }
  };
  return {
    store,
    /** Starts asking; returns what stops it. */
    start: () => poll(ask, { every, atOnce: true }),
    /** Asks now (something here has just changed it). */
    reload: () => ask().catch(() => {}),
  };
}

/**
 * Asks again when the page is focused, seen again or back online, and every `every` ms while it can be seen. Returns
 * what stops it. What `ask` throws is dropped: what was there stays, and the next time tries again.
 */
export function keepFresh(ask: () => Promise<unknown>, every = GRID_EVERY): () => void {
  const page = typeof window === "undefined" ? null : window;
  const again = () => {
    if (page?.document.visibilityState !== "hidden") void ask().catch(() => {});
  };
  page?.addEventListener("focus", again);
  page?.addEventListener("online", again);
  page?.document.addEventListener("visibilitychange", again);
  const timer = setInterval(again, every);
  return () => {
    clearInterval(timer);
    page?.removeEventListener("focus", again);
    page?.removeEventListener("online", again);
    page?.document.removeEventListener("visibilitychange", again);
  };
}
