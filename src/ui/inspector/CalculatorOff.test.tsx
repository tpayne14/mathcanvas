import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceActions } from "../../doc/actions";
import { createCalculator } from "../../doc/factories";
import { useSettings } from "../../settings/settings";
import { ClassRulesProvider } from "../classRules";
import { CalculatorDetails } from "./CalculatorDetails";

const show = (calculator: boolean, update = vi.fn()) => {
  render(
    <ClassRulesProvider value={{ hints: true, calculator }}>
      <CalculatorDetails
        calc={createCalculator({ position: { x: 0, y: 0 } })}
        actions={{ update } as unknown as WorkspaceActions}
        registerFirstField={() => {}}
      />
    </ClassRulesProvider>,
  );
  return update;
};

describe("a calculator the teacher turned off", () => {
  it("says so in words, and its field and keys do nothing", () => {
    useSettings.getState().update({ dwell: true });
    const update = show(false);
    expect(screen.getByText("Your teacher has turned the calculator off.")).toBeVisible();
    const field = screen.getByRole("textbox", { name: "Sum to work out" });
    expect(field).toHaveAttribute("readonly");
    const keys = screen.getAllByTestId(/^calc-key-/);
    for (const key of keys) expect(key).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByTestId("calc-key-7"));
    fireEvent.keyDown(field, { key: "Enter" });
    expect(update).not.toHaveBeenCalled();
  });

  it("works when it is on", () => {
    useSettings.getState().update({ dwell: true });
    const update = show(true);
    expect(screen.queryByText("Your teacher has turned the calculator off.")).toBeNull();
    fireEvent.click(screen.getByTestId("calc-key-7"));
    expect(update).toHaveBeenCalled();
  });
});
