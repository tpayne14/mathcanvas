import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Switch } from "./Switch";

/** A controlled switch, like High contrast in the Aa menu. */
function HighContrast({ description }: { description?: string }) {
  const [on, setOn] = useState(false);
  return <Switch label="High contrast" description={description} checked={on} onCheckedChange={setOn} />;
}

const theSwitch = () => screen.getByRole("switch", { name: "High contrast" });

describe("Switch", () => {
  it("is a native button with role switch, named by its visible label", () => {
    render(<HighContrast />);
    const button = theSwitch();
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("High contrast")).toBeVisible();
    expect(button).toContainElement(screen.getByText("High contrast"));
  });

  it("toggles with a click anywhere on its row, label included", async () => {
    const user = userEvent.setup();
    render(<HighContrast />);
    await user.click(screen.getByText("High contrast"));
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");
    await user.click(theSwitch());
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
  });

  it("toggles with Space and Enter", async () => {
    const user = userEvent.setup();
    render(<HighContrast />);
    theSwitch().focus();
    await user.keyboard(" ");
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Enter}");
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
  });

  it("is controlled: it asks for the new state and shows the one it's given", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { rerender } = render(<Switch label="High contrast" checked onCheckedChange={onCheckedChange} />);
    await user.click(theSwitch());
    expect(onCheckedChange).toHaveBeenCalledWith(false);
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");
    rerender(<Switch label="High contrast" checked={false} onCheckedChange={onCheckedChange} />);
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
  });

  it("says On or Off in words too, and moves the thumb, without adding them to the name", async () => {
    const user = userEvent.setup();
    render(<HighContrast />);
    expect(theSwitch()).toHaveTextContent("Off");
    await user.click(theSwitch());
    expect(theSwitch()).toHaveTextContent("On");
    expect(screen.getByText("On").closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
    const thumb = screen.getByTestId("switch-thumb").className;
    expect(thumb).toContain("group-aria-checked:translate-x-4");
    expect(screen.getByTestId("switch-track").className).toContain("group-aria-checked:bg-accent");
  });

  it("links its description with aria-describedby, keeping any given", () => {
    render(
      <>
        <span id="extra">Saved on this device.</span>
        <Switch
          label="High contrast"
          description="White and yellow on black."
          checked={false}
          onCheckedChange={() => {}}
          aria-describedby="extra"
        />
      </>,
    );
    expect(theSwitch()).toHaveAccessibleDescription("White and yellow on black. Saved on this device.");
    expect(theSwitch()).toHaveAccessibleName("High contrast");
  });

  it("has no description link without a description", () => {
    render(<HighContrast />);
    expect(theSwitch()).not.toHaveAttribute("aria-describedby");
  });

  it("is a row at least --mc-size-target tall, using tokens, never literal values", () => {
    render(<HighContrast description="White and yellow on black." />);
    const classes = theSwitch().className;
    expect(classes).toContain("min-h-(--mc-size-target)");
    expect(classes).toContain("w-full");
    expect(classes).toContain("text-(length:--mc-text-base)");
    expect(classes).toContain("focus-visible:outline-(length:--mc-focus-width)");
    expect(screen.getByText("White and yellow on black.").className).toContain("text-(length:--mc-text-sm)");
    // The thumb slides at the motion token's speed, which Reduce motion makes instant.
    expect(screen.getByTestId("switch-thumb").className).toContain("duration-(--mc-duration-fast)");
    const all = [theSwitch(), ...theSwitch().querySelectorAll("*")].map((el) => el.getAttribute("class") ?? "");
    expect(all.join(" ")).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
  });

  it("when disabled, stays focusable with aria-disabled and doesn't toggle", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch label="High contrast" checked={false} onCheckedChange={onCheckedChange} disabled />);
    const button = theSwitch();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    await user.click(button);
    button.focus();
    expect(button).toHaveFocus();
    await user.keyboard(" {Enter}");
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(button).toHaveAttribute("aria-checked", "false");
  });

  it("lets onClick cancel the toggle", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <Switch
        label="High contrast"
        checked={false}
        onCheckedChange={onCheckedChange}
        onClick={(e) => e.preventDefault()}
      />,
    );
    await user.click(theSwitch());
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("always has a visible label: label is required and aria-label can't replace it", () => {
    // @ts-expect-error A switch needs its visible label.
    render(<Switch checked={false} onCheckedChange={() => {}} />);
    // @ts-expect-error aria-label can't replace the visible label.
    render(<Switch aria-label="High contrast" checked={false} onCheckedChange={() => {}} />);
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  it("forwards its ref and passes other props through", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Switch ref={ref} id="hc" data-kind="x" label="High contrast" checked onCheckedChange={() => {}} />);
    expect(ref.current).toBe(theSwitch());
    expect(ref.current).toHaveAttribute("id", "hc");
    expect(ref.current).toHaveAttribute("data-kind", "x");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <>
        <HighContrast description="White and yellow on black." />
        <Switch label="Color-coded terms" checked onCheckedChange={() => {}} />
        <Switch label="Read aloud" checked={false} onCheckedChange={() => {}} disabled />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
