import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, useSettings } from "../../settings/settings";
import { axeViolations } from "../../test/axe";
import tokens from "../../design/tokens.css?raw";
import { KeyHint, ShellKeyHint } from "./KeyHint";

beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));

describe("KeyHint", () => {
  it("shows keys in key caps, parts joined by dots, and is hidden from screen readers", async () => {
    const { container } = render(
      <KeyHint
        hint={[
          { key: "Tab", text: "next cell" },
          { key: "Esc", text: "done" },
        ]}
        testId="h"
      />,
    );
    const hint = screen.getByTestId("h");
    expect(hint).toHaveAttribute("aria-hidden", "true");
    expect(hint.textContent).toBe("Tab next cell · Esc done");
    expect(hint.querySelectorAll("kbd")).toHaveLength(2);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("can show just the first parts", () => {
    render(<KeyHint hint={[{ text: "a" }, { text: "b" }, { text: "c" }]} max={2} testId="h" />);
    expect(screen.getByTestId("h").textContent).toBe("a · b");
  });
});

describe("ShellKeyHint", () => {
  it("says what the tool in hand does, and goes with the Key hints setting", async () => {
    const { container } = render(<ShellKeyHint context={{ kind: "tool", tool: "freehand" }} />);
    expect(screen.getByTestId("key-hint").textContent).toContain("Drag to draw");
    expect(await axeViolations(container)).toEqual([]);
    act(() => useSettings.setState({ keyHints: false }));
    expect(screen.queryByTestId("key-hint")).toBeNull();
  });

  it("says to rest on a button to press it while dwell is on, then the hint for what is in hand", () => {
    render(<ShellKeyHint context={{ kind: "tool", tool: "freehand" }} />);
    expect(screen.getByTestId("key-hint").textContent).not.toContain("Rest on a button");
    act(() => useSettings.setState({ dwell: true }));
    expect(screen.getByTestId("key-hint").textContent).toMatch(/^Rest on a button to press it · Drag to draw/);
  });

  it("says that much with dwell on even where there is no hint for the context", () => {
    useSettings.setState({ dwell: true });
    render(<ShellKeyHint context={null} />);
    expect(screen.getByTestId("key-hint").textContent).toBe("Rest on a button to press it");
  });

  it("says what the switches do while scanning is on, from the keys it really reads", () => {
    useSettings.setState({ scanning: "two" });
    render(<ShellKeyHint context={{ kind: "tool", tool: "freehand" }} />);
    expect(screen.getByTestId("key-hint").textContent).toMatch(
      /^Switch scanning · Space to move · Enter to choose · Drag/,
    );
    act(() => useSettings.setState({ scanning: "one", scanKeySelect: "x" }));
    expect(screen.getByTestId("key-hint").textContent).toMatch(/^Switch scanning · X to choose · Drag/);
    act(() => useSettings.setState({ scanning: "two", scanKeyNext: "ArrowRight", scanKeySelect: "Enter" }));
    expect(screen.getByTestId("key-hint").textContent).toContain("Arrow Right to move");
  });

  it("says nothing without a context", () => {
    render(<ShellKeyHint context={null} />);
    expect(screen.queryByTestId("key-hint")).toBeNull();
  });
});

describe("the key hint's layer (T1)", () => {
  const z = (name: string) => Number(new RegExp(`--mc-z-${name}:\\s*(\\d+)`).exec(tokens)![1]);

  it("is under the dock, the context bar, the top bar, the drawers and the dialogs", () => {
    for (const above of ["dock", "bar", "top", "drawer", "dialog", "toast"]) expect(z("hint")).toBeLessThan(z(above));
  });

  it("is drawn on that layer, and never takes the pointer", () => {
    useSettings.setState({ keyHints: true });
    render(<ShellKeyHint context={{ kind: "tool", tool: "freehand" }} />);
    const hint = screen.getByTestId("key-hint");
    expect(hint.className).toContain("z-(--mc-z-hint)");
    expect(hint.className).toContain("pointer-events-none");
  });
});
