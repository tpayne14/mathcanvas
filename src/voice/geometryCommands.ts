/**
 * Voice commands in Geometry mode: adding a shape ("add a triangle", "add a
 * hexagon", "add a right triangle with legs 3 and 4", "add a rectangle 4 by
 * 6"), tidying one up ("reset the angles", "snap to whole sides", "scale by 2"),
 * choosing a tool, undo, redo, reading the shapes, and "done". Like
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
  | { readonly kind: "wholeSides"; readonly on: boolean }
  /** A More shapes preset (geoPresets.ts), with any sizes said. */
  | { readonly kind: "preset"; readonly id: string; readonly values: Readonly<Record<string, number>> }
  /** Reset angles, Reset sides, or both (a regular polygon). */
  | { readonly kind: "reset"; readonly what: "angles" | "sides" | "both" }
  /** Snap to whole sides. */
  | { readonly kind: "wholeSnap" }
  /** Free this shape: its constraint taken off. */
  | { readonly kind: "free" }
  /** Scale the shape by a factor. */
  | { readonly kind: "scale"; readonly factor: number }
  /** Open the More shapes flyout. */
  | { readonly kind: "more" };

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
  [
    { kind: "reset", what: "angles" },
    [
      "reset the angles",
      "reset angles",
      "reset angle",
      "make the angles equal",
      "make the angles the same",
      "equal angles",
    ],
  ],
  [
    { kind: "reset", what: "sides" },
    ["reset the sides", "reset sides", "reset side", "make the sides equal", "make the sides the same", "equal sides"],
  ],
  [
    { kind: "reset", what: "both" },
    [
      "make it regular",
      "make it a regular polygon",
      "reset both",
      "reset the angles and sides",
      "reset angles and sides",
      "reset the angles and the sides",
      "reset the sides and angles",
      "reset everything",
    ],
  ],
  [
    { kind: "wholeSnap" },
    [
      "snap to whole sides",
      "snap to whole number sides",
      "snap the sides",
      "make the sides whole numbers",
      "make the sides whole",
      "round the sides",
      "whole sides please",
    ],
  ],
  [
    { kind: "free" },
    [
      "free this shape",
      "free the shape",
      "free it",
      "free shape",
      "unlock the shape",
      "unlock this shape",
      "unlock it",
    ],
  ],
  [{ kind: "scale", factor: 2 }, ["make it twice as big", "make it double the size", "double it", "double the size"]],
  [{ kind: "scale", factor: 0.5 }, ["make it half as big", "make it half the size", "halve it", "half the size"]],
  [{ kind: "more" }, ["more shapes", "show more shapes", "open more shapes", "show me more shapes", "more"]],
];
const PHRASES = new Map<string, GeometryCommand>();
for (const [command, phrases] of FIXED) for (const p of phrases) PHRASES.set(p, command);

/** Regular polygons by name: a pentagon or hexagon said plainly is the sidebar's; "regular" or more corners, a preset. */
const POLYGON_WORDS: Record<string, number> = {
  pentagon: 5,
  hexagon: 6,
  heptagon: 7,
  septagon: 7,
  octagon: 8,
  nonagon: 9,
  decagon: 10,
  hendecagon: 11,
  undecagon: 11,
  dodecagon: 12,
};

const PLAIN_PRESETS: Record<string, string> = {
  "right triangle": "right",
  "right angled triangle": "right",
  "right angle triangle": "right",
  "equilateral triangle": "equilateral",
  "isosceles triangle": "isosceles",
  "scalene triangle": "scalene",
  square: "square",
  rectangle: "rectangle",
  rhombus: "rhombus",
  diamond: "rhombus",
  parallelogram: "parallelogram",
  trapezoid: "trapezoid",
  trapezium: "trapezoid",
  "isosceles trapezoid": "isosceles-trapezoid",
  "isosceles trapezium": "isosceles-trapezoid",
  kite: "kite",
};

const FIXED_TRIPLES = new Set(["3-4-5", "6-8-10", "5-12-13", "8-15-17"]);

/** A length said or written, as a number ("5", "five", "two point five", "3/2"). */
const length = (words: string) => amount(words.trim(), parseLength);

/**
 * A More shapes preset as said: "a 3 4 5 triangle", "a right triangle with
 * legs 3 and 4", "a square with side 5", "a rectangle 4 by 6", "a regular
 * hexagon with side 3", "an octagon", "a kite". Null when it isn't one; an
 * error when it is but its numbers can't be made out.
 */
function presetSaid(shape: string): { command: GeometryCommand } | { error: string } | null {
  const preset = (id: string, values: Record<string, number> = {}) => ({
    command: { kind: "preset", id, values } as GeometryCommand,
  });
  const say = (example: string) => ({ error: `Say the sizes as numbers, like “${example}”.` });

  // "3 4 5 triangle", "three four five right triangle".
  const triple = /^(\S+(?: point \S+)?) (\S+(?: point \S+)?) (\S+(?: point \S+)?)(?: right)? triangle$/.exec(shape);
  if (triple) {
    const sides = [triple[1]!, triple[2]!, triple[3]!].map(length);
    if (sides.some((n) => n === null)) return say("add a 3 4 5 triangle");
    const [a, b, c] = (sides as number[]).sort((x, y) => x - y) as [number, number, number];
    if (Math.abs(a * a + b * b - c * c) > 1e-9)
      return {
        error: `${a}, ${b} and ${c} don't make a right triangle: ${a}² + ${b}² isn't ${c}². Try “add a 3 4 5 triangle”.`,
      };
    const id = `${a}-${b}-${c}`;
    return FIXED_TRIPLES.has(id) ? preset(`right-${id}`) : preset("right", { legA: b, legB: a });
  }
  // A right triangle by its legs, or a leg and its hypotenuse.
  const right = /^right(?: angled| angle)? triangle (?:with|of) (?:legs|sides) (.+?) and (.+)$/.exec(shape);
  if (right) {
    const [a, b] = [length(right[1]!), length(right[2]!)];
    return a === null || b === null
      ? say("add a right triangle with legs 3 and 4")
      : preset("right", { legA: a, legB: b });
  }
  const rightHyp = /^right(?: angled| angle)? triangle (?:with|of) (?:a )?leg (.+?) and (?:a )?hypotenuse (.+)$/.exec(
    shape,
  );
  if (rightHyp) {
    const [a, h] = [length(rightHyp[1]!), length(rightHyp[2]!)];
    return a === null || h === null
      ? say("add a right triangle with leg 5 and hypotenuse 13")
      : preset("right", { legA: a, hyp: h });
  }
  // "a square with side 5", "an equilateral triangle with sides of 4", "a regular hexagon with side 3".
  const sided = /^(.+?) (?:with|of) (?:a )?(?:side|sides|side length|sides of length)(?: of)? (.+)$/.exec(shape);
  if (sided) {
    const what = sided[1]!.replace(/^regular /, "");
    const s = length(sided[2]!);
    const id =
      what === "square"
        ? "square"
        : what === "equilateral triangle"
          ? "equilateral"
          : what === "rhombus"
            ? "rhombus"
            : POLYGON_WORDS[what]
              ? `regular-${POLYGON_WORDS[what]}`
              : null;
    if (!id) return null;
    return s === null ? say(`add a ${sided[1]} with side 4`) : preset(id, { side: s });
  }
  // "a rectangle 4 by 6", "a 4 by 6 rectangle", "a rectangle with width 4 and height 6".
  const rect =
    /^rectangle (.+?) by (.+)$/.exec(shape) ??
    /^(.+?) by (.+?) rectangle$/.exec(shape) ??
    /^rectangle (?:with|of) width (.+?) and height (.+)$/.exec(shape);
  if (rect) {
    const [w, h] = [length(rect[1]!), length(rect[2]!)];
    return w === null || h === null ? say("add a rectangle 4 by 6") : preset("rectangle", { width: w, height: h });
  }
  const square = /^(.+?) by (.+?) square$/.exec(shape);
  if (square) {
    const s = length(square[1]!);
    return s === null ? say("add a square with side 5") : preset("square", { side: s });
  }
  // A regular polygon by name ("an octagon"; "a regular pentagon", which stays regular).
  const regular = /^(regular )?(\w+)$/.exec(shape);
  if (regular && POLYGON_WORDS[regular[2]!] && (regular[1] || POLYGON_WORDS[regular[2]!]! > 6))
    return preset(`regular-${POLYGON_WORDS[regular[2]!]}`);
  const plain = PLAIN_PRESETS[shape];
  return plain ? preset(plain) : null;
}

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
  const scale = /^(?:scale|resize|grow|shrink)(?: it| this| the shape| this shape)? by (?:a factor of )?(.+)$/.exec(
    said,
  );
  if (scale) {
    const factor = length(scale[1]!);
    return factor === null
      ? { error: "Say how many times as big, like “scale by 2” or “scale by one half”." }
      : { command: { kind: "scale", factor } };
  }
  const shape = ADD.exec(said)?.[1]?.replace(/-/g, " ");
  if (shape && SHAPE_WORDS[shape]) return { command: { kind: "shape", shape: SHAPE_WORDS[shape] } };
  const preset = shape ? presetSaid(shape) : null;
  if (preset) return preset;
  if (/\b(circle|oval|ellipse|semicircle|star|cube|prism|pyramid)\b/.test(said)) {
    return {
      error:
        "That shape isn't in Geometry mode yet. Say “add a triangle”, “add a square”, “add a right triangle”, or “more shapes” for the list.",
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
