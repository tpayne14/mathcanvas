/**
 * Named colors. Every color the UI offers has a spoken name, so color is
 * never the only way information is conveyed (WCAG 1.4.1).
 *
 * The palette is Excalidraw's: black and white, then twelve hues in five shades
 * (open-color shades 0, 2, 4, 6 and 8, and Radix bronze for brown).
 */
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

/** A speakable name for a color, e.g. "blue" or "a custom color". */
export function colorName(value: string): string {
  return BY_VALUE.get(value.toLowerCase()) ?? "a custom color";
}

export interface NamedWidth {
  readonly name: string;
  readonly value: number;
}

/** Line widths, as in Excalidraw (thin, bold, extra bold), with plainer names. */
export const STROKE_WIDTHS: readonly NamedWidth[] = [
  { name: "thin", value: 1 },
  { name: "medium", value: 2 },
  { name: "thick", value: 4 },
];

/** A speakable name for a line width, e.g. "thick" or "3 wide". */
export function widthName(value: number): string {
  return STROKE_WIDTHS.find((w) => w.value === value)?.name ?? `${value} wide`;
}
