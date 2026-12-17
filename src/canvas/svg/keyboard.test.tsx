import { act, fireEvent, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ObjectChange } from "../../doc/actions";
import { useAnnouncements } from "../../a11y/announcer";
import { describeInDocument } from "../../doc/describe";
import { createEquation, createFrame, createFreehand, createShape, createText } from "../../doc/factories";
import { emptyDocument, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import { axeViolations } from "../../test/axe";
import type { CanvasController, CanvasViewProps } from "../types";
import { focusRingCorners } from "./focus";
import { readingOrder } from "./readingOrder";
import SvgCanvas from "./SvgCanvas";
import { setStrokeGroupOpen } from "./strokeGroupState";

// MathLive's element setup needs a real browser; the math layer only uses its markup.
vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));
// JSXGraph needs layout jsdom doesn't have; the e2e tests check the plot itself.
vi.mock("../../ui/math/GraphView", () => ({ GraphView: () => <div data-testid="graph-plot" /> }));

/**
 * The board's objects in the accessibility tree, and its keyboard model (docs/canvas-plan.md, section 4,
 * step 7): names and descriptions, Tab in reading order, focus selects, Enter, Escape and Delete.
 */

const RECT = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0 };

/** A board whose stacking order (bottom first) is not its reading order. */
function board(): WorkspaceDocument {
  const objects: DocObject[] = [
    createFrame({ id: "frame", position: { x: 400, y: 300 }, size: { width: 300, height: 200 }, label: "Group work" }),
    { ...createText({ id: "note", text: "In the frame", position: { x: 420, y: 330 } }), frameId: "frame" },
    createShape({ id: "oval", kind: "ellipse", position: { x: 250, y: 20 }, size: { width: 80, height: 60 } }),
    createEquation({ id: "eq", latex: "y=2x+1", position: { x: 20, y: 300 } }),
    createShape({ id: "rect", kind: "rectangle", position: { x: 20, y: 30 }, size: { width: 100, height: 40 } }),
  ];
  return {
    ...emptyDocument(),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}
const READING = ["rect", "oval", "eq", "frame", "note"];

/** The board between two buttons, keeping its own document and selection as the app does. */
function renderBoard(doc: WorkspaceDocument = board(), overrides: Partial<CanvasViewProps> = {}) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ ...RECT, toJSON: () => RECT });
  const ref = createRef<CanvasController>();
  const onSelectionChange = vi.fn();
  const onChanges = vi.fn();
  const onEditRequest = vi.fn();
  const state = {
    selection: [] as readonly ObjectId[],
    setSelection: undefined as ((ids: readonly ObjectId[]) => void) | undefined,
  };
  function Harness() {
    const [current, setCurrent] = useState(doc);
    const [selection, setSelection] = useState<readonly ObjectId[]>([]);
    state.selection = selection;
    state.setSelection = setSelection;
    return (
      <>
        <button type="button">Before</button>
        <SvgCanvas
          ref={ref}
          document={current}
          selection={selection}
          theme="light"
          reducedMotion={false}
          onChanges={(changes: readonly ObjectChange[], options?: { coalesce?: string }) => {
            if (options) onChanges(changes, options);
            else onChanges(changes);
            const gone = new Set(changes.flatMap((c) => (c.kind === "delete" ? [c.id] : [])));
            setCurrent((d) => ({
              ...d,
              objects: Object.fromEntries(Object.entries(d.objects).filter(([id]) => !gone.has(id))),
              order: d.order.filter((id) => !gone.has(id)),
            }));
            setSelection((s) => s.filter((id) => !gone.has(id)));
          }}
          onSelectionChange={(ids, options) => {
            onSelectionChange(ids, options);
            setSelection(ids);
          }}
          onToolChange={vi.fn()}
          onZoomChange={vi.fn()}
          onUnsupported={vi.fn()}
          onEditRequest={onEditRequest}
          {...overrides}
        />
        <button type="button">After</button>
      </>
    );
  }
  const result = render(<Harness />);
  const group = (id: string) => result.container.querySelector<SVGGElement>(`.mc-objects > [data-object-id="${id}"]`)!;
  const focusedId = () => document.activeElement?.getAttribute("data-object-id") ?? null;
  const boardEl = result.container.querySelector<HTMLElement>(".mc-board")!;
  const ring = result.container.querySelector<SVGPolygonElement>(".mc-focus-ring")!;
  return {
    ...result,
    group,
    focusedId,
    boardEl,
    ring,
    view: () => result.container.querySelector<SVGGElement>(".mc-view")!,
    state,
    onSelectionChange,
    onChanges,
    onEditRequest,
    user: userEvent.setup(),
    controller: () => ref.current!,
    button: (name: string) => result.getByRole("button", { name }),
  };
}

describe("objects in the accessibility tree", () => {
  it("makes each object a named, described group, its drawing hidden", async () => {
    const doc = board();
    const { group, container } = renderBoard(doc);
    expect(group("rect")).toHaveAttribute("tabindex", "0");
    expect(group("rect")).toHaveAttribute("role", "group");
    expect(group("rect")).toHaveAttribute("aria-roledescription", "rectangle");
    expect(group("rect")).toHaveAccessibleName("Rectangle");
    expect(group("eq")).toHaveAttribute("aria-roledescription", "equation");
    expect(group("eq")).toHaveAccessibleName("y equals 2 x plus 1");
    expect(group("frame")).toHaveAccessibleName("Group work");
    expect(group("note")).toHaveAccessibleName("In the frame");
    for (const id of READING) {
      const obj = doc.objects[id]!;
      // The outline's own description, frame and all, in a <desc> (not a <title>, which shows a tooltip).
      const desc = group(id).querySelector(":scope > desc")!;
      expect(desc).toHaveTextContent(describeInDocument(doc, obj));
      expect(group(id)).toHaveAccessibleDescription(describeInDocument(doc, obj));
      expect(group(id).querySelector("title")).toBeNull();
      expect(group(id).querySelector(":scope > g")).toHaveAttribute("aria-hidden", "true");
    }
    expect(group("frame")).toHaveAccessibleDescription(/Holds 1 object: In the frame$/);
    expect(group("note")).toHaveAccessibleDescription(/In Group work$/);
    act(() => group("oval").focus());
    expect(await axeViolations(container)).toEqual([]);
  });

  it("reads the objects in reading order, not stacking order", () => {
    expect(readingOrder(board())).toEqual(READING);
  });
});

describe("the board's keyboard model", () => {
  it("Tab walks the objects in reading order and then leaves; Shift + Tab walks back", async () => {
    const { user, button, focusedId } = renderBoard();
    button("Before").focus();
    const seen: (string | null)[] = [];
    for (let i = 0; i < READING.length; i++) {
      await user.tab();
      seen.push(focusedId());
    }
    expect(seen).toEqual(READING);
    await user.tab();
    expect(button("After")).toHaveFocus();

    const back: (string | null)[] = [];
    for (let i = 0; i < READING.length; i++) {
      await user.tab({ shift: true });
      back.push(focusedId());
    }
    expect(back).toEqual([...READING].reverse());
    await user.tab({ shift: true });
    expect(button("Before")).toHaveFocus();
  });

  it("Tab from the board itself goes to the first object", async () => {
    const { user, boardEl, focusedId } = renderBoard();
    act(() => boardEl.focus());
    await user.tab();
    expect(focusedId()).toBe("rect");
  });

  it("follows an object with what's inside it that takes the focus", async () => {
    const { user, group, container, focusedId } = renderBoard();
    // As step 5's sliders will be: in the HTML layer, marked with their object's id.
    const layer = container.querySelector(".mc-board-html")!;
    const slider = document.createElement("div");
    slider.dataset.objectId = "eq";
    slider.innerHTML = '<input type="range" aria-label="a">';
    layer.append(slider);
    act(() => group("eq").focus());
    await user.tab();
    expect(slider.querySelector("input")).toHaveFocus();
    await user.tab();
    expect(focusedId()).toBe("frame");
    await user.tab({ shift: true });
    expect(slider.querySelector("input")).toHaveFocus();
  });

  it("focus selects the object, once, and draws the ring around it", async () => {
    const { user, button, onSelectionChange, ring, group } = renderBoard();
    expect(ring).toHaveAttribute("visibility", "hidden");
    button("Before").focus();
    await user.tab();
    expect(onSelectionChange).toHaveBeenLastCalledWith(["rect"], undefined);
    expect(ring).toHaveAttribute("visibility", "visible");
    // 3 px wide, 2 px outside, around the rectangle with its 5.25-unit outline (Medium) at 100%.
    expect(ring.getAttribute("points")).toBe("13.9,23.9 126.1,23.9 126.1,76.1 13.9,76.1");
    onSelectionChange.mockClear();
    act(() => group("oval").blur());
    act(() => group("rect").focus());
    expect(onSelectionChange).not.toHaveBeenCalled();
    await user.tab({ shift: true });
    expect(button("Before")).toHaveFocus();
    expect(ring).toHaveAttribute("visibility", "hidden");
  });

  it("brings a focused object into view when it's off the board", () => {
    const { group, controller } = renderBoard();
    act(() => controller().pan(2000, 0));
    act(() => group("rect").focus());
    const at = controller().toClient({ x: 70, y: 50 });
    expect(at.x).toBeCloseTo(400);
    expect(at.y).toBeCloseTo(300);
  });

  it("Enter edits the focused object", async () => {
    const { user, group, onEditRequest } = renderBoard();
    act(() => group("eq").focus());
    await user.keyboard("{Enter}");
    expect(onEditRequest).toHaveBeenCalledWith("eq");
  });

  it("Escape clears the selection, then goes back to the board", async () => {
    const { user, group, state, boardEl } = renderBoard();
    act(() => group("oval").focus());
    expect(state.selection).toEqual(["oval"]);
    await user.keyboard("{Escape}");
    expect(state.selection).toEqual([]);
    expect(group("oval")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(boardEl).toHaveFocus();
  });

  it("Delete or Backspace removes the object and goes back to the board, selecting nothing else", async () => {
    const { user, group, onChanges, onSelectionChange, boardEl, ring } = renderBoard();
    act(() => group("oval").focus());
    onSelectionChange.mockClear();
    await user.keyboard("{Delete}");
    expect(onChanges).toHaveBeenCalledWith([{ kind: "delete", id: "oval" }]);
    expect(boardEl).toHaveFocus();
    // Nothing else is selected (the owner's report).
    expect(onSelectionChange).not.toHaveBeenCalledWith(["eq"], expect.anything());
    expect(group("oval")).toBeNull();
    act(() => group("note").focus());
    await user.keyboard("{Backspace}");
    expect(boardEl).toHaveFocus();
    expect(ring).toHaveAttribute("visibility", "hidden");
  });

  it("Delete removes the whole selection when the focused object is in it", async () => {
    const { user, group, onChanges, boardEl } = renderBoard(board(), { selection: ["rect", "oval"] });
    act(() => group("rect").focus());
    // The harness keeps its own selection; the override keeps it at both.
    await user.keyboard("{Delete}");
    expect(onChanges).toHaveBeenCalledWith([
      { kind: "delete", id: "rect" },
      { kind: "delete", id: "oval" },
    ]);
    expect(boardEl).toHaveFocus();
  });

  it("arrow keys on an object don't pan the board", async () => {
    const { user, group, controller } = renderBoard();
    act(() => group("rect").focus());
    const before = controller().toClient({ x: 0, y: 0 });
    await user.keyboard("{ArrowRight}");
    expect(controller().toClient({ x: 0, y: 0 })).toEqual(before);
  });
});

describe("arrow keys on the board itself", () => {
  it("nudge what is selected, Shift further, one undo step per run, and say so; they pan with nothing selected", async () => {
    const { user, boardEl, state, onChanges, controller } = renderBoard();
    // Nothing selected: the arrows pan the view, as before.
    act(() => boardEl.focus());
    const before = controller().toClient({ x: 0, y: 0 });
    await user.keyboard("{ArrowRight}");
    expect(onChanges).not.toHaveBeenCalled();
    expect(controller().toClient({ x: 0, y: 0 })).not.toEqual(before);

    // Selected (the board keeps the focus): they nudge it and leave the view alone.
    act(() => state.setSelection?.(["rect"]));
    const panned = controller().toClient({ x: 0, y: 0 });
    await user.keyboard("{ArrowRight}");
    expect(onChanges).toHaveBeenLastCalledWith(
      [{ kind: "update", id: "rect", patch: { position: { x: 30, y: 30 } } }],
      { coalesce: "arrow-move:rect" },
    );
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(onChanges).toHaveBeenLastCalledWith(
      [{ kind: "update", id: "rect", patch: { position: { x: 20, y: 80 } } }],
      { coalesce: "arrow-move:rect" },
    );
    expect(controller().toClient({ x: 0, y: 0 })).toEqual(panned);
    expect(useAnnouncements.getState().polite.text).toBe("Moved down");
  });

  it("leave the keys to switch scanning when they are its switch keys", async () => {
    const { useSettings } = await import("../../settings/settings");
    useSettings.setState({ scanning: "two", scanKeyNext: "ArrowRight", scanKeySelect: "Enter" });
    try {
      const { user, boardEl, state, onChanges } = renderBoard();
      act(() => boardEl.focus());
      act(() => state.setSelection?.(["rect"]));
      await user.keyboard("{ArrowRight}");
      expect(onChanges).not.toHaveBeenCalled();
    } finally {
      useSettings.setState({ scanning: "off" });
    }
  });
});

describe("the focus ring", () => {
  it("keeps its gap on screen at every zoom and turns with the object", () => {
    const square = createShape({
      id: "s",
      kind: "rectangle",
      position: { x: 0, y: 0 },
      size: { width: 100, height: 100 },
    });
    // Medium is drawn 5.25 thick: 2.625 outside the box, scaled with the board; then 3.5 screen pixels.
    const at2 = focusRingCorners(square, { tx: 10, ty: 20, s: 2 }, 3.5);
    expect(at2[0]).toEqual({ x: 10 - 5.25 - 3.5, y: 20 - 5.25 - 3.5 });
    expect(at2[2]).toEqual({ x: 10 + 200 + 5.25 + 3.5, y: 20 + 200 + 5.25 + 3.5 });
    const turned = focusRingCorners({ ...square, rotation: 45 }, { tx: 0, ty: 0, s: 1 }, 0);
    // A square turned 45° about its middle: its first corner is straight above the middle (half the box, plus 2.625 outline).
    expect(turned[0]!.x).toBeCloseTo(50);
    expect(turned[0]!.y).toBeCloseTo(50 - 52.625 * Math.SQRT2);
  });
});

describe("selecting with the pointer (step 8)", () => {
  // The view starts at 100% with canvas (0, 0) at the board's corner, which is the page's corner here.
  const press = (target: Element, x: number, y: number, options: { shiftKey?: boolean } = {}) =>
    fireEvent.pointerDown(target, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: x,
      clientY: y,
      ...options,
    });
  const moveTo = (target: Element, x: number, y: number) =>
    fireEvent.pointerMove(target, { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y });
  const release = (target: Element, x: number, y: number) =>
    fireEvent.pointerUp(target, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y });
  const click = (target: Element, x: number, y: number, options: { shiftKey?: boolean } = {}) => {
    press(target, x, y, options);
    release(target, x, y);
  };
  const outlined = (container: HTMLElement) =>
    [...container.querySelectorAll<SVGElement>(".mc-selection-outline")].map((el) => el.dataset.selectedId);

  it("a click selects, Shift + click adds and takes out, and a click on the empty board clears", () => {
    const { group, state, boardEl, container } = renderBoard();
    const hit = (id: string) => group(id).querySelector("[data-part=hit], rect, ellipse")!;
    click(hit("rect"), 50, 50);
    expect(state.selection).toEqual(["rect"]);
    expect(outlined(container)).toEqual(["rect"]);
    click(hit("oval"), 280, 50, { shiftKey: true });
    expect(state.selection).toEqual(["rect", "oval"]);
    expect(outlined(container)).toEqual(["rect", "oval"]);
    click(hit("rect"), 50, 50, { shiftKey: true });
    expect(state.selection).toEqual(["oval"]);
    click(hit("eq"), 40, 320);
    expect(state.selection).toEqual(["eq"]);
    // The board takes the focus, so its keys work; the click doesn't pan it.
    expect(boardEl).toHaveFocus();
    click(boardEl, 760, 560);
    expect(state.selection).toEqual([]);
    expect(outlined(container)).toEqual([]);
  });

  it("a plain click on an object in a larger selection keeps it until the pointer comes up without moving", () => {
    const { group, state, onSelectionChange } = renderBoard();
    const rect = group("rect").querySelector("rect")!;
    click(rect, 50, 50);
    click(group("oval").querySelector("ellipse")!, 280, 50, { shiftKey: true });
    onSelectionChange.mockClear();
    press(rect, 50, 50);
    // Still both, so step 9 can move them together.
    expect(state.selection).toEqual(["rect", "oval"]);
    release(rect, 50, 50);
    expect(state.selection).toEqual(["rect"]);
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
  });

  it("Shift + drag on the empty board draws a box that adds what's wholly inside it", () => {
    const { boardEl, state, container } = renderBoard();
    const box = container.querySelector<SVGRectElement>(".mc-select-box")!;
    press(boardEl, 5, 5, { shiftKey: true });
    moveTo(boardEl, 200, 60);
    expect(box).toHaveAttribute("visibility", "visible");
    expect(box).toHaveAttribute("width", "195");
    // Not yet wholly around the rectangle (20 to 120 across, 30 to 70 down): nothing on release would pick it.
    moveTo(boardEl, 360, 110);
    release(boardEl, 360, 110);
    expect(box).toHaveAttribute("visibility", "hidden");
    expect(state.selection).toEqual(["oval", "rect"]);
    // Dragged the other way, and adding: the frame and the text in it.
    press(boardEl, 760, 560, { shiftKey: true });
    moveTo(boardEl, 390, 280);
    release(boardEl, 390, 280);
    expect(state.selection).toEqual(["oval", "rect", "frame", "note"]);
    // A Shift + click on the empty board picks nothing.
    click(boardEl, 760, 20, { shiftKey: true });
    expect(state.selection).toEqual(["oval", "rect", "frame", "note"]);
  });

  it("Ctrl + A selects everything, Escape clears, and Delete removes the selection, with the board focused", async () => {
    const { user, boardEl, state, onChanges } = renderBoard();
    act(() => boardEl.focus());
    await user.keyboard("{Control>}a{/Control}");
    expect(state.selection).toEqual(["frame", "note", "oval", "eq", "rect"]);
    await user.keyboard("{Escape}");
    expect(state.selection).toEqual([]);
    await user.keyboard("{Control>}a{/Control}");
    await user.keyboard("{Delete}");
    expect(onChanges).toHaveBeenLastCalledWith(
      ["frame", "note", "oval", "eq", "rect"].map((id) => ({ kind: "delete", id })),
    );
    expect(state.selection).toEqual([]);
  });

  it("finds the topmost object under a point by its hit area", () => {
    const { controller, container } = renderBoard();
    const g = container.querySelector('.mc-objects > [data-object-id="oval"] ellipse')!;
    const spy = vi.spyOn(document, "elementsFromPoint").mockReturnValue([g, container.querySelector(".mc-board")!]);
    expect(controller().objectAt(280, 50)).toBe("oval");
    spy.mockReturnValue([container.querySelector(".mc-board")!]);
    expect(controller().objectAt(780, 580)).toBeNull();
  });
});

describe("moving (step 9)", () => {
  const pointer = (type: "pointerDown" | "pointerMove" | "pointerUp", target: Element, x: number, y: number) =>
    fireEvent[type](target, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y });

  it("dragging a selected object previews the move, then reports it once, with the selection and a frame's contents", () => {
    const { group, state, onChanges, container } = renderBoard();
    const oval = group("oval").querySelector("ellipse")!;
    pointer("pointerDown", oval, 280, 50);
    pointer("pointerUp", oval, 280, 50);
    expect(state.selection).toEqual(["oval"]);
    fireEvent.pointerDown(group("frame").querySelector("[data-part=hit]")!, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 400,
      clientY: 400,
      shiftKey: true,
    });
    pointer("pointerUp", group("frame"), 400, 400);
    expect(state.selection).toEqual(["oval", "frame"]);

    // Under 4 px it's still a click: nothing moves.
    pointer("pointerDown", oval, 280, 50);
    pointer("pointerMove", oval, 282, 51);
    expect(group("oval")).not.toHaveAttribute("transform");
    pointer("pointerMove", oval, 310, 90);
    // The preview moves the groups (the frame's text with it), not the document.
    for (const id of ["oval", "frame", "note"]) expect(group(id)).toHaveAttribute("transform", "translate(30 40)");
    expect(group("rect")).not.toHaveAttribute("transform");
    expect(container.querySelector(".mc-selection > g")).toHaveAttribute("transform", "translate(30 40)");
    expect(onChanges).not.toHaveBeenCalled();
    pointer("pointerUp", oval, 310, 90);
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(onChanges).toHaveBeenCalledWith([
      { kind: "update", id: "frame", patch: { position: { x: 430, y: 340 } } },
      { kind: "update", id: "note", patch: { position: { x: 450, y: 370 } } },
      { kind: "update", id: "oval", patch: { position: { x: 280, y: 60 } } },
    ]);
    // The selection stays as it was.
    expect(state.selection).toEqual(["oval", "frame"]);
  });

  it("Shift + drag moves the selection across or up and down only; Shift + click takes it out", () => {
    const { group, onChanges, onSelectionChange } = renderBoard();
    const rect = group("rect").querySelector("rect")!;
    pointer("pointerDown", rect, 50, 50);
    pointer("pointerUp", rect, 50, 50);
    const shift = (type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number) =>
      fireEvent[type](rect, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y, shiftKey: true });
    shift("pointerDown", 50, 50);
    shift("pointerMove", 150, 90);
    // Once it's gone across, it stays across, even where it's then gone further down.
    shift("pointerMove", 170, 300);
    shift("pointerUp", 170, 300);
    expect(onChanges).toHaveBeenLastCalledWith([
      { kind: "update", id: "rect", patch: { position: { x: 140, y: 30 } } },
    ]);
    onSelectionChange.mockClear();
    shift("pointerDown", 150, 50);
    shift("pointerUp", 150, 50);
    expect(onSelectionChange).toHaveBeenLastCalledWith([], undefined);
  });

  it("arrow keys move the focused object 10 units, Shift 50, coalesced into one step per run", async () => {
    const { user, group, onChanges } = renderBoard();
    act(() => group("rect").focus());
    await user.keyboard("{ArrowRight}");
    expect(onChanges).toHaveBeenLastCalledWith(
      [{ kind: "update", id: "rect", patch: { position: { x: 30, y: 30 } } }],
      { coalesce: "arrow-move:rect" },
    );
    await user.keyboard("{Shift>}{ArrowUp}{/Shift}");
    expect(onChanges).toHaveBeenLastCalledWith(
      [{ kind: "update", id: "rect", patch: { position: { x: 20, y: -20 } } }],
      { coalesce: "arrow-move:rect" },
    );
  });
});

describe("resizing and rotating (step 10)", () => {
  const pointer = (type: "pointerDown" | "pointerMove" | "pointerUp", target: Element, x: number, y: number) =>
    fireEvent[type](target, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y });
  const select = (target: Element, x: number, y: number) => {
    pointer("pointerDown", target, x, y);
    pointer("pointerUp", target, x, y);
  };

  it("shows handles on the one selected object, at its corners however small it is", () => {
    const { group, container } = renderBoard();
    const handles = () =>
      [...container.querySelectorAll<SVGGElement>(".mc-handles [data-board-handle]")].map((h) => h.dataset.boardHandle);
    // The oval is 80 by 60 at 100%: room for 44 px handles 8 px apart.
    select(group("oval").querySelector("ellipse")!, 290, 50);
    expect(handles()).toEqual(["0", "1", "2", "3", "rotate"]);
    expect(container.querySelector(".mc-handle-target")).toHaveAttribute("r", "22");
    // The rectangle is only 40 high: still its corners (the owner's request).
    select(group("rect").querySelector("rect")!, 50, 50);
    expect(handles()).toEqual(["0", "1", "2", "3", "rotate"]);
    // A frame doesn't turn.
    select(group("frame").querySelector("[data-part=hit]")!, 400, 400);
    // A frame doesn't turn; it's big enough for a handle on each side, to resize it one way.
    expect(handles()).toEqual(["0", "1", "2", "3", "n", "e", "s", "w"]);
    fireEvent.pointerDown(group("oval").querySelector("ellipse")!, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 290,
      clientY: 50,
      shiftKey: true,
    });
    // Two selected (the frame and the oval): one box round both, with its four corners only (resized together,
    // owner list item 33), not the object's own handles, sides or turning.
    expect(handles()).toEqual(["0", "1", "2", "3"]);
    expect(
      [...container.querySelectorAll<SVGGElement>(".mc-handles [data-board-handle]")].every(
        (h) => h.dataset.objectHandle === "selection",
      ),
    ).toBe(true);
  });

  it("dragging a corner draws the new size live, then reports it once", () => {
    const { group, container, onChanges } = renderBoard();
    select(group("oval").querySelector("ellipse")!, 290, 50);
    const corner = container.querySelector('[data-board-handle="2"] .mc-handle-target')!;
    // The bottom-right corner (330, 80) to (370, 110): 120 by 90.
    pointer("pointerDown", corner, 330, 80);
    pointer("pointerMove", corner, 370, 110);
    expect(group("oval").querySelector("ellipse")).toHaveAttribute("rx", "60");
    expect(onChanges).not.toHaveBeenCalled();
    pointer("pointerUp", corner, 370, 110);
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(onChanges).toHaveBeenCalledWith([
      { kind: "update", id: "oval", patch: { size: { width: 120, height: 90 }, position: { x: 250, y: 20 } } },
    ]);
  });

  it("dragging the rotation handle turns it in 15° steps, reported once", () => {
    const { group, container, onChanges } = renderBoard();
    select(group("oval").querySelector("ellipse")!, 290, 50);
    const turn = container.querySelector('[data-board-handle="rotate"] .mc-handle-target')!;
    // The middle is (290, 50); a pointer straight to its right is 90°.
    pointer("pointerDown", turn, 290, -50);
    pointer("pointerMove", turn, 400, 52);
    expect(group("oval").querySelector(":scope > g")!.getAttribute("transform")).toContain("rotate(90 ");
    pointer("pointerUp", turn, 400, 52);
    expect(onChanges).toHaveBeenCalledWith([{ kind: "update", id: "oval", patch: { rotation: 90 } }]);
  });
});

describe("drawing shapes (step 11)", () => {
  const pointer = (type: "pointerDown" | "pointerMove" | "pointerUp", target: Element, x: number, y: number) =>
    fireEvent[type](target, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y });

  it("a drag draws the shape, previewed, then adds it selected and goes back to Select", () => {
    const onToolChange = vi.fn();
    const { boardEl, controller, onChanges, state, container } = renderBoard(undefined, { onToolChange });
    act(() => controller().setTool("rectangle"));
    expect(onToolChange).toHaveBeenLastCalledWith("rectangle");
    pointer("pointerDown", boardEl, 600, 400);
    pointer("pointerMove", boardEl, 700, 480);
    expect(container.querySelector(".mc-draft rect")).toHaveAttribute("width", "100");
    expect(onChanges).not.toHaveBeenCalled();
    pointer("pointerUp", boardEl, 700, 480);
    expect(container.querySelector(".mc-draft")).toBeNull();
    const [[changes]] = onChanges.mock.calls as [[{ kind: string; object: { id: string; position: unknown } }[]]];
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "add", object: { kind: "rectangle", position: { x: 600, y: 400 } } });
    expect(state.selection).toEqual([changes[0]!.object.id]);
    expect(onToolChange).toHaveBeenLastCalledWith("select");
    expect(boardEl.dataset.tool).toBe("select");
  });

  it("a tap places a shape; a line takes two taps; Escape drops a line that's started", async () => {
    const { boardEl, controller, onChanges, container, user } = renderBoard(undefined, { onToolChange: vi.fn() });
    act(() => controller().setTool("ellipse"));
    pointer("pointerDown", boardEl, 600, 400);
    pointer("pointerUp", boardEl, 600, 400);
    expect(onChanges).toHaveBeenLastCalledWith([
      expect.objectContaining({
        kind: "add",
        object: expect.objectContaining({ kind: "ellipse", position: { x: 520, y: 350 } }),
      }),
    ]);
    act(() => controller().setTool("arrow"));
    pointer("pointerDown", boardEl, 600, 400);
    pointer("pointerUp", boardEl, 600, 400);
    pointer("pointerMove", boardEl, 650, 420);
    expect(container.querySelector(".mc-draft polyline")).toHaveAttribute("points", "0,0 50,20");
    pointer("pointerDown", boardEl, 700, 450);
    pointer("pointerUp", boardEl, 700, 450);
    expect(onChanges).toHaveBeenLastCalledWith([
      expect.objectContaining({
        object: expect.objectContaining({
          kind: "arrow",
          position: { x: 600, y: 400 },
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 50 },
          ],
        }),
      }),
    ]);
    onChanges.mockClear();
    act(() => controller().setTool("line"));
    pointer("pointerDown", boardEl, 100, 500);
    pointer("pointerUp", boardEl, 100, 500);
    act(() => boardEl.focus());
    await user.keyboard("{Escape}");
    pointer("pointerMove", boardEl, 150, 520);
    expect(container.querySelector(".mc-draft")).toBeNull();
    expect(onChanges).not.toHaveBeenCalled();
  });
});

describe("the pen (step 12)", () => {
  const at = (
    type: "pointerDown" | "pointerMove" | "pointerUp",
    target: Element,
    pointerType: string,
    id: number,
    x: number,
    y: number,
  ) => fireEvent[type](target, { pointerId: id, pointerType, button: 0, clientX: x, clientY: y });

  it("draws a live stroke, added when it lifts; the pen stays chosen", () => {
    const onToolChange = vi.fn();
    const { boardEl, controller, onChanges, container } = renderBoard(undefined, { onToolChange });
    act(() => controller().setTool("freehand"));
    at("pointerDown", boardEl, "mouse", 1, 600, 400);
    at("pointerMove", boardEl, "mouse", 1, 620, 410);
    at("pointerMove", boardEl, "mouse", 1, 640, 430);
    expect(container.querySelector(".mc-draft path")).toBeInTheDocument();
    expect(onChanges).not.toHaveBeenCalled();
    at("pointerUp", boardEl, "mouse", 1, 640, 430);
    expect(container.querySelector(".mc-draft")).toBeNull();
    expect(onChanges).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: "add",
        object: expect.objectContaining({
          type: "freehand",
          position: { x: 600, y: 400 },
          points: [
            { x: 0, y: 0 },
            { x: 20, y: 10 },
            { x: 40, y: 30 },
          ],
        }),
      }),
    ]);
    expect(onToolChange).toHaveBeenLastCalledWith("freehand");
    expect(boardEl.dataset.tool).toBe("freehand");
  });

  it("a second finger cancels the stroke; after a stylus, a finger pans with Only a stylus draws", () => {
    const { boardEl, controller, onChanges, view } = renderBoard(undefined, { stylusOnly: true });
    act(() => controller().setTool("freehand"));
    at("pointerDown", boardEl, "touch", 1, 300, 300);
    at("pointerMove", boardEl, "touch", 1, 330, 320);
    at("pointerDown", boardEl, "touch", 2, 500, 300);
    at("pointerUp", boardEl, "touch", 2, 500, 300);
    at("pointerUp", boardEl, "touch", 1, 330, 320);
    expect(onChanges).not.toHaveBeenCalled();

    // Before any stylus, a finger draws.
    at("pointerDown", boardEl, "touch", 3, 100, 100);
    at("pointerMove", boardEl, "touch", 3, 150, 120);
    at("pointerUp", boardEl, "touch", 3, 150, 120);
    expect(onChanges).toHaveBeenCalledTimes(1);
    // A stylus draws, and from then on a finger moves the board.
    at("pointerDown", boardEl, "pen", 4, 200, 200);
    at("pointerMove", boardEl, "pen", 4, 240, 220);
    at("pointerUp", boardEl, "pen", 4, 240, 220);
    expect(onChanges).toHaveBeenCalledTimes(2);
    const before = view().getAttribute("transform");
    at("pointerDown", boardEl, "touch", 5, 400, 400);
    at("pointerMove", boardEl, "touch", 5, 450, 430);
    at("pointerUp", boardEl, "touch", 5, 450, 430);
    expect(onChanges).toHaveBeenCalledTimes(2);
    return new Promise<void>((done) =>
      requestAnimationFrame(() => {
        expect(view().getAttribute("transform")).not.toBe(before);
        done();
      }),
    );
  });
});

describe("text (step 13)", () => {
  const tap = (target: Element, x: number, y: number) => {
    fireEvent.pointerDown(target, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y });
    fireEvent.pointerUp(target, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y });
  };

  it("the Text tool places a field where it's tapped; Escape adds the text, selected, back on Select", async () => {
    const onToolChange = vi.fn();
    const { boardEl, controller, onChanges, state, user, getByRole } = renderBoard(undefined, { onToolChange });
    act(() => controller().setTool("text"));
    tap(boardEl, 600, 450);
    const field = getByRole("textbox", { name: /^New text/ });
    expect(field).toHaveFocus();
    expect(field.style.left).toBe("600px");
    await user.keyboard("Area{Enter}of a circle{Escape}");
    expect(onChanges).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: "add",
        object: expect.objectContaining({ type: "text", text: "Area\nof a circle", position: { x: 600, y: 450 } }),
      }),
    ]);
    expect(state.selection).toHaveLength(1);
    expect(onToolChange).toHaveBeenLastCalledWith("select");
    expect(boardEl.querySelector(".mc-text-editor")).toBeNull();
  });

  it("an empty new text adds nothing", async () => {
    const { boardEl, controller, onChanges, user } = renderBoard(undefined, { onToolChange: vi.fn() });
    act(() => controller().setTool("text"));
    tap(boardEl, 600, 450);
    await user.keyboard("{Escape}");
    expect(onChanges).not.toHaveBeenCalled();
  });

  it("Enter on a focused shape edits its text, by keyboard alone; a click elsewhere finishes", async () => {
    const { group, user, onChanges, getByRole, boardEl, onEditRequest } = renderBoard();
    act(() => group("rect").focus());
    await user.keyboard("{Enter}");
    const field = getByRole("textbox", { name: "Text in Rectangle" });
    expect(group("rect")).toHaveAttribute("data-editing");
    await user.keyboard("Area");
    tap(boardEl, 760, 560);
    expect(onChanges).toHaveBeenCalledWith([{ kind: "update", id: "rect", patch: { text: "Area" } }]);
    expect(field).not.toBeInTheDocument();
    expect(onEditRequest).not.toHaveBeenCalled();
  });

  it("a double-click edits text; emptied, it's removed", async () => {
    const { group, user, onChanges, getByRole } = renderBoard();
    fireEvent.dblClick(group("note").querySelector("[data-part=hit]")!);
    const field = getByRole("textbox", { name: /^Text of In the frame/ });
    expect(field).toHaveTextContent("In the frame");
    await user.clear(field);
    await user.keyboard("{Escape}");
    expect(onChanges).toHaveBeenCalledWith([{ kind: "delete", id: "note" }]);
  });
});

describe("pen strokes written together (owner list item 32)", () => {
  const stroke = (id: string, x: number, y = 0): DocObject =>
    createFreehand({
      id,
      position: { x, y },
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 40 },
      ],
    });
  /** A written word of four strokes at the top, then a rectangle below it. */
  function written(): WorkspaceDocument {
    const objects = [
      stroke("w1", 20),
      stroke("w2", 45),
      stroke("w3", 70),
      stroke("w4", 95),
      createShape({ id: "box", kind: "rectangle", position: { x: 20, y: 300 }, size: { width: 100, height: 40 } }),
    ];
    return {
      ...emptyDocument(),
      objects: Object.fromEntries(objects.map((o) => [o.id, o])),
      order: objects.map((o) => o.id),
    };
  }

  it("is one Tab stop with one name and description, the other strokes hidden from screen readers", async () => {
    setStrokeGroupOpen("w1", false);
    const { group, user, button, focusedId } = renderBoard(written());
    expect(group("w1")).toHaveAccessibleName("Pen writing, 4 strokes, black");
    expect(group("w1")).toHaveAttribute("aria-roledescription", "pen strokes");
    expect(group("w1")).toHaveAccessibleDescription(/4 strokes written together\. Press Enter/);
    for (const id of ["w2", "w3", "w4"]) {
      expect(group(id)).toHaveAttribute("aria-hidden", "true");
      expect(group(id)).not.toHaveAttribute("tabindex");
    }
    button("Before").focus();
    await user.tab();
    expect(focusedId()).toBe("w1");
    await user.tab();
    expect(focusedId()).toBe("box");
    await user.tab();
    expect(button("After")).toHaveFocus();
  });

  it("selects all its strokes when its stop is focused", async () => {
    setStrokeGroupOpen("w1", false);
    const { user, button, onSelectionChange } = renderBoard(written());
    button("Before").focus();
    await user.tab();
    expect(onSelectionChange).toHaveBeenLastCalledWith(["w1", "w2", "w3", "w4"], undefined);
  });

  it("opens with Enter so each stroke is a Tab stop, and closes with Escape", async () => {
    setStrokeGroupOpen("w1", false);
    const { user, button, focusedId, group } = renderBoard(written());
    button("Before").focus();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(group("w2")).toHaveAttribute("tabindex", "0");
    const seen: (string | null)[] = [focusedId()];
    for (let i = 0; i < 4; i++) {
      await user.tab();
      seen.push(focusedId());
    }
    expect(seen).toEqual(["w1", "w2", "w3", "w4", "box"]);
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(focusedId()).toBe("w3");
    await user.keyboard("{Escape}");
    await vi.waitFor(() => expect(focusedId()).toBe("w1"));
    expect(group("w3")).toHaveAttribute("aria-hidden", "true");
    setStrokeGroupOpen("w1", false);
  });
});
