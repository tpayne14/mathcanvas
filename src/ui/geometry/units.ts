import { GEOMETRY_TEXT_SIZES } from "../../doc/factories";
import { LENGTH_UNITS, type LengthUnit } from "../../doc/types";
import { UNIT_WORDS } from "../../math/geoDescribe";

/** The units a geometry's lengths can be in, for a select: none, then each by name. */
export const UNIT_OPTIONS: { value: LengthUnit | ""; label: string }[] = [
  { value: "", label: "None" },
  ...LENGTH_UNITS.map((u) => ({
    value: u,
    label: `${UNIT_WORDS[u].charAt(0).toUpperCase()}${UNIT_WORDS[u].slice(1)} (${u})`,
  })),
];

/** A geometry's text size choices, for a select, with the current size too if it's none of them (set in a file). */
export function textSizeOptions(current: number): { value: string; label: string }[] {
  const options = GEOMETRY_TEXT_SIZES.map((c) => ({ value: String(c.value), label: c.label }));
  return GEOMETRY_TEXT_SIZES.some((c) => c.value === current)
    ? options
    : [...options, { value: String(current), label: String(current) }];
}
