/**
 * Named colours. Every colour the UI offers has a spoken name, so colour is
 * never the only way information is conveyed (WCAG 1.4.1).
 */
export interface NamedColor {
  readonly name: string;
  readonly value: string;
}

export const STROKE_COLORS: readonly NamedColor[] = [
  { name: "black", value: "#1e1e1e" },
  { name: "red", value: "#e03131" },
  { name: "green", value: "#2f9e44" },
  { name: "blue", value: "#1971c2" },
  { name: "orange", value: "#f08c00" },
  { name: "purple", value: "#9c36b5" },
];

export const FILL_COLORS: readonly NamedColor[] = [
  { name: "light red", value: "#ffc9c9" },
  { name: "light green", value: "#b2f2bb" },
  { name: "light blue", value: "#a5d8ff" },
  { name: "light yellow", value: "#ffec99" },
  { name: "light purple", value: "#eebefa" },
  { name: "grey", value: "#e9ecef" },
];

const BY_VALUE = new Map([...STROKE_COLORS, ...FILL_COLORS].map((c) => [c.value.toLowerCase(), c.name] as const));

/** A speakable name for a colour, e.g. "blue" or "a custom colour". */
export function colorName(value: string): string {
  return BY_VALUE.get(value.toLowerCase()) ?? "a custom colour";
}
