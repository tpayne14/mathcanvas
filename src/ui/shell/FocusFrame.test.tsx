import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CanvasController } from "../../canvas";
import { FocusFrame } from "./FocusFrame";

const canvas = () => {
  const ref: { current: CanvasController | null } = { current: null };
  ref.current = {
    screenBounds: () => ({ left: 100, top: 100, width: 200, height: 100 }),
  } as unknown as CanvasController;
  return ref;
};

describe("FocusFrame", () => {
  it("has a Done button and a hint naming what's edited", () => {
    render(<FocusFrame id="g" name="Quadrilateral ABCD" canvas={canvas()} onDone={() => {}} compact={false} />);
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
    expect(document.querySelector(".mc-key-hint")?.textContent).toBe(
      "Editing the Quadrilateral ABCD · Esc also goes back",
    );
  });

  it("leaves the hint out when compact", () => {
    render(<FocusFrame id="g" name="Shape" canvas={canvas()} onDone={() => {}} compact />);
    expect(document.querySelector(".mc-key-hint")).toBeNull();
  });

  it("Done and a press on the dimmed board both finish", () => {
    const done = vi.fn();
    render(<FocusFrame id="g" name="Shape" canvas={canvas()} onDone={done} compact={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(done).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(screen.getAllByTestId("focus-dim")[0]!);
    expect(done).toHaveBeenCalledTimes(2);
  });
});
