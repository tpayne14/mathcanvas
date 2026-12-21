import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, useSettings } from "../../settings/settings";
import { axeViolations } from "../../test/axe";
import type { AddItem } from "../addObject";
import type { AppTool } from "../tools";
import { ToolDock } from "./ToolDock";

beforeEach(() => {
  useSettings.setState({ ...DEFAULT_SETTINGS });
});

function dock(tool: AppTool = "select", handlers: { onTool?(t: AppTool): void; onAdd?(item: AddItem): void } = {}) {
  return render(
    <ToolDock tool={tool} onTool={handlers.onTool ?? (() => {})} onAdd={handlers.onAdd ?? (() => {})} canvasReady />,
  );
}

const names = () =>
  within(screen.getByRole("group", { name: "Tools" }))
    .getAllByRole("button")
    .map((b) => b.textContent);

describe("ToolDock", () => {
  it("lists the tools in groups, with Shapes in the drawing group (after Pen, Highlighter and Eraser) standing for the five shapes", () => {
    dock();
    expect(names()).toEqual([
      "Select",
      "Move",
      "Pen",
      "Highlighter",
      "Eraser",
      "Shapes",
      "Text",
      "Formula",
      "Graph",
      "Number line",
      "Geometry",
      "Table",
      "Grid math",
      "Add object",
    ]);
  });

  it("presses the tool in use, lifted and filled, and only that one", () => {
    dock("freehand");
    const pressed = screen.getAllByRole("button", { pressed: true });
    expect(pressed.map((b) => b.textContent)).toEqual(["Pen"]);
    expect(pressed[0]!.className).toContain("aria-pressed:bg-accent");
    expect(pressed[0]!.className).toContain("aria-pressed:-translate-y-1");
  });

  it("shows the names only with Accessible sizes, and every tool is still named", () => {
    dock();
    const pen = screen.getByRole("button", { name: "Pen" });
    expect(within(pen).getByText("Pen").className).toContain("sr-only");
    expect(within(pen).getByText("Pen").className).toContain("names:not-sr-only");
  });

  it("presses Shapes whenever a shape is the tool, and Shapes picks the last shape used", async () => {
    const user = userEvent.setup();
    const onTool = vi.fn();
    const { rerender } = dock("select", { onTool });
    expect(screen.getByRole("button", { name: "Shapes" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Shapes" }));
    expect(onTool).toHaveBeenLastCalledWith("rectangle");
    rerender(<ToolDock tool="ellipse" onTool={onTool} onAdd={() => {}} canvasReady />);
    expect(screen.getByRole("button", { name: "Shapes" })).toHaveAttribute("aria-pressed", "true");
    rerender(<ToolDock tool="select" onTool={onTool} onAdd={() => {}} canvasReady />);
    await user.click(screen.getByRole("button", { name: "Shapes" }));
    expect(onTool).toHaveBeenLastCalledWith("ellipse");
  });

  it("shows a course's tools only, the shapes only where the course has them, and its name", () => {
    useSettings.setState({ workspace: "algebra" });
    dock();
    expect(names()).toEqual([
      "Select",
      "Move",
      "Pen",
      "Highlighter",
      "Eraser",
      "Text",
      "Formula",
      "Graph",
      "Table",
      "Number line",
      "Grid math",
      "Add object",
    ]);
    expect(screen.getByText("Algebra")).toBeInTheDocument();
  });

  it("puts Geometry's shape tools in the Shapes flyout", () => {
    useSettings.setState({ workspace: "geometry" });
    dock();
    expect(names()).toEqual([
      "Select",
      "Move",
      "Pen",
      "Highlighter",
      "Eraser",
      "Shapes",
      "Text",
      "Formula",
      "Geometry",
      "Add object",
    ]);
  });

  it("chooses a tool and opens the Add menu, and gives each tool's key to its tooltip and aria-keyshortcuts", async () => {
    const user = userEvent.setup();
    const onTool = vi.fn();
    const onAdd = vi.fn();
    dock("select", { onTool, onAdd });
    await user.click(screen.getByRole("button", { name: "Pen" }));
    expect(onTool).toHaveBeenCalledWith("freehand");
    expect(screen.getByRole("button", { name: "Pen" })).toHaveAttribute("aria-keyshortcuts", "P");
    await user.click(screen.getByRole("button", { name: "Add object" }));
    // + opens the searchable Add menu; choosing a row adds that kind and gives focus back to +.
    expect(screen.getByRole("combobox", { name: "Search what to add" })).toHaveFocus();
    await user.click(screen.getByRole("option", { name: "Graph" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ kind: "graph" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Add object" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Add object" })).not.toHaveAttribute("aria-pressed");
    await user.tab({ shift: true });
    expect(screen.getAllByRole("tooltip").at(-1)).toBeInTheDocument();
  });

  it("passes axe", async () => {
    const { container } = dock("freehand");
    expect(await axeViolations(container)).toEqual([]);
  });
});
