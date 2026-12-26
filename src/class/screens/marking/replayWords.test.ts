import { describe, expect, it } from "vitest";
import type { Step } from "../../logic/marking/replay";
import { stepWords } from "./replayWords";

const started = new Date(2026, 11, 25, 14, 38).getTime();
const step = (over: Partial<Step> = {}): Step => ({
  at: started + 3 * 60_000,
  deviceAt: started + 3 * 60_000,
  by: "s1",
  late: false,
  offline: false,
  data: new Uint8Array(),
  ...over,
});

describe("the words for a step of a replay", () => {
  it("says the time and how long after they started", () => {
    expect(stepWords(step(), { started, kind: "added", by: null })).toBe(
      "2:41 pm, 3 minutes after they started. Added something.",
    );
    expect(stepWords(step({ at: started + 30_000 }), { started, kind: "other", by: null })).toBe(
      "2:38 pm, less than a minute after they started.",
    );
  });

  it("tells work made offline by the device's time, and who else wrote", () => {
    const offline = step({ offline: true, at: started + 26 * 3_600_000, late: true });
    expect(stepWords(offline, { started, kind: "removed", by: "Ms. Lee" })).toBe(
      "2:41 pm, 3 minutes after they started; made offline; after the work was locked. By Ms. Lee. Took something away.",
    );
  });

  it("names the day when it isn't the day they started", () => {
    expect(stepWords(step({ at: started + 24 * 3_600_000 }), { started, kind: "changed", by: null })).toBe(
      "December 26, 2:38 pm, 1 day after they started. Changed something.",
    );
  });

  it("says which question an answer was for, and why it doesn't count", () => {
    const answered = step({ answer: { questionId: "q2", value: { text: "6" }, notCounted: "no_tries" } });
    expect(stepWords(answered, { started, kind: "answered", by: null, question: 2 })).toBe(
      "2:41 pm, 3 minutes after they started. Answered question 2. It doesn't count: it was after their last try.",
    );
  });
});
