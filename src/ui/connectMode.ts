import { create } from "zustand";
import type { ObjectId, Port } from "../doc/types";

/**
 * How a person is connecting things right now (Track N, step N2): the end they tapped first, and which graphs list
 * their functions beside them ("Show equations"). Both are only how this person sees and works the board: never saved
 * in it and never seen by anyone else.
 */
export interface ConnectState {
  /** The attachment point tapped first, waiting for the other end; null when no connection is being made. */
  readonly from: Port | null;
  /** The graphs whose functions are listed beside them. */
  readonly equations: readonly ObjectId[];
}

export const useConnectMode = create<ConnectState>(() => ({ from: null, equations: [] }));

export const startConnecting = (from: Port) => useConnectMode.setState({ from });
export const stopConnecting = () => useConnectMode.setState({ from: null });

/** Turns a graph's list of functions on or off; the new state. */
export function toggleEquations(graph: ObjectId, on?: boolean): boolean {
  const { equations } = useConnectMode.getState();
  const now = on ?? !equations.includes(graph);
  useConnectMode.setState({
    equations: now ? [...equations.filter((id) => id !== graph), graph] : equations.filter((id) => id !== graph),
  });
  return now;
}
