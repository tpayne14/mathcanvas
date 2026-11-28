import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState, type ComponentPropsWithRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { ToggleButton } from "./ToggleButton";

const Icon = () => <svg data-testid="icon" />;

function Bold(props: Pick<ComponentPropsWithRef<"button">, "ref" | "id" | "aria-keyshortcuts">) {
  const [pressed, setPressed] = useState(false);
  return (
    <ToggleButton pressed={pressed} onPressedChange={setPressed} {...props}>
      Bold
    </ToggleButton>
  );
}

describe("ToggleButton", () => {
  it("is a button with aria-pressed, named by its words", () => {
    render(
      <ToggleButton pressed={false} onPressedChange={() => {}}>
        Bold
      </ToggleButton>,
    );
    const button = screen.getByRole("button", { name: "Bold", pressed: false });
    expect(button).toHaveAttribute("type", "button");
  });

  it("toggles with a click", async () => {
    const user = userEvent.setup();
    render(<Bold />);
    const button = screen.getByRole("button", { name: "Bold" });
    await user.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    await user.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("toggles with Space and Enter", async () => {
    const user = userEvent.setup();
    render(<Bold />);
    const button = screen.getByRole("button", { name: "Bold" });
    button.focus();
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("is controlled: it asks for the new state and shows the one it's given", async () => {
    const user = userEvent.setup();
    const onPressedChange = vi.fn();
    const { rerender } = render(
      <ToggleButton pressed onPressedChange={onPressedChange}>
        Bold
      </ToggleButton>,
    );
    await user.click(screen.getByRole("button"));
    expect(onPressedChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");
    rerender(
      <ToggleButton pressed={false} onPressedChange={onPressedChange}>
        Bold
      </ToggleButton>,
    );
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "false");
  });

  it("shows pressed by more than color: an outline and bold text as well as the fill", () => {
    render(
      <ToggleButton pressed onPressedChange={() => {}}>
        Bold
      </ToggleButton>,
    );
    const classes = screen.getByRole("button").className;
    expect(classes).toContain("aria-pressed:bg-selected");
    expect(classes).toContain("aria-pressed:border-accent");
    expect(classes).toContain("aria-pressed:font-bold");
  });

  it("lets onClick cancel the toggle", async () => {
    const user = userEvent.setup();
    const onPressedChange = vi.fn();
    render(
      <ToggleButton pressed={false} onPressedChange={onPressedChange} onClick={(e) => e.preventDefault()}>
        Bold
      </ToggleButton>,
    );
    await user.click(screen.getByRole("button"));
    expect(onPressedChange).not.toHaveBeenCalled();
  });

  it("when disabled, stays focusable and doesn't toggle", async () => {
    const user = userEvent.setup();
    const onPressedChange = vi.fn();
    render(
      <ToggleButton pressed={false} onPressedChange={onPressedChange} disabled>
        Bold
      </ToggleButton>,
    );
    const button = screen.getByRole("button", { name: "Bold" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await user.click(button);
    button.focus();
    expect(button).toHaveFocus();
    await user.keyboard(" {Enter}");
    expect(onPressedChange).not.toHaveBeenCalled();
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("forwards its ref and passes other props through", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Bold ref={ref} id="bold" aria-keyshortcuts="Control+B" />);
    expect(ref.current).toBe(screen.getByRole("button"));
    expect(ref.current).toHaveAttribute("id", "bold");
    expect(ref.current).toHaveAttribute("aria-keyshortcuts", "Control+B");
  });

  it("allows an icon alone only with an aria-label", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ToggleButton pressed={false} onPressedChange={() => {}} iconOnly icon={<Icon />} aria-label="Bold" />);
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("title", "Bold");
    expect(error).not.toHaveBeenCalled();
    // @ts-expect-error An icon-only toggle must have an aria-label.
    render(<ToggleButton pressed={false} onPressedChange={() => {}} iconOnly icon={<Icon />} />);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("needs an aria-label"));
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <>
        <ToggleButton pressed onPressedChange={() => {}} icon={<Icon />}>
          Bold
        </ToggleButton>
        <ToggleButton pressed={false} onPressedChange={() => {}} variant="quiet">
          Italic
        </ToggleButton>
        <ToggleButton pressed={false} onPressedChange={() => {}} disabled>
          Underline
        </ToggleButton>
        <ToggleButton pressed onPressedChange={() => {}} iconOnly icon={<Icon />} aria-label="Grid" />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
