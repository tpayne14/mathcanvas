import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe";
import { AddObjectDialog } from "./AddObjectDialog";

// MathLive needs a real browser: the e2e specs cover the math field.
vi.mock("./math/MathField", () => ({
  MathField: ({ label }: { label: string }) => (
    <label>
      {label}
      <input />
    </label>
  ),
}));

const open = (onAdd = vi.fn()) => {
  render(<AddObjectDialog open onClose={() => {}} onAdd={onAdd} defaultPosition={{ x: 10, y: 20 }} />);
  return onAdd;
};

describe("AddObjectDialog", () => {
  it("shows the kinds as radio tiles, and the button names what it adds", async () => {
    open();
    // Note, a sticky note (P9); Glossary card (P14); and one System of equations, where there were a System and a Function system (P12).
    expect(screen.getAllByRole("radio")).toHaveLength(19);
    expect(screen.queryByRole("radio", { name: "Function system" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add the text" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Number line" }));
    expect(screen.getByRole("button", { name: "Add the number line" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Note" }));
    expect(screen.getByRole("button", { name: "Add the sticky note" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "System of equations" }));
    expect(screen.getByRole("button", { name: "Add the system of equations" })).toBeInTheDocument();
  });

  it("adds a system of equations, with or without its equations typed", async () => {
    const onAdd = open();
    await userEvent.click(screen.getByRole("radio", { name: "System of equations" }));
    expect(screen.getByText("First equation")).toBeInTheDocument();
    expect(screen.getByText("Second equation")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add the system of equations" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ kind: "system", latex: "", latex2: "" }));
  });

  it("arrow keys move between the tiles and choose", async () => {
    open();
    screen.getByRole("radio", { name: "Text" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Note" })).toHaveAttribute("aria-checked", "true");
    // The focus follows on the next frame.
    await waitFor(() => expect(screen.getByRole("radio", { name: "Note" })).toHaveFocus());
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Formula" })).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("radio", { name: "Rectangle" })).toHaveAttribute("aria-checked", "true");
  });

  it("lets Tab reach every kind, not only the chosen one", () => {
    open();
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toHaveAttribute("tabindex", "-1");
  });

  it("shows the picture choice as a button with the chosen file's name, and a cancelled picker leaves it open", async () => {
    const onClose = vi.fn();
    render(<AddObjectDialog open onClose={onClose} onAdd={() => {}} defaultPosition={{ x: 0, y: 0 }} />);
    await userEvent.click(screen.getByRole("radio", { name: "Picture" }));
    expect(screen.getByText("No file chosen")).toBeInTheDocument();
    // The system picker's Cancel: a `cancel` event from the file input, which bubbles to the dialog.
    screen.getByLabelText("Choose a picture file").dispatchEvent(new Event("cancel", { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Add object" })).toBeInTheDocument();
  });

  it("asks for End X and End Y for a line, and Width and Height for a frame", async () => {
    open();
    await userEvent.click(screen.getByRole("radio", { name: "Line" }));
    expect(screen.getByRole("spinbutton", { name: "End X" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Frame" }));
    expect(screen.getByRole("spinbutton", { name: "Width" })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "End X" })).toBeNull();
  });

  it("adds a block of grid math where it was asked, asking only for a position", async () => {
    const onAdd = open();
    await userEvent.click(screen.getByRole("radio", { name: "Grid math" }));
    expect(screen.getByRole("group", { name: "Position" })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "Width" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add the grid math" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ kind: "gridMath", position: { x: 10, y: 20 } }));
  });

  it("adds a set of algebra tiles where it was asked, asking only for a position", async () => {
    const onAdd = open();
    await userEvent.click(screen.getByRole("radio", { name: "Algebra tiles" }));
    expect(screen.getByRole("group", { name: "Position" })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "Width" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add the algebra tiles" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ kind: "tiles", position: { x: 10, y: 20 } }));
  });

  it("adds a named frame where it was asked", async () => {
    const onAdd = open();
    await userEvent.click(screen.getByRole("radio", { name: "Frame" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name (optional)" }), "Step 1");
    await userEvent.click(screen.getByRole("button", { name: "Add the frame" }));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "frame", text: "Step 1", position: { x: 10, y: 20 } }),
    );
  });

  it("explains a mistake", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: "Add the text" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Type the text you want to add.");
  });

  it("has no accessibility violations", async () => {
    open();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
