import { render, screen, within } from "@testing-library/react";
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
