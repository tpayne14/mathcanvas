import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "../../test/axe";
import { Tabs } from "./Tabs";
import { tabId, tabPanelId } from "./tabIds";

function Harness() {
  const [value, setValue] = useState<"list" | "details">("list");
  return (
    <div>
      <Tabs
        label="Board panel"
        idPrefix="bp"
        value={value}
        onValueChange={setValue}
        tabs={[
          { value: "list", label: "List", note: 3 },
          { value: "details", label: "Details" },
        ]}
      />
      <div
        role="tabpanel"
        id={tabPanelId("bp", "list")}
        aria-labelledby={tabId("bp", "list")}
        hidden={value !== "list"}
      >
        The list
      </div>
      <div
        role="tabpanel"
        id={tabPanelId("bp", "details")}
        aria-labelledby={tabId("bp", "details")}
        hidden={value !== "details"}
      >
        The details
      </div>
    </div>
  );
}

describe("Tabs", () => {
  it("is a tablist of tabs, the chosen one selected and the only tab stop, with a count after the words", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Board panel" })).toBeInTheDocument();
    const [list, details] = screen.getAllByRole("tab");
    expect(list).toHaveTextContent("List · 3");
    expect(list).toHaveAttribute("aria-selected", "true");
    expect(list).toHaveAttribute("tabindex", "0");
    expect(details).toHaveAttribute("aria-selected", "false");
    expect(details).toHaveAttribute("tabindex", "-1");
    expect(list).toHaveAttribute("aria-controls", tabPanelId("bp", "list"));
  });

  it("chooses a tab by click, and by the arrow keys, Home and End (wrapping)", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const [list, details] = screen.getAllByRole("tab");
    await user.click(details!);
    expect(details).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("The details");
    await user.keyboard("{ArrowRight}");
    expect(list).toHaveFocus();
    expect(list).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowLeft}");
    expect(details).toHaveFocus();
    expect(details).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(list).toHaveFocus();
    await user.keyboard("{End}");
    expect(details).toHaveFocus();
    expect(details).toHaveAttribute("aria-selected", "true");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
