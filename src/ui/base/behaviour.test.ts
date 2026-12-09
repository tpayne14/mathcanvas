import { afterEach, describe, expect, it, vi } from "vitest";
import { useSettings } from "../../settings/settings";
import { focusNextFrameIfLost, guardedClick, repeatBlocked } from "./behaviour";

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

describe("the repeat guard", () => {
  afterEach(() => {
    useSettings.setState({ repeatGuardMs: 0 });
    document.body.replaceChildren();
  });

  it("lets everything through while off, the default", () => {
    const a = document.createElement("button");
    expect(repeatBlocked(a, 1000)).toBe(false);
    expect(repeatBlocked(a, 1001)).toBe(false);
  });

  it("ignores a second press on the same control within the time, then lets one through", () => {
    useSettings.setState({ repeatGuardMs: 500 });
    const a = document.createElement("button");
    const b = document.createElement("button");
    expect(repeatBlocked(a, 1000)).toBe(false);
    expect(repeatBlocked(a, 1300)).toBe(true);
    // Another control isn't held back.
    expect(repeatBlocked(b, 1300)).toBe(false);
    // An ignored press doesn't start the wait again.
    expect(repeatBlocked(a, 1499)).toBe(true);
    expect(repeatBlocked(a, 1500)).toBe(false);
  });

  it("makes a button's click do nothing the second time", () => {
    useSettings.setState({ repeatGuardMs: 60_000 });
    const onClick = vi.fn();
    const button = document.createElement("button");
    document.body.append(button);
    const handler = guardedClick(false, onClick);
    const click = () => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "currentTarget", { value: button });
      handler(event as never);
    };
    click();
    click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
