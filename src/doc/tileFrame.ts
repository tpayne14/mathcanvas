/**
 * The area model (Track O, step O5, decision 17): a mat that is a multiplication frame. The tiles along its top
 * edge are one factor, the tiles along its left edge are the other, and the inside is filled to make their product.
 * When the inside adds up to the product (same signs make a positive tile), the frame says so and writes
 * "(x + 2)(x + 3) = x² + 5x + 6" under itself and, if it is linked, in the equation.
 *
 * Pure. The check is of what the tiles add up to (the signed counts), not where each one lies in the rectangle.
 */
import { countsFor, tilesLatex, tilesText, tilesValue } from "./tiles";
import { countsOfPieces, frameCornerOf, pieceList, zoneOf, defaultMatSize, matUnits } from "./tilePieces";
import type { Tiles, TileLayout } from "./types";

type FrameShape = Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX" | "frameAt" | "variable">;

export type FrameState =
  /** An edge has no tile yet. */
  | { readonly state: "edges"; readonly message: string }
  /** An edge holds an x² tile, which a factor can't have. */
  | { readonly state: "invalid"; readonly message: string }
  /** The factors are there; the inside isn't their product yet. */
  | { readonly state: "fill"; readonly message: string; readonly factors: string }
  | {
      readonly state: "filled";
      readonly message: string;
      /** The two factors, "(x + 2)(x + 3)". */
      readonly factors: string;
      /** "(x + 2)(x + 3) = x² + 5x + 6", written under the frame. */
      readonly written: string;
      /** "(x+2)(x+3)=x^2+5x+6", for the equation it is linked to. */
      readonly latex: string;
    };

export const FILL_MESSAGE = "Fill the rectangle";

interface Linear {
  readonly a: number;
  readonly b: number;
}

/** A factor as text, always in brackets so two side by side can't be misread: "(x + 2)", "(−3)". */
const factorText = (f: Linear, v: string) => `(${tilesText(countsFor(0, f.a, f.b), v)})`;
const factorLatex = (f: Linear, v: string) => `(${tilesLatex(countsFor(0, f.a, f.b), v)})`;

/** What the frame's edges and inside say. */
export function frameState(obj: FrameShape): FrameState {
  const v = obj.variable ?? "x";
  const edge: Record<"top" | "edge", Linear> = { top: { a: 0, b: 0 }, edge: { a: 0, b: 0 } };
  const count = { top: 0, edge: 0 };
  const inside = [];
  for (const p of pieceList(obj.pieces)) {
    const zone = zoneOf(obj, p);
    if (zone === "inside") {
      inside.push(p);
      continue;
    }
    if (zone !== "top" && zone !== "edge") continue;
    if (p.kind === "xx")
      return { state: "invalid", message: `Only ${v} and 1 tiles go along the edges: a factor has no ${v} squared.` };
    count[zone] += 1;
    edge[zone] = {
      a: edge[zone].a + (p.kind === "x" ? (p.sign === "negative" ? -1 : 1) : 0),
      b: edge[zone].b + (p.kind === "one" ? (p.sign === "negative" ? -1 : 1) : 0),
    };
  }
  if (!count.top || !count.edge)
    return {
      state: "edges",
      message: `Put a factor along the top edge and along the left edge, like ${v} and 2.`,
    };
  const [f, g] = [edge.top, edge.edge];
  const product = { c: f.a * g.a, a: f.a * g.b + f.b * g.a, b: f.b * g.b };
  const net = tilesValue(countsOfPieces(inside));
  const factors = `${factorText(f, v)}${factorText(g, v)}`;
  if (net.xx === product.c && net.x === product.a && net.one === product.b) {
    const answer = tilesText(countsFor(product.c, product.a, product.b), v);
    const written = `${factors} = ${answer}`;
    return {
      state: "filled",
      message: `The tiles say ${written}`,
      factors,
      written,
      latex: `${factorLatex(f, v)}${factorLatex(g, v)}=${tilesLatex(countsFor(product.c, product.a, product.b), v)}`,
    };
  }
  return { state: "fill", message: FILL_MESSAGE, factors };
}

/** The frame's state as one line, for the mat's top line, its board caption and reading aloud. */
export const frameLine = (obj: FrameShape): string => {
  const s = frameState(obj);
  return s.state === "filled" ? s.written : s.message;
};

/**
 * The mat changed to another layout, keeping every tile where it lies: an equation mat gets its = line halfway, an
 * area frame its inside corner. Plain mats have neither. Returns what to patch and clear.
 */
export function layoutChange(
  obj: FrameShape,
  layout: TileLayout,
): { patch: Record<string, unknown>; clear: string[] } | null {
  if (obj.matLayout === layout) return null;
  const patch: Record<string, unknown> = { matLayout: layout };
  const clear: string[] = [];
  if (layout === "equation") patch.equalsX = obj.equalsX ?? matUnits(obj).w / 2;
  else if (obj.equalsX !== undefined) clear.push("equalsX");
  if (layout === "area") {
    patch.frameAt = frameCornerOf(obj);
    // A frame is a square-ish work area: it is made at least as big as a new frame.
    const room = defaultMatSize(obj.unit, "area");
    patch.size = {
      width: Math.max(obj.size.width, room.width),
      height: Math.max(obj.size.height, room.height),
    };
  } else if (obj.frameAt !== undefined) clear.push("frameAt");
  return { patch, clear };
}

/** For tests and drawing: where the frame's edges are, in tile units. */
export const frameEdges = (obj: Pick<Tiles, "frameAt">) => frameCornerOf(obj);
