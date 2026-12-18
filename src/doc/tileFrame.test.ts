import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { createEquation, createTiles } from "./factories";
import { frameState, layoutChange, FILL_MESSAGE } from "./tileFrame";
import { zoneOf, zoneArea } from "./tilePieces";
import type { TilePiece, Tiles } from "./types";
import { documentOf } from "../test/documents";

/** The area model (Track O, step O5, decision 17). */

const piece = (kind: TilePiece["kind"], sign: TilePiece["sign"], x: number, y: number, turned = false): TilePiece => ({
  kind,
  sign,
  x,
  y,
  turned,
});
const frame = (pieces: Record<string, TilePiece>, extra: Partial<Tiles> = {}) =>
  ({ ...createTiles({ id: "m", position: { x: 0, y: 0 }, matLayout: "area" }), pieces, ...extra }) as Tiles;

// The inside starts at (5, 5). The top edge is above it, the left edge to its left.
const top = (kind: TilePiece["kind"], x: number) => piece(kind, "positive", x, 1);
const left = (kind: TilePiece["kind"], y: number) => piece(kind, "positive", 1, y, kind === "x");

describe("an area frame", () => {
  it("has a top edge, a left edge, a corner and an inside", () => {
    const m = frame({});
    expect(zoneOf(m, top("one", 6))).toBe("top");
    expect(zoneOf(m, left("one", 6))).toBe("edge");
    expect(zoneOf(m, piece("one", "positive", 1, 1))).toBe("corner");
    expect(zoneOf(m, piece("one", "positive", 8, 8))).toBe("inside");
    expect(zoneArea(m, "left")).toEqual(zoneArea(m, "inside"));
  });

  it("asks for the factors first", () => {
    expect(frameState(frame({})).state).toBe("edges");
    expect(frameState(frame({ a: top("x", 6) })).state).toBe("edges");
  });

  it("says 'Fill the rectangle' until the inside is the product", () => {
    const m = frame({
      a: top("x", 5.5),
      b: top("one", 9.5),
      c: top("one", 10.8),
      d: left("x", 5.5),
      e: left("one", 9.5),
      f: left("one", 10.8),
    });
    const state = frameState(m);
    expect(state).toMatchObject({ state: "fill", message: FILL_MESSAGE });
  });

  it("writes the product when the inside matches: (x + 2)(x + 3) = x² + 5x + 6", () => {
    const pieces: Record<string, TilePiece> = {
      t1: top("x", 5.5),
      t2: top("one", 9.5),
      t3: top("one", 10.8),
      l1: left("x", 5.5),
      l2: left("one", 9.5),
      l3: left("one", 10.8),
      l4: left("one", 12),
      xx: piece("xx", "positive", 6, 6),
    };
    // Five x tiles and six 1 tiles inside.
    for (let i = 0; i < 5; i += 1) pieces[`ix${i}`] = piece("x", "positive", 11, 5.5 + i * 1.2);
    for (let i = 0; i < 6; i += 1) pieces[`io${i}`] = piece("one", "positive", 6 + i * 1.2, 15);
    // Factors are (x + 2) along the top and (x + 3) down the left.
    const state = frameState(frame(pieces));
    expect(state).toMatchObject({
      state: "filled",
      written: "(x + 2)(x + 3) = x² + 5x + 6",
      latex: "(x+2)(x+3)=x^2+5x+6",
    });
  });

  it("makes a positive tile from two of the same sign and a negative from two of different signs", () => {
    const pieces: Record<string, TilePiece> = {
      t1: piece("x", "negative", 5.5, 1),
      l1: left("x", 5.5),
      xx: piece("xx", "negative", 6, 6),
    };
    expect(frameState(frame(pieces)).state).toBe("filled");
    expect(frameState(frame({ ...pieces, xx: piece("xx", "positive", 6, 6) })).state).toBe("fill");
  });

  it("refuses an x squared tile on an edge", () => {
    expect(frameState(frame({ t: top("xx", 6), l: left("one", 6) })).state).toBe("invalid");
  });

  it("follows a different letter", () => {
    const pieces = { t: top("x", 5.5), l: left("x", 5.5), xx: piece("xx", "positive", 6, 6) };
    expect(frameState(frame(pieces, { variable: "n" }))).toMatchObject({ written: "(n)(n) = n²" });
  });

  it("is written into a linked equation once filled, and not before", () => {
    const filled = {
      t: top("x", 5.5),
      l: left("x", 5.5),
      xx: piece("xx", "positive", 6, 6),
    };
    const m = frame({ t: filled.t, l: filled.l });
    const doc = documentOf([createEquation({ id: "e", position: { x: 0, y: 0 }, latex: "0" }), m]);
    const linked = applyCommand(doc, { type: "connect", link: { from: { object: "e" }, to: { object: "m" } } }).doc;
    expect((linked.objects.e as { latex: string }).latex).toBe("0");
    const next = applyCommand(linked, { type: "update", id: "m", patch: { pieces: filled } }).doc;
    expect((next.objects.e as { latex: string }).latex).toBe("(x)(x)=x^2");
  });

  it("changes layout keeping the tiles where they are", () => {
    const m = frame({ a: top("x", 6) }, {});
    const toEquation = layoutChange(m, "equation");
    expect(toEquation?.patch).toMatchObject({ matLayout: "equation" });
    expect(toEquation?.clear).toContain("frameAt");
    const plain = { ...m, matLayout: "plain" as const };
    expect(layoutChange(plain, "area")?.patch).toMatchObject({ matLayout: "area", frameAt: { x: 5, y: 5 } });
    expect(layoutChange(plain, "plain")).toBeNull();
  });
});
