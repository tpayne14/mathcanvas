import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { checkLink } from "./connections";
import { createEquation, createGraph, createTiles, createTable } from "./factories";
import { tileCountsOf, pieceList } from "./tilePieces";
import { isBalanced, tileLinkStatus, PAUSED_MESSAGE } from "./tileLink";
import { tilesValue } from "./tiles";
import type { Equation, Link, Tiles, WorkspaceDocument } from "./types";
import { documentOf } from "../test/documents";

/** The fourth link: an equation and a mat of tiles follow each other, live (Track O, step O4). */

const at = { x: 0, y: 0 };
const link: Link = { from: { object: "e" }, to: { object: "m" } };
const board = (latex = "2x+3=7", mat: Partial<Parameters<typeof createTiles>[0]> = {}) =>
  documentOf([createEquation({ id: "e", position: at, latex }), createTiles({ id: "m", position: at, ...mat })]);
const mat = (doc: WorkspaceDocument) => doc.objects.m as Tiles;
const eq = (doc: WorkspaceDocument) => doc.objects.e as Equation;
const linked = (latex = "2x+3=7", m: Partial<Parameters<typeof createTiles>[0]> = {}) =>
  applyCommand(board(latex, m), { type: "connect", link }).doc;
const net = (doc: WorkspaceDocument) => {
  const c = tileCountsOf(mat(doc));
  return { left: tilesValue(c.left), right: c.right ? tilesValue(c.right) : undefined };
};
const edit = (doc: WorkspaceDocument, latex: string) =>
  applyCommand(doc, { type: "update", id: "e", patch: { latex } });

describe("the equation to tiles link", () => {
  it("is allowed from an equation to a mat, and from nothing else", () => {
    const doc = documentOf([
      createEquation({ id: "e", position: at, latex: "x=1" }),
      createTiles({ id: "m", position: at }),
      createTiles({ id: "m2", position: at }),
      createTable({ id: "t", position: at }),
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
    ]);
    expect(checkLink(doc, link)).toMatchObject({ ok: true, kind: "tiles" });
    expect(checkLink(doc, { from: { object: "m" }, to: { object: "e" } })).toMatchObject({ ok: false });
    expect(checkLink(doc, { from: { object: "m" }, to: { object: "m2" } })).toMatchObject({ ok: false });
    expect(checkLink(doc, { from: { object: "e" }, to: { object: "t" } })).toMatchObject({ ok: false });
  });

  it("lets an equation be on a graph and on a mat at once, and takes the place of only the same kind", () => {
    const doc = documentOf([
      createEquation({ id: "e", position: at, latex: "x=1" }),
      createTiles({ id: "m", position: at }),
      createTiles({ id: "m2", position: at }),
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
    ]);
    let d = applyCommand(doc, { type: "connect", link }).doc;
    d = applyCommand(d, { type: "connect", link: { from: { object: "e" }, to: { object: "g" } } }).doc;
    expect(Object.keys(d.links!)).toHaveLength(2);
    d = applyCommand(d, { type: "connect", link: { from: { object: "e" }, to: { object: "m2" } } }).doc;
    expect(
      Object.values(d.links!)
        .map((l) => l.to.object)
        .sort(),
    ).toEqual(["g", "m2"]);
  });
});

describe("the mat follows the equation", () => {
  it("is made to say the equation when the link is made, as an equation mat", () => {
    const doc = linked();
    expect(mat(doc).matLayout).toBe("equation");
    expect(net(doc)).toEqual({ left: { xx: 0, x: 2, one: 3 }, right: { xx: 0, x: 0, one: 7 } });
    expect(Object.keys(mat(doc).pieces)).toHaveLength(12);
  });

  it("shows an expression on a plain mat", () => {
    const doc = linked("x^2+5x+6");
    expect(mat(doc).matLayout).toBe("plain");
    expect(net(doc).left).toEqual({ xx: 1, x: 5, one: 6 });
  });

  it("keeps every tile that still belongs where it is, adds new ones in free spots", () => {
    const start = linked();
    const before = pieceList(mat(start).pieces);
    const next = edit(start, "2x+5=7").doc;
    expect(net(next)).toEqual({ left: { xx: 0, x: 2, one: 5 }, right: { xx: 0, x: 0, one: 7 } });
    const after = mat(next).pieces;
    for (const p of before)
      expect(after[p.id]).toEqual({ kind: p.kind, sign: p.sign, x: p.x, y: p.y, turned: p.turned });
    expect(Object.keys(after)).toHaveLength(14);
  });

  it("takes the surplus away, the most recently added first", () => {
    const start = linked("3x=6");
    const xs = pieceList(mat(start).pieces).filter((p) => p.kind === "x");
    const next = edit(start, "2x=6").doc;
    const left = pieceList(mat(next).pieces)
      .filter((p) => p.kind === "x")
      .map((p) => p.id);
    expect(left).toEqual(xs.slice(0, 2).map((p) => p.id));
  });

  it("takes the letter of the equation, any one letter, for an empty mat", () => {
    const doc = linked("3n+1=7");
    expect(mat(doc).variable).toBe("n");
    expect(net(doc).left).toEqual({ xx: 0, x: 3, one: 1 });
    expect(mat(linked("x+1=2")).variable).toBeUndefined();
  });

  it("changes between a plain and an equation mat when the line gains or loses its equals sign", () => {
    const start = linked("x+2");
    expect(mat(start).matLayout).toBe("plain");
    const next = edit(start, "x+2=5").doc;
    expect(mat(next).matLayout).toBe("equation");
    expect(net(next).right).toEqual({ xx: 0, x: 0, one: 5 });
  });

  it("leaves a mat that already says it alone (zero pairs and all)", () => {
    const start = linked("x+1");
    const m = mat(start);
    const ids = Object.keys(m.pieces);
    // A zero pair added: the tiles add up to the same, so the equation is left as it was written.
    const next = applyCommand(start, {
      type: "update",
      id: "m",
      patch: {
        pieces: {
          ...m.pieces,
          extra: { kind: "x", sign: "negative", x: 9, y: 9, turned: false },
          extra2: { kind: "x", sign: "positive", x: 9, y: 12, turned: false },
        },
      },
    }).doc;
    expect(Object.keys(mat(next).pieces)).toHaveLength(ids.length + 2);
    expect(eq(next).latex).toBe("x+1");
  });
});

describe("the equation follows the mat", () => {
  it("is rewritten when a tile is added or taken away", () => {
    const start = linked();
    const m = mat(start);
    const oneId = pieceList(m.pieces).find((p) => p.kind === "one" && p.x < (m.equalsX ?? 0))!.id;
    const gone = { ...m.pieces };
    delete gone[oneId];
    const next = applyCommand(start, { type: "update", id: "m", patch: { pieces: gone } }).doc;
    expect(eq(next).latex).toBe("2x+2=7");
  });

  it("follows a tile dragged across to the other side", () => {
    const start = linked();
    const m = mat(start);
    const oneId = pieceList(m.pieces).find((p) => p.kind === "one" && p.x < (m.equalsX ?? 0))!.id;
    const moved = { ...m.pieces, [oneId]: { ...m.pieces[oneId]!, x: (m.equalsX ?? 0) + 6 } };
    const next = applyCommand(start, { type: "update", id: "m", patch: { pieces: moved } }).doc;
    expect(eq(next).latex).toBe("2x+2=8");
  });

  it("is one undo step for both, and one redo", () => {
    const start = linked();
    const m = mat(start);
    const [first] = pieceList(m.pieces);
    const gone = { ...m.pieces };
    delete gone[first!.id];
    const done = applyCommand(start, { type: "update", id: "m", patch: { pieces: gone } });
    expect(done.doc).not.toEqual(start);
    const undone = applyCommand(done.doc, done.inverse);
    expect(undone.doc).toEqual(start);
    const redone = applyCommand(undone.doc, done.inverse && { type: "update", id: "m", patch: { pieces: gone } });
    expect(eq(redone.doc).latex).toBe(eq(done.doc).latex);
  });

  it("undoes an equation edit with the tiles it changed", () => {
    const start = linked();
    const done = edit(start, "x+9=7");
    expect(net(done.doc).left).toEqual({ xx: 0, x: 1, one: 9 });
    expect(applyCommand(done.doc, done.inverse).doc).toEqual(start);
  });
});

describe("a link that tiles can't show is paused", () => {
  it("keeps the last tiles, leaves the equation alone and follows again once it can be shown", () => {
    const start = linked();
    const paused = edit(start, "x^3=8").doc;
    expect(mat(paused).pieces).toEqual(mat(start).pieces);
    expect(tileLinkStatus(paused, mat(paused))).toMatchObject({ status: "paused" });
    // A tile change while paused does not rewrite the equation.
    const m = mat(paused);
    const [first] = pieceList(m.pieces);
    const gone = { ...m.pieces };
    delete gone[first!.id];
    const still = applyCommand(paused, { type: "update", id: "m", patch: { pieces: gone } }).doc;
    expect(eq(still).latex).toBe("x^3=8");
    const back = edit(still, "x^2=4").doc;
    expect(tileLinkStatus(back, mat(back))).toMatchObject({ status: "linked" });
    expect(net(back)).toEqual({ left: { xx: 1, x: 0, one: 0 }, right: { xx: 0, x: 0, one: 4 } });
    expect(PAUSED_MESSAGE).toBe("Not linked: this can't be shown with tiles");
  });

  it.each([
    ["x^3=8", "a power past 2"],
    ["x/2=3", "a fraction"],
    ["0.5x=3", "a decimal"],
    ["21x=3", "more than 20 of a tile"],
    ["x+y=3", "a second letter"],
    ["x<3", "an inequality"],
  ])("%s (%s)", (latex) => {
    const doc = linked("x=3");
    const next = edit(doc, latex).doc;
    expect(tileLinkStatus(next, mat(next)).status).toBe("paused");
  });
});

describe("a mat saved before Track O", () => {
  it("is still joined to the equation its old field names", () => {
    const doc = documentOf([
      createEquation({ id: "e", position: at, latex: "2x=4" }),
      createTiles({ id: "m", position: at, matLayout: "equation", equation: "e" }),
    ]);
    expect(tileLinkStatus(doc, mat(doc)).status).toBe("linked");
  });
});

describe("an equation mat keeps its sides equal, quietly", () => {
  const dropOne = (doc: WorkspaceDocument, zone: "left" | "right") => {
    const m = mat(doc);
    const id = pieceList(m.pieces).find(
      (p) => p.kind === "one" && (p.x < (m.equalsX ?? 0) ? "left" : "right") === zone,
    )!.id;
    const pieces = { ...m.pieces };
    delete pieces[id];
    return applyCommand(doc, { type: "update", id: "m", patch: { pieces } }).doc;
  };

  it("starts balanced, with the equation it was set from", () => {
    const doc = linked();
    expect(mat(doc).balancedFrom).toBe("2x+3=7");
    expect(isBalanced(mat(doc))).toBe(true);
  });

  it("is not balanced once one side alone changes, and balanced again when the other follows", () => {
    const one = dropOne(linked(), "left");
    expect(isBalanced(mat(one))).toBe(false);
    // The start stays where it was, so the mat knows what to get back to.
    expect(mat(one).balancedFrom).toBe("2x+3=7");
    // One from each side keeps the answer (2x + 2 = 6 is 2x + 3 = 7): balanced, and the start moves along.
    const both = dropOne(one, "right");
    expect(isBalanced(mat(both))).toBe(true);
    expect(mat(both).balancedFrom).toBe("2x+2=6");
    // Another from the left alone: not balanced; one from the right too brings it back.
    const off = dropOne(both, "left");
    expect(isBalanced(mat(off))).toBe(false);
    const back = dropOne(off, "right");
    expect(isBalanced(mat(back))).toBe(true);
    expect(mat(back).balancedFrom).toBe("2x+1=5");
  });

  it("starts again from an equation typed in", () => {
    const one = dropOne(linked(), "left");
    const typed = edit(one, "3x=9").doc;
    expect(mat(typed).balancedFrom).toBe("3x=9");
    expect(isBalanced(mat(typed))).toBe(true);
  });

  it("is always balanced for a mat joined to nothing and a plain mat", () => {
    const loose = documentOf([createTiles({ id: "m", position: at, matLayout: "equation" })]);
    expect(isBalanced(loose.objects.m as Tiles)).toBe(true);
    expect(isBalanced(mat(linked("x+1")))).toBe(true);
  });
});
