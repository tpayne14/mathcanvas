import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestJump, stopSound, useGraphSound } from "../../audio/graphSound";
import { createGraph } from "../../doc/factories";
import { axeViolations } from "../../test/axe";
import { GraphSound, NumberLineSound } from "./GraphSound";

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

  it("jumps to the next and previous special point, naming each, and tells when there is none further", () => {
    const parabola = createGraph({ id: "p", position: { x: 0, y: 0 }, functions: ["y=x^2-4x+3"] });
    render(<GraphSound graph={parabola} />);
    const explore = screen.getByRole("slider", { name: "Explore function 1" });
    fireEvent.keyDown(explore, { key: "]" });
    expect(explore).toHaveAttribute("aria-valuetext", "y-intercept at (0, 3)");
    fireEvent.keyDown(explore, { key: "]" });
    fireEvent.keyDown(explore, { key: "]" });
    expect(explore).toHaveAttribute("aria-valuetext", "minimum at (2, -1)");
    // An arrow goes on from there, by a step of the slider.
    fireEvent.keyDown(explore, { key: "ArrowRight" });
    expect(explore).toHaveAttribute("aria-valuetext", "x is 3, y is 0, on the x-axis");
    fireEvent.keyDown(explore, { key: "[" });
    expect(explore).toHaveAttribute("aria-valuetext", "minimum at (2, -1)");
    fireEvent.click(screen.getByRole("button", { name: "Previous special point" }));
    expect(explore).toHaveAttribute("aria-valuetext", "x-intercept at (1, 0)");
  });

  it("is reached by the jump request that voice and the command box send", () => {
    const parabola = createGraph({ id: "p", position: { x: 0, y: 0 }, functions: ["y=x^2-4x+3"] });
    render(<GraphSound graph={parabola} />);
    let handled = false;
    act(() => {
      handled = requestJump("next");
    });
    expect(handled).toBe(true);
    expect(screen.getByRole("slider", { name: "Explore function 1" })).toHaveAttribute(
      "aria-valuetext",
      "y-intercept at (0, 3)",
    );
  });

  it("is not handled when no explorer is open", () => {
    expect(requestJump("next")).toBe(false);
  });
});

describe("listening to a number line", () => {
  it("has a Play button for each row, with its answer in words under it", async () => {
    const line = createGraph({ id: "n", position: { x: 0, y: 0 }, functions: ["x>3", "x\\le -2"] });
    const { container } = render(<NumberLineSound graph={{ ...line, display: "numberLine" }} />);
    expect(screen.getByRole("button", { name: "Play function 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play function 2" })).toBeInTheDocument();
    const words = screen.getAllByTestId("number-line-words").map((el) => el.textContent);
    expect(words[0]).toContain("Open circle at 3");
    expect(words[1]).toContain("Closed dot at -2");
    expect(await axeViolations(container)).toEqual([]);
  });
});
