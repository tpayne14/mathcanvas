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
  /** The "Connect to…" or "Disconnect…" dialog, open for this object. */
  readonly dialog: { readonly id: ObjectId; readonly mode: "connect" | "disconnect" } | null;
  /** The function label last focused or moved, which "move label to the top" by voice acts on. */
  readonly label: { readonly graph: ObjectId; readonly fn: string } | null;
  /** A function label has the keyboard focus right now (the key hint says how to move it). */
  readonly labelFocused: boolean;
}

export const useConnectMode = create<ConnectState>(() => ({
  from: null,
  equations: [],
  dialog: null,
  label: null,
  labelFocused: false,
}));

export const setLabelFocus = (label: ConnectState["label"]) => useConnectMode.setState({ label, labelFocused: true });
export const clearLabelFocus = () => useConnectMode.setState({ labelFocused: false });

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

export const openConnectDialog = (id: ObjectId, mode: "connect" | "disconnect") =>
  useConnectMode.setState({ dialog: { id, mode }, from: null });
export const closeConnectDialog = () => useConnectMode.setState({ dialog: null });
