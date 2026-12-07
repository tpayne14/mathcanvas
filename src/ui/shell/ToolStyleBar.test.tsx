import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HIGHLIGHTER_COLORS } from "../../doc/palette";
import { axeViolations } from "../../test/axe";
import { fillFor } from "./styleHelpers";
import type { AppTool } from "../tools";
import { ToolStyleBar, type ToolStyleBarProps } from "./ToolStyleBar";

const STYLE = { stroke: "#1e1e1e", fill: null, strokeWidth: 2 };

function bar(tool: AppTool, props: Partial<ToolStyleBarProps> = {}) {
  const onStyle = vi.fn();
  const onTool = vi.fn();
  const onTextSize = vi.fn();
  const view = render(
    <ToolStyleBar
      tool={tool}
      style={STYLE}
      onStyle={onStyle}
      onTool={onTool}
      dark={false}
      textSize={28}
      onTextSize={onTextSize}
      {...props}
    />,
  );
  return { ...view, onStyle, onTool, onTextSize };
}

describe("ToolStyleBar", () => {
  it("has the pen's colors and widths, and names the chosen ones", async () => {
    const user = userEvent.setup();
    const { onStyle } = bar("freehand");
    const group = screen.getByRole("group", { name: "Pen style" });
    expect(group).toHaveAttribute("data-testid", "style-bar");
    const colors = within(screen.getByRole("group", { name: "Color" }));
    expect(colors.getByRole("button", { name: "Black, chosen", pressed: true })).toBeInTheDocument();
    await user.click(colors.getByRole("button", { name: "Blue" }));
    expect(onStyle).toHaveBeenCalledWith({ stroke: "#1971c2" });
    const widths = within(screen.getByRole("group", { name: "Line width" }));
    expect(widths.getByRole("button", { name: "Medium", pressed: true })).toBeInTheDocument();
    await user.click(widths.getByRole("button", { name: "Thick" }));
    expect(onStyle).toHaveBeenLastCalledWith({ strokeWidth: 4 });
    expect(screen.queryByRole("radiogroup", { name: "Fill" })).toBeNull();
  });

  it("offers the highlighter's own colors", () => {
    bar("highlighter", { style: { ...STYLE, stroke: HIGHLIGHTER_COLORS[0]!.value } });
    const colors = within(screen.getByRole("group", { name: "Color" }));
    expect(colors.getByRole("button", { pressed: true })).toHaveAccessibleName(/chosen/);
    expect(colors.getAllByRole("button").length).toBe(HIGHLIGHTER_COLORS.length + 1);
    expect(screen.getByRole("group", { name: "Highlighter style" })).toBeInTheDocument();
  });

  it("lists the five shapes first, with fill, and switches shape", async () => {
    const user = userEvent.setup();
    const { onTool, onStyle } = bar("diamond");
    expect(screen.getByRole("group", { name: "Shapes style" })).toBeInTheDocument();
    const kinds = within(screen.getByRole("group", { name: "Shape" }));
    expect(kinds.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Rectangle",
      "Diamond",
      "Oval",
      "Line",
      "Arrow",
    ]);
    expect(kinds.getByRole("button", { name: "Diamond" })).toHaveAttribute("aria-pressed", "true");
    await user.click(kinds.getByRole("button", { name: "Oval" }));
    expect(onTool).toHaveBeenCalledWith("ellipse");
    // Fill is a pale tint of the line's color; No fill puts it back.
    await user.click(screen.getByRole("radio", { name: "Fill" }));
    expect(onStyle).toHaveBeenLastCalledWith({ fill: "#dddddd" });
  });

  it("has text sizes S to XL for the Text tool, and no fill or width", async () => {
    const user = userEvent.setup();
    const { onTextSize } = bar("text");
    const sizes = within(screen.getByRole("group", { name: "Text size" }));
    expect(sizes.getByRole("button", { name: "M, medium", pressed: true })).toHaveTextContent("M");
    await user.click(sizes.getByRole("button", { name: "XL, extra large" }));
    expect(onTextSize).toHaveBeenCalledWith(48);
    expect(screen.queryByRole("group", { name: "Line width" })).toBeNull();
  });

  it("recolors a filled shape's fill with its line", async () => {
    const user = userEvent.setup();
    const { onStyle } = bar("rectangle", { style: { stroke: "#1971c2", fill: fillFor("#1971c2"), strokeWidth: 2 } });
    await user.click(screen.getByRole("button", { name: "Red" }));
    expect(onStyle).toHaveBeenCalledWith({ stroke: "#e03131", fill: fillFor("#e03131") });
  });

  it("renders nothing for a tool with no style", () => {
    const { container } = bar("hand");
    expect(container).toBeEmptyDOMElement();
  });

  it("passes axe for each kind of bar", async () => {
    for (const tool of ["freehand", "highlighter", "text", "rectangle"] as const) {
      const { container, unmount } = bar(tool);
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });
});
