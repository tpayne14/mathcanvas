import { spokenToLatex } from "./spokenMath";

/**
 * Voice for grid math (Track P step P4, decisions 10 and 15): "new line", "next box", "go back", "delete this box",
 * "move 3 to the end", "swap 2x and 7" and, while a term is picked up, "next spot", "place it", "cancel". The words
 * are read here; what they do is the board's (`SvgCanvas`), which knows the block being written in.
 */

/** Where "move X …" puts a term. */
export type GridWhere =
  | { readonly kind: "end"; readonly row?: number }
  | { readonly kind: "start"; readonly row?: number }
  | { readonly kind: "before" | "after"; readonly name: string }
  | { readonly kind: "row"; readonly row: number };

export type GridVoice =
  | { readonly kind: "newLine" }
  | { readonly kind: "nextBox" }
  | { readonly kind: "goBack" }
  | { readonly kind: "deleteBox" }
  | { readonly kind: "pickUp"; readonly what?: string }
  | { readonly kind: "nextSpot" }
  | { readonly kind: "previousSpot" }
  | { readonly kind: "place" }
  | { readonly kind: "cancelMove" }
  | { readonly kind: "move"; readonly what: string; readonly to: GridWhere }
  | { readonly kind: "swap"; readonly a: string; readonly b: string };

const NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  to: 2,
  three: 3,
  four: 4,
  for: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
const rowNumber = (word: string): number | null => {
  const n = /^\d+$/.test(word) ? Number(word) : NUMBERS[word];
  return n && n >= 1 ? n : null;
};

const NEW_LINE = /^(?:new line|new row|next line|next row|start a new line|start a new row)$/;
const NEXT_BOX = /^(?:next box|next cell|go to the next box|go forward|move on|forward one box)$/;
const GO_BACK = /^(?:go back|back one box|back a box|previous box|go to the previous box|go to the last box)$/;
const DELETE_BOX = /^(?:delete|remove|take away) (?:this|the|the current|current) (?:box|cell)$/;
const PICK_UP = /^(?:pick up|pick it up|pick up this term|pick up this box|move this term|move this box)$/;
const NEXT_SPOT = /^(?:next (?:spot|place)|try the next (?:spot|place)|another (?:spot|place))$/;
const PREVIOUS_SPOT = /^(?:previous (?:spot|place)|last (?:spot|place)|(?:spot|place) before)$/;
const PLACE =
  /^(?:place it|place it here|put it here|put it down|put it there|drop it|drop it here|place here|set it down)$/;
const CANCEL = /^(?:cancel the move|cancel move|put it back|never mind the move|cancel picking up)$/;

/** What was said as one of the grid math commands, or null. */
export function parseGridVoice(said: string): GridVoice | null {
  const text = said
    .toLowerCase()
    .replace(/[.,!?]+$/g, "")
    .replace(/^(?:please|now|okay|ok)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (NEW_LINE.test(text)) return { kind: "newLine" };
  if (NEXT_BOX.test(text)) return { kind: "nextBox" };
  if (GO_BACK.test(text)) return { kind: "goBack" };
  if (DELETE_BOX.test(text)) return { kind: "deleteBox" };
  if (PICK_UP.test(text)) return { kind: "pickUp" };
  const pick = /^pick up (.+)$/.exec(text);
  if (pick) return { kind: "pickUp", what: pick[1]! };
  if (NEXT_SPOT.test(text)) return { kind: "nextSpot" };
  if (PREVIOUS_SPOT.test(text)) return { kind: "previousSpot" };
  if (PLACE.test(text)) return { kind: "place" };
  if (CANCEL.test(text)) return { kind: "cancelMove" };
  const swap = /^(?:swap|switch|exchange) (.+?) (?:and|with|for) (.+)$/.exec(text);
  if (swap) return { kind: "swap", a: swap[1]!, b: swap[2]! };
  // "move 3 to the end", "move 3 to the start of row 2", "move 2x to row 2".
  const edge =
    /^(?:move|put|send) (.+?) (?:to|at|onto) the (end|start|beginning|front)(?: of (?:the )?(?:row|line) (\w+))?$/.exec(
      text,
    );
  if (edge) {
    const row = edge[3] ? rowNumber(edge[3]) : null;
    if (edge[3] && !row) return null;
    const kind = edge[2] === "end" ? "end" : "start";
    return { kind: "move", what: edge[1]!, to: row ? { kind, row } : { kind } };
  }
  const toRow = /^(?:move|put|send) (.+?) to (?:row|line) (\w+)$/.exec(text);
  if (toRow) {
    const row = rowNumber(toRow[2]!);
    return row ? { kind: "move", what: toRow[1]!, to: { kind: "row", row } } : null;
  }
  const beside = /^(?:move|put|send) (.+?) (?:to )?(before|after|in front of|behind) (.+)$/.exec(text);
  if (beside) {
    const before = beside[2] === "before" || beside[2] === "in front of";
    return { kind: "move", what: beside[1]!, to: { kind: before ? "before" : "after", name: beside[3]! } };
  }
  return null;
}

/** The commands for the first thing said (the recognizer's best guess first) that is one, or null. */
export function gridVoiceFrom(alternatives: readonly string[]): { heard: string; command: GridVoice } | null {
  for (const heard of alternatives) {
    const command = parseGridVoice(heard);
    if (command) return { heard, command };
  }
  return null;
}

/** What a spoken name for a term is as math ("two x" is 2x), if it reads as math. */
export function nameAsLatex(name: string): string | undefined {
  const math = spokenToLatex(name);
  return math.ok ? math.latex : undefined;
}

/**
 * The phrase for writing in boxes from outside the box being written in: "write two x plus three in the boxes", "grid
 * math two x plus three", "put two x plus three in the grid". Returns what is to be written (still spoken).
 */
export function parseWriteInBoxes(said: string): string | null {
  const text = said
    .toLowerCase()
    .replace(/[.,!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const lead = /^(?:grid math|math grid|grid)(?: write| say)? (.+)$/.exec(text);
  if (lead && !/^(?:tool|mode|math|boxes|grid)$/.test(lead[1]!)) return lead[1]!;
  const tail =
    /^(?:write |put |type )?(.+?) (?:in|into|on) (?:the )?(?:grid boxes|boxes|grid|grid math|math grid)$/.exec(text);
  // "put the equation in grid boxes" converts the selected equation (a board command); it writes nothing.
  if (tail && /^(?:put|write|show|type|it|this|that|(?:the )?(?:equation|row|expression|boxes))$/.test(tail[1]!))
    return null;
  return tail ? tail[1]! : null;
}
