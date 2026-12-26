/**
 * One student's goals and their data, for the screens (docs/phase3-plan.md, "Goals and reports"). Held in the page's
 * memory only: nothing about a student is kept on the device. After each change the goals are read again, since the
 * server works out the points from linked questions as it answers. Logic only.
 */
import { createStore } from "zustand/vanilla";
import type { GoalBody, GoalsBody, GoalWithData, LinksWrite, PointWrite } from "../../../../shared/goals";
import { ApiFailure, failureOf, type Failure } from "../api";
import { api } from "../endpoints";

/** The points asked for, in milliseconds since 1970, ends included; neither: all of them. */
export interface Range {
  from?: number;
  to?: number;
}

export interface GoalsState {
  status: "loading" | "ready" | "failed";
  goals: GoalWithData[];
  range: Range;
  /** A change is on its way. */
  busy: boolean;
  /** What the last read or change said, or null. */
  failure: Failure | null;
}

export interface GoalsApi {
  load(range: Range): Promise<GoalsBody>;
  make(body: GoalBody): Promise<unknown>;
  change(goalId: string, body: GoalBody, version: number): Promise<unknown>;
  end(goalId: string, version: number): Promise<unknown>;
  remove(goalId: string): Promise<unknown>;
  addPoint(goalId: string, point: PointWrite): Promise<unknown>;
  changePoint(goalId: string, pointId: string, point: PointWrite): Promise<unknown>;
  removePoint(goalId: string, pointId: string): Promise<unknown>;
  link(goalId: string, links: LinksWrite): Promise<unknown>;
  unlink(goalId: string, links: LinksWrite): Promise<unknown>;
  exported(): Promise<unknown>;
}

export const goalsApi = (userId: string, studentId: string): GoalsApi => ({
  load: ({ from, to }) => api.goals(userId, studentId, from, to),
  make: (body) => api.makeGoal(userId, studentId, body),
  change: (goalId, body, version) => api.changeGoal(userId, studentId, goalId, body, version),
  end: (goalId, version) => api.endGoal(userId, studentId, goalId, version),
  remove: (goalId) => api.deleteGoal(userId, studentId, goalId),
  addPoint: (goalId, point) => api.addPoint(userId, studentId, goalId, point),
  changePoint: (goalId, pointId, point) => api.changePoint(userId, studentId, goalId, pointId, point),
  removePoint: (goalId, pointId) => api.removePoint(userId, studentId, goalId, pointId),
  link: (goalId, links) => api.linkQuestions(userId, studentId, goalId, links),
  unlink: (goalId, links) => api.unlinkQuestions(userId, studentId, goalId, links),
  exported: () => api.goalsExported(userId, studentId),
});

export function createGoals(server: GoalsApi) {
  const store = createStore<GoalsState>(() => ({
    status: "loading",
    goals: [],
    range: {},
    busy: false,
    failure: null,
  }));
  /** Only the latest read is shown. */
  let reads = 0;
  let writes = 0;

  async function load(range: Range = store.getState().range): Promise<Failure | null> {
    const read = ++reads;
    store.setState({ range });
    try {
      const { goals } = await server.load(range);
      if (read === reads) store.setState({ status: "ready", goals, failure: null });
      return null;
    } catch (caught) {
      const failure = failureOf(caught);
      // What was already read stays on the screen.
      if (read === reads)
        store.setState(({ status }) => ({ status: status === "ready" ? "ready" : "failed", failure }));
      return failure;
    }
  }

  /** A change, then the goals as they are now. Answers what went wrong, or null. */
  async function write(run: () => Promise<unknown>): Promise<Failure | null> {
    writes++;
    store.setState({ busy: true, failure: null });
    let failure: Failure | null = null;
    try {
      await run();
    } catch (caught) {
      failure = failureOf(caught);
    }
    // Someone else changed it, or it is gone: show what there is.
    if (failure === null || failure === "conflict" || failure === "not_found") await load();
    store.setState({ busy: --writes > 0, ...(failure && { failure }) });
    return failure;
  }

  return {
    store,
    load,
    make: (body: GoalBody) => write(() => server.make(body)),
    change: (goalId: string, body: GoalBody, version: number) => write(() => server.change(goalId, body, version)),
    end: (goalId: string, version: number) => write(() => server.end(goalId, version)),
    remove: (goalId: string) => write(() => server.remove(goalId)),
    addPoint: (goalId: string, point: PointWrite) => write(() => server.addPoint(goalId, point)),
    changePoint: (goalId: string, pointId: string, point: PointWrite) =>
      write(() => server.changePoint(goalId, pointId, point)),
    removePoint: (goalId: string, pointId: string) => write(() => server.removePoint(goalId, pointId)),
    link: (goalId: string, links: LinksWrite) => write(() => server.link(goalId, links)),
    unlink: (goalId: string, links: LinksWrite) => write(() => server.unlink(goalId, links)),
    /** Call before a report or file is given out: it is written to the access log. Null when it was. */
    async exported(): Promise<Failure | null> {
      try {
        await server.exported();
        return null;
      } catch (caught) {
        if (!(caught instanceof ApiFailure)) throw caught;
        return caught.code;
      }
    },
  };
}
