import { expect, test } from "./test";
import { addWithKeyboard, mathOnBoard, openApp } from "./helpers";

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

test("opening Interactive graphing from a graph being edited puts the math keyboard away", async ({ page }) => {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
  const graph = (await mathOnBoard(page).boundingBox())!;
  await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
  const panel = page.getByRole("group", { name: "Edit Graph 1" });
  await expect(panel).toBeVisible();
  await panel.locator("math-field").first().focus();
  const visible = () =>
    page.evaluate(() =>
      Boolean((window as unknown as { mathVirtualKeyboard?: { visible: boolean } }).mathVirtualKeyboard?.visible),
    );
  await page.evaluate(() =>
    (window as unknown as { mathVirtualKeyboard?: { show(): void } }).mathVirtualKeyboard?.show(),
  );
  await expect.poll(visible).toBe(true);
  // A button tapped on an iPhone doesn't take the focus, so the field is still focused as the editor goes.
  await panel.getByRole("button", { name: "Interactive graphing" }).dispatchEvent("click");
  await expect(page.getByTestId("interactive-graphing")).toBeVisible();
  await expect.poll(visible, { timeout: 4000 }).toBe(false);
});
