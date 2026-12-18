/**
 * Where voice reaches the board's grid math (Track P step P4). The board registers what it does with what is said while
 * a block is written in, picked up from or selected (or the Grid math tool is chosen); the voice module asks it first,
 * before the field, the mode or the board's own commands, so "new line", "move 3 to the end" or a dictated sum work with
 * no other word, and a student who is only speaking never has to open anything.
 */

/** What came of it: said back, and whether it worked. */
export interface GridVoiceOutcome {
  readonly ok: boolean;
  readonly message: string;
  /** What was heard (the alternative that was a command), if not the first. */
  readonly heard?: string;
  /** Said aloud (the screen reader's live region) as well as shown. */
  readonly announce?: boolean;
}

/**
 * `target` is where the words would go otherwise: the grid's own field ("math"), the board, or the command box
 * ("typed", where a bare sum is not a command). Null: not for the grid.
 */
export type GridVoiceTarget = "math" | "board" | "typed";
export type GridVoiceHandler = (alternatives: readonly string[], target: GridVoiceTarget) => GridVoiceOutcome | null;

let handler: GridVoiceHandler | null = null;

export function setGridVoiceHandler(next: GridVoiceHandler | null) {
  handler = next;
}

/** Tries what was said as grid math; null when the board has nothing to do with it. */
export function runGridVoice(alternatives: readonly string[], target: GridVoiceTarget): GridVoiceOutcome | null {
  return handler ? handler(alternatives, target) : null;
}
