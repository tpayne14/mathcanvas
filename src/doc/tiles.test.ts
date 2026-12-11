import { describe, expect, it } from "vitest";
import { readingOrder } from "../canvas/svg/readingOrder";
import { applyCommand, CommandError } from "./commands";
import { describe as describeObject } from "./describe";
import { createTiles } from "./factories";
import {
  changeTiles,
  countKey,
  describeTiles,
  tileLabel,
  tileName,
  tilesLatex,
  tilesLayout,
  tilesSpoken,
  tilesValue,
  totalTiles,
  withoutZeroPairs,
  zeroPairs,
} from "./tiles";
import { NO_TILES, TILES_MAX, type DocObject, type TileCounts, type WorkspaceDocument } from "./types";
import { validateDocument, validateObject, DocumentFormatError } from "./validate";
import { fromYDoc, toYDoc } from "./ydoc";

/** Algebra tiles (roadmap 2.10, Track B step B1). */

const counts = (c: Partial<TileCounts>): TileCounts => ({ ...NO_TILES, ...c });
const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
  schemaVersion: 1,
  objects: Object.fromEntries(objects.map((o) => [o.id, o])),
  order: objects.map((o) => o.id),
});

describe("the tiles' counts", () => {
  it("add and take away one kind and sign at a time", () => {
    const two = changeTiles(NO_TILES, "x", "positive", 2);
    expect(two).toEqual({ counts: counts({ x: 2 }) });
    const c = (two as { counts: TileCounts }).counts;
    expect(changeTiles(c, "x", "negative", 1)).toEqual({ counts: counts({ x: 2, negX: 1 }) });
    expect(changeTiles(c, "x", "positive", -1)).toEqual({ counts: counts({ x: 1 }) });
    expect(changeTiles(NO_TILES, "xx", "negative", 3)).toEqual({ counts: counts({ negXx: 3 }) });
    expect(countKey("one", "negative")).toBe("negOne");
  });

  it("say why a change can't be made, and change nothing", () => {
    expect(changeTiles(counts({ x: 1 }), "x", "positive", -2)).toEqual({
      error: "There is only 1 x tile to take away.",
    });
    expect(changeTiles(NO_TILES, "one", "negative", -1)).toEqual({
      error: "There are no negative 1 tiles to take away.",
    });
    expect(changeTiles(counts({ one: TILES_MAX }), "one", "positive", 1)).toHaveProperty("error");
    expect(changeTiles(NO_TILES, "x", "positive", 0)).toHaveProperty("error");
    expect(changeTiles(NO_TILES, "x", "positive", 1.5)).toHaveProperty("error");
  });

  it("find zero pairs and take them away, keeping what the tiles add up to", () => {
    const c = counts({ one: 3, negOne: 5, x: 2, negX: 2, xx: 1 });
    expect(zeroPairs(c)).toBe(5);
    const left = withoutZeroPairs(c);
    expect(left).toEqual(counts({ negOne: 2, xx: 1 }));
    expect(tilesValue(left)).toEqual(tilesValue(c));
    expect(zeroPairs(left)).toBe(0);
    expect(totalTiles(left)).toBe(3);
  });

  it("add up to a polynomial, in LaTeX and in words", () => {
    const c = counts({ xx: 1, x: 2, negOne: 3 });
    expect(tilesLatex(c)).toBe("x^2+2x-3");
    expect(tilesSpoken(c)).toBe("x squared plus 2 x minus 3");
    expect(tilesLatex(counts({ negXx: 2, negX: 1, one: 1 }))).toBe("-2x^2-x+1");
    expect(tilesSpoken(counts({ negXx: 2, negX: 1, one: 1 }))).toBe("negative 2 x squared minus x plus 1");
    expect(tilesLatex(counts({ x: 2, negX: 2 }))).toBe("0");
    expect(tilesSpoken(NO_TILES)).toBe("zero");
  });

  it("have names and labels with the sign in words, never only a color", () => {
    expect(tileName("xx", "negative")).toBe("negative x squared tile");
    expect(tileName("one", "positive", 3)).toBe("1 tiles");
    expect(tileLabel("xx", "negative")).toBe("−x²");
    expect(tileLabel("one", "positive")).toBe("+1");
  });
});

describe("the tiles' layout", () => {
  it("comes from the counts alone, with every tile apart and inside the box", () => {
    const obj = createTiles({ position: { x: 0, y: 0 }, counts: { xx: 2, negX: 5, one: 12, negOne: 1 } });
    const layout = tilesLayout(obj);
    expect(layout.tiles).toHaveLength(20);
    expect(tilesLayout(obj)).toEqual(layout);
    for (const t of layout.tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.x + t.width).toBeLessThanOrEqual(layout.width + 0.001);
      expect(t.y + t.height).toBeLessThanOrEqual(layout.height + 0.001);
    }
    for (const [i, a] of layout.tiles.entries())
      for (const b of layout.tiles.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
  });

  it("makes an x tile three times a 1 tile and x squared its square, and is never empty", () => {
    const u = 10;
    const kinds = tilesLayout({ counts: counts({ one: 1, x: 1, xx: 1 }), unit: u }).tiles;
    expect(kinds.find((t) => t.kind === "one")).toMatchObject({ width: u, height: u });
    expect(kinds.find((t) => t.kind === "x")).toMatchObject({ width: 3 * u, height: u });
    expect(kinds.find((t) => t.kind === "xx")).toMatchObject({ width: 3 * u, height: 3 * u });
    const empty = tilesLayout({ counts: NO_TILES, unit: u });
    expect(empty.width).toBeGreaterThan(0);
    expect(empty.height).toBeGreaterThan(0);
  });

  it("is found in the reading order like any object", () => {
    const a = createTiles({ id: "a", position: { x: 300, y: 0 }, counts: { x: 1 } });
    const b = createTiles({ id: "b", position: { x: 0, y: 0 }, counts: { one: 1 } });
    expect(readingOrder(docOf(a, b))).toEqual(["b", "a"]);
  });
});

describe("the tiles are read aloud", () => {
  it("say what is there, what it adds up to and that zero pairs can go", () => {
    const obj = createTiles({ position: { x: 0, y: 0 }, counts: { xx: 1, x: 2, negX: 1, negOne: 3 } });
    expect(describeTiles(obj)).toBe(
      "Algebra tiles: 1 x squared tile, 2 x tiles, 1 negative x tile, 3 negative 1 tiles. Together: x squared plus x minus 3. 1 zero pair can be taken away",
    );
    expect(describeObject(obj)).toContain("Algebra tiles: 1 x squared tile");
    expect(describeTiles(createTiles({ position: { x: 0, y: 0 } }))).toContain("none yet");
  });
});

describe("the tiles object is checked", () => {
  const good = createTiles({ id: "t", position: { x: 5, y: 6 }, counts: { x: 2 } });

  it("reads a good object back as it is, and a missing count as none", () => {
    expect(validateObject(JSON.parse(JSON.stringify(good)), "t")).toEqual(good);
    const { one: _one, ...fewer } = good.counts;
    expect(validateObject({ ...good, counts: fewer }, "t")).toMatchObject({ counts: good.counts });
  });

  it.each([
    ["a negative count", { x: -1 }],
    ["a fraction", { x: 1.5 }],
    ["too many", { xx: TILES_MAX + 1 }],
    ["a word", { one: "3" }],
  ])("refuses %s", (_name, bad) => {
    expect(() => validateObject({ ...good, counts: { ...good.counts, ...bad } }, "t")).toThrow(DocumentFormatError);
  });

  it("refuses a unit that is not a positive number, and keeps the file valid as a whole", () => {
    expect(() => validateObject({ ...good, unit: 0 }, "t")).toThrow(DocumentFormatError);
    expect(validateDocument(JSON.parse(JSON.stringify(docOf(good)))).objects.t).toEqual(good);
  });

  it("survives the Yjs document as it is", () => {
    const doc = docOf(good, createTiles({ id: "u", position: { x: 0, y: 0 }, counts: { negXx: 4 }, unit: 40 }));
    expect(fromYDoc(toYDoc(doc))).toEqual(doc);
  });
});

describe("the tiles change only through commands", () => {
  const start = createTiles({ id: "t", position: { x: 0, y: 0 }, counts: { x: 1 } });
  const doc = docOf(start);

  it("update the counts, and undo puts them back", () => {
    const next = changeTiles(start.counts, "one", "negative", 2) as { counts: TileCounts };
    const done = applyCommand(doc, { type: "update", id: "t", patch: { counts: next.counts } });
    expect(done.changed).toBe(true);
    expect((done.doc.objects.t as typeof start).counts).toEqual(counts({ x: 1, negOne: 2 }));
    expect(applyCommand(done.doc, done.inverse).doc).toEqual(doc);
    expect(applyCommand(doc, { type: "update", id: "t", patch: { counts: start.counts } }).changed).toBe(false);
  });

  it("have no other field to change", () => {
    expect(() => applyCommand(doc, { type: "update", id: "t", patch: { cells: [["x"]] } as never })).toThrow(
      CommandError,
    );
    expect(() =>
      applyCommand(doc, { type: "update", id: "t", patch: { size: { width: 1, height: 1 } } as never }),
    ).toThrow(CommandError);
  });
});
