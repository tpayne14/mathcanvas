import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Button } from "./Button";

const Icon = () => <svg data-testid="icon" />;

describe("Button", () => {
  it("is a native button named by its words, type button by default", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).not.toHaveAttribute("aria-pressed");
  });

  it("keeps the icon beside the words out of the name", () => {
    render(<Button icon={<Icon />}>Read aloud</Button>);
    const button = screen.getByRole("button", { name: "Read aloud" });
    expect(screen.getByTestId("icon").parentElement).toHaveAttribute("aria-hidden", "true");
    expect(button).toContainElement(screen.getByTestId("icon"));
  });

  it("uses the target-size and color tokens, never literal values", () => {
    render(
      <>
        <Button>Cancel</Button>
        <Button variant="primary" size="key">
          Done
        </Button>
      </>,
    );
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(cancel.className).toContain("min-h-(--mc-size-target)");
    expect(cancel.className).toContain("text-(length:--mc-text-base)");
    const done = screen.getByRole("button", { name: "Done" });
    expect(done.className).toContain("min-h-(--mc-size-target-key)");
    expect(done.className).toContain("bg-accent");
    expect(`${cancel.className} ${done.className}`).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
  });

  it("calls onClick on click, Enter and Space", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Check</Button>);
    await user.click(screen.getByRole("button"));
    screen.getByRole("button").focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("when disabled, stays focusable with aria-disabled and ignores presses", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Delete the graph
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Delete the graph" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    await user.click(button);
    button.focus();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter} ");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("doesn't submit a form while unavailable", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" aria-disabled>
          Send
        </Button>
      </form>,
    );
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("forwards its ref and passes other props through", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} id="save" data-kind="x" aria-describedby="why">
        Save
      </Button>,
    );
    expect(ref.current).toBe(screen.getByRole("button"));
    expect(ref.current).toHaveAttribute("id", "save");
    expect(ref.current).toHaveAttribute("data-kind", "x");
    expect(ref.current).toHaveAttribute("aria-describedby", "why");
  });

  it("allows an icon alone only with an aria-label, which is also its tooltip", () => {
    render(<Button iconOnly icon={<Icon />} aria-label="Close" />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveAttribute("title", "Close");
    expect(button).toHaveTextContent("");
  });

  it("rejects an icon alone without an aria-label, in types and in development", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // @ts-expect-error An icon-only button must have an aria-label.
    render(<Button iconOnly icon={<Icon />} />);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("needs an aria-label"));
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <>
        <Button>Cancel</Button>
        <Button variant="primary" icon={<Icon />}>
          Done
        </Button>
        <Button variant="danger" disabled>
          Delete the graph
        </Button>
        <Button iconOnly icon={<Icon />} aria-label="Close" />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
