import { isBoxKind, type DocObject } from "./types";

/** Which parts of an object's style the student can change. */
export interface StyleParts {
  readonly stroke: boolean;
  readonly fill: boolean;
  readonly width: boolean;
}

export const NO_STYLE: StyleParts = { stroke: false, fill: false, width: false };

/**
 * Text and equations have a color; lines, arrows and pen strokes add a width;
 * boxes add a fill. A graph's curves, and a geometry's shapes, are colored in
 * their own editors instead.
 */
export function styleParts(obj: DocObject): StyleParts {
  switch (obj.type) {
    case "text":
    case "note":
    case "glossaryCard":
    case "equation":
    case "system":
      return { stroke: true, fill: false, width: false };
    case "freehand":
      return { stroke: true, fill: false, width: true };
    case "shape":
      return { stroke: true, fill: isBoxKind(obj.kind), width: true };
    case "graph":
    case "geometry":
    case "image":
    case "frame":
      return NO_STYLE;
    case "table":
    case "tiles":
    case "xbox":
    case "calculator":
      return { stroke: true, fill: false, width: false };
  }
}

export function combineParts(a: StyleParts, b: StyleParts): StyleParts {
  return { stroke: a.stroke || b.stroke, fill: a.fill || b.fill, width: a.width || b.width };
}

/** What every one of these objects can have changed (a multi-selection's style controls): the parts they share. */
export function commonParts(objects: readonly DocObject[]): StyleParts {
  if (!objects.length) return NO_STYLE;
  return objects.map(styleParts).reduce((a, b) => ({
    stroke: a.stroke && b.stroke,
    fill: a.fill && b.fill,
    width: a.width && b.width,
  }));
}

/** A style as shown on the style toolbar. `null` (or `undefined` for fill) means "mixed". */
export interface ShownStyle {
  readonly stroke: string | null;
  /** A color, `null` for no fill, or `undefined` when the objects differ. */
  readonly fill: string | null | undefined;
  readonly strokeWidth: number | null;
}

/** What the selected objects have in common, for the style toolbar. */
export function shownStyleOf(objects: readonly DocObject[]): ShownStyle {
  const common = <T>(values: readonly T[]): T | undefined =>
    values.length && values.every((v) => v === values[0]) ? values[0] : undefined;
  const having = (part: keyof StyleParts) => objects.filter((o) => styleParts(o)[part]);
  return {
    stroke: common(having("stroke").map((o) => o.style.stroke.toLowerCase())) ?? null,
    fill: common(having("fill").map((o) => o.style.fill?.toLowerCase() ?? null)),
    strokeWidth: common(having("width").map((o) => o.style.strokeWidth)) ?? null,
  };
}
