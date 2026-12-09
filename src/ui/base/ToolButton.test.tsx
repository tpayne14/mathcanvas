import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { ButtonGroup } from "./ButtonGroup";
import { ToolButton } from "./ToolButton";

const Icon = () => <svg data-testid="icon" />;
const TOOLS = ["Select", "Pen", "Text", "Math"];

/** A dock: one tool at a time is pressed. */
function Dock({ iconOnly = false }: { iconOnly?: boolean }) {
  const [tool, setTool] = useState("Select");
  return (
    <ButtonGroup label="Tools" orientation="vertical">
      {TOOLS.map((name) => (
        <ToolButton
          key={name}
          label={name}
          icon={<Icon />}
          pressed={tool === name}
          onSelect={() => setTool(name)}
          iconOnly={iconOnly}
        />
      ))}
    </ButtonGroup>
  );
}

const pressedTools = () =>
  screen
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);

describe("ToolButton", () => {
  it("shows its icon above its name, and is named by the name", () => {
    render(<ToolButton label="Pen" icon={<Icon />} pressed={false} onSelect={() => {}} />);
    const button = screen.getByRole("button", { name: "Pen", pressed: false });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("flex-col");
    expect(button.className).toContain("text-(length:--mc-text-sm)");
    expect(screen.getByTestId("icon").parentElement).toHaveAttribute("aria-hidden", "true");
    // The icon comes first, above the name.
    expect(button.firstElementChild).toContainElement(screen.getByTestId("icon"));
    expect(button).not.toHaveAttribute("title");
  });

  it("presses one tool at a time, by click", async () => {
    const user = userEvent.setup();
    render(<Dock />);
    expect(screen.getByRole("group", { name: "Tools" })).toBeInTheDocument();
    expect(pressedTools()).toEqual(["Select"]);
    await user.click(screen.getByRole("button", { name: "Pen" }));
    expect(pressedTools()).toEqual(["Pen"]);
    // Pressing the tool in use keeps it in use.
    await user.click(screen.getByRole("button", { name: "Pen" }));
    expect(pressedTools()).toEqual(["Pen"]);
  });

  it("is chosen with Space and Enter", async () => {
    const user = userEvent.setup();
    render(<Dock />);
    screen.getByRole("button", { name: "Text" }).focus();
    await user.keyboard(" ");
    expect(pressedTools()).toEqual(["Text"]);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(pressedTools()).toEqual(["Math"]);
  });

  it("when disabled, stays focusable and isn't chosen", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<ToolButton label="Spinner" icon={<Icon />} pressed={false} onSelect={onSelect} disabled />);
    const button = screen.getByRole("button", { name: "Spinner" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await user.click(button);
    button.focus();
    await user.keyboard(" {Enter}");
    expect(button).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("hides its name only visually when icon-only, and shows it as a tooltip", () => {
    render(<Dock iconOnly />);
    const pen = screen.getByRole("button", { name: "Pen" });
    // The native title is gone: a Tooltip shows the name on hover and on keyboard focus.
    expect(pen).not.toHaveAttribute("title");
    expect(screen.getByText("Pen")).toHaveClass("sr-only");
  });

  it("always has a name: label is required and aria-label can't replace it", () => {
    // @ts-expect-error A tool needs its label.
    render(<ToolButton icon={<Icon />} pressed={false} onSelect={() => {}} aria-label="Pen" />);
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("forwards its ref and passes other props through", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <ToolButton
        ref={ref}
        label="Pen"
        icon={<Icon />}
        pressed
        onSelect={() => {}}
        data-tool="pen"
        aria-keyshortcuts="P"
      />,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Pen", pressed: true }));
    expect(ref.current).toHaveAttribute("data-tool", "pen");
    expect(ref.current).toHaveAttribute("aria-keyshortcuts", "P");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <>
        <Dock />
        <Dock iconOnly />
        <ToolButton label="Spinner" icon={<Icon />} pressed={false} onSelect={() => {}} disabled />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
