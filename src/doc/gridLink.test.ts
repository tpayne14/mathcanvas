import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { checkLink, dropBrokenLinks, effectiveLinks, linkKey, portLabel, withValidLinks } from "./connections";
import { describeInDocument, graphLinkPhrase } from "./describe";
import { createGraph } from "./factories";
import { createGridMath, newCell, newRow } from "./gridMath";
import { typeInto } from "./gridTyping";
import { linkedFunctions, rowsLinkedTo } from "./linkedFunctions";
import { pointsOf } from "../canvas/svg/connectionPoints";
import { wiresOf } from "../canvas/svg/wires";
import type { GridMath, Link, WorkspaceDocument } from "./types";
import { documentOf } from "../test/documents";

/** A row of grid math wired to a graph (Track P, step P5): the row is the output, live as the boxes change. */

const at = { x: 0, y: 0 };
const cells = (...parts: [string, string?][]) =>
  parts.map(([content, kind]) => newCell((kind ?? "math") as "math", content));
const sign = (s: string): [string, string] => [s, "sign"];

const block = (): GridMath =>
  createGridMath({
    id: "b",
    position: at,
    rows: [
      { ...newRow(cells(["y"], sign("="), ["2x"], sign("+"), ["1"])), id: "r1" },
      { ...newRow(cells(["Step 1", "text"])), id: "r2" },
      { ...newRow(cells([""])), id: "r3" },
    ],
  });
const board = () =>
  documentOf([
    block(),
    createGraph({ id: "g", position: { x: 400, y: 0 }, functions: ["y=x"] }),
    createGraph({ id: "g2", position: { x: 400, y: 400 }, functions: [] }),
    createGraph({ id: "n", position: at, functions: [], display: "numberLine" }),
  ]);
const row = (id = "r1", graph = "g"): Link => ({ from: { object: "b", function: id }, to: { object: graph } });
const connect = (doc: WorkspaceDocument, link: Link) => applyCommand(doc, { type: "connect", link });

describe("the link from a row to a graph", () => {
  it("is allowed from a row of a block to a graph, and is its own kind", () => {
    expect(checkLink(board(), row())).toMatchObject({ ok: true, kind: "row" });
  });

  it("is refused without a row, for a row that isn't there, and to a number line", () => {
    const doc = board();
    const whole = checkLink(doc, { from: { object: "b" }, to: { object: "g" } });
    expect(!whole.ok && whole.reason).toMatch(/Choose one row/);
    expect(checkLink(doc, row("nope")).ok).toBe(false);
    const line = checkLink(doc, row("r1", "n"));
    expect(!line.ok && line.reason).toMatch(/number line/);
  });

  it("is refused the other way round and to anything but a graph, with a reason", () => {
    const doc = board();
    expect(checkLink(doc, { from: { object: "g" }, to: { object: "b", function: "r1" } }).ok).toBe(false);
    const other = checkLink(doc, { from: { object: "b", function: "r1" }, to: { object: "b" } });
    expect(!other.ok && other.reason).toMatch(/can't link to another block/);
  });

  it("takes the place of the row's link to another graph", () => {
    const first = connect(board(), row("r1", "g")).doc;
    const check = checkLink(first, row("r1", "g2"));
    expect(check.ok && check.replaces.map(linkKey)).toEqual([linkKey(row("r1", "g"))]);
    const second = connect(first, row("r1", "g2")).doc;
    expect(effectiveLinks(second).map(linkKey)).toEqual([linkKey(row("r1", "g2"))]);
  });

  it("lets two rows of one block go to one graph", () => {
    const doc = connect(connect(board(), row("r1")).doc, row("r3")).doc;
    expect(effectiveLinks(doc)).toHaveLength(2);
  });

  it("draws the row on the graph, and follows it as the boxes change", () => {
    const doc = connect(board(), row()).doc;
    const graph = doc.objects.g as ReturnType<typeof createGraph>;
    expect(rowsLinkedTo(doc, "g").map((r) => r.row.id)).toEqual(["r1"]);
    expect(linkedFunctions(doc, graph).map((f) => f.latex)).toEqual(["y=2x+1"]);
    // Typing into the row's third box changes what the graph draws.
    const b = doc.objects.b as GridMath;
    const typed = typeInto(b, { row: 0, index: 2 }, "3x").block;
    const after = applyCommand(doc, { type: "update", id: "b", patch: { gridRows: typed.gridRows } }).doc;
    expect(linkedFunctions(after, graph).map((f) => f.latex)).toEqual(["y=3x+1"]);
  });

  it("draws nothing for a row of words or an empty row, and keeps the link", () => {
    const doc = connect(connect(board(), row("r2")).doc, row("r3")).doc;
    expect(linkedFunctions(doc, doc.objects.g as ReturnType<typeof createGraph>)).toEqual([]);
    expect(effectiveLinks(doc)).toHaveLength(2);
  });

  it("is dropped with its row or its block, and survives a file or a synced board", () => {
    const doc = connect(board(), row()).doc;
    const noRow = applyCommand(doc, {
      type: "update",
      id: "b",
      patch: { gridRows: (doc.objects.b as GridMath).gridRows.filter((r) => r.id !== "r1") },
    }).doc;
    expect(dropBrokenLinks(noRow).dropped).toEqual([]);
    expect(effectiveLinks(noRow)).toHaveLength(0);
    expect(
      effectiveLinks(withValidLinks(board(), [row(), { from: { object: "b" }, to: { object: "g" } }])),
    ).toHaveLength(1);
  });

  it("has a connection point for each row, at the block's right edge, and a wire once linked", () => {
    const doc = connect(board(), row()).doc;
    const points = pointsOf(doc, "b", false);
    expect(points.map((p) => p.port.function)).toEqual(["r1", "r2", "r3"]);
    expect(points[0]!.name).toBe("Output of Grid math, row 1");
    expect(points.every((p) => p.at.x === points[0]!.at.x)).toBe(true);
    expect(wiresOf(doc)).toHaveLength(1);
  });

  it("is said in words", () => {
    const doc = connect(board(), row()).doc;
    expect(portLabel(doc, row().from)).toBe("Grid math, row 1");
    expect(graphLinkPhrase(doc, doc.objects.g!)).toMatch(/Shows y equals 2 x plus 1/);
    expect(graphLinkPhrase(doc, doc.objects.b!)).toBe("Row 1 is linked to Graph, which follows it");
    expect(describeInDocument(doc, doc.objects.b!)).toMatch(/Row 1 is linked to Graph/);
  });
});
