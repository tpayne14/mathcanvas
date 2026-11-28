import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { ContextMenu } from "./ContextMenu";

/** The board's right-click menu: copy as PNG, copy as SVG, and one that can't be chosen now. */
function open() {
  const png = vi.fn();
  const svg = vi.fn();
  const onClose = vi.fn();
  const region = document.createElement("main");
  document.body.append(region);
  const { unmount } = render(
    <>
      <button type="button">Outside</button>
      <ContextMenu
        container={region}
        at={{ x: 40, y: 60 }}
        label="Board"
        items={[
          { label: "Copy to clipboard as PNG", onSelect: png },
          { label: "Wrap selection in frame", onSelect: vi.fn(), disabled: true },
          { label: "Copy to clipboard as SVG", onSelect: svg },
        ]}
        onClose={onClose}
      />
    </>,
  );
  return {
    png,
    svg,
    onClose,
    unmount: () => {
      unmount();
      region.remove();
    },
  };
}

describe("ContextMenu", () => {
  it("opens on its first item, named, where it was asked, and passes its checks", async () => {
    open();
    const menu = screen.getByRole("menu", { name: "Board" });
    expect(menu).toHaveStyle({ left: "40px", top: "60px" });
    expect(screen.getByRole("menuitem", { name: "Copy to clipboard as PNG" })).toHaveFocus();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("moves with the arrow keys past what can't be chosen, and chooses with Enter", async () => {
    const user = userEvent.setup();
    const { svg, onClose } = open();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Copy to clipboard as SVG" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Copy to clipboard as PNG" })).toHaveFocus();
    await user.keyboard("{End}{Enter}");
    expect(svg).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it("Escape closes it and asks for the focus back; a press outside closes it without", async () => {
    const user = userEvent.setup();
    const first = open();
    await user.keyboard("{Escape}");
    expect(first.onClose).toHaveBeenCalledWith(true);
    expect(first.png).not.toHaveBeenCalled();
    first.unmount();
    const second = open();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(second.onClose).toHaveBeenCalledWith(false);
    expect(second.onClose).toHaveBeenCalledOnce();
  });

  it("a click on an item chooses it; one that can't be chosen does nothing", async () => {
    const user = userEvent.setup();
    const { png, onClose } = open();
    await user.click(screen.getByRole("menuitem", { name: "Wrap selection in frame" }));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("menuitem", { name: "Copy to clipboard as PNG" }));
    expect(png).toHaveBeenCalledOnce();
  });
});
