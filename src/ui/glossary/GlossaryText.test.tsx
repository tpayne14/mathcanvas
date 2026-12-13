import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { GlossaryText } from "./GlossaryText";
import { useGlossary } from "./glossaryState";

describe("GlossaryText", () => {
  beforeEach(() => useGlossary.setState({ open: false, word: "", asked: 0 }));

  it("makes each glossary word a button that opens its entry, and leaves the rest as text", () => {
    render(
      <p>
        <GlossaryText text="Combine like terms on the left side." />
      </p>,
    );
    const button = screen.getByRole("button", { name: "like terms: what does it mean?" });
    expect(button).toHaveAttribute("data-glossary-word", "like terms");
    expect(button).toHaveTextContent("like terms");
    fireEvent.click(button);
    expect(useGlossary.getState()).toMatchObject({ open: true, word: "like terms", asked: 1 });
  });

  it("asking again for the same word is a new ask", () => {
    useGlossary.getState().openGlossary("slope");
    useGlossary.getState().closeGlossary();
    useGlossary.getState().openGlossary("slope");
    expect(useGlossary.getState().asked).toBe(2);
  });

  it("has no buttons in a sentence with no glossary word", () => {
    render(<GlossaryText text="Subtract 3 from both sides." />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
