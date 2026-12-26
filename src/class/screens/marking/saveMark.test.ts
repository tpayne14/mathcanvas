import { CloudCheck, CloudOff, CloudUpload } from "lucide-react";
import { describe, expect, it } from "vitest";
import type { Status } from "../../logic/sync/sync";
import { boardSaveMark, SAVE_MARK, typedSaveMark } from "./words";

describe("the quiet mark that says whether marks are saved", () => {
  it("has its own icon and words for each state", () => {
    expect(SAVE_MARK.saved).toEqual({ words: "All marks saved", icon: CloudCheck });
    expect(SAVE_MARK.saving).toEqual({ words: "Saving…", icon: CloudUpload });
    expect(SAVE_MARK.unsaved).toEqual({ words: "Some marks aren't saved", icon: CloudOff });
  });

  it("follows the typed marks' save state", () => {
    expect((["idle", "saved", "saving"] as const).map(typedSaveMark)).toEqual(["saved", "saved", "saving"]);
    for (const kind of ["offline", "signed_out", "refused", "invalid"] as const)
      expect(typedSaveMark(kind)).toBe("unsaved");
  });

  it("follows the board's queue", () => {
    const at = (over: Partial<Status>) =>
      boardSaveMark({ device: "saved", server: "synced", unsent: 0, bad: 0, ...over });
    expect(at({})).toBe("saved");
    // Looking for others' changes, or no internet with nothing of ours waiting.
    expect(at({ server: "checking" })).toBe("saved");
    expect(at({ server: "offline" })).toBe("saved");
    expect(at({ device: "saving", server: "waiting" })).toBe("saving");
    expect(at({ server: "waiting", unsent: 1 })).toBe("saving");
    expect(at({ server: "offline", unsent: 1 })).toBe("unsaved");
    expect(at({ device: "failed" })).toBe("unsaved");
    expect(at({ server: "signed_out" })).toBe("unsaved");
    expect(at({ bad: 1 })).toBe("unsaved");
  });
});
