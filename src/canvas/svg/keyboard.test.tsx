import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ObjectChange } from "../../doc/actions";
import { describeInDocument } from "../../doc/describe";
import { createEquation, createFrame, createShape, createText } from "../../doc/factories";
import { emptyDocument, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import { axeViolations } from "../../test/axe";
import type { CanvasController, CanvasViewProps } from "../types";
import { focusRingCorners } from "./focus";
import { readingOrder } from "./readingOrder";
import SvgCanvas from "./SvgCanvas";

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
  const state = { selection: [] as readonly ObjectId[] };
  function Harness() {
    const [current, setCurrent] = useState(doc);
    const [selection, setSelection] = useState<readonly ObjectId[]>([]);
    state.selection = selection;
    return (
      <>
        <button type="button">Before</button>
        <SvgCanvas
          ref={ref}
          document={current}
          selection={selection}
          theme="light"
          reducedMotion={false}
          onChanges={(changes: readonly ObjectChange[]) => {
            onChanges(changes);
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
    // 3 px wide, 2 px outside, around the rectangle with its 8-unit outline (Medium) at 100%.
    expect(ring.getAttribute("points")).toBe("12.5,22.5 127.5,22.5 127.5,77.5 12.5,77.5");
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

  it("Delete removes the object and lands on the next in reading order, quietly", async () => {
    const { user, group, onChanges, onSelectionChange, focusedId, boardEl, ring } = renderBoard();
    act(() => group("oval").focus());
    onSelectionChange.mockClear();
    await user.keyboard("{Delete}");
    expect(onChanges).toHaveBeenCalledWith([{ kind: "delete", id: "oval" }]);
    expect(focusedId()).toBe("eq");
    expect(onSelectionChange).toHaveBeenCalledWith(["eq"], { quiet: true });
    expect(group("oval")).toBeNull();
    // Backspace too; the last object lands on the one before it.
    act(() => group("note").focus());
    await user.keyboard("{Backspace}");
    expect(focusedId()).toBe("frame");
    for (const id of ["frame", "eq", "rect"]) {
      expect(focusedId()).toBe(id);
      await user.keyboard("{Delete}");
    }
    expect(boardEl).toHaveFocus();
    expect(ring).toHaveAttribute("visibility", "hidden");
  });

  it("Delete removes the whole selection when the focused object is in it", async () => {
    const { user, group, onChanges, focusedId } = renderBoard(board(), { selection: ["rect", "oval"] });
    act(() => group("rect").focus());
    // The harness keeps its own selection; the override keeps it at both.
    await user.keyboard("{Delete}");
    expect(onChanges).toHaveBeenCalledWith([
      { kind: "delete", id: "rect" },
      { kind: "delete", id: "oval" },
    ]);
    expect(focusedId()).toBe("eq");
  });

  it("arrow keys on an object don't pan the board", async () => {
    const { user, group, controller } = renderBoard();
    act(() => group("rect").focus());
    const before = controller().toClient({ x: 0, y: 0 });
    await user.keyboard("{ArrowRight}");
    expect(controller().toClient({ x: 0, y: 0 })).toEqual(before);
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
    // Medium is drawn 8 thick: 4 outside the box, scaled with the board; then 3.5 screen pixels.
    const at2 = focusRingCorners(square, { tx: 10, ty: 20, s: 2 }, 3.5);
    expect(at2[0]).toEqual({ x: 10 - 8 - 3.5, y: 20 - 8 - 3.5 });
    expect(at2[2]).toEqual({ x: 10 + 200 + 8 + 3.5, y: 20 + 200 + 8 + 3.5 });
    const turned = focusRingCorners({ ...square, rotation: 45 }, { tx: 0, ty: 0, s: 1 }, 0);
    // A square turned 45° about its middle: its first corner is straight above the middle.
    expect(turned[0]!.x).toBeCloseTo(50);
    expect(turned[0]!.y).toBeCloseTo(50 - 54 * Math.SQRT2);
  });
});
