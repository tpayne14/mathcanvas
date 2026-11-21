/**
 * Voice commands in Geometry mode: adding a shape ("add a triangle", "add a
 * hexagon"), choosing a tool, undo, redo, reading the shapes, and "done". Like
 * the board's commands, each is a whole utterance; anything else is turned
 * away with a hint, since words have nowhere to go while the shapes fill the screen.
 */
import type { ShapeTool } from "../math/geoShapes";
import { cleanUtterance, type Resolved } from "./commands";

export type GeometryCommand =
  | { readonly kind: "done" | "undo" | "redo" | "read" | "stop" }
  | { readonly kind: "tool"; readonly tool: "select" | "pan" | "polygon" }
  | { readonly kind: "shape"; readonly shape: ShapeTool };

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

function parse(said: string): { command: GeometryCommand } | { error: string } | null {
  const fixed = PHRASES.get(said);
  if (fixed) return { command: fixed };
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
