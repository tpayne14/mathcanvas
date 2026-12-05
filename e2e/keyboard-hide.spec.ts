import { expect, test } from "./test";
import { openApp } from "./helpers";

/** The math keyboard can be put away (the owner's report: on an iPhone it had no way to close). */

test("Hide keyboard puts the math keyboard away and leaves the field being edited", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Graph", exact: true }).click();
  await page.mouse.click(300, 260);
  const field = page.getByTestId("inline-math");
  await expect(field).toBeFocused();
  const visible = () =>
    page.evaluate(() =>
      Boolean((window as unknown as { mathVirtualKeyboard?: { visible: boolean } }).mathVirtualKeyboard?.visible),
    );
  // A touch screen opens it by itself; here it's asked to.
  await page.evaluate(() =>
    (window as unknown as { mathVirtualKeyboard?: { show(): void } }).mathVirtualKeyboard?.show(),
  );
  await expect.poll(visible).toBe(true);
  const hide = page.getByRole("button", { name: "Hide keyboard" });
  await expect(hide).toBeVisible();
  await hide.click();
  await expect.poll(visible).toBe(false);
  await expect(hide).toHaveCount(0);
  await expect(field).toBeVisible();
});
