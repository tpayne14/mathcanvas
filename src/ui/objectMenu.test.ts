import { describe, expect, it, vi } from "vitest";
import {
  createEquation,
  createFrame,
  createGeometry,
  createGraph,
  createShape,
  createTable,
  createText,
} from "../doc/factories";
import type { DocObject, WorkspaceDocument } from "../doc/types";
import { allActions, objectMenu, type ObjectMenuHost, type ObjectMenuModel } from "./objectMenu";

const at = { x: 0, y: 0 };
const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
  schemaVersion: 1,
  objects: Object.fromEntries(objects.map((o) => [o.id, o])),
  order: objects.map((o) => o.id),
});
const host = (extra: Partial<ObjectMenuHost> = {}): ObjectMenuHost => ({
  where: "bar",
  run: vi.fn(),
  command: vi.fn(),
  details: vi.fn(),
  connect: vi.fn(),
  linkedHere: [],
  unlink: vi.fn(),
  styleCopied: false,
  ...extra,
});
const labels = (m: ObjectMenuModel) => [...m.tiles, ...m.groups.flatMap((g) => g.items)].map((a) => a.label);
const groupLabels = (m: ObjectMenuModel) => m.groups.map((g) => g.label).filter(Boolean);

describe("the object menu", () => {
  it("has the four tiles and ends with Details and Delete", () => {
    const rect = createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } });
    const m = objectMenu(docOf(rect), ["r"], host());
    expect(m.tiles.map((t) => t.label)).toEqual(["Duplicate", "Lock", "Copy as picture", "Arrange"]);
    expect(m.tiles[3]!.submenu!.map((a) => a.label)).toEqual([
      "Bring to front",
      "Bring forward",
      "Send backward",
      "Send to back",
    ]);
    const list = m.groups.flatMap((g) => g.items);
    expect(list.at(-2)!.label).toBe("Details");
    expect(list.at(-1)).toMatchObject({ label: "Delete", danger: true });
    expect(labels(m)).not.toContain("Copy to clipboard as SVG");
  });

  it("offers Flip on shapes, and not on a graph, text or a geometry", () => {
    const rect = createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } });
    const line = createShape({ id: "l", kind: "line", position: at, size: { width: 20, height: 0 } });
    const graph = createGraph({ position: at, id: "g" });
    const text = createText({ text: "hi", position: at, id: "t" });
    expect(labels(objectMenu(docOf(rect), ["r"], host()))).toContain("Flip horizontal");
    expect(labels(objectMenu(docOf(line), ["l"], host()))).toContain("Flip vertical");
    expect(labels(objectMenu(docOf(graph), ["g"], host()))).not.toContain("Flip horizontal");
    expect(labels(objectMenu(docOf(text), ["t"], host()))).not.toContain("Flip horizontal");
  });

  it("gives an equation Show as, and a graph its Links", () => {
    const eq = createEquation({ latex: "x^2+5x+6", position: at, id: "e" });
    const m = objectMenu(docOf(eq), ["e"], host());
    expect(groupLabels(m)).toContain("Show as");
    expect(labels(m)).toEqual(expect.arrayContaining(["Algebra tiles", "An X-box", "Grid boxes", "Connect to…"]));
    const graph = createGraph({ position: at, id: "g" });
    const g = objectMenu(docOf(graph), ["g"], host({ linkedHere: [{ id: "t1", name: "Table 1" }] }));
    expect(groupLabels(g)).not.toContain("Show as");
    expect(labels(g)).toEqual(expect.arrayContaining(["Show equations", "Unlink Table 1", "Connect to…"]));
    expect(labels(objectMenu(docOf(graph), ["g"], host({ showingEquations: true })))).toContain("Hide equations");
  });

  it("links a table to a graph, and changes or unlinks a linked one", () => {
    const table = createTable({ position: at, id: "t" });
    expect(labels(objectMenu(docOf(table), ["t"], host()))).toContain("Link to graph…");
    const linked = { ...table, graphLink: "g" } as DocObject;
    const m = labels(objectMenu(docOf(linked), ["t"], host()));
    expect(m).toEqual(expect.arrayContaining(["Change graph…", "Unlink from graph"]));
  });

  it("links an equation and a graph together when both are selected", () => {
    const eq = createEquation({ latex: "y=x", position: at, id: "e" });
    const graph = createGraph({ position: at, id: "g" });
    expect(labels(objectMenu(docOf(eq, graph), ["e", "g"], host()))).toContain("Link function to graph");
  });

  it("offers the frame actions, and the geometry grid", () => {
    const frame = createFrame({ position: at, size: { width: 100, height: 100 }, id: "f" });
    const inside = {
      ...createShape({ id: "i", kind: "rectangle", position: at, size: { width: 5, height: 5 } }),
      frameId: "f",
    };
    const m = labels(objectMenu(docOf(frame, inside), ["f"], host()));
    expect(m).toContain("Take everything out of the frame");
    expect(m).not.toContain("Put in a new frame");
    expect(labels(objectMenu(docOf(frame, inside), ["i"], host()))).toContain("Put in a new frame");
    const geometry = createGeometry({ position: at, id: "geo" });
    expect(labels(objectMenu(docOf(geometry), ["geo"], host()))).toContain("Show grid in geometry");
  });

  it("keeps Paste style, with its reason, until a style is copied", () => {
    const rect = createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } });
    const paste = (styleCopied: boolean) =>
      allActions(objectMenu(docOf(rect), ["r"], host({ styleCopied }))).find((a) => a.label === "Paste style")!;
    expect(paste(false)).toMatchObject({ disabled: true });
    expect(paste(false).tooltip).toMatch(/copy/i);
    expect(paste(true).disabled).toBeFalsy();
  });

  it("shows a locked object only Unlock, Copy, Copy as picture and Details", () => {
    const rect = {
      ...createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } }),
      locked: true,
    } as DocObject;
    const m = objectMenu(docOf(rect), ["r"], host());
    expect(labels(m)).toEqual(["Unlock", "Copy as picture", "Copy", "Details"]);
  });

  it("adds Cut, Copy and Paste on the board's right-click, as the first group", () => {
    const rect = createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } });
    const bar = objectMenu(docOf(rect), ["r"], host());
    const board = objectMenu(docOf(rect), ["r"], host({ where: "board" }));
    expect(board.groups[0]!.items.map((a) => a.label)).toEqual(["Cut", "Copy", "Paste"]);
    expect(labels(board).filter((l) => !["Cut", "Copy", "Paste"].includes(l))).toEqual(labels(bar));
  });

  it("gives the empty board its own menu", () => {
    const locked = {
      ...createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } }),
      locked: true,
    } as DocObject;
    const m = objectMenu(docOf(locked), [], host({ where: "board", grid: false, snap: true }));
    expect(m.tiles).toEqual([]);
    expect(labels(m)).toEqual([
      "Paste",
      "Select all",
      "Copy the board as a picture",
      "Show grid",
      "Snap to grid",
      "Unlock all",
    ]);
    expect(allActions(m).find((a) => a.label === "Snap to grid")!.checked).toBe(true);
    const none = objectMenu(docOf(), [], host({ where: "board" }));
    expect(labels(none)).toEqual(["Paste", "Select all", "Copy the board as a picture"]);
  });

  it("runs the board's own actions", () => {
    const rect = createShape({ id: "r", kind: "rectangle", position: at, size: { width: 20, height: 10 } });
    const h = host();
    const m = objectMenu(docOf(rect), ["r"], h);
    m.tiles[0]!.run();
    m.tiles[2]!.run();
    m.tiles[3]!.submenu![0]!.run();
    expect((h.run as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(["duplicate", "png", "front"]);
  });
});
