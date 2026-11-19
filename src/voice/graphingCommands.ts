/**
 * Voice commands in Interactive graphing: placing pieces by saying where they
 * go ("add a closed point at 2, 3", "add a dashed line through 0, 0 and 2, 2",
 * "add a ray from 3 going left", "shade above the line"), choosing a tool,
 * undo, redo, reading the graph, and "done". Like the board's commands, each is
 * a whole utterance; anything else is turned away with a hint, since words have
 * nowhere to go while the graph fills the screen.
 */
import type { Point } from "../doc/types";
import { cleanUtterance, spokenNumber, type Resolved } from "./commands";

export type GraphingCommand =
  | { readonly kind: "done" | "undo" | "redo" | "read" | "stop" }
  | { readonly kind: "tool"; readonly tool: "select" | "pan" }
  /** A point on the plane (two numbers) or a number line (one). */
  | { readonly kind: "point"; readonly open: boolean; readonly at: readonly number[] }
  | {
      readonly kind: "line";
      readonly shape: "line" | "segment";
      readonly dashed: boolean;
      readonly a: Point;
      readonly b: Point;
    }
  /** A segment on a number line, from one number to another. */
  | { readonly kind: "lineSegment"; readonly from: number; readonly to: number }
  | { readonly kind: "ray"; readonly at: number; readonly open: boolean; readonly toward: "left" | "right" }
  | { readonly kind: "shadeAt"; readonly at: Point }
  /** Shade one side of a line: the last one placed, or `line` (its number, from 1). */
  | {
      readonly kind: "shadeSide";
      readonly side: "above" | "below" | "left of" | "right of";
      readonly line: number | null;
    };

const FIXED: [GraphingCommand, string[]][] = [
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
      "stop interactive graphing",
      "stop interactive mode",
      "exit interactive mode",
      "close interactive mode",
    ],
  ],
  [{ kind: "undo" }, ["undo", "undo that", "undo it", "scratch that", "un do"]],
  [{ kind: "redo" }, ["redo", "redo that", "re do"]],
  [{ kind: "read" }, ["read", "read it", "read this", "read the graph", "read graph", "read it aloud", "read aloud"]],
  [{ kind: "stop" }, ["stop", "stop reading", "stop talking", "be quiet"]],
  [{ kind: "tool", tool: "select" }, ["select", "select tool", "the select tool", "pick", "choose"]],
  [
    { kind: "tool", tool: "pan" },
    ["move and zoom", "move", "move tool", "pan", "pan tool", "zoom", "zoom tool", "move the graph", "move the view"],
  ],
];
const PHRASES = new Map<string, GraphingCommand>();
for (const [command, phrases] of FIXED) for (const p of phrases) PHRASES.set(p, command);

const VERB = String.raw`(?:(?:add|put|place|plot|draw|make|mark|graph)\s+)?(?:(?:an?|the|another)\s+)?`;
const POINT = new RegExp(
  String.raw`^${VERB}(open|closed|filled|solid|empty|hollow)?\s*(?:point|dot|circle)\s+(?:at\s+|on\s+)?(.+)$`,
  "i",
);
const LINE = new RegExp(
  String.raw`^${VERB}(dashed|dotted|solid)?\s*(line segment|segment|line)\s+(?:through|from|between|connecting)\s+(.+)$`,
  "i",
);
const RAY = new RegExp(
  String.raw`^${VERB}(open|closed|filled|solid|empty|hollow)?\s*ray\s+(?:at|from|starting at|starting from)\s+(.+?)(?:\s*,?\s+(?:going|pointing|heading|to the|towards?)?\s*(left|right))?$`,
  "i",
);
const SHADE_AT =
  /^shade(?:\s+(?:in|at|around|near|the region at|the region around|the area at|the area around))?\s+(.+)$/i;
const SHADE_SIDE =
  /^shade(?:\s+(?:in|the region|the area|the side))?\s+(above|below|under|over|left of|right of|to the left of|to the right of)\s+(?:the\s+)?line(?:\s+(.+))?$/i;
const SPLIT_POINTS = /\s+(?:and|to|through)\s+/i;

/** Words for a number or numbers: digits, "negative 2", "one half"; commas, brackets and "comma" are spaces. */
function words(text: string): string[] {
  return text
    .replace(/[()[\]]/g, " ")
    .replace(/,/g, " ")
    .replace(/\bcomma\b/gi, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** One number, said any way spokenNumber reads. */
function oneNumber(text: string): number | null {
  const w = words(text);
  return w.length ? spokenNumber(w.join(" ")) : null;
}

/** Two numbers said one after the other ("2, 3", "negative 2 3", "(2, 3)"): the first split that reads. */
export function spokenPair(text: string): Point | null {
  const w = words(text);
  for (let i = 1; i < w.length; i++) {
    const x = spokenNumber(w.slice(0, i).join(" "));
    const y = x === null ? null : spokenNumber(w.slice(i).join(" "));
    if (x !== null && y !== null) return { x, y };
  }
  return null;
}

const isOpen = (word: string | undefined) => /^(open|empty|hollow)$/i.test(word ?? "");
const SIDES: Record<string, "above" | "below" | "left of" | "right of"> = {
  above: "above",
  over: "above",
  below: "below",
  under: "below",
  "left of": "left of",
  "to the left of": "left of",
  "right of": "right of",
  "to the right of": "right of",
};

type Parsed = { readonly command: GraphingCommand } | { readonly error: string } | null;

function parse(text: string, numberLine: boolean): Parsed {
  const fixed = PHRASES.get(text.toLowerCase().replace(/[,;:]/g, "").replace(/\s+/g, " ").trim());
  if (fixed) return { command: fixed };

  let m = RAY.exec(text);
  if (m) {
    if (!numberLine) return { error: "Rays go on a number line. Try “add a line through 0, 0 and 2, 2”." };
    const at = oneNumber(m[2]!);
    if (at === null) return { error: `Couldn't read “${m[2]}” as a number.` };
    const toward = (m[3]?.toLowerCase() as "left" | "right" | undefined) ?? "right";
    return { command: { kind: "ray", at, open: isOpen(m[1]), toward } };
  }
  m = LINE.exec(text);
  if (m) {
    const shape = /segment/i.test(m[2]!) ? "segment" : "line";
    const ends = m[3]!.split(SPLIT_POINTS);
    if (numberLine) {
      const [from, to] = ends.length === 2 ? ends.map(oneNumber) : [null, null];
      if (from === null || to === null || from === undefined || to === undefined || from === to)
        return { error: "Say two different numbers, like “add a segment from negative 2 to 5”." };
      return { command: { kind: "lineSegment", from: Math.min(from, to), to: Math.max(from, to) } };
    }
    const [a, b] = ends.length === 2 ? ends.map(spokenPair) : [null, null];
    if (!a || !b) return { error: `Say two points, like “add a ${shape} through 0, 0 and 2, 2”.` };
    if (a.x === b.x && a.y === b.y) return { error: `A ${shape} needs two different points.` };
    return { command: { kind: "line", shape, dashed: /dashed|dotted/i.test(m[1] ?? ""), a, b } };
  }
  m = POINT.exec(text);
  if (m) {
    if (numberLine) {
      const at = oneNumber(m[2]!);
      return at === null
        ? { error: `Couldn't read “${m[2]}” as a number.` }
        : { command: { kind: "point", open: isOpen(m[1]), at: [at] } };
    }
    const at = spokenPair(m[2]!);
    return at
      ? { command: { kind: "point", open: isOpen(m[1]), at: [at.x, at.y] } }
      : { error: `Say the point's x and y, like “add a closed point at 2, 3”.` };
  }
  m = SHADE_SIDE.exec(text);
  if (m) {
    if (numberLine) return { error: "On a number line, use a segment or a ray instead of shading." };
    const line = m[2] ? oneNumber(m[2]) : null;
    return { command: { kind: "shadeSide", side: SIDES[m[1]!.toLowerCase()]!, line } };
  }
  m = SHADE_AT.exec(text);
  if (m) {
    if (numberLine) return { error: "On a number line, use a segment or a ray instead of shading." };
    const at = spokenPair(m[1]!);
    return at ? { command: { kind: "shadeAt", at } } : { error: "Say where to shade, like “shade at 0, 5”." };
  }
  return null;
}

/**
 * What was said in Interactive graphing, as a command. The recognizer's other
 * guesses are tried too. Null when no guess is a command.
 */
export function graphingCommand(
  alternatives: readonly string[],
  numberLine: boolean,
): Resolved<GraphingCommand> | null {
  let failed: Resolved<GraphingCommand> | null = null;
  for (const heard of alternatives) {
    const parsed = parse(cleanUtterance(heard), numberLine);
    if (!parsed) continue;
    if ("command" in parsed) return { kind: "command", command: parsed.command, heard };
    failed ??= { kind: "error", heard, message: parsed.error };
  }
  return failed;
}
