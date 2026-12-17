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

describe("Close (owner's item 59)", () => {
  it("is the word Close, not an X", () => {
    render(<CloseButton onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveTextContent("Close");
    expect(button.querySelector("svg")).toBeNull();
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

  it("every dialog, drawer and floating menu in the app closes with CloseButton, never an X icon", () => {
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      // An icon-only button named Close… (aria-label starting "Close", or tooltip "Close") with an X icon.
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
