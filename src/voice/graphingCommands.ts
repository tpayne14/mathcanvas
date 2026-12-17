/**
 * Voice commands in Interactive graphing: placing pieces by saying where they
 * go ("add a closed point at 2, 3", "add a dashed line through 0, 0 and 2, 2",
 * "add a line with slope 2 and y-intercept 4", "add the line y equals 2x plus
 * 4", "add a ray from 3 going left", "shade above the line"), choosing a tool,
 * undo, redo, reading the graph, and "done". Like the board's commands, each is
 * a whole utterance; anything else is turned away with a hint, since words have
 * nowhere to go while the graph fills the screen.
 */
import type { Point, Viewport } from "../doc/types";
import { formatNumber, formatPair } from "../math/format";
import { parseFunction } from "../math/functions";
import { clipLine, lineLatex } from "../math/pieces";
import { speakLatex } from "../math/speech";
import { cleanUtterance, spokenNumber, withAddRepairs, type Resolved } from "./commands";
import { spokenToLatex } from "./spokenMath";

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
      /** More to say once it's placed: the equation of a line said by its slope, or that it's off the view. */
      readonly note?: string;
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

const VERB = String.raw`(?:(?:add|put|place|plot|draw|make|mark|graph|create|insert)\s+)?(?:(?:an?|the|another)\s+)?`;
const POINT = new RegExp(
  String.raw`^${VERB}(open|closed|filled|solid|empty|hollow)?\s*(?:point|dot|circle)\s+(?:at\s+|on\s+)?(.+)$`,
  "i",
);
/** "add a dashed vertical line …": how it looks and which way it goes, what it is, then the rest. */
const LINE = new RegExp(
  String.raw`^${VERB}((?:(?:dashed|dotted|solid|vertical|horizontal)\s+)*)(line segment|segment|line)(?:\s+(.*))?$`,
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
const SPLIT_POINTS = /\s+(?:and|to|through|&)\s+/gi;

/** Where a line said by its two points goes: through them ("through", "at"), or between them (a segment). */
const PREPOSITION =
  /^(passing through|going through|that goes through|that passes through|through|at|from|between|connecting|joining)\s+(.+)$/i;
const BETWEEN = /^(?:from|between|connecting|joining)$/i;

/** The standard view, when none is given. */
const STANDARD_VIEW: Viewport = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

// ---------------------------------------------------------------- numbers

/** Words for a number or numbers: digits, "negative 2", "one half"; commas, brackets and "comma" are spaces. */
function words(text: string): string[] {
  return (
    text
      .replace(/[()[\]]/g, " ")
      .replace(/,/g, " ")
      .replace(/\bcomma\b/gi, " ")
      .trim()
      .split(/\s+/)
      // "zero two" can come back as "02": no number starts with a 0 like that, so it's two.
      .flatMap((w) => (/^0\d$/.test(w) ? ["0", w.slice(1)] : [w]))
      .filter(Boolean)
  );
}

/** "one and a half" (1½): spokenNumber reads only plain numbers and fractions. */
function mixedNumber(said: string): number | null {
  const math = spokenToLatex(said);
  const m = math.ok ? /^(-?)(\d+)\\frac\{(\d+)\}\{(\d+)\}$/.exec(math.latex.replace(/\s/g, "")) : null;
  return m ? (m[1] ? -1 : 1) * (Number(m[2]) + Number(m[3]) / Number(m[4])) : null;
}

/** Words a recognizer writes for a number said on its own ("slope of to"). */
const SOUNDS_LIKE: [RegExp, string][] = [
  [/\b(?:to|too)\b/gi, "2"],
  [/\b(?:for|fore)\b/gi, "4"],
  [/\bwon\b/gi, "1"],
  [/\bate\b/gi, "8"],
];

/** One number, said any way spokenNumber reads, or as a mixed number or a word that sounds like one. */
function oneNumber(text: string): number | null {
  const said = words(text).join(" ");
  if (!said) return null;
  const n = spokenNumber(said) ?? mixedNumber(said);
  if (n !== null) return n;
  const heard = SOUNDS_LIKE.reduce((s, [pattern, digit]) => s.replace(pattern, digit), said);
  return heard === said ? null : spokenNumber(heard);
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

/** A point named in a line command: "0, 2", "the point (0, 2)", "point 0 2", "the origin". */
function pointIn(text: string): Point | null {
  const said = text.trim();
  if (/^(?:the\s+)?origin$/i.test(said)) return { x: 0, y: 0 };
  // "point 2 4" is the point (2, 4), not 0.2 and 4.
  const named = /^(?:the\s+)?points?\s+(.+)$/i.exec(said);
  return (named && spokenPair(named[1]!)) || spokenPair(said);
}

/** Two points, with "and" or "to" between them ("0, 2 and 2, 4", "(1, 1) to (4, 3)"): the first split that reads. */
function twoPoints(text: string): [Point, Point] | null {
  for (const m of text.matchAll(SPLIT_POINTS)) {
    const a = pointIn(text.slice(0, m.index));
    const b = a && pointIn(text.slice(m.index + m[0].length));
    if (a && b) return [a, b];
  }
  return null;
}

/** Floating-point dust taken off: 3.9999999999 is 4. */
const tidy = (n: number) => {
  const r = Math.round(n * 1e9) / 1e9;
  return r === 0 ? 0 : r;
};
/** The smallest whole step across that makes a whole step up, for a slope like 2/3 (3). 1 if there's none small. */
function denominator(slope: number): number {
  for (let q = 1; q <= 12; q++) if (Math.abs(slope * q - Math.round(slope * q)) < 1e-6) return q;
  return 1;
}

// ---------------------------------------------------------------- lines

type Placed = { readonly a: Point; readonly b: Point } | { readonly error: string };

/** Whether a point is strictly inside the view (0), on its edge (1), or off it (2). */
function placeIn(p: Point, v: Viewport): number {
  const eps = 1e-9;
  if (p.x < v.xMin - eps || p.x > v.xMax + eps || p.y < v.yMin - eps || p.y > v.yMax + eps) return 2;
  return p.x > v.xMin + eps && p.x < v.xMax - eps && p.y > v.yMin + eps && p.y < v.yMax - eps ? 0 : 1;
}

/**
 * The second point to place a line by, from `p` and its smallest whole `step`
 * along the line (3 across and 2 up for a slope of 2/3): whole numbers where it
 * can, on the view where it can, and about 2 across (as a line dragged in is) so
 * both points are easy to grab.
 */
function partner(p: Point, step: Point, v: Viewport): Point {
  const width = v.xMax - v.xMin;
  const height = v.yMax - v.yMin;
  const corners = [v.xMin, v.xMax].flatMap((x) => [v.yMin, v.yMax].map((y) => Math.hypot(x - p.x, y - p.y)));
  const most = Math.min(2000, Math.ceil(Math.max(...corners) / Math.hypot(step.x, step.y)) + 2);
  const options: { at: Point; rank: number[] }[] = [];
  for (let k = 1; k <= most; k++) {
    for (const s of [k, -k]) {
      const at = { x: tidy(p.x + s * step.x), y: tidy(p.y + s * step.y) };
      const far = step.x ? Math.abs(s * step.x) >= width / 10 : Math.abs(s * step.y) >= height / 10;
      options.push({ at, rank: [placeIn(at, v), far ? 0 : 1, k, s > 0 ? 0 : 1] });
    }
  }
  options.sort((m, n) => {
    const i = m.rank.findIndex((r, j) => r !== n.rank[j]);
    return i < 0 ? 0 : m.rank[i]! - n.rank[i]!;
  });
  return options[0]!.at;
}

/** What a line is said to be like: its slope, where it crosses each axis, and points it goes through. */
interface Facts {
  slope?: number | "undefined";
  yIntercept?: number;
  xIntercept?: number;
  points: Point[];
}

const samePlace = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;

/** The line those facts make, or what's missing or doesn't fit. */
function lineFromFacts(f: Facts, v: Viewport): Placed {
  const known: Point[] = [];
  const add = (p: Point) => {
    if (!known.some((q) => samePlace(p, q))) known.push(p);
  };
  if (f.yIntercept !== undefined) add({ x: 0, y: f.yIntercept });
  f.points.forEach(add);
  if (f.xIntercept !== undefined) add({ x: f.xIntercept, y: 0 });
  const first = known[0];

  if (f.slope === "undefined") {
    if (!first || (f.yIntercept !== undefined && known.length === 1))
      return {
        error:
          "A line with an undefined slope goes straight up and down, so it has no y-intercept. Say where it crosses the x-axis instead, like “add a vertical line at x equals 3”.",
      };
    const off = known.find((p) => p.x !== first.x);
    if (off)
      return {
        error: `A line with an undefined slope through ${formatPair(first.x, first.y)} can't go through ${formatPair(off.x, off.y)}: they aren't straight above each other.`,
      };
    return { a: first, b: partner(first, { x: 0, y: 1 }, v) };
  }
  if (f.slope !== undefined) {
    const slope = f.slope;
    if (!first)
      return {
        error: `Say where it crosses the y-axis too, like “add a line with slope ${formatNumber(slope)} and y-intercept 4”.`,
      };
    const off = known.find((p) => Math.abs(first.y + slope * (p.x - first.x) - p.y) > 1e-9);
    if (off)
      return {
        error: `Those don't make one line: a line with slope ${formatNumber(slope)} through ${formatPair(first.x, first.y)} doesn't go through ${formatPair(off.x, off.y)}.`,
      };
    const q = denominator(slope);
    const rise = slope * q;
    return {
      a: first,
      b: partner(first, { x: q, y: Math.abs(rise - Math.round(rise)) < 1e-6 ? Math.round(rise) : rise }, v),
    };
  }
  if (known.length >= 2) {
    const [a, b] = known as [Point, Point];
    const off = known.find((p) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) > 1e-9);
    if (off) return { error: `Those points aren't all on one line.` };
    return { a, b };
  }
  if (f.yIntercept === 0 && f.xIntercept === 0)
    return {
      error: "It crosses both axes at (0, 0): say its slope too, like “add a line with slope 2 through the origin”.",
    };
  return { error: "Say its slope too, like “add a line with slope 2 and y-intercept 4”." };
}

/**
 * The words that say what a line is like, each followed by what it is ("slope
 * of 2", "y-intercept 4", "m = 2", "crosses the x-axis at 3", "through 1, 3").
 * The groups: slope, x-intercept, y-intercept, a point.
 */
const FACT = new RegExp(
  [
    String.raw`\b(?:(slope|gradient|m(?=\s*(?:=|equals\b|is\b|of\b)))`,
    String.raw`((?:x|ex)[\s-]*intercept|x[\s-]*int\b|cross(?:es|ing)? the x[\s-]*axis(?:\s+at)?)`,
    String.raw`((?:y|why)[\s-]*intercept|y[\s-]*int\b|intercept|cross(?:es|ing)? the y[\s-]*axis(?:\s+at)?|b(?=\s*(?:=|equals\b|is\b|of\b)))`,
    String.raw`(passing through|going through|goes through|passes through|through|containing))(?![\w-])`,
  ].join("|"),
  "gi",
);
/** "an undefined slope", "no slope": said as one fact, "slope undefined". */
const UNDEFINED_SLOPE =
  /\b(?:an?\s+)?(?:undefined|infinite|vertical)\s+(?:slope|gradient)\b|\bno\s+(?:slope|gradient)\b/gi;
const UNDEFINED = /^(?:undefined|infinite|infinity|vertical|none)$/i;
/** Words between one fact and the next that say nothing: "slope of 2 and a y-intercept …". */
const TRAIL = /(?:[\s,;:]|\b(?:and|also|with|a|an|the|its|it|that|which|has|having|where|whose|is)\b)+$/i;
const LEAD = /^(?:[\s,;:=]|\b(?:of|is|are|equals|equal to|at|to be|being)\b)+/i;

/** The facts said about a line, or what couldn't be read. Null: no slope or intercept was said. */
function readFacts(text: string): Facts | { error: string } | null {
  const said = text.replace(UNDEFINED_SLOPE, "slope undefined");
  const keys = [...said.matchAll(FACT)];
  if (!keys.some((k) => !k[4])) return null;
  const facts: Facts = { points: [] };
  // Before the first fact: nothing ("with a"), or a point ("at 1, 3 with slope 2").
  const before = said.slice(0, keys[0]!.index).replace(TRAIL, "").trim();
  if (before) {
    const at = /^(?:at|on)\s+(.+)$/i.exec(before);
    const p = at ? pointIn(at[1]!) : null;
    if (!p) return { error: `Couldn't read “${before}”. Say it like “add a line with slope 2 and y-intercept 4”.` };
    facts.points.push(p);
  }
  for (const [i, key] of keys.entries()) {
    const end = keys[i + 1]?.index ?? said.length;
    const value = said
      .slice(key.index + key[0].length, end)
      .replace(TRAIL, "")
      .replace(LEAD, "")
      .trim();
    if (key[1]) {
      const slope = UNDEFINED.test(value) ? "undefined" : oneNumber(value);
      if (slope === null)
        return {
          error: value
            ? `Couldn't read “${value}” as a slope. Say a number, like 2, negative one half or 1.5.`
            : "Say the slope's number, like “slope 2”.",
        };
      facts.slope = slope;
    } else if (key[2] || key[3]) {
      const axis = key[2] ? "x" : "y";
      const n = oneNumber(value);
      const p = n === null ? pointIn(value) : null;
      // "y-intercept at (0, 4)": the point where it crosses.
      const at = n ?? (p && (axis === "x" ? (p.y === 0 ? p.x : null) : p.x === 0 ? p.y : null));
      if (at === null || at === undefined)
        return {
          error: value
            ? `Couldn't read “${value}” as the ${axis}-intercept. Say a number, like 4 or negative 3.`
            : `Say the ${axis}-intercept's number, like “${axis}-intercept 4”.`,
        };
      if (axis === "x") facts.xIntercept = at;
      else facts.yIntercept = at;
    } else {
      // "through 1, 3", or "through 0, 2 and 2, 4 with slope 1".
      const p = pointIn(value);
      const both = p ? [p] : twoPoints(value);
      if (!both) return { error: `Couldn't read “${value}” as a point. Say its x and y, like 1, 3.` };
      facts.points.push(...both);
    }
  }
  return facts;
}

const EQUATION_WORDS = /=|\bequals?\b|\bis equal to\b/i;

/** A straight line's equation ("y equals 2x plus 4", "x = 3", "2x + 3y = 6"), as the line it is. Null: not math. */
function lineFromEquation(text: string, v: Viewport): Placed | null {
  const said = text.replace(/^(?:at|of|for|where|given by|with (?:the )?equation|:)\s*/i, "");
  const math = spokenToLatex(said);
  if (!math.ok || !/[xy]/.test(math.latex)) return null;
  const spoken = speakLatex(math.latex) || math.latex;
  const hint = "Say a straight line's equation, like “add the line y equals 2x plus 4”.";
  const parsed = parseFunction(math.latex);
  if (!parsed.ok) return { error: `Couldn't use ${spoken} as a line. ${hint}` };
  if (parsed.parameters.length)
    return { error: `Say numbers instead of letters like ${parsed.parameters[0]}. ${hint}` };
  if (parsed.inequality)
    return { error: "That's an inequality. Add its line with an equals sign, then say which side to shade." };
  // A straight line is k·x + l·y + c = 0: read k, l and c off three points, then check a few more.
  const level = parsed.level({});
  const c = level(0, 0);
  const k = level(1, 0) - c;
  const l = level(0, 1) - c;
  const straight = [
    [2, 3],
    [-3, 5],
    [7, -4],
    [0.5, 0.25],
  ].every(([x, y]) => {
    const want = k * x! + l * y! + c;
    return Math.abs(level(x!, y!) - want) <= 1e-9 * (1 + Math.abs(want));
  });
  if (!straight || ![k, l, c].every(Number.isFinite) || (!k && !l))
    return { error: `${spoken.charAt(0).toUpperCase()}${spoken.slice(1)} isn't a straight line. ${hint}` };
  if (Math.abs(l) > 1e-12) return lineFromFacts({ slope: tidy(-k / l), yIntercept: tidy(-c / l), points: [] }, v);
  return lineFromFacts({ slope: "undefined", xIntercept: tidy(-c / k), points: [] }, v);
}

/** "add a vertical line at x equals 3", "add a horizontal line through 1, 3", "… at 3". */
function axisLine(direction: "vertical" | "horizontal", text: string, v: Viewport): Placed {
  const said = text.replace(/^(?:at|on|where|passing through|going through|through)\s+/i, "").trim();
  const across = direction === "horizontal";
  const hint = across ? "like “add a horizontal line at y equals 3”" : "like “add a vertical line at x equals 3”";
  if (EQUATION_WORDS.test(said)) {
    const line = lineFromEquation(said, v);
    if (line && "error" in line) return line;
    if (line && (across ? line.a.y === line.b.y : line.a.x === line.b.x)) return line;
    return { error: `That isn't a ${direction} line. Say where it goes, ${hint}.` };
  }
  const p = pointIn(said);
  const n = p ? null : oneNumber(said);
  if (!p && n === null) return { error: `Say where it goes, ${hint}.` };
  const at = p ?? (across ? { x: 0, y: n! } : { x: n!, y: 0 });
  return lineFromFacts({ slope: across ? 0 : "undefined", points: [at] }, v);
}

/** Whether any of a line (or segment) is on the view. */
function onView(shape: "line" | "segment", a: Point, b: Point, v: Viewport): boolean {
  const ends = clipLine(a, b, v);
  if (!ends) return false;
  if (shape === "line") return true;
  const d = { x: b.x - a.x, y: b.y - a.y };
  const t = (p: Point) => ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x * d.x + d.y * d.y);
  const [t0, t1] = [t(ends[0]), t(ends[1])].sort((m, n) => m - n) as [number, number];
  return t1 >= -1e-9 && t0 <= 1 + 1e-9;
}

const round2 = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

/** The line command, with what to say after it's placed: its equation (when its points weren't said), and if it's off the view. */
function lineCommand(
  shape: "line" | "segment",
  dashed: boolean,
  placed: { a: Point; b: Point },
  sayEquation: boolean,
  v: Viewport,
): Parsed {
  const a = { x: round2(placed.a.x), y: round2(placed.a.y) };
  const b = { x: round2(placed.b.x), y: round2(placed.b.y) };
  const notes: string[] = [];
  if (sayEquation) notes.push(`That's ${speakLatex(lineLatex(a, b)) || lineLatex(a, b)}.`);
  if (!onView(shape, a, b, v)) notes.push("It's off the part of the graph on screen: use Move and zoom to find it.");
  const command: GraphingCommand = { kind: "line", shape, dashed, a, b };
  return { command: notes.length ? { ...command, note: notes.join(" ") } : command };
}

const LINE_HINT = "like “add a line through 0, 2 and 2, 4” or “add a line with slope 2 and y-intercept 4”";

/** A line, segment or (on a number line) a stretch between two numbers. */
function parseLine(look: string, word: string, rest: string, numberLine: boolean, v: Viewport): Parsed {
  const dashed = /dashed|dotted/i.test(look);
  const direction = /vertical/i.test(look) ? "vertical" : /horizontal/i.test(look) ? "horizontal" : null;
  const segment = /segment/i.test(word);
  const said = rest.trim();
  const facts = said ? readFacts(said) : null;

  if (numberLine) {
    const m = PREPOSITION.exec(said);
    if (!m || direction || facts || EQUATION_WORDS.test(said))
      return { error: "On a number line, say two numbers, like “add a segment from negative 2 to 5”." };
    const ends = m[2]!.split(SPLIT_POINTS);
    const [from, to] = ends.length === 2 ? ends.map(oneNumber) : [null, null];
    if (from === null || to === null || from === undefined || to === undefined || from === to)
      return { error: "Say two different numbers, like “add a segment from negative 2 to 5”." };
    return { command: { kind: "lineSegment", from: Math.min(from, to), to: Math.max(from, to) } };
  }

  if (!said) return { error: `Say where the ${segment ? "segment" : "line"} goes, ${LINE_HINT}.` };
  if (facts) {
    if ("error" in facts) return facts;
    if (segment) return { error: "A segment needs its two ends, like “add a segment from 0, 2 to 2, 4”." };
    if (direction) {
      const slope = direction === "horizontal" ? 0 : "undefined";
      if (facts.slope !== undefined && facts.slope !== slope)
        return { error: `A ${direction} line's slope is ${slope === 0 ? "0" : "undefined"}.` };
      facts.slope = slope;
    }
    const placed = lineFromFacts(facts, v);
    return "error" in placed ? placed : lineCommand("line", dashed, placed, true, v);
  }
  if (direction) {
    if (segment) return { error: "A segment needs its two ends, like “add a segment from 0, 2 to 2, 4”." };
    const placed = axisLine(direction, said, v);
    return "error" in placed ? placed : lineCommand("line", dashed, placed, true, v);
  }
  if (EQUATION_WORDS.test(said)) {
    const placed = lineFromEquation(said, v);
    if (placed && "error" in placed) return placed;
    if (placed) {
      if (segment) return { error: "A segment needs its two ends, like “add a segment from 0, 2 to 2, 4”." };
      return lineCommand("line", dashed, placed, true, v);
    }
  }
  const m = PREPOSITION.exec(said);
  if (!m) {
    // "add the line 2x + 4", "add the line y > 2x".
    const placed = segment ? null : lineFromEquation(said, v);
    if (placed) return "error" in placed ? placed : lineCommand("line", dashed, placed, true, v);
    return { error: `Say where the ${segment ? "segment" : "line"} goes, ${LINE_HINT}.` };
  }
  const shape = segment || BETWEEN.test(m[1]!) ? "segment" : "line";
  const ends = twoPoints(m[2]!);
  if (!ends) return { error: `Say two points, like “add a ${shape} ${m[1]!.toLowerCase()} 0, 2 and 2, 4”.` };
  const [a, b] = ends;
  if (samePlace(a, b))
    return { error: `A ${shape} needs two different points, and both were ${formatPair(a.x, a.y)}.` };
  return lineCommand(shape, dashed, { a, b }, false, v);
}

// ---------------------------------------------------------------- everything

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

function parse(text: string, numberLine: boolean, view: Viewport): Parsed {
  const fixed = PHRASES.get(text.toLowerCase().replace(/[,;:]/g, "").replace(/\s+/g, " ").trim());
  if (fixed) return { command: fixed };

  let m = RAY.exec(text);
  if (m) {
    if (!numberLine)
      return {
        error:
          "Rays go on a number line. On the coordinate plane, say “add a line through 0, 2 and 2, 4” or “add a segment from 0, 2 to 2, 4”.",
      };
    const at = oneNumber(m[2]!);
    if (at === null) return { error: `Couldn't read “${m[2]}” as a number.` };
    const toward = (m[3]?.toLowerCase() as "left" | "right" | undefined) ?? "right";
    return { command: { kind: "ray", at, open: isOpen(m[1]), toward } };
  }
  m = LINE.exec(text);
  if (m) return parseLine(m[1] ?? "", m[2]!, m[3] ?? "", numberLine, view);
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
 * guesses are tried too. Null when no guess is a command. `view` is what the
 * graph shows, so a line said by its slope is placed by points on it.
 */
export function graphingCommand(
  alternatives: readonly string[],
  numberLine: boolean,
  view: Viewport = STANDARD_VIEW,
): Resolved<GraphingCommand> | null {
  let failed: Resolved<GraphingCommand> | null = null;
  for (const { heard, repaired } of withAddRepairs(alternatives)) {
    const parsed = parse(cleanUtterance(heard), numberLine, view);
    if (!parsed || (repaired && !("command" in parsed))) continue;
    if ("command" in parsed) return { kind: "command", command: parsed.command, heard };
    failed ??= { kind: "error", heard, message: parsed.error };
  }
  return failed;
}
