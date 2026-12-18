import { create } from "zustand";
import type { GridMath, ObjectId } from "../../doc/types";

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

/** A writing session in a block (SvgCanvas): the block, the box, and a block not yet on the board (`draft`). */
export interface GridEdit {
  /** Tells one writing session from the next, so the end of an old one can't end a new one. */
  readonly n: number;
  readonly id: ObjectId;
  readonly row: number;
  readonly index: number;
  readonly draft?: GridMath;
  /** The draft has been added to the board. */
  readonly added?: boolean;
}
