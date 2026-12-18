import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { createFrame, createFreehand, createShape, createText } from "../doc/factories";
import type { ObjectId, WorkspaceDocument } from "../doc/types";
import { axeViolations } from "../test/axe";
import { OutlinePanel, type OutlinePanelProps } from "./OutlinePanel";

const doc: WorkspaceDocument = {
  schemaVersion: 1,
  objects: {
    a: createText({ id: "a", text: "2x + 3 = 7", position: { x: 0, y: 0 } }),
    b: createShape({ id: "b", kind: "rectangle", position: { x: 10, y: 20 }, label: "Rectangle 1" }),
    c: createShape({ id: "c", kind: "arrow", position: { x: 0, y: 0 }, label: "Arrow 1" }),
  },
  order: ["a", "b", "c"],
};

function Harness(props: Partial<OutlinePanelProps>) {
  const [selection, setSelection] = useState<readonly ObjectId[]>([]);
  return (
    <OutlinePanel
      doc={doc}
      selection={selection}
      onSelect={setSelection}
      onEdit={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onNudge={vi.fn()}
      {...props}
    />
  );
}

describe("OutlinePanel", () => {
  it("lists every object as an option with a name and a description", () => {
    render(<Harness />);
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveAccessibleDescription("Text at (0, 0): “2x + 3 = 7”");
    expect(options[1]).toHaveAccessibleName(/^Rectangle 1\s*,\s*Rectangle$/);
    // Only one tab stop in the list.
    expect(options.filter((o) => o.tabIndex === 0)).toHaveLength(1);
  });

  it("moves focus and selection with the arrow keys, Home and End", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const options = screen.getAllByRole("option");
    options[0]!.focus();
    await user.keyboard("{ArrowDown}");
    expect(options[1]).toHaveFocus();
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(options[2]).toHaveFocus();
    await user.keyboard("{Shift>}{ArrowUp}{/Shift}");
    expect(options.map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "true", "true"]);
    await user.keyboard("{Home}");
    expect(options[0]).toHaveFocus();
    expect(options.map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
  });

  it("sends Enter, F2, Delete and Alt+arrows to the right handlers", async () => {
    const user = userEvent.setup();
    const handlers = { onEdit: vi.fn(), onRename: vi.fn(), onDelete: vi.fn(), onNudge: vi.fn() };
    render(<Harness {...handlers} />);
    screen.getAllByRole("option")[1]!.focus();
    await user.keyboard("{Enter}");
    expect(handlers.onEdit).toHaveBeenCalledWith("b");
    await user.keyboard("{F2}");
    expect(handlers.onRename).toHaveBeenCalledWith("b");
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(handlers.onNudge).toHaveBeenCalledWith(["b"], -10, 0);
    await user.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}");
    expect(handlers.onNudge).toHaveBeenLastCalledWith(["b"], 0, 1);
    await user.keyboard("{Delete}");
    expect(handlers.onDelete).toHaveBeenCalledWith(["b"]);
  });

  it("shows a plain message instead of an empty listbox", () => {
    render(<Harness doc={{ schemaVersion: 1, objects: {}, order: [] }} />);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByText(/Nothing on the board yet/)).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<Harness />);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("lists a frame just before what's in it, indented under it, and moves through them in that order", async () => {
    const framed: WorkspaceDocument = {
      schemaVersion: 1,
      objects: {
        ...doc.objects,
        a: { ...doc.objects.a!, frameId: "f" },
        c: { ...doc.objects.c!, frameId: "f" },
        f: createFrame({ id: "f", position: { x: -16, y: -16 }, size: { width: 300, height: 200 }, label: "Frame 1" }),
      },
      order: ["a", "b", "c", "f"],
    };
    const user = userEvent.setup();
    const { container } = render(<Harness doc={framed} />);
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.id)).toEqual(["f", "a", "c", "b"].map((id) => `outline-item-${id}`));
    expect(options[0]).toHaveAccessibleName(/^Frame 1\s*,\s*Frame$/);
    expect(options[0]).toHaveAccessibleDescription(
      "Frame 300 wide by 200 tall at (-16, -16). Holds 2 objects: 2x + 3 = 7 and Arrow 1",
    );
    expect(options[2]).toHaveAccessibleDescription(/\. In Frame 1$/);
    expect(options[3]).toHaveAccessibleDescription(/tall at \(10, 20\)$/);
    options[0]!.focus();
    await user.keyboard("{ArrowDown}");
    expect(options[1]).toHaveFocus();
    await user.keyboard("{End}");
    expect(options[3]).toHaveFocus();
    expect(await axeViolations(container)).toEqual([]);
  });

  describe("pen strokes written together", () => {
    const stroke = (id: string, x: number, y = 0) =>
      createFreehand({
        id,
        position: { x, y },
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 40 },
        ],
      });
    const written: WorkspaceDocument = {
      schemaVersion: 1,
      objects: {
        s1: stroke("s1", 0),
        s2: stroke("s2", 25),
        s3: stroke("s3", 50),
        far: stroke("far", 3000, 3000),
        b: createShape({ id: "b", kind: "rectangle", position: { x: 10, y: 20 }, label: "Rectangle 1" }),
      },
      order: ["s1", "s2", "s3", "far", "b"],
    };

    it("lists them as one entry that selects every stroke and opens to list each", async () => {
      const user = userEvent.setup();
      const onSelect = vi.fn();
      const { container } = render(<Harness doc={written} onSelect={onSelect} />);
      let options = screen.getAllByRole("option");
      expect(options.map((o) => o.id)).toEqual(["outline-item-g:s1", "outline-item-far", "outline-item-b"]);
      expect(options[0]).toHaveAccessibleName(/^Pen writing, 3 strokes, .*Group$/);
      expect(options[0]).toHaveAccessibleDescription(/Right arrow lists each stroke/);
      expect(options[0]).toHaveAccessibleDescription(/3 pen strokes written together/);
      await user.click(options[0]!);
      expect(onSelect).toHaveBeenLastCalledWith(["s1", "s2", "s3"]);
      options[0]!.focus();
      await user.keyboard("{ArrowRight}");
      options = screen.getAllByRole("option");
      expect(options.map((o) => o.id)).toEqual(["g:s1", "s1", "s2", "s3", "far", "b"].map((k) => `outline-item-${k}`));
      expect(options[0]).toHaveAccessibleDescription(/Left arrow hides each stroke/);
      expect(await axeViolations(container)).toEqual([]);
      await user.keyboard("{ArrowLeft}");
      expect(screen.getAllByRole("option")).toHaveLength(3);
    });

    it("deletes and nudges all of a group's strokes", async () => {
      const user = userEvent.setup();
      const handlers = { onDelete: vi.fn(), onNudge: vi.fn() };
      render(<Harness doc={written} {...handlers} />);
      screen.getAllByRole("option")[0]!.focus();
      await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
      expect(handlers.onNudge).toHaveBeenCalledWith(["s1", "s2", "s3"], 10, 0);
      await user.keyboard("{Delete}");
      expect(handlers.onDelete).toHaveBeenCalledWith(["s1", "s2", "s3"]);
    });

    it("lists single strokes while searching", async () => {
      const user = userEvent.setup();
      render(<Harness doc={written} />);
      await user.type(screen.getByRole("textbox", { name: "Find on the board" }), "freehand");
      // Under load the last keystroke's render can land after user.type returns: wait for the filtered list.
      await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(4), { timeout: 5000 });
    });
  });
});
