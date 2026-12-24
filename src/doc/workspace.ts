import { useStore } from "zustand";
import { useSettings } from "../settings/settings";
import { createActions, type WorkspaceActions } from "./actions";
import { createWorkspaceStore, type WorkspaceState, type WorkspaceStore } from "./store";

export interface Workspace {
  readonly store: WorkspaceStore;
  readonly actions: WorkspaceActions;
}

/**
 * `student`: whether what is added now is marked as a student's. By default it follows the app's mode, so that a
 * print-friendly worksheet leaves a student's out; a teacher's assignment board never marks anything.
 */
export function createWorkspace(student = () => useSettings.getState().mode !== "teacher"): Workspace {
  const store = createWorkspaceStore();
  return { store, actions: createActions(store, student) };
}

/** The app's single workspace. Tests create their own with `createWorkspace()`. */
export const workspace = createWorkspace();

export function useWorkspace<T>(selector: (state: WorkspaceState) => T, ws: Workspace = workspace): T {
  return useStore(ws.store, selector);
}
