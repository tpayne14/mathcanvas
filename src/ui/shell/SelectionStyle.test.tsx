import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SelectionStyle } from "./SelectionStyle";

const value = { stroke: "#1e1e1e", fill: null, strokeWidth: 1.5 };
const textStyle = { bold: false, italic: true, underline: null };

describe("the selection's style group (T3)", () => {
  it("keeps every toggle (fill, line width, bold, italic, underline) in one group, apart from the color swatches", () => {
    render(
      <SelectionStyle
        label="Style of Rectangle 1"
        parts={{ stroke: true, fill: true, width: true }}
        value={value}
        dark={false}
        onChange={vi.fn()}
        textStyle={textStyle}
        onTextStyle={vi.fn()}
      />,
    );
    const toggles = within(screen.getByTestId("style-toggles"));
    // The toggle group itself is one non-wrapping line, so it wraps whole, never one toggle away from the rest.
    expect(screen.getByTestId("style-toggles").className).toContain("flex-nowrap");
    for (const name of ["Fill", "Thin", "Medium", "Thick", "Bold", "Italic", "Underline"]) {
      expect(toggles.getByRole("button", { name })).toBeInTheDocument();
    }
    // The swatches are not in it.
    expect(toggles.queryByRole("group", { name: "Color" })).toBeNull();
    expect(screen.getByRole("group", { name: "Color" })).toBeInTheDocument();
  });

  it("has no toggle group when there is nothing to toggle", () => {
    render(
      <SelectionStyle
        label="Style of Text 1"
        parts={{ stroke: true, fill: false, width: false }}
        value={value}
        dark={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("style-toggles")).toBeNull();
  });
});

describe("the color button and its flyout (T42, T36, T37)", () => {
  const renderBar = (props: Partial<React.ComponentProps<typeof SelectionStyle>> = {}) => {
    const onChange = vi.fn();
    render(
      <SelectionStyle
        label="Style of Rectangle 1"
        parts={{ stroke: true, fill: true, width: true }}
        value={{ ...value, stroke: "#1971c2" }}
        dark={false}
        onChange={onChange}
        colorButton
        {...props}
      />,
    );
    return onChange;
  };

  it("shows one button named for the current color, and no swatches until it is opened", async () => {
    renderBar();
    const button = screen.getByRole("button", { name: "Color: blue" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "Color" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Red" })).toBeNull();
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByTestId("color-flyout")).getByRole("button", { name: "Red" })).toBeInTheDocument();
  });

  it("closes on choosing, and the focus goes back to the button", async () => {
    const onChange = renderBar();
    const button = screen.getByRole("button", { name: "Color: blue" });
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("button", { name: "Red" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ stroke: "#e03131" }));
    expect(screen.queryByTestId("color-flyout")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("closes on Escape and on a press outside", async () => {
    renderBar();
    const button = screen.getByRole("button", { name: "Color: blue" });
    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("color-flyout")).toBeNull();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(document.body);
    expect(screen.queryByTestId("color-flyout")).toBeNull();
  });

  it("opens the slot editor on the chosen color and closes it on the third press", async () => {
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "Color: blue" }));
    const chosen = screen.getByRole("button", { name: "Blue, chosen" });
    await userEvent.click(chosen);
    expect(screen.getByTestId("palette-heading")).toHaveTextContent("Change blue");
    await userEvent.click(screen.getByRole("button", { name: "Blue, chosen" }));
    expect(screen.queryByTestId("palette-heading")).toBeNull();
    // The flyout itself stays open for another choice.
    expect(screen.getByTestId("color-flyout")).toBeInTheDocument();
  });

  it("gives a note's writing a Text color button in the text options, with its own icon", () => {
    renderBar({ parts: { stroke: true, fill: false, width: false }, strokeKind: "text" });
    const text = within(screen.getByRole("group", { name: "Text" })).getByRole("button", {
      name: "Text color: blue",
    });
    expect(text).toHaveAttribute("data-color-button", "text");
    expect(screen.queryByRole("button", { name: /^Color:/ })).toBeNull();
  });
});
