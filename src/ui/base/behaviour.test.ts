import { afterEach, describe, expect, it, vi } from "vitest";
import { focusNextFrameIfLost } from "./behaviour";

describe("focusNextFrameIfLost", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  /** Holds requestAnimationFrame's callbacks until `run()`, like a frame that comes late. */
  function lateFrames() {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
    return { run: () => frames.splice(0).forEach((cb) => cb(0)) };
  }

  function buttons() {
    const first = document.createElement("button");
    const other = document.createElement("button");
    document.body.append(first, other);
    return { first, other };
  }

  it("focuses the target on the next frame when focus was lost", () => {
    const frames = lateFrames();
    const { first } = buttons();
    focusNextFrameIfLost(() => first);
    expect(document.activeElement).toBe(document.body);
    frames.run();
    expect(document.activeElement).toBe(first);
  });

  it("leaves focus where it was put before the frame came", () => {
    const frames = lateFrames();
    const { first, other } = buttons();
    focusNextFrameIfLost(() => first);
    other.focus();
    frames.run();
    expect(document.activeElement).toBe(other);
  });
});
