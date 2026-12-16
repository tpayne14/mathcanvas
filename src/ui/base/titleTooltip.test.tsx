import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";
import { Switch } from "./Switch";
import { ToggleButton } from "./ToggleButton";
import { ToolButton } from "./ToolButton";

describe("a title on a base control", () => {
  it("shows in the shared tooltip, never as the browser's own title", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Button title="Reset zoom to 100%">100%</Button>
        <ToggleButton pressed={false} onPressedChange={() => {}} title="Make it bold">
          B
        </ToggleButton>
        <ToolButton label="Pen" icon={<svg />} pressed={false} onSelect={() => {}} title="Pen: draw" />
        <Switch label="Snap" checked={false} onCheckedChange={() => {}} title="Snap to points" />
      </>,
    );
    for (const el of screen.getAllByRole("button").concat(screen.getAllByRole("switch"))) {
      expect(el).not.toHaveAttribute("title");
    }
    await user.tab();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Reset zoom to 100%");
    await user.tab();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Make it bold");
  });
});
