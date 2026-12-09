import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, useSettings } from "../../settings/settings";
import { axeViolations } from "../../test/axe";
import { ModeDock, type ModeDockItem } from "./ModeDock";
import { ModePanel } from "./ModePanel";
import { ModeTop } from "./ModeTop";

beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));

const icon = <svg aria-hidden="true" />;
const groups: ModeDockItem[][] = [
  [{ id: "select", label: "Select", icon, key: "S", buttonProps: { "data-geometry-tool": "select" } }],
  [
    {
      flyout: "Constructions",
      menuTestId: "construct-menu",
      buttonProps: { "data-testid": "construct-button" },
      members: [
        { id: "midpoint", label: "Midpoint", icon },
        { id: "bisector", label: "Angle bisector", icon },
      ],
    },
  ],
];

function Harness({ onPick = () => {} }: { onPick?(id: string, byKeyboard: boolean): void }) {
  const [active, setActive] = useState("select");
  return (
    <ModeDock
      label="Geometry tools"
      groups={groups}
      active={active}
      onSelect={(id, k) => {
        setActive(id);
        onPick(id, k);
      }}
    />
  );
}

describe("ModeDock", () => {
  it("is a named nav and keeps the tools' data attributes", () => {
    render(<Harness />);
    expect(screen.getByRole("navigation", { name: "Geometry tools" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Select" }).getAttribute("data-geometry-tool")).toBe("select");
    expect(screen.getByRole("button", { name: "Select" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("a flyout names its chosen member, chooses it first, then opens its menu", async () => {
    const user = userEvent.setup();
    const pick = vi.fn();
    render(<Harness onPick={pick} />);
    const button = screen.getByRole("button", { name: "Constructions: midpoint" });
    await user.click(button);
    expect(pick).toHaveBeenCalledWith("midpoint", false);
    await user.click(button);
    const menu = screen.getByRole("menu", { name: "Constructions" });
    expect(menu.getAttribute("data-testid")).toBe("construct-menu");
    await user.click(screen.getByRole("menuitemradio", { name: "Angle bisector" }));
    expect(pick).toHaveBeenLastCalledWith("bisector", false);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Constructions: angle bisector" })).toBeTruthy();
  });

  it("arrow keys move in the menu, Escape closes it and focus returns to the button", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const button = screen.getByRole("button", { name: "Constructions: midpoint" });
    button.focus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitemradio", { name: "Midpoint" })).toBe(document.activeElement);
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: "Angle bisector" })).toBe(document.activeElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("has no accessibility violations, open or closed", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Constructions: midpoint" }));
    await user.click(screen.getByRole("button", { name: "Constructions: midpoint" }));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("ModeTop and ModePanel", () => {
  it("shows Done and the name, keeps the screen-reader heading and the done hook", async () => {
    const user = userEvent.setup();
    const done = vi.fn();
    render(
      <ModeTop
        titleId="t"
        heading="Geometry: Triangle ABC"
        name="triangle ABC"
        onDone={done}
        doneProps={{ "data-geometry-done": "" }}
        hint={<p>hint</p>}
      />,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Geometry: Triangle ABC");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(done).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Done" }).hasAttribute("data-geometry-done")).toBe(true);
  });

  it("Escape closes a panel and returns focus to its button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const ref = { current: null as HTMLButtonElement | null };
    render(
      <>
        <button ref={ref}>Open</button>
        <ModePanel title="Snap" onClose={onClose} returnFocus={ref}>
          <input aria-label="x" />
        </ModePanel>
      </>,
    );
    await user.click(screen.getByLabelText("x"));
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
    expect(document.activeElement).toBe(ref.current);
  });
});
