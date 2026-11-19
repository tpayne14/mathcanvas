import { describe, expect, it } from "vitest";
import { createActions } from "../../doc/actions";
import { numberLineRow } from "../../doc/factories";
import { createWorkspaceStore } from "../../doc/store";
import type { Graph, GraphLine } from "../../doc/types";
import { validateDocument } from "../../doc/validate";
import { serializeDocument, parseDocumentFile } from "../../persistence/file";
import {
  addedLabel,
  movedLabel,
  movedPiece,
  newPiece,
  nudgedPiece,
  piecesOf,
  restyled,
  restyleLabel,
  spokenPiece,
  withoutPiece,
  withPiece,
  type Piece,
} from "./pieceEdits";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

function setup(functions: string[] = []) {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  const added = actions.addGraph({ position: { x: 0, y: 0 }, functions });
  const graph = () => store.getState().doc.objects[added.id] as Graph;
  return { store, actions, graph };
}

const lineOf = (
  a: [number, number],
  b: [number, number],
  more: Partial<GraphLine> = {},
): Extract<Piece, { list: "plotLines" }> => ({
  list: "plotLines",
  value: {
    id: "l",
    kind: "line",
    a: { x: a[0], y: a[1] },
    b: { x: b[0], y: b[1] },
    dashed: false,
    color: "#1971c2",
    ...more,
  },
});

describe("placing pieces", () => {
  it("snaps a new point to whole numbers, with the next color and a hidden name", () => {
    const { graph } = setup(["y=x"]);
    const piece = newPiece("openPoint", { x: 2.4, y: -3.6 }, graph(), VIEW, "p", false);
    expect(piece).toEqual({
      list: "plotPoints",
      value: { id: "p", name: "A", x: 2, y: -4, open: true, color: "#e03131", hideName: true },
    });
    expect(addedLabel(piece, "Graph 1")).toBe("Added an open point at (2, -4) to Graph 1");
  });

  it("starts a line at slope 1 with its points 2 apart, and a segment on a number line 2 long", () => {
    const { graph } = setup();
    const line = newPiece("dashedLine", { x: 0.2, y: 0.3 }, graph(), VIEW, "l", false);
    expect(line.value).toMatchObject({ kind: "line", dashed: true, a: { x: 0, y: 0 }, b: { x: 2, y: 2 } });
    expect(addedLabel(line, "Graph 1")).toBe("Added a dashed line through (0, 0) and (2, 2) to Graph 1");
    const segment = newPiece("lineSegment", { x: 9.2, y: 0 }, graph(), VIEW, "s", true);
    // Not past the end of the line: it ends at 9 and starts 2 before.
    expect(segment.value).toMatchObject({ kind: "segment", from: 7, to: 9 });
  });

  it("shades around exactly where it was tapped", () => {
    const { graph } = setup();
    expect(newPiece("shade", { x: 1.234, y: -5.678 }, graph(), VIEW, "r", false).value).toMatchObject({
      at: { x: 1.23, y: -5.68 },
    });
  });
});

describe("moving pieces", () => {
  it("moves a line's point, but never onto its other point", () => {
    const line = lineOf([0, 0], [2, 2]);
    expect(movedPiece(line, "a", { x: 0, y: 0 }, { x: -3.2, y: 1.1 }, VIEW).value).toMatchObject({
      a: { x: -3, y: 1 },
      b: { x: 2, y: 2 },
    });
    expect(movedPiece(line, "a", { x: 0, y: 0 }, { x: 2.1, y: 1.9 }, VIEW)).toBe(line);
  });

  it("slides a whole line by whole steps, keeping both points on the view", () => {
    const line = lineOf([6, 0], [8, 2]);
    expect(movedPiece(line, "body", { x: 7, y: 1 }, { x: 13.4, y: 2.2 }, VIEW).value).toMatchObject({
      a: { x: 8, y: 1 },
      b: { x: 10, y: 3 },
    });
  });

  it("swaps a number line segment's ends when one is dragged past the other, each keeping its dot", () => {
    const segment: Piece = {
      list: "numberLinePieces",
      value: { id: "s", kind: "segment", from: 1, to: 3, fromOpen: true, toOpen: false, color: "#1971c2" },
    };
    expect(movedPiece(segment, "from", { x: 1, y: 0 }, { x: 5.2, y: 0 }, VIEW).value).toMatchObject({
      from: 3,
      to: 5,
      fromOpen: false,
      toOpen: true,
    });
    expect(movedPiece(segment, "from", { x: 1, y: 0 }, { x: 3.1, y: 0 }, VIEW)).toBe(segment);
  });

  it("moves by one with the arrow keys, and stops at the edge of the view", () => {
    const point: Piece = { list: "plotPoints", value: { id: "p", name: "A", x: 9, y: 0 } };
    expect(nudgedPiece(point, "point", 1, 0, VIEW).value).toMatchObject({ x: 10, y: 0 });
    expect(nudgedPiece({ ...point, value: { ...point.value, x: 10 } }, "point", 1, 0, VIEW).value).toMatchObject({
      x: 10,
    });
  });

  it("says where it went", () => {
    const pieces = {
      plotPoints: [],
      plotLines: [lineOf([0, 0], [2, 2]).value],
      shadedRegions: [],
      numberLinePieces: [],
    };
    expect(movedLabel(pieces, lineOf([1, 0], [3, 2]))).toBe("Moved Line 1 to (1, 0) and (3, 2)");
    expect(restyleLabel(pieces, lineOf([0, 0], [2, 2]), { dashed: true })).toBe("Made Line 1 dashed");
    expect(restyleLabel(pieces, lineOf([0, 0], [2, 2]), { color: "#e03131" })).toBe("Made Line 1 red");
  });
});

describe("pieces said aloud", () => {
  it("goes exactly where it was said, and shades the side of the last line", () => {
    const { graph } = setup();
    const point = spokenPiece({ kind: "point", open: false, at: [2.5, 13] }, graph(), "p", false);
    expect(point).toMatchObject({ value: { x: 2.5, y: 13, open: false } });
    expect(spokenPiece({ kind: "shadeSide", side: "above", line: null }, graph(), "r", false)).toEqual({
      error: "Place a whole line first, then say which side of it to shade.",
    });
    const withLine = { ...graph(), plotLines: [lineOf([0, 0], [2, 2]).value] };
    expect(spokenPiece({ kind: "shadeSide", side: "above", line: null }, withLine, "r", false)).toMatchObject({
      value: { at: { x: 1, y: 2 } },
    });
    expect(spokenPiece({ kind: "shadeSide", side: "left of", line: 3 }, withLine, "r", false)).toEqual({
      error: "There's no line 3. There is 1 line.",
    });
  });
});

describe("saving pieces", () => {
  it("is one undo step each, announced", () => {
    const { actions, graph, store } = setup();
    const piece = newPiece("closedPoint", { x: 1, y: 1 }, graph(), VIEW, "p", false);
    const label = addedLabel(piece, "Graph 1");
    actions.setPieces(graph().id, withPiece(piecesOf(graph()), piece).change, label);
    expect(store.getState().lastEvent).toMatchObject({ label: "Added a closed point at (1, 1) to Graph 1" });
    expect(graph().plotPoints).toHaveLength(1);
    // Placing on a graph with nothing typed keeps it a coordinate plane.
    expect(graph().display).toBe("plane");
    actions.undo();
    expect(graph().plotPoints).toHaveLength(0);
  });

  it("merges a burst of arrow-key moves into one undo step", () => {
    const { actions, graph } = setup();
    const piece = newPiece("closedPoint", { x: 0, y: 0 }, graph(), VIEW, "p", false);
    actions.setPieces(graph().id, withPiece(piecesOf(graph()), piece).change, "Added");
    for (let i = 1; i <= 3; i++) {
      const moved = nudgedPiece({ list: "plotPoints", value: graph().plotPoints[0]! }, "point", 1, 0, VIEW);
      actions.setPieces(graph().id, withPiece(piecesOf(graph()), moved).change, "Moved", "piece:p");
    }
    expect(graph().plotPoints[0]).toMatchObject({ x: 3 });
    actions.undo();
    expect(graph().plotPoints[0]).toMatchObject({ x: 0 });
  });

  it("grows a number line a row for its first piece when it has typed rows, and shrinks it again", () => {
    const { actions, graph } = setup(["x>3"]);
    const height = graph().size.height;
    const ray = newPiece("ray", { x: 1, y: 0 }, graph(), graph().viewport, "r", true);
    actions.setPieces(graph().id, withPiece(piecesOf(graph()), ray).change, "Added");
    expect(graph().size.height).toBe(height + numberLineRow(22));
    actions.setPieces(graph().id, withoutPiece(piecesOf(graph()), ray).change, "Removed");
    expect(graph().size.height).toBe(height);
  });

  it("round-trips through a file, and turns away a line with two points the same", () => {
    const { actions, graph, store } = setup();
    let pieces = piecesOf(graph());
    for (const piece of [
      lineOf([0, 0], [2, 2], { id: "l1", dashed: true }),
      { list: "shadedRegions", value: { id: "r1", at: { x: -3, y: 3 }, color: "#2f9e44" } } as Piece,
      newPiece("openPoint", { x: 4, y: 4 }, graph(), VIEW, "p1", false),
    ]) {
      pieces = withPiece(pieces, piece).pieces;
    }
    actions.setPieces(graph().id, pieces, "Placed");
    const doc = store.getState().doc;
    expect(parseDocumentFile(serializeDocument(doc))).toEqual(doc);

    const broken = JSON.parse(JSON.stringify(doc));
    broken.objects[graph().id].plotLines[0].b = { x: 0, y: 0 };
    expect(() => validateDocument(broken)).toThrow(/two different points/);
  });

  it("restyles a piece", () => {
    const line = lineOf([0, 0], [2, 2]);
    expect(restyled(line, { kind: "segment" }).value).toMatchObject({ kind: "segment" });
  });
});
