import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { SearchMenu, type SearchMenuGroup, type SearchMenuOption } from "./SearchMenu";

const groups: SearchMenuGroup[] = [
  {
    label: "Math",
    options: [
      { id: "eq", label: "Equation" },
      { id: "graph", label: "Graph" },
    ],
  },
  { label: "Writing", options: [{ id: "text", label: "Text" }] },
];
const all = groups.flatMap((g) => g.options);
const search = (q: string) => all.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));

function Harness({ onChoose = () => {} }: { onChoose?(o: SearchMenuOption): void }) {
  const anchor = createRef<HTMLButtonElement>();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)}>
        Add
      </button>
      <SearchMenu
        open={open}
        anchor={anchor}
        id="menu"
        label="Add"
        placeholder="Search"
        groups={groups}
        search={search}
        onChoose={onChoose}
        onClose={(back) => {
          setOpen(false);
          if (back) anchor.current?.focus();
        }}
      />
    </>
  );
}

describe("SearchMenu", () => {
  it("opens with the search box focused, and the options in labeled groups", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("combobox", { name: "Search" })).toHaveFocus();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Equation", "Graph", "Text"]);
    expect(screen.getByRole("group", { name: "Math" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Writing" })).toBeInTheDocument();
  });

  it("narrows as you type, and Enter chooses the first match", async () => {
    const onChoose = vi.fn();
    render(<Harness onChoose={onChoose} />);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.keyboard("gra{Enter}");
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "graph" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Add" })).toHaveFocus();
  });

  it("moves the highlighted row with the arrow keys, keeping focus in the search box", async () => {
    const onChoose = vi.fn();
    render(<Harness onChoose={onChoose} />);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    const box = screen.getByRole("combobox");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(box).toHaveFocus();
    expect(screen.getByRole("option", { name: "Text" })).toHaveAttribute("aria-selected", "true");
    expect(box).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Text" }).id);
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: "Equation" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "eq" }));
  });

  it("closes with Escape and gives focus back, and says when nothing fits", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.keyboard("zzz");
    expect(screen.getByText("Nothing fits that.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Add" })).toHaveFocus();
  });

  it("closes on a press outside, and a press on a row chooses it", async () => {
    const onChoose = vi.fn();
    render(
      <>
        <Harness onChoose={onChoose} />
        <button type="button">Outside</button>
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.click(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.click(screen.getByRole("option", { name: "Text" }));
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "text" }));
  });

  it("passes axe", async () => {
    const { container } = render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await axeViolations(container)).toEqual([]);
  });
});
