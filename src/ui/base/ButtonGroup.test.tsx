import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "../../test/axe";
import { Button } from "./Button";
import { ButtonGroup } from "./ButtonGroup";

describe("ButtonGroup", () => {
  it("is a named group that keeps its buttons --mc-size-gap apart", () => {
    render(
      <ButtonGroup label="Answer">
        <Button>Check</Button>
        <Button>Hint</Button>
      </ButtonGroup>,
    );
    const group = screen.getByRole("group", { name: "Answer" });
    expect(group.className).toContain("gap-(--mc-size-gap)");
    expect(group.className).not.toContain("flex-col");
  });

  it("stacks vertically when asked", () => {
    render(<ButtonGroup label="Tools" orientation="vertical" />);
    expect(screen.getByRole("group", { name: "Tools" }).className).toContain("flex-col");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <ButtonGroup label="Answer">
        <Button>Check</Button>
        <Button>Hint</Button>
      </ButtonGroup>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
