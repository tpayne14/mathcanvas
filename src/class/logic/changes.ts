/**
 * Two people editing at once: a change carries the version it was made from. If someone changed it first, what is there
 * now is loaded and shown, and nothing is overwritten.
 */
import { failureOf, type Failure } from "./api";

export type Outcome<T> =
  | { kind: "saved"; value: T }
  /** Someone else changed it first. `now` is what is there (null if it is gone), to show and try again. */
  | { kind: "changed-elsewhere"; now: T | null }
  | { kind: "failed"; failure: Failure };

export async function save<T>(change: () => Promise<T>, reload: () => Promise<T | null>): Promise<Outcome<T>> {
  try {
    return { kind: "saved", value: await change() };
  } catch (caught) {
    const failure = failureOf(caught);
    if (failure !== "conflict") return { kind: "failed", failure };
    try {
      return { kind: "changed-elsewhere", now: await reload() };
    } catch (again) {
      return { kind: "failed", failure: failureOf(again) };
    }
  }
}
