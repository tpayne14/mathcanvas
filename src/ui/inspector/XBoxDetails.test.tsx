import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceActions } from "../../doc/actions";
import { createXBox } from "../../doc/factories";
import { axeViolations } from "../../test/axe";
import { XBoxDetails } from "./XBoxDetails";

const setup = (entries = {}) => {
  const update = vi.fn();
  const box = createXBox({ position: { x: 0, y: 0 }, a: 1, b: 5, c: 6, entries });
  const view = render(
    <XBoxDetails box={box} actions={{ update } as unknown as WorkspaceActions} registerFirstField={() => {}} />,
  );
  return { update, box, view };
};

describe("the X-box's details: boxes by buttons, for a switch or dwell user who can't type a number", () => {
  it("has a +1 and a −1 button for each box, named for the box", () => {
    setup();
    for (const name of ["top", "bottom", "left", "right"]) {
      expect(screen.getByRole("button", { name: `+1 to the ${name} box` })).toBeVisible();
      expect(screen.getByRole("button", { name: `−1 from the ${name} box` })).toBeVisible();
    }
  });

  it("adds and takes one from a box, starting from empty, as one change each", async () => {
    const { update, box } = setup({ top: 6 });
    await userEvent.click(screen.getByRole("button", { name: "+1 to the top box" }));
    expect(update).toHaveBeenLastCalledWith(box.id, { entries: { top: 7 } }, expect.any(String));
    await userEvent.click(screen.getByRole("button", { name: "−1 from the left box" }));
    expect(update).toHaveBeenLastCalledWith(box.id, { entries: { top: 6, left: -1 } }, expect.any(String));
  });

  it("has no accessibility violations", async () => {
    const { view } = setup({ top: 6 });
    expect(await axeViolations(view.container)).toEqual([]);
  });
});
