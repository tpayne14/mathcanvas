import { expect, test } from "./test";

/** The owner's request of 4 December 2026: a Full screen button in the top bar. */
test("the Full screen button enters and leaves full screen", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
  const enter = page.getByTestId("fullscreen");
  await expect(enter).toBeVisible();
  await expect(enter).toHaveAccessibleName("Full screen");
  await enter.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(page.getByTestId("fullscreen")).toHaveAccessibleName("Leave full screen");
  await page.getByTestId("fullscreen").click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(page.getByTestId("fullscreen")).toHaveAccessibleName("Full screen");
});
