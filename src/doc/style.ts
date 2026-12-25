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
 * boxes add a fill. A graph's curves are colored in their own editor instead. A geometry with shapes has a color
 * (the owner's follow-up of 17 December 2026, item 17): it colors all its shapes at once, as the object's color; each
 * shape's own color is still set in Geometry mode. It has no fill or width of its own.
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
    case "geometry":
      return obj.figures.length ? { stroke: true, fill: false, width: false } : NO_STYLE;
    case "graph":
    case "image":
    case "frame":
    case "question":
    case "sticker":
      return NO_STYLE;
    case "table":
    case "gridMath":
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

/** The color an object shows as its own: its style's stroke, or for a geometry the color of all its shapes ("" if mixed). */
export function strokeOf(o: DocObject): string {
  if (o.type !== "geometry") return o.style.stroke.toLowerCase();
  const colors = new Set(o.figures.map((f) => f.style.color.toLowerCase()));
  return colors.size === 1 ? [...colors][0]! : "";
}

/** What the selected objects have in common, for the style toolbar. */
export function shownStyleOf(objects: readonly DocObject[]): ShownStyle {
  const common = <T>(values: readonly T[]): T | undefined =>
    values.length && values.every((v) => v === values[0]) ? values[0] : undefined;
  const having = (part: keyof StyleParts) => objects.filter((o) => styleParts(o)[part]);
  return {
    stroke: common(having("stroke").map(strokeOf)) ?? null,
    fill: common(having("fill").map((o) => o.style.fill?.toLowerCase() ?? null)),
    strokeWidth: common(having("width").map((o) => o.style.strokeWidth)) ?? null,
  };
}
