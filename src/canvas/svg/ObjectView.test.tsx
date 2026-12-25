import { fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyCommand } from "../../doc/commands";
import {
  createEquation,
  createFrame,
  createFreehand,
  createGeometry,
  createGraph,
  createPicture,
  createShape,
  createSticker,
  createTable,
  createText,
  createTiles,
} from "../../doc/factories";
import { emptyDocument, type DocObject, type Geometry, type WorkspaceDocument } from "../../doc/types";
import { axeViolations } from "../../test/axe";
import type { CanvasController, CanvasViewProps } from "../types";
import { boardPicture } from "./boardPicture";
import { ARROWHEAD_SIZE, drawnBounds, freehandPath } from "./drawing";
import { drawObject } from "./objects";
import SvgCanvas from "./SvgCanvas";

// MathLive's element setup needs a real browser; the math layer only uses its markup.
vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));
// JSXGraph needs layout jsdom doesn't have; the e2e tests check the plot itself.
vi.mock("../../ui/math/GraphView", () => ({ GraphView: () => <div data-testid="graph-plot" /> }));

// Counts how often each object is drawn, to show an edit draws only the object it changed.
vi.mock("./objects", async (importOriginal) => {
  const original = await importOriginal<typeof import("./objects")>();
  return { ...original, drawObject: vi.fn(original.drawObject) };
});
const drawn = vi.mocked(drawObject);
const drawsOf = (id: string) => drawn.mock.calls.filter(([obj]) => obj.id === id).length;

const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** A board with one of every drawn type, bottom first. */
function everyType(): WorkspaceDocument {
  const objects: DocObject[] = [
    createFrame({ id: "frame", position: { x: 0, y: 0 }, size: { width: 600, height: 400 }, label: "Group work" }),
    {
      ...createShape({
        id: "rect",
        kind: "rectangle",
        position: { x: 20, y: 30 },
        size: { width: 100, height: 40 },
        text: "box",
        style: { fill: "#a5d8ff" },
      }),
      frameId: "frame",
    },
    createShape({ id: "oval", kind: "ellipse", position: { x: 150, y: 30 }, size: { width: 80, height: 60 } }),
    createShape({ id: "diamond", kind: "diamond", position: { x: 250, y: 30 }, size: { width: 60, height: 60 } }),
    createShape({ id: "line", kind: "line", position: { x: 20, y: 150 }, style: { strokeWidth: 4 } }),
    createShape({ id: "arrow", kind: "arrow", position: { x: 20, y: 200 }, text: "to here" }),
    createFreehand({
      id: "pen",
      position: { x: 300, y: 150 },
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 15 },
        { x: 40, y: 5 },
      ],
    }),
    { ...createText({ id: "text", text: "Hello\nthere", position: { x: 20, y: 260 }, fontSize: 20 }), rotation: 30 },
    createPicture({ id: "pic", position: { x: 400, y: 250 }, size: { width: 64, height: 32 }, src: PNG, alt: "a" }),
    createEquation({ id: "eq", latex: "x^2", position: { x: 700, y: 0 } }),
    createGraph({ id: "graph", position: { x: 700, y: 100 } }),
    createGeometry({ id: "geo", position: { x: 1100, y: 100 } }),
  ];
  return {
    ...emptyDocument(),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

const RECT = { left: 100, top: 50, width: 800, height: 600, right: 900, bottom: 650, x: 100, y: 50 };

function renderBoard(doc: WorkspaceDocument, overrides: Partial<CanvasViewProps> = {}) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ ...RECT, toJSON: () => RECT });
  const ref = createRef<CanvasController>();
  const props: CanvasViewProps = {
    document: doc,
    selection: [],
    theme: "light",
    reducedMotion: false,
    onChanges: vi.fn(),
    onSelectionChange: vi.fn(),
    onToolChange: vi.fn(),
    onZoomChange: vi.fn(),
    onUnsupported: vi.fn(),
    ref,
    ...overrides,
  };
  const result = render(<SvgCanvas {...props} />);
  const group = (id: string) => result.container.querySelector<SVGGElement>(`[data-object-id="${id}"]`)!;
  return { ...result, props, group, controller: () => ref.current! };
}

const placed = (g: SVGGElement) => g.querySelector(":scope > g")!.getAttribute("transform");

describe("objects on the SVG board", () => {
  beforeEach(() => {
    drawn.mockClear();
  });

  it("draws one group per object, in the document's order, those after the last graph or equation above them", () => {
    const doc = everyType();
    const { container } = renderBoard(doc);
    const groups = [...container.querySelectorAll(".mc-objects > [data-object-id]")];
    // The geometry comes after the graph, so it's drawn in the layer above the graphs and equations.
    expect(container.querySelector('.mc-view-top [data-object-id="geo"]')).not.toBeNull();
    expect(container.querySelector('.mc-view [data-object-id="rect"]')).not.toBeNull();
    expect(groups.map((g) => g.getAttribute("data-object-id"))).toEqual(doc.order);
  });

  it("draws rectangles, ovals and diamonds with the document's colors and today's widths", () => {
    const { group } = renderBoard(everyType());
    const rect = group("rect").querySelector("rect")!;
    expect(group("rect")).toHaveAttribute("data-kind", "rectangle");
    expect(placed(group("rect"))).toBe("translate(20 30)");
    expect(rect).toHaveAttribute("width", "100");
    expect(rect).toHaveAttribute("height", "40");
    expect(rect).toHaveAttribute("rx", "10");
    expect(rect).toHaveAttribute("fill", "#a5d8ff");
    expect(rect).toHaveAttribute("stroke", "#1e1e1e");
    // Medium (1.5) is drawn 5.25 thick, to match the pen.
    expect(rect).toHaveAttribute("stroke-width", "5.25");
    const label = group("rect").querySelector('[data-part="label"]')!;
    expect(label).toHaveTextContent("box");
    expect(label.querySelector("tspan")).toHaveAttribute("x", "50");
    expect(label.querySelector("tspan")).toHaveAttribute("text-anchor", "middle");

    const oval = group("oval").querySelector("ellipse")!;
    expect(oval).toHaveAttribute("cx", "40");
    expect(oval).toHaveAttribute("ry", "30");
    expect(oval).toHaveAttribute("fill", "none");
    expect(group("diamond").querySelector("polygon")).toHaveAttribute("points", "30,0 60,30 30,60 0,30");
  });

  it("draws a table with its variables across: headings down the left, bold, each value beside its variable", () => {
    const cells = [
      ["x", "y"],
      ["1", "2"],
      ["2", "4"],
    ];
    const size = { width: 300, height: 80 };
    const doc = {
      ...emptyDocument(),
      objects: {
        usual: { ...createTable({ id: "usual", position: { x: 0, y: 0 }, cells }), size },
        across: {
          ...createTable({ id: "across", position: { x: 0, y: 200 }, cells }),
          size,
          layout: "across" as const,
        },
      },
      order: ["usual", "across"],
    };
    const { group } = renderBoard(doc);
    const texts = (id: string) =>
      [...group(id).querySelectorAll<SVGTextElement>("text.mc-text")].map((t) => ({
        text: t.textContent,
        x: Number(t.getAttribute("x")),
        y: Number(t.getAttribute("y")),
        bold: t.getAttribute("font-weight") === "700",
      }));
    // The usual table: x and y side by side along the top, bold; 2 columns of 150, 3 rows of 80 / 3.
    expect(texts("usual").filter((t) => t.bold)).toEqual([
      { text: "x", x: 75, y: size.height / 6, bold: true },
      { text: "y", x: 225, y: size.height / 6, bold: true },
    ]);
    // Across: 3 columns of 100, 2 rows of 40; x and y are bold at the left, their values going across.
    const across = texts("across");
    expect(across.filter((t) => t.bold)).toEqual([
      { text: "x", x: 50, y: 20, bold: true },
      { text: "y", x: 50, y: 60, bold: true },
    ]);
    expect(across.filter((t) => !t.bold).map((t) => [t.text, t.x, t.y])).toEqual([
      ["1", 150, 20],
      ["2", 250, 20],
      ["2", 150, 60],
      ["4", 250, 60],
    ]);
    const headings = group("across").querySelector('[data-part="headings"]')!;
    expect(headings).toHaveAttribute("width", "100");
    expect(headings).toHaveAttribute("height", "80");
  });

  it("draws lines plain and arrows with a head, at their widths", () => {
    const { group } = renderBoard(everyType());
    const line = group("line").querySelectorAll("polyline:not([data-part=hit])");
    expect(line).toHaveLength(1);
    expect(line[0]).toHaveAttribute("points", "0,0 160,0");
    expect(line[0]).toHaveAttribute("stroke-width", "24");
    const arrow = group("arrow");
    const head = arrow.querySelector('[data-part="arrowhead"]')!;
    const [a, tip, b] = head
      .getAttribute("points")!
      .split(" ")
      .map((p) => p.split(",").map(Number));
    expect(tip).toEqual([160, 0]);
    expect(Math.hypot(a![0]! - 160, a![1]!)).toBeCloseTo(ARROWHEAD_SIZE, 2);
    expect(a![1]).toBeCloseTo(-b![1]!, 2);
    expect(head).toHaveAttribute("stroke-width", "5.25");
    expect(arrow.querySelector('[data-part="label"] tspan')).toHaveAttribute("x", "80");
  });

  it("draws pen strokes as a filled perfect-freehand outline in the stroke color", () => {
    const doc = everyType();
    const { group } = renderBoard(doc);
    const pen = doc.objects.pen!;
    const path = group("pen").querySelector("path")!;
    expect(path).toHaveAttribute("fill", "#1e1e1e");
    expect(path).toHaveAttribute("d", freehandPath(pen.type === "freehand" ? pen.points : [], 1.5));
    expect(placed(group("pen"))).toBe("translate(300 150)");
  });

  it("writes text in lines, in the board font, turned about its middle", () => {
    const { group } = renderBoard(everyType());
    const text = group("text").querySelector("text")!;
    expect(text).toHaveClass("mc-text");
    expect(text).toHaveAttribute("font-size", "20");
    const lines = [...text.querySelectorAll("tspan")];
    expect(lines.map((l) => l.textContent)).toEqual(["Hello", "there"]);
    expect(lines.map((l) => l.getAttribute("y"))).toEqual(["12.5", "37.5"]);
    expect(placed(group("text"))).toMatch(/^translate\(20 260\) rotate\(30 [\d.]+ 25\)$/);
  });

  it("draws frames with their name and clips what's in them; pictures only from the file", () => {
    const doc = everyType();
    const { group, container } = renderBoard(doc);
    expect(group("frame").querySelector('[data-part="name"]')).toHaveTextContent("Group work");
    expect(group("frame").querySelector("clipPath#mc-clip-frame rect")).toHaveAttribute("width", "600");
    expect(group("rect")).toHaveAttribute("clip-path", "url(#mc-clip-frame)");
    expect(group("oval")).not.toHaveAttribute("clip-path");
    const image = group("pic").querySelector("image")!;
    expect(image).toHaveAttribute("href", PNG);
    expect(image).toHaveAttribute("width", "64");

    const web = { ...doc.objects.pic!, src: "https://example.com/cat.png" } as DocObject;
    const { group: g2 } = renderBoard({ ...doc, objects: { ...doc.objects, pic: web } });
    expect(g2("pic").querySelector("image")).toBeNull();
    expect(container.querySelector('image[href^="http"]')).toBeNull();
  });

  it("draws equations and graphs in the HTML layer at their box, and geometry in its group", () => {
    const doc = everyType();
    const graph = { ...doc.objects.graph!, parameters: [{ name: "a", value: 2, min: -5, max: 5, step: 0.5 }] };
    const onSetParameter = vi.fn();
    const { group, container } = renderBoard(
      { ...doc, objects: { ...doc.objects, graph, eq: { ...doc.objects.eq!, rotation: 90 } } },
      { onSetParameter },
    );
    const layer = container.querySelector<HTMLElement>(".mc-board-html")!;
    const html = (id: string) => layer.querySelector<HTMLElement>(`[data-object-id="${id}"]`)!;

    // The equation's glyphs fill its box (its SVG group's), turned about the middle, hidden from screen readers.
    const eq = html("eq");
    const box = drawnBounds({ ...doc.objects.eq!, rotation: 0 });
    expect(eq.style.left).toBe("700px");
    expect(eq.style.top).toBe("0px");
    expect(eq.style.width).toBe(`${box.maxX - box.minX}px`);
    expect(eq.style.transform).toBe("rotate(90deg)");
    expect(eq.querySelector(".mc-equation")).toHaveAttribute("aria-hidden", "true");
    expect(group("eq").querySelector('[data-part="box"]')).toHaveAttribute("width", String(box.maxX - box.minX));

    // The graph's plot is hidden from screen readers, and its sliders are real inputs that report moves.
    const g = html("graph");
    expect(g.style.left).toBe("700px");
    expect(g.style.width).toBe("360px");
    expect(g.querySelector(".mc-board-plot")).toHaveAttribute("aria-hidden", "true");
    const slider = g.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(slider).toHaveValue("2");
    fireEvent.change(slider, { target: { value: "3" } });
    expect(onSetParameter).toHaveBeenCalledWith("graph", "a", 3);

    // Geometry is drawn as on the Excalidraw board, nested in its own group; nothing of it in the layer.
    const geo = doc.objects.geo as Geometry;
    expect(group("geo").querySelector("svg.mc-geometry")).toHaveAttribute("width", String(geo.size.width));
    expect(html("geo")).toBeNull();
    // Only equations and graphs are in the layer.
    expect([...layer.children].map((el) => el.getAttribute("data-object-id"))).toEqual(["eq", "graph"]);
  });

  it("draws only the object an edit changed, and moves it in the stack when the order changes", () => {
    const doc = everyType();
    const { rerender, props, group, container } = renderBoard(doc);
    for (const id of doc.order) expect(drawsOf(id)).toBe(1);
    const before = group("oval");
    const moved = applyCommand(doc, { type: "update", id: "rect", patch: { position: { x: 40, y: 50 } } }).doc;
    expect(moved.objects.oval).toBe(doc.objects.oval);
    rerender(<SvgCanvas {...props} document={moved} />);
    expect(drawsOf("rect")).toBe(2);
    for (const id of doc.order.filter((i) => i !== "rect")) expect(drawsOf(id)).toBe(1);
    expect(placed(group("rect"))).toBe("translate(40 50)");
    expect(group("oval")).toBe(before);

    const reordered = applyCommand(moved, { type: "setOrder", order: [...moved.order.slice(1), "frame"] }).doc;
    rerender(<SvgCanvas {...props} document={reordered} />);
    const ids = [...container.querySelectorAll(".mc-objects > [data-object-id]")].map((g) =>
      g.getAttribute("data-object-id"),
    );
    expect(ids.at(-1)).toBe("frame");
    // Reordering draws nothing again (every object kept its reference), but the frame, now after the graph,
    // is drawn once more in the layer above it.
    expect(drawn.mock.calls).toHaveLength(doc.order.length + 2);
    expect(group("oval")).toBe(before);
  });

  it("darkens the drawing in the dark theme without redrawing it", () => {
    const doc = everyType();
    const { container, rerender, props } = renderBoard(doc);
    expect(container.querySelector(".mc-board")).toHaveAttribute("data-theme", "light");
    rerender(<SvgCanvas {...props} theme="dark" />);
    expect(container.querySelector(".mc-board")).toHaveAttribute("data-theme", "dark");
    expect(drawn.mock.calls).toHaveLength(doc.order.length);
  });

  it("fits, measures and scrolls to objects", () => {
    const doc = everyType();
    const c = renderBoard(doc).controller();
    const rect = doc.objects.rect!;
    expect(c.boundsOf(["rect"])).toEqual(drawnBounds(rect));
    expect(c.boundsOf(["rect", "missing"])).toEqual(drawnBounds(rect));
    expect(c.boundsOf(["missing"])).toBeNull();
    expect(c.screenBounds("rect")).toEqual({ left: 120, top: 80, width: 100, height: 40 });
    expect(c.screenBounds("missing")).toBeNull();

    // Everything (0 to about 1580 wide) fits in 800 by 600, centered, below 100%.
    c.fitToContent();
    const all = c.boundsOf(doc.order)!;
    const zoom = c.getZoom();
    expect(zoom).toBeLessThan(1);
    const middle = c.toClient({ x: (all.minX + all.maxX) / 2, y: (all.minY + all.maxY) / 2 });
    expect(middle.x).toBeCloseTo(500);
    expect(middle.y).toBeCloseTo(350);
    const corner = c.toClient({ x: all.minX, y: all.minY });
    expect(corner.x).toBeGreaterThanOrEqual(100);
    expect(corner.y).toBeGreaterThanOrEqual(50);

    // An object in view stays put; one out of view is brought to the middle at the same zoom.
    c.resetZoom();
    c.scrollToObjects(["rect"]);
    const shown = c.screenBounds("rect")!;
    expect(shown.left + shown.width / 2).toBeCloseTo(500);
    c.pan(50, 0);
    c.scrollToObjects(["rect"]);
    expect(c.screenBounds("rect")!.left).toBeCloseTo(shown.left - 50);
    c.scrollToObjects(["geo"]);
    const geo = c.screenBounds("geo")!;
    expect(geo.left + geo.width / 2).toBeCloseTo(500);
    expect(geo.top + geo.height / 2).toBeCloseTo(350);
    expect(c.getZoom()).toBe(1);
  });

  it("has no axe violations with every drawn type", async () => {
    const { container } = renderBoard(everyType());
    expect(await axeViolations(container)).toEqual([]);
  });

  it("draws algebra tiles so that a negative tile differs from a positive one by its sign, hatching and edge, not color", async () => {
    const tiles = createTiles({ id: "t", position: { x: 10, y: 10 }, counts: { x: 1, negX: 1, negOne: 1 } });
    const doc: WorkspaceDocument = { ...emptyDocument(), objects: { t: tiles }, order: ["t"] };
    const { group, container } = renderBoard(doc);
    const positive = group("t").querySelectorAll('[data-part="positive-tile"]');
    const negative = group("t").querySelectorAll('[data-part="negative-tile"]');
    expect(positive).toHaveLength(1);
    expect(negative).toHaveLength(2);
    expect(positive[0]!.textContent).toBe("+x");
    expect([...negative].map((g) => g.textContent)).toEqual(["−x", "−1"]);
    const edge = (g: Element) => g.querySelector("rect")!;
    expect(edge(positive[0]!).getAttribute("stroke-dasharray")).toBeNull();
    expect(edge(negative[0]!).getAttribute("stroke-dasharray")).not.toBeNull();
    expect(edge(negative[0]!).getAttribute("fill")).toMatch(/^url\(#/);
    expect(edge(positive[0]!).getAttribute("stroke")).toBe(edge(negative[0]!).getAttribute("stroke"));
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("stickers on the SVG board", () => {
  const sticker = createSticker({ id: "s", position: { x: 30, y: 40 }, sticker: "goodEffort" });
  const doc: WorkspaceDocument = { ...emptyDocument(), objects: { s: sticker }, order: ["s"] };

  it("draws the icon and the words, in colors that don't depend on the theme", () => {
    const { group } = renderBoard(doc);
    const g = group("s");
    expect(g.querySelector("text")).toHaveTextContent("Good effort");
    expect(g.querySelector("svg.lucide-thumbs-up")).toHaveAttribute("stroke", "#16181d");
    expect(g.querySelector('[data-part="box"]')).toHaveAttribute("fill", "#ffffff");
    expect(g.querySelector('[data-part="sticker"]')!.getAttribute("transform")).toContain("scale(1)");
  });

  it("scales the whole of it with its size, keeping its words in the middle", () => {
    const { group } = renderBoard({ ...doc, objects: { s: { ...sticker, size: { width: 440, height: 128 } } } });
    expect(group("s").querySelector('[data-part="sticker"]')!.getAttribute("transform")).toBe(
      "translate(0 0) scale(2)",
    );
  });

  it("goes into a printed or copied picture with its words and icon", async () => {
    const { container } = renderBoard(doc);
    const svg = container.querySelector<SVGSVGElement>("svg.mc-board-svg")!;
    const picture = await boardPicture([sticker], svg, container);
    expect(picture!.svg).toContain("Good effort");
    expect(picture!.svg).toContain("<path d="); // the icon's own drawing
    expect(picture!.svg).not.toContain("data-part");
  });

  it("has no axe violations", async () => {
    const { container } = renderBoard(doc);
    expect(await axeViolations(container)).toEqual([]);
  });
});
