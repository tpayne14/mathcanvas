import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CloseButton } from "./CloseButton";
import { Dialog } from "./Dialog";
import { Drawer } from "./Drawer";

const SOURCES = import.meta.glob<string>(["/src/**/*.tsx", "!/src/**/*.test.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("Close (owner's item 59, changed back to the X by T23)", () => {
  it("is an X icon button named Close, with no words on it", () => {
    render(<CloseButton onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button.textContent).toBe("");
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button).toHaveAttribute("data-close-button");
  });

  it("keeps a longer name for a menu with more than one close", () => {
    render(<CloseButton aria-label="Close settings" onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Close settings" })).toBeInTheDocument();
  });

  it("is in the top right corner of a dialog: its row is the title's, above the header's other rows (T23)", () => {
    render(
      <Dialog open onClose={() => {}} title="Glossary" headerExtras={<input aria-label="Find" />}>
        text
      </Dialog>,
    );
    const header = screen.getByTestId("dialog-header");
    const close = screen.getByRole("button", { name: "Close" });
    const row = close.parentElement!;
    // The first row of the header holds the title and the X; the search field is a later row.
    expect(header.firstElementChild).toBe(row);
    expect(row.contains(screen.getByRole("heading", { name: "Glossary" }))).toBe(true);
    expect(row.contains(screen.getByRole("textbox", { name: "Find" }))).toBe(false);
    expect(row.lastElementChild).toBe(close);
  });

  it("is the last control of a dialog's header and of a drawer's header (the top right)", () => {
    const { unmount } = render(
      <Dialog open onClose={() => {}} title="Glossary" headerExtras={<input aria-label="Find" />}>
        text
      </Dialog>,
    );
    const dialogHeader = screen.getByRole("heading", { name: "Glossary" }).closest("div")!.parentElement!;
    expect(dialogHeader.lastElementChild).toBe(screen.getByRole("button", { name: "Close" }));
    unmount();
    render(
      <Drawer open onClose={() => {}} title="Details" side="end">
        text
      </Drawer>,
    );
    const drawerHeader = screen.getByRole("heading", { name: "Details" }).parentElement!;
    expect(drawerHeader.lastElementChild).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("every dialog, drawer and floating menu in the app closes with CloseButton, not a hand-made X or a Close word button", () => {
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      if (file.endsWith("/CloseButton.tsx")) continue;
      // A hand-made icon-only button named Close… (aria-label starting "Close", or tooltip "Close") with an X icon.
      for (const m of text.matchAll(/<Button[^>]*?>/gs)) {
        const tag = m[0];
        if (/icon=\{<X\b/.test(tag) && /(aria-label|tooltip)=["{`]Close/.test(tag)) offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
    // Every file that has a Dialog with its own header (`bare`) must bring the shared button.
    for (const [file, text] of Object.entries(SOURCES)) {
      if (/<Dialog\b[^>]*\bbare\b/s.test(text)) expect(text, file).toContain("CloseButton");
    }
  });
});
