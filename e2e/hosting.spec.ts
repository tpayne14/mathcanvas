import { test as unguarded } from "@playwright/test";
import { addWithKeyboard, boardKind, mathOnBoard, openApp } from "./helpers";
import { expect, test } from "./test";

test.describe("hosting headers (public/_headers)", () => {
  test("the page is served with the security policy, and build files are cached", async ({ page, request }) => {
    const response = await page.goto("/");
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    // The microphone is for voice input on this site only; the camera stays off.
    expect(headers["permissions-policy"]).toContain("microphone=(self)");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["x-robots-tag"]).toBe("noindex");

    const script = await page.locator('script[type="module"]').first().getAttribute("src");
    const asset = await request.get(script!);
    expect(asset.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  test("fonts load from this site, so the blocked esm.sh fallback is never needed", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Solve for x" });
    await addWithKeyboard(page, { kind: "Equation", latex: "\\frac{1}{2}" });
    await expect(mathOnBoard(page).locator(".ML__latex")).toBeVisible();
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      const faces = [...document.fonts].filter((face) => face.status !== "unloaded");
      return {
        failed: faces.filter((face) => face.status === "error").map((face) => face.family),
        loaded: faces.filter((face) => face.status === "loaded").map((face) => face.family.replace(/"/g, "")),
      };
    });
    expect(fonts.failed).toEqual([]);
    // The Excalidraw board writes text in its own Nunito; the new board in the student's font setting.
    const textFont = (await boardKind(page)) === "svg" ? "Atkinson Hyperlegible" : "Nunito";
    expect(fonts.loaded).toEqual(expect.arrayContaining([textFont, "Atkinson Hyperlegible", "KaTeX_Main"]));
  });

  // Unguarded: these deliberately break the policy to show it's enforced.
  unguarded("the browser refuses inline scripts and requests to other servers", async ({ page }) => {
    await openApp(page);
    const result = await page.evaluate(async () => {
      const script = document.createElement("script");
      try {
        // On MathCanvas's own board Trusted Types refuse the script's text first; elsewhere the policy blocks it.
        script.textContent = "window.__inlineRan = true";
        document.head.append(script);
      } catch {
        // Refused.
      }
      // Blocked by the browser before anything is sent.
      const fetched = await fetch("https://example.com/").then(
        () => "sent",
        () => "blocked",
      );
      return { inlineRan: (window as unknown as { __inlineRan?: boolean }).__inlineRan ?? false, fetched };
    });
    expect(result).toEqual({ inlineRan: false, fetched: "blocked" });
  });
});
