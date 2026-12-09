import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axeViolations } from "../test/axe";
import { describe, expect, it } from "vitest";
import { EDITOR_HINTS, EDITORS } from "./hints";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { TOOL_INFO, TOOLS } from "./tools";

const open = (view: "keys" | "voice" = "keys") => render(<ShortcutsDialog open view={view} onClose={() => {}} />);

describe("ShortcutsDialog", () => {
  it("lists every tool's key", () => {
    open();
    const list = screen.getByTestId("key-list");
    for (const t of TOOLS) {
      expect(within(list).getByText(TOOL_INFO[t].label)).toBeInTheDocument();
      expect(within(list).getAllByText(TOOL_INFO[t].key).length).toBeGreaterThan(0);
    }
  });

  it("lists every editor's keys from the key hints", () => {
    open();
    const list = screen.getByTestId("key-list");
    for (const e of EDITORS) {
      for (const part of EDITOR_HINTS[e]) {
        if (!part.key) continue;
        for (const k of part.key.split("+")) expect(within(list).getAllByText(k).length).toBeGreaterThan(0);
      }
    }
  });

  it("finds a shortcut, and says when none matches", async () => {
    open();
    await userEvent.type(screen.getByRole("textbox", { name: "Find a shortcut" }), "duplicate");
    expect(screen.getByText("Duplicate")).toBeInTheDocument();
    expect(screen.queryByText("Undo")).toBeNull();
    await userEvent.clear(screen.getByRole("textbox", { name: "Find a shortcut" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Find a shortcut" }), "zzzz");
    expect(screen.getByText(/No shortcut matches/)).toBeInTheDocument();
  });

  it("switches to the voice commands", async () => {
    open();
    await userEvent.click(screen.getByRole("radio", { name: "Voice commands" }));
    expect(screen.getByTestId("voice-commands")).toHaveTextContent("plot y equals x squared");
  });

  it("opens on the voice commands when asked", () => {
    open("voice");
    expect(screen.getByTestId("voice-commands")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    open();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
