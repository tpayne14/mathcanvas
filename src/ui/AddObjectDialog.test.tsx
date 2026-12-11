import { render, screen } from "@testing-library/react";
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
    expect(screen.getAllByRole("radio")).toHaveLength(15);
    expect(screen.getByRole("button", { name: "Add the text" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Number line" }));
    expect(screen.getByRole("button", { name: "Add the number line" })).toBeInTheDocument();
  });

  it("arrow keys move between the tiles and choose", async () => {
    open();
    screen.getByRole("radio", { name: "Text" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Formula" })).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("radio", { name: "Rectangle" })).toHaveAttribute("aria-checked", "true");
  });

  it("asks for End X and End Y for a line, and Width and Height for a frame", async () => {
    open();
    await userEvent.click(screen.getByRole("radio", { name: "Line" }));
    expect(screen.getByRole("spinbutton", { name: "End X" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Frame" }));
    expect(screen.getByRole("spinbutton", { name: "Width" })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "End X" })).toBeNull();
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
