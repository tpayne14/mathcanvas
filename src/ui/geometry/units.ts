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
