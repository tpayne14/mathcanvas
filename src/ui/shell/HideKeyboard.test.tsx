import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HideKeyboard } from "./HideKeyboard";

function fakeKeyboard(visible: boolean) {
  const target = new EventTarget();
  const hide = vi.fn();
  const keyboard = Object.assign(target, { visible, hide });
  (window as unknown as { mathVirtualKeyboard: unknown }).mathVirtualKeyboard = keyboard;
  return keyboard;
}

describe("HideKeyboard", () => {
  afterEach(() => {
    delete (window as unknown as { mathVirtualKeyboard?: unknown }).mathVirtualKeyboard;
  });

  it("shows only while the math keyboard is showing, and hides it", async () => {
    const keyboard = fakeKeyboard(false);
    render(<HideKeyboard />);
    expect(screen.queryByRole("button", { name: "Hide keyboard" })).toBeNull();
    act(() => {
      keyboard.visible = true;
      keyboard.dispatchEvent(new Event("virtual-keyboard-toggle"));
    });
    await userEvent.click(screen.getByRole("button", { name: "Hide keyboard" }));
    expect(keyboard.hide).toHaveBeenCalledTimes(1);
    act(() => {
      keyboard.visible = false;
      keyboard.dispatchEvent(new Event("virtual-keyboard-toggle"));
    });
    expect(screen.queryByRole("button", { name: "Hide keyboard" })).toBeNull();
  });
});
