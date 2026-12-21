import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Section } from "./Section";

function Demo({ start }: { start: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <Section title="Position" open={open} onOpenChange={setOpen}>
      <input aria-label="X" />
    </Section>
  );
}

describe("Section", () => {
  it("is a button with aria-expanded, and its content is on the page only while open", async () => {
    render(<Demo start={false} />);
    const header = screen.getByRole("button", { name: "Position" });
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("X")).toBeNull();
    await userEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("X")).toBeInTheDocument();
    expect(header).toHaveAttribute("aria-controls", screen.getByLabelText("X").parentElement!.id);
  });
  it("opens and closes from the keyboard", async () => {
    render(<Demo start />);
    const header = screen.getByRole("button", { name: "Position" });
    header.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByLabelText("X")).toBeNull();
    await userEvent.keyboard(" ");
    expect(screen.getByLabelText("X")).toBeInTheDocument();
  });
});
