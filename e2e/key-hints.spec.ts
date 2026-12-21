import { expect, test } from "./test";
import { chooseShape, dragOnCanvas, expectAccessible, focusBoard, openShell, openSettings } from "./helpers";

/** The key hint (docs/design-system.md, "Key hint"): one quiet line at the top center for the tool in hand. */

const hint = (page: import("@playwright/test").Page) => page.getByTestId("key-hint");

test.describe("key hints", () => {
  test("the tool in hand says how to use it, centered under the top corners", async ({ page }, testInfo) => {
    await openShell(page);
    await expect(hint(page)).toContainText("Click to select");
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await expect(hint(page)).toContainText("Drag to draw");
    // In the top row, centered between (the right island is one button narrower since the Board panel, so the middle
    // of the space between them sits a little left of the page's) the two islands and touching neither.
    const islands = page.locator('[data-testid="top-corners"] [data-canvas-bar="top"]');
    const left = (await islands.first().boundingBox())!;
    const right = (await islands.last().boundingBox())!;
    const line = (await hint(page).boundingBox())!;
    const view = page.viewportSize()!;
    expect(line.x).toBeGreaterThanOrEqual(left.x + left.width);
    expect(line.x + line.width).toBeLessThanOrEqual(right.x + 0.5);
    expect(line.y).toBeLessThan(left.y + left.height);
    expect(Math.abs(line.x + line.width / 2 - view.width / 2)).toBeLessThan(160);
    // It's decoration: aria-hidden, never takes the pointer, and at least 14 px.
    await expect(hint(page)).toHaveAttribute("aria-hidden", "true");
    expect(await hint(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    expect(await hint(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
    await expectAccessible(page, testInfo, "key-hint");
  });

  test("a selection says Enter, Delete and the arrows", async ({ page }) => {
    await openShell(page);
    await chooseShape(page, "Rectangle");
    await dragOnCanvas(page, [300, 260], [460, 340]);
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await focusBoard(page);
    await page.keyboard.press("Control+a");
    await expect(hint(page)).toContainText("to delete");
    await expect(hint(page)).toContainText("to nudge");
  });

  test("it goes while the command field is open, and comes back", async ({ page }) => {
    await openShell(page);
    await focusBoard(page);
    await expect(hint(page)).toHaveCSS("opacity", "1");
    await page.keyboard.press("/");
    await expect(hint(page)).toHaveCSS("opacity", "0");
    await page.keyboard.press("Escape");
    await expect(hint(page)).toHaveCSS("opacity", "1");
  });

  test("the Key hints setting turns it off and on", async ({ page }) => {
    await openShell(page);
    const dialog = await openSettings(page, "Keys and shortcuts");
    await dialog.getByRole("switch", { name: "Key hints" }).click();
    await page.keyboard.press("Escape");
    await expect(hint(page)).toHaveCount(0);
    const again = await openSettings(page, "Keys and shortcuts");
    await again.getByRole("switch", { name: "Key hints" }).click();
    await page.keyboard.press("Escape");
    await expect(hint(page)).toBeVisible();
  });
});
