/**
 * Voice commands in Geometry mode: adding a shape ("add a triangle", "add a
 * hexagon", "add a right triangle with legs 3 and 4", "add a rectangle 4 by
 * 6"), tidying one up ("reset the angles", "snap to whole sides", "scale by 2"),
 * choosing a tool, marking angles with arcs and sides with ticks ("mark angle
 * B with 2 arcs"), the text size ("bigger text"), undo, redo, reading the
 * shapes, and "done". Like
 * the board's commands, each is a whole utterance; anything else is turned
 * away with a hint, since words have nowhere to go while the shapes fill the screen.
 */
import { GEOMETRY_TEXT_SIZES } from "../doc/factories";
import type { LengthUnit } from "../doc/types";
import type { TriangleExtra } from "../math/geoConstruct";
import type { ShapeTool } from "../math/geoShapes";
import { parseAngle, parseLength } from "../math/geoSolve";
import { cleanUtterance, colorCommandName, spokenNumber, withAddRepairs, type Resolved } from "./commands";

export type GeometryCommand =
  | { readonly kind: "done" | "undo" | "redo" | "read" | "stop" }
  | { readonly kind: "tool"; readonly tool: "select" | "pan" | "polygon" | "measure" }
  | { readonly kind: "shape"; readonly shape: ShapeTool }
  /** A side, by its corners' letters ("AB"), made this long. */
  | { readonly kind: "sideLength"; readonly side: string; readonly value: number }
  /** An angle, by its corner's letter ("B"), made this many degrees. */
  | { readonly kind: "angle"; readonly corner: string; readonly value: number }
  /** Side lengths or angles written on the shapes (selected, or all), or taken off. */
  | { readonly kind: "marks"; readonly what: "lengths" | "angles"; readonly on: boolean }
  /** Whole-number sides on or off. */
  | { readonly kind: "wholeSides"; readonly on: boolean }
  /** An angle bisector's two halves (each with its arc and degrees) shown or hidden. */
  | { readonly kind: "halves"; readonly on: boolean }
  /** One of the snapping switches on or off: gridlines, whole-number sides, whole-number angles. */
  | { readonly kind: "snapping"; readonly which: "grid" | "sides" | "angles"; readonly on: boolean }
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
  | { readonly kind: "more" }
  /** A construction from points by their letters: a midpoint or perpendicular bisector of two, an angle's bisector at one. */
  | {
      readonly kind: "construct";
      readonly what: "midpoint" | "perpendicularBisector" | "angleBisector";
      readonly points: readonly string[];
    }
  /** A line through a point (by letter) parallel or square to the line through two others. */
  | {
      readonly kind: "through";
      readonly what: "parallel" | "perpendicular";
      readonly through: string;
      readonly line: readonly [string, string];
    }
  /** The distance between two points, or the angle at the middle of three. */
  | { readonly kind: "measure"; readonly points: readonly string[] }
  /** Turn the shape (a copy) by degrees, counterclockwise when positive. */
  | { readonly kind: "rotate"; readonly degrees: number }
  /** Flip the shape (a copy) across an axis, a line through its middle, or a side or line by its letters. */
  | {
      readonly kind: "reflect";
      readonly across: "x-axis" | "y-axis" | "vertical" | "horizontal" | { readonly side: readonly [string, string] };
    }
  /** Slide the shape (a copy) across and up. */
  | { readonly kind: "translate"; readonly dx: number; readonly dy: number }
  /** Coordinates written beside the points, or not. */
  | { readonly kind: "coordinates"; readonly on: boolean }
  /** The geometry's unit (null: none). */
  | { readonly kind: "units"; readonly unit: LengthUnit | null }
  /** A circle in the middle, with a radius said or the usual one. */
  | { readonly kind: "circle"; readonly radius?: number }
  /** The selected (or only) circle's radius. */
  | { readonly kind: "radius"; readonly value: number }
  /** A triangle's center, medians, altitudes or squares on its sides, drawn or taken off. */
  | { readonly kind: "extra"; readonly extra: TriangleExtra; readonly on: boolean }
  /** The selected shapes take a color by its spoken name ("make it red"); the name may be one the app lacks. */
  | { readonly kind: "color"; readonly name: string }
  /** Dilate the shape (a copy) by a factor, from its middle or a point by its letter. */
  | { readonly kind: "dilate"; readonly factor: number; readonly from?: string }
  /** Compare the two shapes selected (or the only two). */
  | { readonly kind: "compare" }
  /** The geometry's text size: one of its sizes (in board units), or one step bigger or smaller. */
  | { readonly kind: "textSize"; readonly size: number | "bigger" | "smaller" }
  /**
   * An angle's arcs (by its corner's letter, "B") or a side's tick marks (by its
   * corners' letters, "AB") chosen by hand: how many (0: none), or null: automatic.
   */
  | {
      readonly kind: "handMark";
      readonly which: "side" | "angle";
      readonly name: string;
      readonly count: number | null;
    };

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
  [{ kind: "tool", tool: "measure" }, ["measure", "measure tool", "the measure tool", "measuring tool"]],
  [
    { kind: "coordinates", on: true },
    ["show coordinates", "show the coordinates", "show me the coordinates", "coordinates on", "turn on coordinates"],
  ],
  [
    { kind: "coordinates", on: false },
    ["hide coordinates", "hide the coordinates", "coordinates off", "turn off coordinates"],
  ],
  [{ kind: "units", unit: null }, ["no units", "no unit", "take off the units", "remove the units"]],
  [
    { kind: "reflect", across: "x-axis" },
    [
      "reflect over the x axis",
      "reflect across the x axis",
      "reflect in the x axis",
      "flip over the x axis",
      "flip across the x axis",
      "reflect it over the x axis",
    ],
  ],
  [
    { kind: "reflect", across: "y-axis" },
    [
      "reflect over the y axis",
      "reflect across the y axis",
      "reflect in the y axis",
      "flip over the y axis",
      "flip across the y axis",
      "reflect it over the y axis",
    ],
  ],
  [
    { kind: "reflect", across: "vertical" },
    [
      "flip it left to right",
      "flip left to right",
      "flip it horizontally",
      "flip horizontally",
      "mirror it",
      "flip it sideways",
    ],
  ],
  [
    { kind: "reflect", across: "horizontal" },
    ["flip it upside down", "flip upside down", "flip it vertically", "flip vertically", "flip it top to bottom"],
  ],
];
for (const words of [
  "bigger text",
  "larger text",
  "make the text bigger",
  "make the text larger",
  "text bigger",
  "bigger letters",
  "make the letters bigger",
  "make the writing bigger",
  "increase the text size",
])
  FIXED.push([{ kind: "textSize", size: "bigger" }, [words]]);
for (const words of [
  "smaller text",
  "make the text smaller",
  "text smaller",
  "smaller letters",
  "make the letters smaller",
  "make the writing smaller",
  "decrease the text size",
])
  FIXED.push([{ kind: "textSize", size: "smaller" }, [words]]);
for (const { value, label } of GEOMETRY_TEXT_SIZES) {
  const name = label.toLowerCase();
  FIXED.push([
    { kind: "textSize", size: value },
    [
      `text size ${name}`,
      `make the text ${name}`,
      `set the text size to ${name}`,
      `make the text size ${name}`,
      `${name} text`,
    ],
  ]);
}
FIXED.push(
  [
    { kind: "snapping", which: "grid", on: true },
    [
      "snap to grid",
      "snap to the grid",
      "snap to gridlines",
      "snap to the gridlines",
      "grid snapping on",
      "snap to grid on",
      "turn on grid snapping",
      "turn on snap to grid",
      "turn on snapping to the grid",
    ],
  ],
  [
    { kind: "snapping", which: "grid", on: false },
    [
      "grid snapping off",
      "snap to grid off",
      "turn off grid snapping",
      "turn off snap to grid",
      "turn off snapping to the grid",
      "don't snap to the grid",
      "dont snap to the grid",
      "stop snapping to the grid",
    ],
  ],
  [{ kind: "snapping", which: "sides", on: true }, ["integer sides on", "turn on integer sides", "integer sides"]],
  [{ kind: "snapping", which: "sides", on: false }, ["integer sides off", "turn off integer sides"]],
  [
    { kind: "snapping", which: "angles", on: true },
    [
      "integer angles on",
      "integer angles",
      "turn on integer angles",
      "whole number angles on",
      "whole angles on",
      "turn on whole number angles",
      "snap to whole degrees",
      "snap the angles",
    ],
  ],
  [
    { kind: "snapping", which: "angles", on: false },
    [
      "integer angles off",
      "turn off integer angles",
      "whole number angles off",
      "whole angles off",
      "turn off whole number angles",
    ],
  ],
);
FIXED.push(
  [
    { kind: "halves", on: true },
    [
      "show the two angles",
      "show the half angles",
      "show the halves",
      "show both angles",
      "show the two halves",
      "show the new angles",
    ],
  ],
  [
    { kind: "halves", on: false },
    ["hide the two angles", "hide the half angles", "hide the halves", "hide both angles", "hide the two halves"],
  ],
);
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

const UNITS: Record<string, LengthUnit> = {
  millimeters: "mm",
  millimetres: "mm",
  centimeters: "cm",
  centimetres: "cm",
  meters: "m",
  metres: "m",
  kilometers: "km",
  kilometres: "km",
  inches: "in",
  feet: "ft",
  yards: "yd",
  miles: "mi",
};

const P = String.raw`([a-z]\d*['′]*)`;
const TWO = String.raw`(?:side |segment |line |points? )?${P}\s*-?\s*(?:and |to )?${P}`;
/**
 * Constructions, measuring and moving shapes, said: "the midpoint of AB",
 * "bisect angle B", "a line through C parallel to AB", "measure A to C",
 * "rotate 90 degrees clockwise", "reflect across AB", "translate by 3, 2",
 * "use centimeters". Null when it isn't one of these.
 */
function toolSaid(said: string): { command: GeometryCommand } | { error: string } | null {
  const up = (letter: string) => letter.toUpperCase().replace(/'/g, "′");
  const command = (c: GeometryCommand) => ({ command: c });
  const lead = String.raw`^(?:(?:add|draw|make|find|construct|put|show|show me)\s+)?(?:the\s+|a\s+|an\s+)?`;
  let m = new RegExp(`${lead}midpoint (?:of|between) ${TWO}$`).exec(said);
  if (m) return command({ kind: "construct", what: "midpoint", points: [up(m[1]!), up(m[2]!)] });
  m =
    new RegExp(`${lead}perpendicular bisector (?:of|for) ${TWO}$`).exec(said) ??
    new RegExp(`^bisect ${TWO}$`).exec(said);
  if (m) return command({ kind: "construct", what: "perpendicularBisector", points: [up(m[1]!), up(m[2]!)] });
  m =
    new RegExp(`^bisect (?:the )?angle (?:at )?${P}$`).exec(said) ??
    new RegExp(`${lead}(?:angle )?bisector (?:of|for) (?:the )?angle (?:at )?${P}$`).exec(said) ??
    new RegExp(`${lead}angle bisector (?:of|at|for) ${P}$`).exec(said);
  if (m) return command({ kind: "construct", what: "angleBisector", points: [up(m[1]!)] });
  m =
    new RegExp(`^bisect (?:the )?angle ${P}\\s*${P}\\s*${P}$`).exec(said) ??
    new RegExp(`${lead}(?:angle )?bisector (?:of|for) (?:the )?angle ${P}\\s*${P}\\s*${P}$`).exec(said);
  if (m) return command({ kind: "construct", what: "angleBisector", points: [up(m[2]!)] });
  // "a line through C parallel to AB", "parallel to AB through C", "a perpendicular to AB through C".
  m = new RegExp(`${lead}(?:line )?through ${P} (parallel|perpendicular) to ${TWO}$`).exec(said);
  if (m)
    return command({
      kind: "through",
      what: m[2] as "parallel" | "perpendicular",
      through: up(m[1]!),
      line: [up(m[3]!), up(m[4]!)],
    });
  m = new RegExp(`${lead}(?:line )?(parallel|perpendicular)(?: line)? to ${TWO} through ${P}$`).exec(said);
  if (m)
    return command({
      kind: "through",
      what: m[1] as "parallel" | "perpendicular",
      through: up(m[4]!),
      line: [up(m[2]!), up(m[3]!)],
    });
  // Measuring: "measure AC", "measure A to C", "how long is AC", "the distance from A to C", "measure angle ABC".
  m = new RegExp(`^(?:measure|what is|whats|what's) (?:the )?angle ${P}\\s*${P}\\s*${P}$`).exec(said);
  if (m) return command({ kind: "measure", points: [up(m[1]!), up(m[2]!), up(m[3]!)] });
  m =
    new RegExp(`^(?:measure|how long is|how far is|what is the length of|whats the length of) (?:from )?${TWO}$`).exec(
      said,
    ) ?? new RegExp(`^(?:what is |whats |what's )?the distance (?:from|between) ${TWO}$`).exec(said);
  if (m) return command({ kind: "measure", points: [up(m[1]!), up(m[2]!)] });
  // Turning: "rotate 90 degrees", "turn it 45 degrees clockwise", "rotate a quarter turn".
  m =
    /^(?:rotate|turn)(?: it| this| the shape)?(?: by)? (.+?)(?: degrees?)?(?: (clockwise|counterclockwise|anticlockwise|counter clockwise|to the right|to the left|right|left))?$/.exec(
      said,
    );
  if (m) {
    const degrees =
      m[1] === "a quarter turn" || m[1] === "a quarter" ? 90 : m[1] === "a half turn" ? 180 : length(m[1]!);
    if (degrees === null || degrees >= 360)
      return { error: "Say how far to turn it, like “rotate 90 degrees” or “rotate 45 degrees clockwise”." };
    const clockwise = m[2] === "clockwise" || m[2] === "to the right" || m[2] === "right";
    return command({ kind: "rotate", degrees: clockwise ? -degrees : degrees });
  }
  m = new RegExp(`^(?:reflect|flip)(?: it| this| the shape)? (?:over|across|in) (?:the )?${TWO}$`).exec(said);
  if (m) return command({ kind: "reflect", across: { side: [up(m[1]!), up(m[2]!)] } });
  // Sliding: "translate by 3, 2", "slide it 3 right and 2 up", "move it 2 left".
  m = /^(?:translate|slide|shift)(?: it| this| the shape)?(?: by)? (.+)$/.exec(said);
  if (m && !/\b(right|left|up|down)\b/.test(said)) {
    // Two numbers, each maybe several words ("negative one half"): the first split where both read.
    const words = m[1]!.split(" ").filter((w) => w !== "and" && w !== "comma");
    for (let i = 1; i < words.length; i++) {
      const [dx, dy] = [signed(words.slice(0, i).join(" ")), signed(words.slice(i).join(" "))];
      if (dx !== null && dy !== null) return command({ kind: "translate", dx, dy });
    }
    return { error: "Say how far across and up, like “translate by 3, 2”." };
  }
  m =
    /^(?:slide|move|shift|translate)(?: it| this| the shape)? (.+?) (right|left|up|down)(?: and (.+?) (right|left|up|down))?$/.exec(
      said,
    );
  if (m) {
    let dx = 0;
    let dy = 0;
    for (const [amountWords, way] of [
      [m[1], m[2]],
      [m[3], m[4]],
    ]) {
      if (!amountWords || !way) continue;
      const n = length(amountWords);
      if (n === null) return { error: "Say how far, like “slide it 3 right and 2 up”." };
      if (way === "right") dx += n;
      else if (way === "left") dx -= n;
      else if (way === "up") dy += n;
      else dy -= n;
    }
    return command({ kind: "translate", dx, dy });
  }
  m = /^(?:use|units?|lengths? in|measure in|make (?:it|the units?)) ?(?:in )?(\w+)$/.exec(said);
  if (m && UNITS[m[1]!]) return command({ kind: "units", unit: UNITS[m[1]!]! });
  return null;
}

/** How many arcs or ticks, as heard ("two" is often heard as "to"). */
const MARK_COUNTS: Record<string, number> = {
  no: 0,
  a: 1,
  an: 1,
  one: 1,
  "1": 1,
  two: 2,
  to: 2,
  too: 2,
  "2": 2,
  three: 3,
  "3": 3,
};
const COUNT = String.raw`(no|an?|one|two|to|too|three|[123])`;
const ARCS = String.raw`(?:arcs?|arks?)`;
const TICKS = String.raw`(?:tick marks?|ticks?|hash marks?)`;
const ANGLE_AT = String.raw`(?:the )?angle (?:at )?([a-z]\d*)`;
const SIDE_OF = String.raw`(?:the )?(?:side )?([a-z]\d*)\s*-?\s*([a-z]\d*)`;

/**
 * Arcs on an angle or tick marks on a side, chosen by hand: "mark angle B with
 * 2 arcs", "put 1 tick on side AB", "give AB two tick marks", "take the arcs off
 * angle B", "no ticks on AB", "automatic arcs on angle B". Null when it isn't one.
 */
function handMarkSaid(said: string): { command: GeometryCommand } | null {
  const mark = (which: "side" | "angle", name: string, count: number | null) => ({
    command: { kind: "handMark", which, name: name.toUpperCase(), count } as GeometryCommand,
  });
  for (const [which, marks, part] of [
    ["angle", ARCS, ANGLE_AT],
    ["side", TICKS, SIDE_OF],
  ] as const) {
    const name = (m: RegExpExecArray, from: number) => (which === "angle" ? m[from]! : `${m[from]!}${m[from + 1]!}`);
    // "mark angle B with 2 arcs", "give side AB one tick".
    let m = new RegExp(`^(?:mark|give) ${part} (?:with )?${COUNT} ${marks}$`).exec(said);
    if (m) return mark(which, name(m, 1), MARK_COUNTS[m[which === "angle" ? 2 : 3]!]!);
    // "put 2 arcs on angle B", "1 tick on AB", "no ticks on side AB".
    m = new RegExp(`^(?:(?:put|add|draw|mark) )?${COUNT} ${marks} (?:on|at|in|to) ${part}$`).exec(said);
    if (m) return mark(which, name(m, 2), MARK_COUNTS[m[1]!]!);
    // "take the arcs off angle B", "remove the ticks from AB".
    m = new RegExp(`^(?:take|remove|erase|delete) (?:the )?${marks} (?:off|from) ${part}$`).exec(said);
    if (m) return mark(which, name(m, 1), 0);
    // "automatic arcs on angle B", "reset the ticks on AB".
    m = new RegExp(`^(?:automatic|auto|reset(?: the)?) ${marks} (?:on|at|for) ${part}$`).exec(said);
    if (m) return mark(which, name(m, 1), null);
  }
  return null;
}

const EXTRA_WORDS: Record<string, TriangleExtra> = {
  centroid: "centroid",
  circumcenter: "circumcenter",
  circumcentre: "circumcenter",
  incenter: "incenter",
  incentre: "incenter",
  orthocenter: "orthocenter",
  orthocentre: "orthocenter",
  medians: "medians",
  altitudes: "altitudes",
  heights: "altitudes",
  "squares on the sides": "squares",
  "squares on its sides": "squares",
  "the squares on the sides": "squares",
  squares: "squares",
};

/**
 * Phase 5's commands, said: circles ("add a circle with radius 3", "make the
 * radius 4"), a triangle's centers and lines ("show the centroid", "draw the
 * medians", "draw squares on the sides", "hide the altitudes"), dilating
 * ("dilate by 2 from point A") and comparing ("are they similar").
 */
function moreSaid(said: string): { command: GeometryCommand } | { error: string } | null {
  const command = (c: GeometryCommand) => ({ command: c });
  let m = /^(?:add|draw|make|put|create)?\s*(?:a |another )?circle(?: (?:with|of) (?:a )?radius(?: of)? (.+))?$/.exec(
    said,
  );
  if (m) {
    if (!m[1]) return command({ kind: "circle" });
    const r = length(m[1]);
    return r === null
      ? { error: "Say the radius as a number, like “add a circle with radius 3”." }
      : command({ kind: "circle", radius: r });
  }
  m = /^(?:make|set|change) (?:the |its )?radius(?: to| equal to)? (.+)$/.exec(said);
  if (m) {
    const r = length(m[1]!);
    return r === null
      ? { error: "Say the radius as a number, like “make the radius 4”." }
      : command({ kind: "radius", value: r });
  }
  m = /^(?:show|find|draw|add|construct|mark|show me) (?:the |its |all the )?(.+)$/.exec(said);
  if (m && EXTRA_WORDS[m[1]!]) return command({ kind: "extra", extra: EXTRA_WORDS[m[1]!]!, on: true });
  m = /^(?:hide|remove|take off|delete|erase) (?:the |its )?(.+)$/.exec(said);
  if (m && EXTRA_WORDS[m[1]!]) return command({ kind: "extra", extra: EXTRA_WORDS[m[1]!]!, on: false });
  m =
    /^(?:dilate|enlarge)(?: it| this| the shape)?(?: by)?(?: a (?:scale )?factor of)? (.+?)(?: (?:from|about|centered at|with center) (?:the )?(?:point )?([a-z]\d*['′]*))?$/.exec(
      said,
    );
  if (m) {
    const k = length(m[1]!);
    if (k === null) return { error: "Say the scale factor, like “dilate by 2” or “dilate by one half from point A”." };
    return command({ kind: "dilate", factor: k, ...(m[2] ? { from: m[2].toUpperCase().replace(/'/g, "′") } : {}) });
  }
  if (
    /^(?:compare(?: them| the shapes| the two shapes)?|are (?:they|these|the shapes|the two shapes) (?:similar|congruent|the same)|is it similar|is it congruent)$/.test(
      said,
    )
  )
    return command({ kind: "compare" });
  return null;
}

/** A number said, maybe negative: "3", "negative 2", "minus one half", "-2". */
function signed(words: string): number | null {
  const t = words.trim().replace(/^(?:negative|minus)\s+/, "-");
  if (t.startsWith("-")) {
    const n = length(t.slice(1));
    return n === null ? (t === "-0" ? 0 : null) : -n;
  }
  if (t === "0" || t === "zero") return 0;
  return length(t);
}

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
  const color = colorCommandName(said);
  if (color) return { command: { kind: "color", name: color } };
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
  const hand = handMarkSaid(said);
  if (hand) return hand;

  const tool = toolSaid(said);
  if (tool) return tool;
  const more = moreSaid(said);
  if (more) return more;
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
  for (const { heard, repaired } of withAddRepairs(alternatives)) {
    const parsed = parse(cleanUtterance(heard).toLowerCase().replace(/[,;:]/g, "").replace(/\s+/g, " ").trim());
    if (!parsed || (repaired && !("command" in parsed))) continue;
    if ("command" in parsed) return { kind: "command", command: parsed.command, heard };
    failed ??= { kind: "error", heard, message: parsed.error };
  }
  return failed;
}
