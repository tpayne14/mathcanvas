import { afterEach, describe, expect, it, vi } from "vitest";
import { hold, mayLeave, stayed, unsaved, useLeave, whenNothingUnsaved } from "./leave";

/** A screen with marks: `saves` says whether saving gets them to the server. */
function screen({ saves = false, dirty = true } = {}) {
  let what: object | null = dirty ? {} : null;
  let changed = () => {};
  const save = vi.fn(async () => {
    if (saves) set(null);
  });
  const set = (next: object | null) => {
    what = next;
    changed();
  };
  const release = hold({
    what: () => what,
    save,
    why: () => "No internet.",
    subscribe: (listener) => ((changed = listener), () => (changed = () => {})),
  });
  releases.push(release);
  return { save, set, release };
}

const releases: (() => void)[] = [];
afterEach(() => releases.splice(0).forEach((release) => release()));

/** Lets the save finish and the question be put. */
const asked = async () => {
  await new Promise((resolve) => setTimeout(resolve));
  return useLeave.getState().asking;
};

describe("leaving a screen with something unsaved", () => {
  it("goes at once when there is nothing to lose", async () => {
    expect(await mayLeave()).toBe(true);
    const s = screen({ dirty: false });
    expect(unsaved()).toBe(false);
    expect(await mayLeave()).toBe(true);
    expect(s.save).not.toHaveBeenCalled();
  });

  it("saves first, and doesn't ask if that saves everything", async () => {
    const s = screen({ saves: true });
    expect(await mayLeave()).toBe(true);
    expect(s.save).toHaveBeenCalledTimes(1);
    expect(useLeave.getState().asking).toBeNull();
  });

  it("asks why when some still isn't saved, and stays if told to", async () => {
    screen();
    const may = mayLeave();
    const question = (await asked())!;
    expect(question.why).toBe("No internet.");
    // Another try to leave while the question is open goes nowhere.
    expect(await mayLeave()).toBe(false);
    question.answer(false);
    expect(await may).toBe(false);
    expect(useLeave.getState().asking).toBeNull();
    expect(unsaved()).toBe(true);
  });

  it("lets go of what they agree to lose, and asks again once it changes or they didn't leave", async () => {
    const s = screen();
    const may = mayLeave();
    (await asked())!.answer(true);
    expect(await may).toBe(true);
    expect(unsaved()).toBe(false);
    stayed();
    expect(unsaved()).toBe(true);
    const again = mayLeave();
    (await asked())!.answer(true);
    await again;
    s.set({});
    expect(unsaved()).toBe(true);
  });

  it("says once when nothing would be lost any more", () => {
    const s = screen();
    const then = vi.fn();
    whenNothingUnsaved(then);
    s.set({});
    expect(then).not.toHaveBeenCalled();
    s.set(null);
    s.set(null);
    expect(then).toHaveBeenCalledTimes(1);
    whenNothingUnsaved(then);
    expect(then).toHaveBeenCalledTimes(2);
    s.set({});
    whenNothingUnsaved(then);
    s.release();
    expect(then).toHaveBeenCalledTimes(3);
  });
});
