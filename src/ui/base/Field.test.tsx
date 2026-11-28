import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Field } from "./Field";

/** A controlled field, like naming a graph. */
function GraphName(props: { error?: string; hint?: string }) {
  const [name, setName] = useState("");
  return <Field label="Name of the graph" value={name} onChange={(e) => setName(e.target.value)} {...props} />;
}

const theField = () => screen.getByRole("textbox", { name: "Name of the graph" });

describe("Field", () => {
  it("is a text input named by its visible label", () => {
    render(<GraphName />);
    const input = theField();
    expect(input.tagName).toBe("INPUT");
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByText("Name of the graph").tagName).toBe("LABEL");
    expect(screen.getByText("Name of the graph")).toBeVisible();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("takes typing, and the label focuses it", async () => {
    const user = userEvent.setup();
    render(<GraphName />);
    await user.click(screen.getByText("Name of the graph"));
    expect(theField()).toHaveFocus();
    await user.keyboard("Speed");
    expect(theField()).toHaveValue("Speed");
  });

  it("generates its id, or uses the one given", () => {
    render(
      <>
        <Field label="First" />
        <Field label="Second" id="second" />
      </>,
    );
    expect(screen.getByRole("textbox", { name: "First" }).id).not.toBe("");
    expect(screen.getByRole("textbox", { name: "Second" })).toHaveAttribute("id", "second");
  });

  it("links its hint with aria-describedby, keeping any given", () => {
    render(
      <>
        <span id="extra">Saved with the board.</span>
        <Field label="Name of the graph" hint="Students see this name." aria-describedby="extra" />
      </>,
    );
    expect(theField()).toHaveAccessibleDescription("Students see this name. Saved with the board.");
    expect(screen.getByText("Students see this name.").className).toContain("text-(length:--mc-text-sm)");
  });

  it("shows an error under the field with an icon and words, sets aria-invalid, and describes the input", () => {
    render(<GraphName hint="Up to 20 letters." error="Give the graph a name, like Speed." />);
    const input = theField();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Give the graph a name, like Speed. Up to 20 letters.");
    const error = screen.getByText("Give the graph a name, like Speed.");
    expect(error.className).toContain("text-danger");
    expect(error).toContainElement(screen.getByTestId("field-error-icon"));
    expect(screen.getByTestId("field-error-icon").parentElement).toHaveAttribute("aria-hidden", "true");
    // Under the field: after the input in reading order.
    expect(input.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(input.className).toContain("aria-invalid:border-danger");
  });

  it("drops the error state when the error is cleared", () => {
    const { rerender } = render(<Field label="Name of the graph" error="Give the graph a name." />);
    expect(theField()).toBeInvalid();
    rerender(<Field label="Name of the graph" error="" />);
    expect(theField()).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByTestId("field-error-icon")).toBeNull();
    expect(theField()).not.toHaveAttribute("aria-describedby");
  });

  it("when disabled, stays focusable with aria-disabled, at 50% opacity, and can't be changed", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field label="Name of the graph" value="Speed" onChange={onChange} disabled />);
    const input = theField();
    expect(input).toHaveAttribute("aria-disabled", "true");
    expect(input).not.toBeDisabled();
    expect(input).toHaveAttribute("readonly");
    expect(input.className).toContain("aria-disabled:opacity-50");
    await user.click(input);
    expect(input).toHaveFocus();
    await user.keyboard("x");
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("Speed");
  });

  it("can be read-only, with a surface fill", async () => {
    const user = userEvent.setup();
    render(<Field label="Name of the graph" defaultValue="Speed" readOnly />);
    const input = theField();
    expect(input).toHaveAttribute("readonly");
    expect(input).not.toHaveAttribute("aria-disabled");
    expect(input.className).toContain("read-only:bg-surface");
    await user.type(input, "x");
    expect(input).toHaveValue("Speed");
  });

  it("is at least --mc-size-target tall, in --mc-text-base, using tokens, never literal values", () => {
    const { container } = render(<GraphName hint="Up to 20 letters." error="Give the graph a name." />);
    const classes = theField().className;
    expect(classes).toContain("min-h-(--mc-size-target)");
    expect(classes).toContain("text-(length:--mc-text-base)");
    expect(classes).toContain("border-border");
    expect(classes).toContain("rounded-(--mc-radius)");
    expect(classes).toContain("focus-visible:outline-(length:--mc-focus-width)");
    const all = [...container.querySelectorAll("*")].map((el) => el.getAttribute("class") ?? "").join(" ");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|\[\d+px\]/i);
    // Nothing under 14px: the only smaller-than-base text is --mc-text-sm.
    expect(all).not.toMatch(/\btext-(xs|\[)/);
  });

  it("always has a visible label: label is required and aria-label can't replace it", () => {
    // @ts-expect-error A field needs its visible label.
    render(<Field />);
    // @ts-expect-error aria-label would hide the visible label from the name.
    render(<Field label="Name" aria-label="Other name" />);
    // @ts-expect-error The error state comes from `error`, not aria-invalid.
    render(<Field label="Name" aria-invalid />);
    expect(screen.getAllByRole("textbox")).toHaveLength(3);
  });

  it("forwards its ref to the input and passes input props through", async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLInputElement>();
    const onKeyDown = vi.fn();
    render(
      <Field
        ref={ref}
        label="Width"
        inputMode="decimal"
        placeholder="For example 2.5"
        data-kind="x"
        className="w-24"
        containerClassName="mt-2"
        onKeyDown={onKeyDown}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Width" });
    expect(ref.current).toBe(input);
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveAttribute("placeholder", "For example 2.5");
    expect(input).toHaveAttribute("data-kind", "x");
    expect(input.className).toContain("w-24");
    expect(input.parentElement?.className).toContain("mt-2");
    await user.type(input, "2");
    expect(onKeyDown).toHaveBeenCalled();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <>
        <GraphName />
        <Field label="Width" hint="In centimetres." />
        <Field label="Height" error="Type a number, like 3 or 2.5." />
        <Field label="Title" value="Speed" readOnly />
        <Field label="Course" disabled />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
