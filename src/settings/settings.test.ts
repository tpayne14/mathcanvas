import { afterEach, describe, expect, it } from "vitest";
import {
  applyCanvasSwitch,
  BUTTON_SIZES,
  canvasFromSearch,
  DEFAULT_SETTINGS,
  migrateSettings,
  resolveCanvas,
  useSettings,
} from "./settings";

describe("settings", () => {
  it("offers four button sizes, compact by default", () => {
    expect(BUTTON_SIZES.map((s) => s.value)).toEqual(["compact", "standard", "large", "largest"]);
    expect(DEFAULT_SETTINGS.buttonSize).toBe("compact");
  });

  it("turns version 2's Larger buttons into the Standard size, which is the same 44 pixels", () => {
    expect(migrateSettings({ largeTargets: true, theme: "dark" }, 2)).toEqual({
      theme: "dark",
      buttonSize: "standard",
    });
    expect(migrateSettings({ largeTargets: false, theme: "dark" }, 2)).toEqual({ theme: "dark" });
  });

  it("still moves version 1's Normal mic sensitivity up to Highest", () => {
    expect(migrateSettings({ micSensitivity: "normal", largeTargets: true }, 1)).toEqual({
      micSensitivity: "highest",
      buttonSize: "standard",
    });
    expect(migrateSettings({ micSensitivity: "normal" }, 2)).toEqual({ micSensitivity: "normal" });
  });

  it("leaves current settings alone", () => {
    expect(migrateSettings({ buttonSize: "largest" }, 3)).toEqual({ buttonSize: "largest" });
    expect(migrateSettings(undefined, 3)).toEqual({});
  });
});

describe("the hidden canvas setting", () => {
  afterEach(() => useSettings.setState(DEFAULT_SETTINGS));

  it("uses MathCanvas's own board, unless Excalidraw is asked for, and moves everyone onto it once (1.8)", () => {
    expect(DEFAULT_SETTINGS.canvas).toBe("svg");
    // Settings saved before version 4 had Excalidraw as everyone's board: that's dropped, so the default fills in.
    expect(migrateSettings({ theme: "dark", canvas: "excalidraw" }, 3)).toEqual({ theme: "dark" });
    expect(migrateSettings({ canvas: "excalidraw" }, 4)).toEqual({ canvas: "excalidraw" });
    expect(resolveCanvas(undefined)).toBe("svg");
    expect(resolveCanvas("tldraw")).toBe("svg");
    expect(resolveCanvas("excalidraw")).toBe("excalidraw");
  });

  it("reads ?canvas= from the address, ignoring anything it doesn't name", () => {
    expect(canvasFromSearch("?canvas=svg")).toBe("svg");
    expect(canvasFromSearch("?x=1&canvas=excalidraw")).toBe("excalidraw");
    expect(canvasFromSearch("?canvas=SVG")).toBeNull();
    expect(canvasFromSearch("?canvas=")).toBeNull();
    expect(canvasFromSearch("")).toBeNull();
  });

  it("switches boards with ?canvas= and keeps the choice, even through Reset", () => {
    applyCanvasSwitch("");
    expect(useSettings.getState().canvas).toBe("svg");
    applyCanvasSwitch("?canvas=excalidraw");
    expect(useSettings.getState().canvas).toBe("excalidraw");
    expect(JSON.parse(localStorage.getItem("mathcanvas-settings")!).state.canvas).toBe("excalidraw");
    applyCanvasSwitch("?canvas=nonsense");
    expect(useSettings.getState().canvas).toBe("excalidraw");
    useSettings.getState().update({ theme: "dark" });
    useSettings.getState().reset();
    expect(useSettings.getState()).toMatchObject({ theme: "system", canvas: "excalidraw" });
    applyCanvasSwitch("?canvas=svg");
    expect(useSettings.getState().canvas).toBe("svg");
  });
});
