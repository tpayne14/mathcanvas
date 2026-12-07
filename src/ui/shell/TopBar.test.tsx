import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, useSettings } from "../../settings/settings";
import { axeViolations } from "../../test/axe";
import { TopBar, type TopBarProps } from "./TopBar";

vi.mock("../math/EquationView", () => ({ EquationView: () => null }));

function bar(props: Partial<TopBarProps> = {}) {
  const all: TopBarProps = {
    menuItems: [{ label: "New board", icon: null, onSelect: () => {} }],
    menuFooter: <p>Saved</p>,
    onCommand: () => {},
    onClass: () => {},
    readLabel: "Read board",
    speechSupported: true,
    onRead: () => {},
    listOpen: false,
    detailsOpen: false,
    onToggleDetails: () => {},
    compact: false,
    onToggleList: () => {},
    ...props,
  };
  return render(<TopBar {...all} />);
}

describe("TopBar", () => {
  beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));

  it("is the top bar's header, with the menu first and the controls named", () => {
    bar();
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-canvas-bar", "top");
    const buttons = Array.from(header.querySelectorAll("button"));
    expect(buttons[0]).toHaveAccessibleName("Menu");
    for (const name of ["What do you want to do?", "Read board", "List", "Aa"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    expect(screen.getByTestId("mic")).toBeInTheDocument();
  });

  it("opens the command box and the list, and reads aloud", async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn();
    const onToggleList = vi.fn();
    const onRead = vi.fn();
    bar({ onCommand, onToggleList, onRead });
    await user.click(screen.getByRole("button", { name: /What do you want to do/ }));
    await user.click(screen.getByRole("button", { name: "List" }));
    await user.click(screen.getByRole("button", { name: "Read board" }));
    expect([onCommand, onToggleList, onRead].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("starts as Student with no Class button; Teacher mode sets the Advanced view and adds Class", async () => {
    const user = userEvent.setup();
    const onClass = vi.fn();
    useSettings.setState({ view: "advanced" });
    bar({ onClass });
    await user.click(screen.getByRole("button", { name: /^Aa/ }));
    expect(screen.getByRole("radio", { name: "Student" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Class" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Teacher" }));
    expect(useSettings.getState()).toMatchObject({ mode: "teacher", view: "advanced" });
    await user.click(screen.getByRole("radio", { name: "Student" }));
    expect(useSettings.getState()).toMatchObject({ mode: "student", view: "simple" });
    await user.click(screen.getByRole("radio", { name: "Teacher" }));
    await user.click(screen.getByRole("button", { name: "Class" }));
    expect(onClass).toHaveBeenCalledTimes(1);
  });

  it("has no Stop button: the reading strip has its own", () => {
    bar();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("Aa steps the text size, sets the button size and turns high contrast on and off", async () => {
    const user = userEvent.setup();
    bar();
    await user.click(screen.getByRole("button", { name: "Aa" }));
    await user.click(screen.getByRole("button", { name: "Bigger text" }));
    expect(useSettings.getState().textScale).toBe(1.25);
    await user.click(screen.getByRole("button", { name: "Smaller text" }));
    expect(useSettings.getState().textScale).toBe(1);
    expect(screen.queryByRole("radio", { name: "Compact" })).toBeNull();
    await user.click(screen.getByRole("switch", { name: "Accessible sizes" }));
    expect(useSettings.getState().buttonSize).toBe("accessible");
    await user.click(screen.getByRole("checkbox", { name: "Largest (64 px)" }));
    expect(useSettings.getState().buttonSize).toBe("largest");
    await user.click(screen.getByRole("checkbox", { name: "Largest (64 px)" }));
    await user.click(screen.getByRole("switch", { name: "Accessible sizes" }));
    expect(useSettings.getState().buttonSize).toBe("compact");
    await user.click(screen.getByRole("switch", { name: "High contrast" }));
    expect(useSettings.getState().theme).toBe("high-contrast");
    await user.click(screen.getByRole("switch", { name: "High contrast" }));
    expect(useSettings.getState().theme).toBe("system");
  });

  it("Escape closes Aa and gives the focus back to it", async () => {
    const user = userEvent.setup();
    bar();
    const aa = screen.getByRole("button", { name: "Aa" });
    await user.click(aa);
    expect(aa).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(aa).toHaveAttribute("aria-expanded", "false");
    expect(aa).toHaveFocus();
  });

  it("passes axe, closed and with Aa open", async () => {
    const user = userEvent.setup();
    const { container } = bar();
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Aa" }));
    expect(await axeViolations(container)).toEqual([]);
  });
});
