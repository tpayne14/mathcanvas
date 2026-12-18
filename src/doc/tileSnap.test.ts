import { describe, expect, it } from "vitest";
import {
  applySpot,
  describeSpot,
  middleOnMat,
  moveNextTo,
  moveToSide,
  pickUpSpots,
  placeAt,
  settleTiles,
  snapSpots,
  snapTiles,
} from "./tileSnap";
import { X_LENGTH, type IdPiece } from "./tilePieces";
import type { TileKind } from "./types";

const tile = (id: string, kind: TileKind, x: number, y: number, turned = false): IdPiece => ({
  id,
  kind,
  sign: "positive",
  x,
  y,
  turned,
});
const mat = (pieces: IdPiece[]) => ({
  pieces: Object.fromEntries(pieces.map(({ id, ...p }) => [id, p])),
  matLayout: "plain" as const,
  size: { width: 20 * 40, height: 12 * 40 },
  unit: 40,
});

describe("snapping matches sides of the same length only (decision 5)", () => {
  it("a 1 tile meets the end of an x tile, flush and aligned", () => {
    const x = tile("a", "x", 2, 2);
    const one = tile("b", "one", 6.0, 2.2);
    const s = snapTiles([x], [one]);
    expect(s.edge?.to).toBe("a");
    expect(s.pieces.b).toMatchObject({ x: 2 + X_LENGTH, y: 2 });
  });
  it("a 1 tile does not meet the long side of an x tile", () => {
    const x = tile("a", "x", 2, 2);
    const one = tile("b", "one", 3, 3.2);
    // The long side (3.6) is not the 1 tile's side; the nearest matching side is the x tile's end.
    const spots = snapSpots([x], [one]);
    for (const s of spots) expect(["left", "right"]).toContain(s.edge.side);
  });
  it("an x tile meets the long side of an x squared tile, above or below", () => {
    const xx = tile("a", "xx", 2, 2);
    const x = tile("b", "x", 2.2, 5.9);
    const s = snapTiles([xx], [x]);
    expect(s.edge?.side).toBe("above");
    expect(s.pieces.b).toMatchObject({ x: 2, y: 2 + X_LENGTH, turned: false });
  });
  it("snaps every side of an x squared tile to another one", () => {
    const base = tile("a", "xx", 5, 5);
    const cases: [number, number, number, number][] = [
      [5 + X_LENGTH + 0.3, 5.2, 5 + X_LENGTH, 5],
      [5 - X_LENGTH - 0.3, 4.8, 5 - X_LENGTH, 5],
      [5.2, 5 + X_LENGTH + 0.3, 5, 5 + X_LENGTH],
      [4.8, 5 - X_LENGTH - 0.3, 5, 5 - X_LENGTH],
    ];
    for (const [px, py, x, y] of cases) {
      expect(snapTiles([base], [tile("m", "xx", px, py)]).pieces.m).toMatchObject({ x, y });
    }
  });
  it("leaves a tile where it is when no matching side is near", () => {
    const s = snapTiles([tile("a", "xx", 2, 2)], [tile("b", "one", 12, 9)]);
    expect(s.edge).toBeNull();
    expect(s.pieces.b).toMatchObject({ x: 12, y: 9 });
  });
  it("never puts a tile over another", () => {
    const a = tile("a", "x", 2, 2);
    const c = tile("c", "one", 2 + X_LENGTH, 2); // occupies the right end
    const s = snapTiles([a, c], [tile("b", "one", 6.0, 2.1)]);
    expect(s.pieces.b!.x === 2 + X_LENGTH && s.pieces.b!.y === 2).toBe(false);
  });
});

describe("a lone x tile turns by itself to meet a side that runs the other way (decision 7)", () => {
  it("lying across next to the upright edge of an x squared tile, it turns to meet the long side", () => {
    const xx = tile("a", "xx", 2, 2);
    // Dragged near the xx tile's right side, lying across: the matching side is vertical (3.6), so it stands up.
    const x = tile("b", "x", 6.0, 2.3);
    const s = snapTiles([xx], [x]);
    expect(s.pieces.b).toMatchObject({ turned: true, x: 2 + X_LENGTH, y: 2 });
  });
  it("a group does not turn", () => {
    const xx = tile("a", "xx", 2, 2);
    const s = snapTiles([xx], [tile("b", "x", 6.0, 2.3), tile("c", "x", 6.0, 4.0)]);
    for (const p of Object.values(s.pieces)) expect(p.turned).toBe(false);
  });
  it("applySpot keeps the middle of the turn", () => {
    const x = tile("b", "x", 10, 10);
    const [spot] = snapSpots([tile("a", "xx", 2, 2)], [x]).filter((s) => s.turn);
    expect(spot).toBeDefined();
    expect(applySpot([x], spot!).b!.turned).toBe(true);
  });
});

describe("a group snaps as one", () => {
  it("shifts every tile by the same amount", () => {
    const wall = tile("w", "xx", 2, 2);
    const g1 = tile("g1", "xx", 2 + X_LENGTH + 0.4, 2.3);
    const g2 = tile("g2", "one", 2 + X_LENGTH + 0.4, 6.5);
    const s = snapTiles([wall], [g1, g2]);
    expect(s.pieces.g1).toMatchObject({ x: 2 + X_LENGTH, y: 2 });
    expect(s.pieces.g2).toMatchObject({ x: 2 + X_LENGTH, y: 6.2 });
  });
});

describe("settling a drop", () => {
  it("keeps tiles inside the mat", () => {
    const m = mat([]);
    const r = settleTiles(m, [], [tile("a", "xx", -1, 11)]);
    expect(r!.a).toMatchObject({ x: 0, y: 12 - X_LENGTH });
  });
  it("moves a tile dropped over another the least that clears it", () => {
    const a = tile("a", "xx", 2, 2);
    const m = mat([a]);
    const r = settleTiles(m, [a], [tile("b", "one", 2.5, 2.5)]);
    expect(r).not.toBeNull();
    const b = r!.b!;
    const clear =
      b.x + 1 <= 2 + 1e-6 || b.x >= 2 + X_LENGTH - 1e-6 || b.y + 1 <= 2 + 1e-6 || b.y >= 2 + X_LENGTH - 1e-6;
    expect(clear).toBe(true);
  });
  it("gives up when the group is bigger than the mat", () => {
    expect(
      settleTiles(
        mat([]),
        [],
        [tile("a", "xx", 0, 0), tile("b", "xx", 0, 4), tile("c", "xx", 0, 8), tile("d", "xx", 0, 12)],
      ),
    ).toBeNull();
  });
  it("knows when a tile's middle is off the mat", () => {
    const m = mat([]);
    expect(middleOnMat(m, tile("a", "xx", 17.5, 1))).toBe(true);
    expect(middleOnMat(m, tile("a", "xx", 18.5, 1))).toBe(false);
    expect(middleOnMat(m, tile("a", "one", 3, -1))).toBe(false);
  });
});

describe("pick up and place, with no pointer", () => {
  const m = (pieces: IdPiece[]) => mat(pieces);
  it("offers matching sides and open places, nearest first, and never where it is", () => {
    const xx = tile("a", "xx", 2, 2);
    const one = tile("b", "one", 12, 8);
    const obj = m([xx, one]);
    const spots = pickUpSpots(obj, ["b"]);
    expect(spots.length).toBeGreaterThan(2);
    expect(spots.length).toBeLessThanOrEqual(24);
    // Sorted nearest first.
    for (let i = 1; i < spots.length; i++) expect(spots[i]!.cost).toBeGreaterThanOrEqual(spots[i - 1]!.cost - 1e-9);
    // Sides of the big tile are offered to a 1 tile only if the side is the same length: none (3.6 against 1).
    expect(spots.filter((s) => s.edge)).toHaveLength(0);
    expect(spots.every((s) => Math.abs(s.dx) > 0.01 || Math.abs(s.dy) > 0.01)).toBe(true);
  });
  it("offers each side of a tile of the same length", () => {
    const a = tile("a", "one", 5, 5);
    const b = tile("b", "one", 12, 8);
    const spots = pickUpSpots(m([a, b]), ["b"]).filter((s) => s.edge);
    expect(spots.map((s) => s.edge!.side).sort()).toEqual(["above", "below", "left", "right"]);
  });
  it("puts a group down where a spot says, keeping it on the mat", () => {
    const a = tile("a", "one", 5, 5);
    const b = tile("b", "one", 12, 8);
    const obj = m([a, b]);
    const spot = pickUpSpots(obj, ["b"]).find((s) => s.edge?.side === "left")!;
    const placed = placeAt(obj, ["b"], spot)!;
    expect(placed.b).toMatchObject({ x: 6, y: 5 });
    expect(describeSpot({ ...obj, variable: "x" }, [{ id: "b", ...obj.pieces.b! }], spot)).toBe(
      "next to the 1 tile, on its right",
    );
  });
  it("moves a tile next to another by name, on the named side, turning an x tile if it has to", () => {
    const xx = tile("a", "xx", 2, 2);
    const x = tile("b", "x", 12, 8);
    const obj = m([xx, x]);
    const r = moveNextTo(obj, "b", "a", "right");
    expect("pieces" in r && r.pieces.b).toMatchObject({ x: 2 + X_LENGTH, y: 2 });
    const r2 = moveNextTo(m([xx, tile("c", "one", 12, 8)]), "c", "a");
    expect("error" in r2).toBe(true);
  });
  it("moves a tile to one side of a plain mat's width", () => {
    const obj = m([tile("a", "one", 2, 2)]);
    const r = moveToSide(obj, ["a"], "right");
    expect("pieces" in r && r.pieces.a!.x).toBeGreaterThanOrEqual(10);
  });
});
