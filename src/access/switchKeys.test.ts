import { afterEach, describe, expect, it } from "vitest";
import { useSettings } from "../settings/settings";
import { isSwitchKey } from "./switchKeys";

const key = (k: string) => ({ key: k, code: k === " " ? "Space" : k, ctrlKey: false, metaKey: false, altKey: false });

describe("switch keys the app's own handlers leave alone", () => {
  afterEach(() => useSettings.getState().update({ scanning: "off" }));

  it("none while scanning is off", () => {
    expect(isSwitchKey(key("Enter"))).toBe(false);
  });

  it("Enter and, with two switches, Space while scanning is on", () => {
    useSettings.getState().update({ scanning: "one" });
    expect(isSwitchKey(key("Enter"))).toBe(true);
    expect(isSwitchKey(key(" "))).toBe(false);
    useSettings.getState().update({ scanning: "two" });
    expect(isSwitchKey(key(" "))).toBe(true);
    expect(isSwitchKey(key("a"))).toBe(false);
  });
});
