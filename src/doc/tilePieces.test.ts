import { describe, expect, it } from "vitest";
import { createTiles } from "./factories";
import { matMove } from "./tileMoves";
import {
  addTiles,
  allZeroPairs,
  deleteTiles,
  flipTiles,
  migrateTiles,
  moveTiles,
  nextFreeSpot,
  pieceList,
  pieceRect,
  reconcile,
  takePairs,
  takeTiles,
  tileCountsOf,
  tilesNeed,
  touching,
  touchingZeroPairs,
  turnTiles,
  X_LENGTH,
  zoneOf,
} from "./tilePieces";
import { NO_TILES, type TilePiece, type Tiles } from "./types";

const six = (c: Partial<typeof NO_TILES>) => ({ ...NO_TILES, ...c });
const mat = (extra: Partial<Tiles> = {}) => ({ ...createTiles({ position: { x: 0, y: 0 } }), ...extra });
const piece = (kind: TilePiece["kind"], sign: TilePiece["sign"], x: number, y: number, turned = false): TilePiece => ({
  kind,
  sign,
  x,
  y,
  turned,
});
const ok = <T>(r: T): Exclude<T, { error: string }> => {
  expect(r).not.toHaveProperty("error");
  return r as Exclude<T, { error: string }>;
};

describe("adding and taking tiles", () => {
  it("puts each new tile in the next free spot, apart from the others, and says so", () => {
    const m = mat();
    const added = ok(addTiles(m, "xx", "positive", 3));
    expect(added.said).toBe("Added 3 x squared tiles");
    const rects = pieceList(added.pieces).map(pieceRect);
    expect(rects).toHaveLength(3);
    for (const [i, a] of rects.entries())
      for (const b of rects.slice(i + 1))
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    expect(tileCountsOf({ ...m, pieces: added.pieces }).left).toEqual(six({ xx: 3 }));
  });

  it("grows the mat when it is full instead of failing", () => {
    const m = mat({ size: { width: 8 * 28, height: 5 * 28 } });
    const added = ok(addTiles(m, "xx", "positive", 4));
    expect(added.size!.height).toBeGreaterThan(m.size.height);
    expect(Object.keys(added.pieces)).toHaveLength(4);
  });

  it("takes the most recently added first, and says why it can't take more than there are", () => {
    const m = mat();
    const a = ok(addTiles(m, "x", "positive", 1));
    const b = ok(addTiles({ ...m, pieces: a.pieces }, "x", "positive", 1));
    const [first, second] = pieceList(b.pieces);
    const taken = ok(takeTiles({ ...m, pieces: b.pieces }, "x", "positive", 1));
    expect(Object.keys(taken.pieces)).toEqual([first!.id]);
    expect(second!.id > first!.id).toBe(true);
    expect(takeTiles({ ...m, pieces: b.pieces }, "x", "positive", 3)).toEqual({
      error: "There are only 2 x tiles to take away.",
    });
    expect(takeTiles(m, "one", "negative", 1)).toEqual({ error: "There are no negative 1 tiles to take away." });
    expect(addTiles(m, "one", "positive", 21)).toHaveProperty("error");
  });

  it("finds a free spot in the right zone of an equation mat", () => {
    const m = mat({ matLayout: "equation", equalsX: 9 });
    const right = nextFreeSpot(m, "one", "right")!;
    expect(right.x).toBeGreaterThanOrEqual(9);
    const added = ok(addTiles(m, "one", "positive", 1, "right"));
    const p = pieceList(added.pieces)[0]!;
    expect(zoneOf(m, p)).toBe("right");
  });
});

describe("reconcile keeps what stays and puts the rest in free spots", () => {
  it("leaves kept tiles exactly where they are", () => {
    const m = mat();
    const a = ok(addTiles(m, "x", "positive", 2));
    const start = { ...m, pieces: a.pieces };
    const rebuilt = reconcile(start, { left: six({ x: 3, negOne: 1 }) });
    for (const p of pieceList(a.pieces)) expect(rebuilt.pieces[p.id]).toEqual(a.pieces[p.id]);
    expect(tileCountsOf({ ...m, pieces: rebuilt.pieces }).left).toEqual(six({ x: 3, negOne: 1 }));
    const fewer = reconcile(start, { left: six({ x: 1 }) });
    expect(Object.keys(fewer.pieces)).toEqual([pieceList(a.pieces)[0]!.id]);
  });
});

describe("zero pairs", () => {
  it("are touching tiles of one kind and opposite sign, each in one pair", () => {
    const m = mat({
      pieces: {
        a: piece("x", "positive", 0, 0),
        b: piece("x", "negative", X_LENGTH, 0),
        c: piece("one", "positive", 0, 5),
        d: piece("one", "negative", 6, 5),
      },
    });
    expect(touching(m.pieces.a!, m.pieces.b!)).toBe(true);
    expect(touching(m.pieces.c!, m.pieces.d!)).toBe(false);
    expect(touchingZeroPairs(m)).toEqual([["a", "b"]]);
    expect(allZeroPairs(m)).toHaveLength(2);
    const gone = ok(takePairs(m, touchingZeroPairs(m)));
    expect(Object.keys(gone.pieces).sort()).toEqual(["c", "d"]);
    expect(gone.said).toBe("Removed 1 zero pair");
    expect(takePairs(m, [])).toEqual({ error: "There are no zero pairs to remove." });
  });

  it("don't pair across the = line of an equation mat", () => {
    const m = mat({
      matLayout: "equation",
      equalsX: 5,
      pieces: { a: piece("one", "positive", 4, 0), b: piece("one", "negative", 5.2, 0) },
    });
    expect(allZeroPairs(m)).toEqual([]);
  });
});

describe("moving, turning, flipping, deleting", () => {
  const m = mat({ pieces: { a: piece("x", "positive", 2, 2), b: piece("one", "positive", 8, 8) } });

  it("moves tiles together", () => {
    const r = moveTiles(m, ["a", "b"], 1, -1);
    expect(r.pieces.a).toMatchObject({ x: 3, y: 1 });
    expect(r.pieces.b).toMatchObject({ x: 9, y: 7 });
  });

  it("turns an x tile about its middle, and says a 1 tile does not turn", () => {
    const r = ok(turnTiles(m, ["a"]));
    expect(r.pieces.a!.turned).toBe(true);
    const before = pieceRect(m.pieces.a!);
    const after = pieceRect(r.pieces.a!);
    expect(after.x + after.w / 2).toBeCloseTo(before.x + before.w / 2);
    expect(after.y + after.h / 2).toBeCloseTo(before.y + before.h / 2);
    expect(turnTiles(m, ["b"])).toHaveProperty("error");
  });

  it("flips the sign and says what it became", () => {
    expect(ok(flipTiles(m, ["a"])).said).toBe("Flipped to a negative x tile");
    expect(ok(flipTiles(m, ["a", "b"])).said).toBe("Flipped 2 tiles");
  });

  it("deletes and says how many of what", () => {
    expect(ok(deleteTiles(m, ["a", "b"])).said).toBe("1 x tile and 1 1 tile taken away");
    expect(deleteTiles(m, ["zzz"])).toHaveProperty("error");
  });

  it("needs room for every tile", () => {
    const need = tilesNeed({ pieces: m.pieces, unit: 10 });
    expect(need.width).toBeGreaterThan(8 * 10);
  });
});

describe("converting an old set", () => {
  it("gives the same ids every time, so two devices agree", () => {
    const a = migrateTiles({ counts: six({ x: 2, negOne: 3 }), unit: 28 });
    const b = migrateTiles({ counts: six({ x: 2, negOne: 3 }), unit: 28 });
    expect(a).toEqual(b);
    expect(Object.keys(a.pieces).sort()).toEqual(["ml1", "ml2", "ml3", "ml4", "ml5"]);
  });
});

describe("equation mat moves on the tiles", () => {
  const eq = createTiles({ position: { x: 0, y: 0 }, counts: { x: 2, one: 3 }, right: { one: 7 } });

  it("adds to both sides, checked, and keeps every tile that was there", () => {
    const r = ok(matMove(eq, { kind: "addBoth", tile: "one", sign: "negative", count: 3 }));
    for (const id of Object.keys(eq.pieces)) expect(r.pieces[id]).toEqual(eq.pieces[id]);
    expect(r.left).toEqual(six({ x: 2, one: 3, negOne: 3 }));
    expect(r.right).toEqual(six({ one: 7, negOne: 3 }));
  });

  it("removes zero pairs from each side only", () => {
    const withPairs = {
      ...eq,
      pieces: ok(matMove(eq, { kind: "addBoth", tile: "one", sign: "negative", count: 3 })).pieces,
    };
    const r = ok(matMove(withPairs, { kind: "zeroPairs" }));
    expect(r.left).toEqual(six({ x: 2 }));
    expect(r.right).toEqual(six({ one: 4 }));
  });
});
