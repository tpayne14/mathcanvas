/**
 * Voice commands in Geometry mode: adding a shape ("add a triangle", "add a
 * hexagon"), choosing a tool, undo, redo, reading the shapes, and "done". Like
 * the board's commands, each is a whole utterance; anything else is turned
 * away with a hint, since words have nowhere to go while the shapes fill the screen.
 */
import type { ShapeTool } from "../math/geoShapes";
import { parseAngle, parseLength } from "../math/geoSolve";
import { cleanUtterance, spokenNumber, type Resolved } from "./commands";

export type GeometryCommand =
  | { readonly kind: "done" | "undo" | "redo" | "read" | "stop" }
  | { readonly kind: "tool"; readonly tool: "select" | "pan" | "polygon" }
  | { readonly kind: "shape"; readonly shape: ShapeTool }
  /** A side, by its corners' letters ("AB"), made this long. */
  | { readonly kind: "sideLength"; readonly side: string; readonly value: number }
  /** An angle, by its corner's letter ("B"), made this many degrees. */
  | { readonly kind: "angle"; readonly corner: string; readonly value: number }
  /** Side lengths or angles written on the shapes (selected, or all), or taken off. */
  | { readonly kind: "marks"; readonly what: "lengths" | "angles"; readonly on: boolean }
  /** Whole-number sides on or off. */
  | { readonly kind: "wholeSides"; readonly on: boolean };

const FIXED: [GeometryCommand, string[]][] = [
  [
    { kind: "done" },
    [
      "done",
      "i'm done",
      "im done",
      "all done",
      "finished",
      "finish",
      "close",
      "exit",
      "close this",
      "stop geometry mode",
      "exit geometry mode",
      "close geometry mode",
      "close geometry",
    ],
  ],
  [{ kind: "undo" }, ["undo", "undo that", "undo it", "scratch that", "un do"]],
  [{ kind: "redo" }, ["redo", "redo that", "re do"]],
  [
    { kind: "read" },
    [
      "read",
      "read it",
      "read this",
      "read it aloud",
      "read aloud",
      "read the shape",
      "read the shapes",
      "read shape",
      "read figure",
      "read the figure",
      "read the figures",
    ],
  ],
  [{ kind: "stop" }, ["stop", "stop reading", "stop talking", "be quiet"]],
  [{ kind: "tool", tool: "select" }, ["select", "select tool", "the select tool", "pick", "choose"]],
  [
    { kind: "tool", tool: "pan" },
    ["move and zoom", "move", "move tool", "pan", "pan tool", "zoom", "zoom tool", "move the view"],
  ],
  [{ kind: "tool", tool: "polygon" }, ["polygon", "polygon tool", "draw a polygon", "add a polygon", "make a polygon"]],
  ...(["lengths", "angles"] as const).flatMap((what): [GeometryCommand, string[]][] => {
    const words =
      what === "lengths" ? ["side lengths", "lengths", "the side lengths", "the lengths"] : ["angles", "the angles"];
    return [
      [{ kind: "marks", what, on: true }, words.flatMap((w) => [`show ${w}`, `show me ${w}`, `turn on ${w}`])],
      [
        { kind: "marks", what, on: false },
        words.flatMap((w) => [`hide ${w}`, `turn off ${w}`, `take off ${w}`, `remove ${w}`]),
      ],
    ];
  }),
  [
    { kind: "wholeSides", on: true },
    [
      "whole number sides on",
      "whole sides on",
      "whole numbers on",
      "turn on whole number sides",
      "turn on whole sides",
      "snap to whole numbers",
      "sides whole numbers",
    ],
  ],
  [
    { kind: "wholeSides", on: false },
    [
      "whole number sides off",
      "whole sides off",
      "whole numbers off",
      "turn off whole number sides",
      "turn off whole sides",
      "free sides",
      "sides free",
    ],
  ],
];
const PHRASES = new Map<string, GeometryCommand>();
for (const [command, phrases] of FIXED) for (const p of phrases) PHRASES.set(p, command);

const SHAPE_WORDS: Record<string, ShapeTool> = {
  triangle: "triangle",
  quadrilateral: "quadrilateral",
  quad: "quadrilateral",
  "four sided shape": "quadrilateral",
  pentagon: "pentagon",
  hexagon: "hexagon",
};

const ADD =
  /^(?:(?:add|put|place|draw|make|create|insert|give me)\s+)?(?:(?:an?|the|another|one)\s+)?(.+?)(?:\s+please)?$/i;

/** A corner's letter as heard: "b", "B", "b1". */
const LETTER = String.raw`([a-z]\d*)`;
const SET = String.raw`^(?:make|set|change|put)\s+(?:the\s+)?`;
const TO = String.raw`\s+(?:to\s+|equal\s+to\s+|equals\s+|=\s*|be\s+|is\s+)?`;
const SIDE = new RegExp(
  `${SET}(?:side|length\\s+of\\s+side|length\\s+of)?\\s*${LETTER}\\s*-?\\s*${LETTER}${TO}(.+?)(?:\\s+(?:long|units?))?$`,
);
const ANGLE = new RegExp(`${SET}angle\\s+(?:at\\s+)?${LETTER}${TO}(.+?)$`);

/** A number said or written: "5", "2.5", "3/2", "sqrt(2)", "five", "two point five", "one half". */
function amount(words: string, read: typeof parseLength): number | null {
  const typed = read(words);
  if ("value" in typed) return typed.value;
  const spoken = spokenNumber(words.replace(/\s*(?:degrees?|°)$/, ""));
  if (spoken === null) return null;
  const checked = read(String(spoken));
  return "value" in checked ? checked.value : null;
}

function parse(said: string): { command: GeometryCommand } | { error: string } | null {
  const fixed = PHRASES.get(said);
  if (fixed) return { command: fixed };
  const angle = ANGLE.exec(said);
  if (angle) {
    const value = amount(angle[2]!, parseAngle);
    if (value === null) return { error: "Say the angle in degrees, like “set angle B to 90 degrees”." };
    return { command: { kind: "angle", corner: angle[1]!.toUpperCase(), value } };
  }
  const side = SIDE.exec(said);
  if (side) {
    const value = amount(side[3]!, parseLength);
    if (value === null) return { error: "Say how long, like “make side AB 5”." };
    return { command: { kind: "sideLength", side: `${side[1]!.toUpperCase()}${side[2]!.toUpperCase()}`, value } };
  }
  const shape = ADD.exec(said)?.[1]?.replace(/-/g, " ");
  if (shape && SHAPE_WORDS[shape]) return { command: { kind: "shape", shape: SHAPE_WORDS[shape] } };
  if (/\b(square|rectangle|rhombus|parallelogram|trapezoid|kite|circle|octagon)\b/.test(said)) {
    return {
      error:
        "That shape isn't in Geometry mode yet. Say “add a triangle”, “add a quadrilateral”, “add a pentagon” or “add a hexagon”.",
    };
  }
  return null;
}

/**
 * What the student said in Geometry mode, as a command. Each of the
 * recognizer's guesses is tried; null when none of them is a command.
 */
export function geometryCommand(alternatives: readonly string[]): Resolved<GeometryCommand> | null {
  let failed: Resolved<GeometryCommand> | null = null;
  for (const heard of alternatives) {
    const parsed = parse(cleanUtterance(heard).toLowerCase().replace(/[,;:]/g, "").replace(/\s+/g, " ").trim());
    if (!parsed) continue;
    if ("command" in parsed) return { kind: "command", command: parsed.command, heard };
    failed ??= { kind: "error", heard, message: parsed.error };
  }
  return failed;
}
