import { create } from "zustand";

/**
 * What the Function tool (the dock's Formula button) places: a single function, or a system of functions. The last
 * choice is remembered, on this device, like the size a student last made text.
 */
export type FunctionKind = "function" | "system";

const KEY = "mathcanvas.functionKind";

function read(): FunctionKind {
  try {
    return globalThis.localStorage?.getItem(KEY) === "system" ? "system" : "function";
  } catch {
    return "function";
  }
}

export const useFunctionKind = create<{ kind: FunctionKind }>(() => ({ kind: read() }));

export const functionKind = (): FunctionKind => useFunctionKind.getState().kind;

export function chooseFunctionKind(kind: FunctionKind): void {
  useFunctionKind.setState({ kind });
  try {
    globalThis.localStorage?.setItem(KEY, kind);
  } catch {
    // Not remembered where storage is closed; the choice still holds for now.
  }
}

/**
 * Which function of each system the student was last in (a system's rows are separate math fields), so the bar's
 * "Delete function" takes away the one they mean. Not stored.
 */
const focused = new Map<string, string>();
export const rememberFocusedFunction = (system: string, row: string) => focused.set(system, row);
export const focusedFunctionOf = (system: string): string | undefined => focused.get(system);
