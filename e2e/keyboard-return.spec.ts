import { expect, test } from "./test";
import { openApp } from "./helpers";

/** The Return key of the math keyboard does what Enter does, and puts the keyboard away (the owner's report from an iPhone). */

test("Return on the math keyboard finishes a new graph's function and closes the keyboard", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Graph", exact: true }).click();
  await page.mouse.click(300, 260);
  const field = page.getByTestId("inline-math");
  await expect(field).toBeFocused();
  await page.keyboard.type("y=x");
  // A touch screen opens the keyboard by itself; here it's asked to.
  await page.evaluate(() =>
    (window as unknown as { mathVirtualKeyboard?: { show(): void } }).mathVirtualKeyboard?.show(),
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean((window as unknown as { mathVirtualKeyboard?: { visible: boolean } }).mathVirtualKeyboard?.visible),
      ),
    )
    .toBe(true);
  await page.locator('.ML__keyboard [data-command*="commit"]').first().click();
  await expect(field).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean((window as unknown as { mathVirtualKeyboard?: { visible: boolean } }).mathVirtualKeyboard?.visible),
      ),
    )
    .toBe(false);
  await expect(
    page
      .getByRole("group", { name: /^Graph/ })
      .or(page.locator("[data-math=graph]"))
      .first(),
  ).toBeAttached();
});
