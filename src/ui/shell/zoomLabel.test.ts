import { describe, expect, it } from "vitest";
import { zoomLabel } from "./zoomLabel";

describe("the zoom percentage button's label (T8)", () => {
  it("shows the percentage, rounded, and the full value", () => {
    expect(zoomLabel(1)).toEqual({ shown: "100", full: "100%" });
    expect(zoomLabel(1.2345)).toEqual({ shown: "123", full: "123%" });
    expect(zoomLabel(0.25)).toEqual({ shown: "25", full: "25%" });
    expect(zoomLabel(4)).toEqual({ shown: "400", full: "400%" });
  });

  it("never needs more than three characters: from 1000% it is shown as ×, with the full value kept", () => {
    expect(zoomLabel(10)).toEqual({ shown: "10\u00d7", full: "1000%" });
    expect(zoomLabel(30)).toEqual({ shown: "30\u00d7", full: "3000%" });
    for (const z of [0.1, 1, 9.99, 10, 30]) expect(zoomLabel(z).shown.length).toBeLessThanOrEqual(3);
  });
});
