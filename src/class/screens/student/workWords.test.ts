import { describe, expect, it } from "vitest";
import type { Status } from "../../logic/sync/sync";
import type { WorkState } from "../../logic/work/open";
import { timeSaid, timeWords, workWords } from "./workWords";

const board: Status = { device: "saved", server: "synced", unsent: 0, bad: 0 };
const state = (over: Partial<WorkState> = {}, shows: Partial<WorkState["shows"]> = {}): WorkState =>
  ({
    view: { mark: null },
    shows: { status: "started", locked: false, late: false, handIn: true, handInAgain: false, mark: false, ...shows },
    sending: { status: "idle", pending: { entries: 0, handIn: false, refused: 0 } },
    offline: false,
    handingIn: false,
    ...over,
  }) as WorkState;

describe("where the work is, in words", () => {
  it("says saved, sending, offline and back online", () => {
    expect(workWords(state(), board, false).words).toBe("Saved");
    expect(workWords(state(), board, true).words).toBe("Back online. Sent.");
    expect(
      workWords(
        state({ sending: { status: "sending", pending: { entries: 1, handIn: false, refused: 0 } } }),
        board,
        false,
      ).words,
    ).toBe("Sending…");
    expect(workWords(state({ offline: true }), board, false)).toEqual({
      words: "No internet. Saved on this device.",
      warn: true,
    });
  });

  it("says handed in, and whether it can still be changed", () => {
    expect(workWords(state({}, { status: "handed_in", locked: true, handIn: false }), board, false).words).toBe(
      "Handed in. You can look but not change it.",
    );
    expect(workWords(state({}, { status: "handed_in", handIn: false }), board, false).words).toBe(
      "Handed in. You can still change it.",
    );
    expect(workWords(state({ handingIn: true }), board, false).words).toBe("Handing in…");
  });

  it("says late and sent back, and warns when this device can't keep it", () => {
    expect(workWords(state({}, { late: true }), board, false).words).toBe("Saved. Late.");
    expect(workWords(state({}, { status: "returned", handIn: false, handInAgain: true }), board, false).words).toBe(
      "Sent back to fix.",
    );
    expect(workWords(state(), { ...board, device: "failed" }, false).warn).toBe(true);
  });
});

describe("a test's time, in words", () => {
  const at = (total: number) => ({ ms: total * 1000, minutes: Math.floor(total / 60), seconds: total % 60, total });
  it("rounds minutes up and counts seconds in the last minute", () => {
    expect(timeWords(at(90), true)).toBe("2 minutes left, with your extra time");
    expect(timeWords(at(60), false)).toBe("1 minute left");
    expect(timeWords(at(30), false)).toBe("30 seconds left");
  });
  it("says when the clock stands still", () => {
    expect(timeWords(at(90), true, true)).toBe("Paused: 2 minutes left, with your extra time");
  });
  it("says whole minutes and the last seconds out loud", () => {
    expect(timeSaid(at(120))).toBe("2 minutes left");
    expect(timeSaid(at(60))).toBe("1 minute left");
    expect(timeSaid(at(10))).toBe("10 seconds left");
  });
});
