import { fireEvent, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { createShape } from "../../doc/factories";
import { emptyDocument } from "../../doc/types";
import { axeViolations } from "../../test/axe";
import type { CanvasController, CanvasViewProps } from "../types";
import SvgCanvas from "./SvgCanvas";
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "./viewport";

// MathLive's element setup needs a real browser; the math layer only uses its markup.
vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));
// JSXGraph needs layout jsdom doesn't have; the e2e tests check the plot itself.
vi.mock("../../ui/math/GraphView", () => ({ GraphView: () => <div data-testid="graph-plot" /> }));

/** The board as if it were laid out 800 by 600 pixels, its corner at (100, 50) on screen. */
const RECT = { left: 100, top: 50, width: 800, height: 600, right: 900, bottom: 650, x: 100, y: 50 };

function renderBoard(overrides: Partial<CanvasViewProps> = {}) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ ...RECT, toJSON: () => RECT });
  const ref = createRef<CanvasController>();
  const props: CanvasViewProps = {
    document: emptyDocument(),
    selection: [],
    theme: "light",
    reducedMotion: false,
    onChanges: vi.fn(),
    onSelectionChange: vi.fn(),
    onToolChange: vi.fn(),
    onZoomChange: vi.fn(),
    onUnsupported: vi.fn(),
    onReady: vi.fn(),
    ref,
    ...overrides,
  };
  const result = render(<SvgCanvas {...props} />);
  const board = result.container.querySelector<HTMLElement>(".mc-board")!;
  const view = result.container.querySelector<SVGGElement>(".mc-view")!;
  return { ...result, props, board, view, controller: () => ref.current! };
}

const transformOf = (view: SVGGElement) => view.getAttribute("transform");

describe("the SVG board", () => {
  it("draws an empty, named board and says it's ready", async () => {
    const { container, props } = renderBoard();
    expect(container.querySelector("svg[role=group]")).toHaveAccessibleName("Board");
    // The HTML layer holds equations and graphs (step 5); with none, it's empty.
    expect(container.querySelector(".mc-board-html")).toBeEmptyDOMElement();
    expect(props.onReady).toHaveBeenCalled();
    expect(props.onZoomChange).toHaveBeenCalledWith(1);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("zooms in and out by steps around the middle, within the limits, and reports the zoom", async () => {
    const { controller, props, view } = renderBoard();
    const c = controller();
    const middle = c.toScene(500, 350);
    c.zoomIn();
    expect(c.getZoom()).toBeCloseTo(ZOOM_STEP);
    expect(c.toScene(500, 350).x).toBeCloseTo(middle.x);
    expect(c.toScene(500, 350).y).toBeCloseTo(middle.y);
    await waitFor(() => expect(props.onZoomChange).toHaveBeenLastCalledWith(ZOOM_STEP));
    expect(transformOf(view)).toContain(`scale(${ZOOM_STEP})`);
    c.zoomOut();
    c.zoomOut();
    expect(c.getZoom()).toBeCloseTo(1 / ZOOM_STEP);
    c.resetZoom();
    expect(c.getZoom()).toBe(1);
    c.setZoom(1000);
    expect(c.getZoom()).toBe(MAX_ZOOM);
    c.setZoom(0);
    expect(c.getZoom()).toBe(MIN_ZOOM);
  });

  it("zooms around a point on screen and then shifts, as setZoom promises", () => {
    const { controller } = renderBoard();
    const c = controller();
    const under = c.toScene(300, 200);
    c.setZoom(2, { x: 300, y: 200 }, { x: 10, y: -20 });
    const now = c.toClient(under);
    expect(now.x).toBeCloseTo(310);
    expect(now.y).toBeCloseTo(180);
  });

  it("converts between screen and canvas through the board's corner", () => {
    const c = renderBoard().controller();
    expect(c.toScene(100, 50)).toEqual({ x: 0, y: 0 });
    expect(c.toClient({ x: 0, y: 0 })).toEqual({ x: 100, y: 50 });
    expect(c.getViewportCenter()).toEqual({ x: 400, y: 300 });
    c.pan(40, 10);
    expect(c.getViewportCenter()).toEqual({ x: 440, y: 310 });
    expect(c.toClient(c.toScene(250, 300))).toEqual({ x: 250, y: 300 });
  });

  it("pans by dragging with the Hand tool, but not with Select (a selection box) or a drawing tool", async () => {
    const { board, view, controller } = renderBoard();
    controller().setTool("hand");
    fireEvent.pointerDown(board, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 200, clientY: 200 });
    expect(board).toHaveAttribute("data-panning");
    fireEvent.pointerMove(board, { pointerId: 1, pointerType: "mouse", clientX: 230, clientY: 180 });
    fireEvent.pointerUp(board, { pointerId: 1, pointerType: "mouse", clientX: 230, clientY: 180 });
    expect(board).not.toHaveAttribute("data-panning");
    expect(controller().toClient({ x: 0, y: 0 })).toEqual({ x: 130, y: 30 });
    await waitFor(() => expect(transformOf(view)).toBe("translate(30 -20) scale(1)"));

    controller().setTool("select");
    fireEvent.pointerDown(board, { pointerId: 5, pointerType: "mouse", button: 0, clientX: 0, clientY: 0 });
    expect(board).not.toHaveAttribute("data-panning");
    fireEvent.pointerMove(board, { pointerId: 5, pointerType: "mouse", clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { pointerId: 5, pointerType: "mouse" });
    fireEvent.pointerDown(board, {
      pointerId: 2,
      pointerType: "mouse",
      button: 0,
      shiftKey: true,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(board, { pointerId: 2, pointerType: "mouse", clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { pointerId: 2, pointerType: "mouse" });
    controller().setTool("rectangle");
    fireEvent.pointerDown(board, { pointerId: 3, pointerType: "mouse", button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(board, { pointerId: 3, pointerType: "mouse", clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { pointerId: 3, pointerType: "mouse" });
    expect(controller().toClient({ x: 0, y: 0 })).toEqual({ x: 130, y: 30 });
    // The middle button pans with any tool.
    fireEvent.pointerDown(board, { pointerId: 4, pointerType: "mouse", button: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(board, { pointerId: 4, pointerType: "mouse", clientX: 10, clientY: 0 });
    fireEvent.pointerUp(board, { pointerId: 4, pointerType: "mouse" });
    expect(controller().toClient({ x: 0, y: 0 })).toEqual({ x: 140, y: 30 });
  });

  it("pans or pinch-zooms with two fingers; a pan's one-frame spread doesn't zoom, a pinch follows the middle", async () => {
    const { board, controller } = renderBoard();
    const c = controller();
    c.setTool("rectangle");
    const touch = (type: "pointerDown" | "pointerMove" | "pointerUp", id: number, x: number, y: number) =>
      fireEvent[type](board, { pointerId: id, pointerType: "touch", clientX: x, clientY: y });
    // The board follows the fingers once a frame.
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    touch("pointerDown", 1, 300, 300);
    touch("pointerDown", 2, 500, 300);
    const between = c.toScene(400, 300);
    // Moved together: a pan, no zoom; and spread apart after, still no zoom.
    touch("pointerMove", 1, 320, 320);
    touch("pointerMove", 2, 520, 320);
    await frame();
    expect(c.getZoom()).toBe(1);
    expect(c.toClient(between)).toEqual({ x: 420, y: 320 });
    touch("pointerMove", 1, 220, 320);
    touch("pointerMove", 2, 620, 320);
    await frame();
    expect(c.getZoom()).toBe(1);
    touch("pointerUp", 1, 220, 320);
    touch("pointerUp", 2, 620, 320);
    expect(board).not.toHaveAttribute("data-panning");

    // A new gesture spread apart: a zoom, from where it passed the threshold (300 apart), about where the
    // fingers' middle began, which then goes with the middle.
    touch("pointerDown", 1, 300, 300);
    touch("pointerDown", 2, 500, 300);
    const middle = c.toScene(400, 300);
    touch("pointerMove", 1, 250, 310);
    touch("pointerMove", 2, 550, 310);
    await frame();
    touch("pointerMove", 1, 100, 330);
    touch("pointerMove", 2, 700, 330);
    await frame();
    expect(c.getZoom()).toBeCloseTo(600 / 300);
    const kept = c.toClient(middle);
    expect(kept.x).toBeCloseTo(400);
    expect(kept.y).toBeCloseTo(330);
    touch("pointerUp", 1, 100, 330);
    touch("pointerUp", 2, 700, 330);
  });

  it("scrolls and Ctrl + scroll zooms around the pointer, and takes wheels forwarded to it", () => {
    const { board, controller } = renderBoard();
    const c = controller();
    fireEvent.wheel(board, { deltaY: 100, clientX: 300, clientY: 300 });
    expect(c.getViewportCenter()).toEqual({ x: 400, y: 400 });
    const under = c.toScene(300, 300);
    fireEvent.wheel(board, { deltaY: -100, ctrlKey: true, clientX: 300, clientY: 300 });
    expect(c.getZoom()).toBeGreaterThan(1);
    expect(c.toClient(under).x).toBeCloseTo(300);
    expect(c.toClient(under).y).toBeCloseTo(300);
    c.forwardWheel(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, clientX: 300, clientY: 300 }));
    expect(c.getZoom()).toBeCloseTo(Math.exp(0.4));
  });

  it("pans with the arrow keys when the board has the focus, four times as far with Shift", () => {
    const { board, controller } = renderBoard();
    const c = controller();
    c.focus();
    expect(board).toHaveFocus();
    fireEvent.keyDown(board, { key: "ArrowRight" });
    expect(c.getViewportCenter()).toEqual({ x: 460, y: 300 });
    fireEvent.keyDown(board, { key: "ArrowUp", shiftKey: true });
    expect(c.getViewportCenter()).toEqual({ x: 460, y: 60 });
    fireEvent.keyDown(board, { key: "ArrowLeft", ctrlKey: true });
    expect(c.getViewportCenter()).toEqual({ x: 460, y: 60 });
  });

  it("answers as an empty board does when there are no objects", () => {
    const c = renderBoard().controller();
    expect(c.objectAt(200, 200)).toBeNull();
    expect(c.screenBounds("a")).toBeNull();
    expect(c.boundsOf(["a"])).toBeNull();
    expect(() => {
      c.fitToContent();
      c.scrollToObjects(["a"]);
      c.setDrawingStyle({ stroke: "#000000" });
    }).not.toThrow();
    expect(c.getZoom()).toBe(1);
  });

  it("zooms to an object, keeping it inside the margins, and goes back (at once with Reduce motion)", () => {
    const rect = createShape({
      kind: "rectangle",
      position: { x: 1000, y: 1000 },
      size: { width: 200, height: 100 },
      id: "r",
    });
    const document = { ...emptyDocument(), objects: { r: rect }, order: ["r"] };
    const { controller } = renderBoard({ document, reducedMotion: true });
    const c = controller();
    c.zoomToObject("r", { margin: 32, top: 60 });
    const box = c.screenBounds("r")!;
    expect(box.left).toBeGreaterThanOrEqual(100 + 32 - 1);
    expect(box.left + box.width).toBeLessThanOrEqual(900 - 32 + 1);
    expect(box.top).toBeGreaterThanOrEqual(50 + 60 + 32 - 1);
    expect(c.getZoom()).toBeGreaterThan(1);
    c.restoreView();
    expect(c.getZoom()).toBe(1);
    expect(() => c.restoreView()).not.toThrow();
  });
});
