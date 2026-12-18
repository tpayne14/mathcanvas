import { create } from "zustand";
import type { ObjectId } from "../../doc/types";

/** Which block, row and box is being written in (null: none), and which box is being read aloud (null: none). */
export interface GridEditing {
  readonly id: ObjectId | null;
  readonly cellId: string | null;
  readonly row: number;
  readonly index: number;
  /** The box being read aloud, for the highlight (Track P step P3). */
  readonly reading: { readonly id: ObjectId; readonly cellId: string } | null;
}

export const useGridEditing = create<GridEditing>(() => ({ id: null, cellId: null, row: 0, index: 0, reading: null }));

export function setGridEditing(id: ObjectId | null, row = 0, index = 0, cellId: string | null = null) {
  useGridEditing.setState({ id, row, index, cellId });
}

export function setGridReading(reading: GridEditing["reading"]) {
  useGridEditing.setState({ reading });
}
