import { readFile } from "node:fs/promises";
import { expect, test } from "./test";
import { addWithKeyboard, chooseFromMenu, openApp, outlineItems, outlineName, drawnObjects } from "./helpers";

test.describe("saving, export and import", () => {
  test("work is saved on the device and comes back after a reload", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "keep me" });
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    // Reload immediately after the last edit, before the autosave timer fires.
    await addWithKeyboard(page, { kind: "Arrow" });
    await page.reload();
    await expect(outlineItems(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Rectangle" })).toBeEnabled();
    // The canvas shows the restored objects too (not just the outline).
    await expect.poll(async () => (await drawnObjects(page)).length).toBe(2);
  });

  test("two tabs on the same board see each other's changes", async ({ page, context }) => {
    await openApp(page);
    const other = await context.newPage();
    await openApp(other);
    await addWithKeyboard(page, { kind: "Text", text: "from the first tab" });
    await expect(outlineItems(other)).toHaveCount(1);
    await expect(outlineItems(other).first()).toHaveAccessibleName(outlineName("from the first tab, Text"));
    await addWithKeyboard(other, { kind: "Rectangle", text: "from the second" });
    await expect(outlineItems(page)).toHaveCount(2);
    // The canvas in the first tab draws it too, and undo there doesn't take back the other tab's change.
    await expect
      .poll(async () => (await drawnObjects(page)).map((o) => [o.type, o.text]))
      .toEqual([
        ["text", "from the first tab"],
        ["rectangle", "from the second"],
      ]);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(other)).toHaveCount(1);
    await expect(outlineItems(other).first()).toHaveAccessibleName(outlineName("Rectangle 1, Rectangle"));
    await other.close();
  });

  test("export then import round-trips the board, and import can be undone", async ({ page }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "x^2 = 9" });
    await addWithKeyboard(page, { kind: "Rectangle", text: "box" });

    const downloadPromise = page.waitForEvent("download");
    await chooseFromMenu(page, "Save file");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^mathcanvas-.*\.mathcanvas\.json$/);
    const path = testInfo.outputPath("board.mathcanvas.json");
    await download.saveAs(path);
    const saved = JSON.parse(await readFile(path, "utf8"));
    expect(saved.format).toBe("mathcanvas");
    expect(saved.document.order).toHaveLength(2);

    await chooseFromMenu(page, "New board");
    await expect(outlineItems(page)).toHaveCount(0);

    await page.locator('input[type="file"]').setInputFiles(path);
    await expect(outlineItems(page)).toHaveCount(2);
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("x^2 = 9, Text"));
    await expect
      .poll(async () => (await drawnObjects(page)).map((o) => [o.type, o.text]))
      .toEqual([
        ["text", "x^2 = 9"],
        ["rectangle", "box"],
      ]);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(outlineItems(page)).toHaveCount(0);

    // Redone, then reloaded twice: each load compacts the saved rows into one, and the board comes back the same.
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(outlineItems(page)).toHaveCount(2);
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await expect(outlineItems(page)).toHaveCount(2);
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("x^2 = 9, Text"));
    }
    // The load's compaction finishes just after the board shows.
    const rows = () =>
      page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open("mathcanvas");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const count = open.result.transaction("updates").objectStore("updates").count();
              count.onsuccess = () => resolve(count.result);
              count.onerror = () => reject(count.error);
            };
          }),
      );
    await expect.poll(rows).toBe(1);
  });

  test("a file that isn't a MathCanvas board shows a clear error", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: "notes.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ hello: "world" })),
    });
    await expect(page.getByRole("alert")).toHaveText("Couldn't open notes.json. This file isn't a MathCanvas file.");
  });

  // Needs equations and graphs drawn on the board: step 5.
  test("nothing is requested from other servers", { tag: ["@excalidraw", "@needs-step-5"] }, async ({ page }) => {
    const isExternal = (href: string) => {
      const url = new URL(href);
      return !["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol.startsWith("http");
    };
    // Requests the security policy stops inside the browser never reach the network. The only ones are the esm.sh
    // fallbacks Excalidraw lists for its fonts (e2e/test.ts); every other policy violation already fails the test.
    const external: string[] = [];
    page.on("requestfinished", (request) => {
      if (isExternal(request.url())) external.push(request.url());
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText ?? "";
      if (isExternal(request.url()) && !["csp", "net::ERR_BLOCKED_BY_CSP"].includes(reason))
        external.push(`${request.url()} (${reason})`);
    });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "fonts load locally" });
    // Math fonts, the Compute Engine and the math keyboard must all be self-hosted too.
    await addWithKeyboard(page, { kind: "Equation", latex: "\\sqrt{x}+\\frac{1}{2}" });
    await page.getByRole("button", { name: "Math keyboard for Equation" }).click();
    await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b" });
    await expect(page.locator(".excalidraw__embeddable-container .ML__latex").first()).toBeVisible();
    await chooseFromMenu(page, "Settings");
    await page.getByRole("radio", { name: /OpenDyslexic/ }).check();
    await page.waitForLoadState("networkidle");
    expect(external).toEqual([]);
  });
});

test.describe("settings", () => {
  test("theme, text size and font apply right away and are remembered", async ({ page }) => {
    await openApp(page);
    await chooseFromMenu(page, "Settings");
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("radio", { name: /High contrast/ }).check();
    await dialog.getByRole("radio", { name: "150%" }).check();
    await dialog.getByRole("radio", { name: /OpenDyslexic/ }).check();
    await dialog.getByRole("radio", { name: "Reduce motion" }).check();
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "high-contrast");
    await expect(html).toHaveAttribute("data-font", "opendyslexic");
    await expect(html).toHaveAttribute("data-motion", "reduce");
    await expect(html).toHaveCSS("font-size", "24px");

    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "high-contrast");
    await expect(html).toHaveCSS("font-size", "24px");

    await chooseFromMenu(page, "Settings");
    await page.getByRole("button", { name: "Reset to defaults" }).click();
    await expect(html).toHaveCSS("font-size", "16px");
  });
});
