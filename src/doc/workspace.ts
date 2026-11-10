import { useStore } from "zustand";
import { createActions, type WorkspaceActions } from "./actions";
import { createWorkspaceStore, type WorkspaceState, type WorkspaceStore } from "./store";

export interface Workspace {
  readonly store: WorkspaceStore;
  readonly actions: WorkspaceActions;
}

export function createWorkspace(): Workspace {
  const store = createWorkspaceStore();
  return { store, actions: createActions(store) };
}

/** The app's single workspace. Tests create their own with `createWorkspace()`. */
export const workspace = createWorkspace();

export function useWorkspace<T>(selector: (state: WorkspaceState) => T, ws: Workspace = workspace): T {
  return useStore(ws.store, selector);
}
