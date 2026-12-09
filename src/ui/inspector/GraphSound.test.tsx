import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopSound, useGraphSound } from "../../audio/graphSound";
import { createGraph } from "../../doc/factories";
import { axeViolations } from "../../test/axe";
import { GraphSound } from "./GraphSound";

/** Just enough of Web Audio to schedule sounds without making any. */
class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  resume() {
    return Promise.resolve();
  }
  private node() {
    const param = () => ({
      value: 0,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
    });
    return {
      type: "",
      frequency: param(),
      gain: param(),
      pan: param(),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }
  createOscillator() {
    return this.node();
  }
  createGain() {
    return this.node();
  }
  createStereoPanner() {
    return this.node();
  }
}

afterEach(() => {
  stopSound();
  vi.unstubAllGlobals();
});

const graph = createGraph({ id: "g", position: { x: 0, y: 0 }, functions: ["y=x^2", "x^2+y^2=25"] });

describe("listening to a graph", () => {
  it("steps along each function, saying each point, and shows where it is on the graph", async () => {
    const { container } = render(<GraphSound graph={graph} />);
    const explore = screen.getByRole("slider", { name: "Explore function 1" });
    expect(explore).toHaveAttribute("aria-valuetext", "x is 0, y is 0, on the x-axis");

    fireEvent.focus(explore);
    expect(useGraphSound.getState().cursor).toMatchObject({ graphId: "g", at: 0, points: [{ x: 0, y: 0 }] });
    fireEvent.change(explore, { target: { value: "2" } });
    expect(explore).toHaveAttribute("aria-valuetext", "x is 2, y is 4");
    expect(screen.getAllByTestId("graph-explore-point")[0]).toHaveTextContent("x is 2, y is 4");
    expect(useGraphSound.getState().cursor?.points).toEqual([{ x: 2, y: 4 }]);
    fireEvent.blur(explore);
    expect(useGraphSound.getState().cursor).toBeNull();

    const circle = screen.getByRole("slider", { name: "Explore function 2" });
    fireEvent.change(circle, { target: { value: "3" } });
    expect(circle.getAttribute("aria-valuetext")).toMatch(/^x is 3, y is -4 or 4$/);

    expect(await axeViolations(container)).toEqual([]);
  });

  it("says when the browser can't play sounds", () => {
    vi.stubGlobal("AudioContext", undefined);
    render(<GraphSound graph={graph} />);
    expect(screen.getByText("This browser can't play sounds.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play function 1" })).toHaveAttribute("aria-disabled", "true");
  });

  it("plays a function, and the same button stops it", async () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const user = userEvent.setup();
    render(<GraphSound graph={graph} />);
    await user.click(screen.getByRole("button", { name: "Play function 1" }));
    expect(useGraphSound.getState().playing).toBe("g/" + graph.functions[0]!.id);
    const stop = screen.getByRole("button", { name: "Stop function 1" });
    expect(stop).not.toHaveAttribute("aria-pressed");
    await user.click(stop);
    expect(useGraphSound.getState().playing).toBeNull();
    expect(screen.getByRole("button", { name: "Play function 1" })).toBeInTheDocument();
  });

  it("stops the graph's sound when it's no longer shown", () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const { unmount } = render(<GraphSound graph={graph} />);
    act(() => screen.getByRole("button", { name: "Play function 2" }).click());
    expect(useGraphSound.getState().playing).not.toBeNull();
    unmount();
    expect(useGraphSound.getState().playing).toBeNull();
  });
});
