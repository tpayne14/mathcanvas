/**
 * Named colors. Every color the UI offers has a spoken name, so color is
 * never the only way information is conveyed (WCAG 1.4.1).
 *
 * The palette is Excalidraw's: black and white, then twelve hues in five shades
 * (open-color shades 0, 2, 4, 6 and 8, and Radix bronze for brown).
 */
import type { NoteColor } from "./types";

export interface NamedColor {
  readonly name: string;
  readonly value: string;
}

export interface Hue {
  readonly name: string;
  /** Lightest first. Strokes use the darkest by default, fills the second lightest. */
  readonly shades: readonly NamedColor[];
}

const PREFIXES = ["very light", "light", "medium", "bright", ""] as const;

function hue(name: string, values: readonly string[], names?: readonly string[]): Hue {
  return {
    name,
    shades: values.map((value, i) => ({
      value,
      name: names?.[i] ?? `${PREFIXES[i]} ${name}`.trim(),
    })),
  };
}

export const BLACK: NamedColor = { name: "black", value: "#1e1e1e" };
export const WHITE: NamedColor = { name: "white", value: "#ffffff" };

export const HUES: readonly Hue[] = [
  hue(
    "gray",
    ["#f8f9fa", "#e9ecef", "#ced4da", "#868e96", "#343a40"],
    ["very light gray", "light gray", "gray", "dark gray", "charcoal"],
  ),
  hue(
    "brown",
    ["#f8f1ee", "#eaddd7", "#d2bab0", "#a18072", "#846358"],
    ["very light brown", "light brown", "tan", "brown", "dark brown"],
  ),
  hue("red", ["#fff5f5", "#ffc9c9", "#ff8787", "#fa5252", "#e03131"]),
  hue("pink", ["#fff0f6", "#fcc2d7", "#f783ac", "#e64980", "#c2255c"]),
  hue("purple", ["#f8f0fc", "#eebefa", "#da77f2", "#be4bdb", "#9c36b5"]),
  hue("violet", ["#f3f0ff", "#d0bfff", "#9775fa", "#7950f2", "#6741d9"]),
  hue("blue", ["#e7f5ff", "#a5d8ff", "#4dabf7", "#228be6", "#1971c2"]),
  hue("cyan", ["#e3fafc", "#99e9f2", "#3bc9db", "#15aabf", "#0c8599"]),
  hue("teal", ["#e6fcf5", "#96f2d7", "#38d9a9", "#12b886", "#099268"]),
  hue("green", ["#ebfbee", "#b2f2bb", "#69db7c", "#40c057", "#2f9e44"]),
  // The darkest "yellow" looks orange (it's Excalidraw's orange quick pick), so it's named that.
  hue(
    "yellow",
    ["#fff9db", "#ffec99", "#ffd43b", "#fab005", "#f08c00"],
    ["very light yellow", "light yellow", "medium yellow", "bright yellow", "orange"],
  ),
  hue(
    "orange",
    ["#fff4e6", "#ffd8a8", "#ffa94d", "#fd7e14", "#e8590c"],
    ["very light orange", "light orange", "medium orange", "bright orange", "dark orange"],
  ),
];

const shade = (hueName: string, index: number): NamedColor => HUES.find((h) => h.name === hueName)!.shades[index]!;

/** The quick picks for lines, pen and text, as in Excalidraw. */
export const STROKE_COLORS: readonly NamedColor[] = [
  BLACK,
  shade("red", 4),
  shade("green", 4),
  shade("blue", 4),
  shade("yellow", 4),
  // Kept for boards (and graph curves) that already use it.
  shade("purple", 4),
];

/**
 * The Highlighter's quick picks (the owner's request, 1 December 2026): a marker's bright colors, which stay
 * light when drawn see-through over writing. Yellow first, the one it starts with.
 */
export const HIGHLIGHTER_COLORS: readonly NamedColor[] = [
  shade("yellow", 2),
  shade("green", 2),
  shade("blue", 2),
  shade("pink", 2),
  shade("orange", 2),
];

/** The quick picks for filling shapes, as in Excalidraw (plus "No fill"). */
export const FILL_COLORS: readonly NamedColor[] = [
  shade("red", 1),
  shade("green", 1),
  shade("blue", 1),
  shade("yellow", 1),
  shade("purple", 1),
  shade("gray", 1),
];

/** Every color in the palette, black and white first. */
export const ALL_COLORS: readonly NamedColor[] = [BLACK, WHITE, ...HUES.flatMap((h) => h.shades)];

const BY_VALUE = new Map(ALL_COLORS.map((c) => [c.value.toLowerCase(), c.name] as const));

/**
 * A color said aloud (owner follow-up, 17 December 2026): "red", "dark green", "light blue", "charcoal", "tan",
 * "black". A shade's own name is found first; a bare hue name (red, blue, green...) is that hue's darkest shade,
 * the one strokes and text use (yellow's is its bright shade, since the darkest "yellow" is the orange). Null when
 * the words name no color.
 */
export function colorByName(said: string): NamedColor | null {
  const words = said
    .toLowerCase()
    .replace(/\bcolou?r\b/g, "")
    .replace(/\bgrey\b/g, "gray")
    .replace(/\s+/g, " ")
    .trim();
  if (!words) return null;
  const hue = HUES.find((h) => h.name === words);
  if (hue) return hue.name === "yellow" ? hue.shades[3]! : hue.shades[4]!;
  const exact = ALL_COLORS.find((c) => c.name === words);
  if (exact) return exact;
  // "dark green" is the hue's darkest shade, the same as "green".
  const dark = /^dark (\w+)$/.exec(words);
  return dark ? colorByName(dark[1]!) : null;
}

/** The names a person can say, for the help and the polite answer to a color the app doesn't know. */
export const SPOKEN_COLOR_EXAMPLES = "black, red, orange, yellow, green, blue, purple, pink, brown or gray";

/** A speakable name for a color, e.g. "blue" or "a custom color". */
export function colorName(value: string): string {
  return BY_VALUE.get(value.toLowerCase()) ?? "a custom color";
}

export interface NamedWidth {
  readonly name: string;
  readonly value: number;
}

/**
 * Line widths, with plain names. The pen draws 4.25 times these across (0.75 is about 3 board units, 1.5 about 6,
 * 3 about 13). They stepped down from 1, 2 and 4 on 17 December 2026 (owner item 60); strokes drawn at the old
 * widths keep them, so a width not in this list is still drawn as stored.
 */
export const STROKE_WIDTHS: readonly NamedWidth[] = [
  { name: "thin", value: 0.75 },
  { name: "medium", value: 1.5 },
  { name: "thick", value: 3 },
];

/** A speakable name for a line width, e.g. "thick" or "3 wide". */
export function widthName(value: number): string {
  return STROKE_WIDTHS.find((w) => w.value === value)?.name ?? `${value} wide`;
}

export interface NamedNoteColor {
  readonly id: NoteColor;
  /** What is said and shown for it: "yellow". */
  readonly name: string;
  /** The card's fill. Light shades, so the dark ink (BLACK) reads on every one; the same as `--mc-note-<id>` in tokens.css. */
  readonly value: string;
}

/** The colors of a sticky note, in the order they are offered (the first is a new note's). */
export const NOTE_COLOR_INFO: readonly NamedNoteColor[] = [
  { id: "yellow", name: "yellow", value: "#fff2a8" },
  { id: "pink", name: "pink", value: "#ffd1e3" },
  { id: "blue", name: "blue", value: "#cfe6ff" },
  { id: "green", name: "green", value: "#d3f3d0" },
  { id: "orange", name: "orange", value: "#ffd9b0" },
  { id: "purple", name: "purple", value: "#e3d4ff" },
];

/** A sticky note color's fill and spoken name. */
export function noteColor(id: NoteColor): NamedNoteColor {
  return NOTE_COLOR_INFO.find((c) => c.id === id) ?? NOTE_COLOR_INFO[0]!;
}
