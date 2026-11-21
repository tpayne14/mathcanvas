/**
 * Typing a side's length or an angle (docs/geometry-spec.md, section 4.3): the
 * shape changes to make it so. A side's later end moves along the side (or both
 * ends move, keeping its middle still); an angle's next side turns about its
 * corner. Pure.
 */
import type { Point } from "../doc/types";
import { keptAngle, keptParts, keptSideLength, placeCorners } from "./geoConstraints";
import { movePoints, type GeoContent } from "./geoEdits";
import { distanceBetween, figurePoints, pointsById, signedArea } from "./geoMeasure";
import { parseTypedNumber } from "./format";

/** A typed measurement, or why it can't be one. */
export type Typed = { readonly value: number } | { readonly error: string };

const NOT_A_NUMBER = "Type a number, like 5, 2.5, 3/2 or sqrt(2).";

/** A number, a fraction, or a number times a square root: "5", "2.5", "3/2", "sqrt(2)", "2√3", "3 sqrt 2". */
function readValue(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/√/g, "sqrt").replace(/\s+/g, " ").replace(/[×·*]/g, " ");
  const plain = parseTypedNumber(t);
  if (plain !== null) return plain;
  const root = /^(.*?)\s*sqrt\s*\(?\s*([^()]+?)\s*\)?$/.exec(t);
  if (!root) return null;
  const coefficient = root[1]!.trim() === "" ? 1 : parseTypedNumber(root[1]!);
  const inside = parseTypedNumber(root[2]!);
  if (coefficient === null || inside === null || inside < 0) return null;
  return coefficient * Math.sqrt(inside);
}

/** A typed side length: a number more than 0. */
export function parseLength(text: string): Typed {
  if (!text.trim()) return { error: "Type a length, like 5." };
  const value = readValue(text);
  if (value === null || !Number.isFinite(value)) return { error: NOT_A_NUMBER };
  if (value <= 0) return { error: "A side has to be longer than 0." };
  if (value > 10000) return { error: "That's too long for this geometry. Try a smaller number." };
  return { value };
}

/** A typed angle, in degrees: more than 0 and less than 360. */
export function parseAngle(text: string): Typed {
  const cleaned = text.replace(/°|degrees?/gi, "").trim();
  if (!cleaned) return { error: "Type an angle in degrees, like 90." };
  const value = readValue(cleaned);
  if (value === null || !Number.isFinite(value)) return { error: "Type an angle in degrees, like 90 or 22.5." };
  if (value <= 0 || value >= 360) return { error: "An angle has to be more than 0 and less than 360 degrees." };
  return { value };
}

export type Solved = { readonly content: GeoContent } | { readonly error: string };

function polygonOf(content: GeoContent, figureId: string) {
  const figure = content.figures.find((f) => f.id === figureId);
  return figure?.type === "polygon" ? figure : null;
}

/**
 * Side `index` of a polygon made `length` long: its later end moves along the
 * side, so it stretches or shrinks where it points; or, keeping its middle
 * still, both ends move apart or together.
 */
export function setSideLength(
  content: GeoContent,
  figureId: string,
  index: number,
  length: number,
  keepCenter = false,
): Solved {
  const figure = polygonOf(content, figureId);
  if (!figure) return { error: "That isn't a polygon's side." };
  // A shape kept as a rectangle, a rhombus… changes the rest to stay one.
  const kept = keptParts(figure, pointsById(content));
  if (kept) {
    const solved = keptSideLength(kept.c, kept.corners, kept.names, index, length, keepCenter);
    return "error" in solved ? solved : { content: placeCorners(content, figure, solved.corners) };
  }
  const corners = figurePoints(figure, pointsById(content));
  const n = corners.length;
  const a = corners[index % n]!;
  const b = corners[(index + 1) % n]!;
  const now = distanceBetween(a, b);
  // A side with no length has no direction: it grows to the right.
  const u = now > 1e-12 ? { x: (b.x - a.x) / now, y: (b.y - a.y) / now } : { x: 1, y: 0 };
  const moves = new Map<string, Point>();
  if (keepCenter) {
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    moves.set(a.id, { x: m.x - (u.x * length) / 2, y: m.y - (u.y * length) / 2 });
    moves.set(b.id, { x: m.x + (u.x * length) / 2, y: m.y + (u.y * length) / 2 });
  } else {
    moves.set(b.id, { x: a.x + u.x * length, y: a.y + u.y * length });
  }
  return { content: movePoints(content, moves) };
}

/**
 * The angle at corner `index` of a polygon made `degrees`: its next side turns
 * about the corner, keeping its length, so the angle inside the shape is that.
 */
export function setAngle(content: GeoContent, figureId: string, index: number, degrees: number): Solved {
  const figure = polygonOf(content, figureId);
  if (!figure) return { error: "That isn't a polygon's corner." };
  const kept = keptParts(figure, pointsById(content));
  if (kept) {
    const solved = keptAngle(kept.c, kept.corners, kept.names, index, degrees);
    return "error" in solved ? solved : { content: placeCorners(content, figure, solved.corners) };
  }
  const corners = figurePoints(figure, pointsById(content));
  const n = corners.length;
  const v = corners[index % n]!;
  const prev = corners[(index - 1 + n) % n]!;
  const next = corners[(index + 1) % n]!;
  const toPrev = distanceBetween(v, prev);
  const toNext = distanceBetween(v, next);
  if (toPrev < 1e-12 || toNext < 1e-12)
    return {
      error: `Corner ${v.name} has a side with no length, so it has no angle to set. Drag its sides apart first.`,
    };
  // Inside the shape, the angle runs from the next side round to the previous one (counterclockwise
  // corners) or the other way, so the next side is the previous one turned back by the angle.
  const turn = signedArea(corners) >= 0 ? -1 : 1;
  const from = Math.atan2(prev.y - v.y, prev.x - v.x);
  const to = from + (turn * degrees * Math.PI) / 180;
  const moved = { x: v.x + toNext * Math.cos(to), y: v.y + toNext * Math.sin(to) };
  return { content: movePoints(content, new Map([[next.id, moved]])) };
}
