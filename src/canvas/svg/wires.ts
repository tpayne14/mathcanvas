import { effectiveLinks, portKey } from "../../doc/connections";
import type { Link, Point, Port, WorkspaceDocument } from "../../doc/types";
import { pointsOf } from "./connectionPoints";

/**
 * The wires of a board (Track N, step N3): each link drawn as a dashed curve from the point it leaves to the point
 * it enters, with the same letter at both ends (A, B, C… then AA, AB…) so matching ends are clear where wires cross,
 * without color. Pure; `ConnectionPoints` draws them.
 */
export interface Wire {
  readonly link: Link;
  /** "A", "B", … */
  readonly tag: string;
  readonly from: Point;
  readonly to: Point;
  /** The curve, an SVG path in board units. */
  readonly d: string;
}

/** The tag for the nth link: A to Z, then AA, AB, … */
export function tagLetters(n: number): string {
  let out = "";
  let i = n;
  do {
    out = String.fromCharCode(65 + (i % 26)) + out;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return out;
}

/** Where a port's point is on the board (function rows included, shown or not), or null if it has none. */
export function portAt(doc: WorkspaceDocument, port: Port): Point | null {
  const key = portKey(port);
  return pointsOf(doc, port.object, true).find((p) => portKey(p.port) === key)?.at ?? null;
}

/** A smooth curve from one point to another, leaving and entering sideways like a cable. */
export function wirePath(from: Point, to: Point): string {
  const pull = Math.max(60, Math.abs(to.x - from.x) / 2);
  const r = (n: number) => Math.round(n * 100) / 100;
  return `M ${r(from.x)} ${r(from.y)} C ${r(from.x + pull)} ${r(from.y)}, ${r(to.x - pull)} ${r(to.y)}, ${r(to.x)} ${r(to.y)}`;
}

/** Every link in force drawn as a wire, in the order the links are listed (which sets the letters). */
export function wiresOf(doc: WorkspaceDocument): Wire[] {
  return effectiveLinks(doc).flatMap((link, i) => {
    const [from, to] = [portAt(doc, link.from), portAt(doc, link.to)];
    return from && to ? [{ link, tag: tagLetters(i), from, to, d: wirePath(from, to) }] : [];
  });
}
