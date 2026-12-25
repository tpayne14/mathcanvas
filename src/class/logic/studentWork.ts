/**
 * A student's list of work: asked for from the server, kept on the device so it shows with no internet, and asked for
 * again every 30 seconds while the page is seen and when the internet comes back. Logic only: the words are the screen's.
 */
import { create } from "zustand";
import type { StudentWorkItem } from "../../../shared/work";
import { studentStorageName } from "../../persistence/studentDevice";
import { failureOf, type Failure } from "./api";
import { api } from "./endpoints";
import { poll } from "./poll";
import { refresh } from "./student";

export interface StudentWork {
  /** `loading` until the first answer (or the saved list) is here; `failed` only when there is nothing to show. */
  status: "loading" | "ready" | "failed";
  items: StudentWorkItem[];
  /** The list shown is the one kept on this device, because the server couldn't be reached. */
  offline: boolean;
  /** Why the last ask failed, if it did. */
  failure: Failure | null;
}

const LOADING: StudentWork = { status: "loading", items: [], offline: false, failure: null };

export const useStudentWork = create<StudentWork>(() => LOADING);

const keyOf = (studentId: string) => studentStorageName(studentId, "work-list");

/** The list last kept for this student, or null (nothing kept, or what was kept isn't a list of work). */
export function savedList(studentId: string): StudentWorkItem[] | null {
  try {
    const text = localStorage.getItem(keyOf(studentId));
    if (text === null) return null;
    const found: unknown = JSON.parse(text);
    return Array.isArray(found) ? (found as StudentWorkItem[]) : null;
  } catch {
    return null;
  }
}

function keep(studentId: string, items: StudentWorkItem[]) {
  try {
    localStorage.setItem(keyOf(studentId), JSON.stringify(items));
  } catch {
    // Without room or storage the list is only shown while there is internet.
  }
}

/** Asks once. Updates the state, never throws. */
export async function loadWork(studentId: string): Promise<void> {
  try {
    const items = await api.studentWork(studentId);
    keep(studentId, items);
    useStudentWork.setState({ status: "ready", items, offline: false, failure: null });
  } catch (caught) {
    const failure = failureOf(caught);
    // Signed out elsewhere: the page looks again at who is here.
    if (failure === "signed_out" || failure === "not_found") void refresh();
    const { items } = useStudentWork.getState();
    useStudentWork.setState({
      status: items.length > 0 || savedList(studentId) ? "ready" : "failed",
      items: items.length > 0 ? items : (savedList(studentId) ?? []),
      offline: failure === "offline",
      failure,
    });
  }
}

/** Shows the kept list at once, then keeps the list current. Returns the function that stops it. */
export function watchStudentWork(studentId: string): () => void {
  const saved = savedList(studentId);
  useStudentWork.setState(saved ? { ...LOADING, status: "ready", items: saved } : LOADING);
  const again = () => void loadWork(studentId);
  window.addEventListener("online", again);
  const stop = poll(() => loadWork(studentId), { every: 30_000, atOnce: true });
  return () => {
    stop();
    window.removeEventListener("online", again);
  };
}
