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
    await addWithKeyboard(page, { kind: "Formula", latex: "\\frac{1}{2}" });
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

  // docs/phase3-plan.md, section 2: the free app never needs the server.
  test("with no account, the app sends no request to /api", async ({ page, context }) => {
    const paths: string[] = [];
    context.on("request", (request) => paths.push(new URL(request.url()).pathname));
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Solve for x" });
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2" });
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Workspace" })).toBeVisible();
    await page.keyboard.press("Escape");
    // Saved on the device, and opened again.
    await page.reload();
    await expect(mathOnBoard(page)).toHaveCount(1);
    await page.waitForLoadState("networkidle");

    expect(paths).toContain("/");
    expect(paths.filter((path) => path === "/api" || path.startsWith("/api/"))).toEqual([]);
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
