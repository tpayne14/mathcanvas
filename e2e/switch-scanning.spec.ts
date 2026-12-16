import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, focusBoard, openApp, openSettings } from "./helpers";

/** Switch scanning, the engine and the shell (roadmap 2.2, Step M4): a tool picked with one switch and with two. */

const label = (page: Page) => page.getByTestId("scan-label");
const move = (page: Page) => page.getByRole("button", { name: "Move", exact: true });

async function turnScanningOn(page: Page, mode: "One switch" | "Two switches", interval?: string) {
  const dialog = await openSettings(page, "Switch scanning");
  await dialog.getByRole("radio", { name: mode }).click();
  if (interval) await dialog.getByRole("radio", { name: interval, exact: true }).click();
  await dialog.getByRole("button", { name: "Close settings" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("scan-panel")).toBeVisible();
}

test.describe("switch scanning", () => {
  test("two switches: Space moves the ring on, Enter chooses, and Move is picked from the dock", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await turnScanningOn(page, "Two switches");
    await expect(page.getByTestId("key-hint")).toContainText("Switch scanning");
    await expect(page.getByTestId("key-hint")).toContainText("Space to move");
    await expect(page.getByTestId("key-hint")).toContainText("Enter to choose");
    await expect(label(page)).toHaveText("Scanning is stopped");
    await focusBoard(page);

    // The first press starts it, on the first region.
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Top corners");
    const ring = page.locator(".mc-scan-ring");
    await expect(ring).toBeVisible();
    // Not color alone: a thick outline, a dashed edge and a hatched fill.
    expect(parseFloat(await ring.evaluate((el) => getComputedStyle(el).outlineWidth))).toBeGreaterThanOrEqual(6);
    await expect(ring).toHaveCSS("border-top-style", "dashed");
    expect(await ring.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("repeating-linear-gradient");
    await expectAccessible(page, testInfo, "switch scanning");

    // Nothing moves by itself with two switches.
    await page.waitForTimeout(2500);
    await expect(label(page)).toHaveText("Top corners");

    await page.keyboard.press("Space");
    await expect(label(page)).toHaveText("Dock");
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Tools, part 1");
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Select");
    await page.keyboard.press("Space");
    await expect(label(page)).toHaveText("Move");
    await expect(move(page)).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await expect(move(page)).toHaveAttribute("aria-pressed", "true");
    // It starts again from the top.
    await expect(label(page)).toHaveText("Top corners");
  });

  test("one switch: the ring moves by itself, the switch chooses, and Back and Exit scanning end every level", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openApp(page);
    await turnScanningOn(page, "One switch", "5 seconds");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Top corners");
    // By itself, after the interval.
    await expect(label(page)).toHaveText("Dock", { timeout: 9000 });
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Tools, part 1");
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Select");
    await expect(label(page)).toHaveText("Move", { timeout: 9000 });
    await page.keyboard.press("Enter");
    await expect(move(page)).toHaveAttribute("aria-pressed", "true");
    await expect(label(page)).toHaveText("Top corners");

    // Exit scanning (also a button): it stops moving, and the switch starts it again.
    await page.getByRole("button", { name: "Exit scanning" }).click();
    await expect(label(page)).toHaveText("Scanning is stopped");
    await expect(page.locator(".mc-scan-ring")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Top corners");
  });

  test("Back goes up a level, and the keys type as usual in a text box while the ring waits on its panel", async ({
    page,
  }) => {
    await openApp(page);
    await turnScanningOn(page, "Two switches");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Tools, part 1");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(label(page)).toHaveText("Dock");

    // In the command box the keys are typed, not used for scanning.
    await focusBoard(page);
    await page.keyboard.press("/");
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await expect(box).toBeFocused();
    await page.keyboard.type("a b");
    await expect(box).toHaveValue("a b");
    // The ring is on the typing panel beside the box (Step M5), not on the page behind it.
    await expect(page.getByTestId("typing-panel")).toBeVisible();
    await expect(label(page)).toHaveText("Done typing");
    await page.keyboard.press("Escape");
    // Out of the box, scanning is back at the top.
    await focusBoard(page);
    await expect(page.getByTestId("typing-panel")).toBeHidden();
    await expect(label(page)).toHaveText("Top corners");
    await expect(page.locator(".mc-scan-ring")).toBeVisible();
  });

  test("the keys can be changed in Settings, and the Switch profile turns scanning on", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    await dialog.getByRole("button", { name: "Use Switch" }).click();
    await expect(page.getByTestId("scan-panel")).toBeVisible();
    await dialog.getByRole("button", { name: "Switch scanning", exact: true }).click();
    await expect(dialog.getByRole("radio", { name: "One switch" })).toBeChecked();
    // Two switches, and a new key to move on: press Change, then the key.
    await dialog.getByRole("radio", { name: "Two switches" }).click();
    await dialog.getByRole("button", { name: "Change Key that moves on" }).click();
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByText("Arrow Right", { exact: true })).toBeVisible();
    // The other switch's key is not taken (the Switch profile ignores a second press within half a second).
    await page.waitForTimeout(600);
    await dialog.getByRole("button", { name: "Change Key that moves on" }).click();
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("alert")).toContainText("other switch's key");
    await page.keyboard.press("Escape");
    await dialog.getByRole("button", { name: "Close settings" }).click();
    // The new key moves the ring on.
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Top corners");
    await page.keyboard.press("ArrowRight");
    await expect(label(page)).toHaveText("Dock");
  });
});
