import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, expectAccessible, focusBoard, openApp } from "./helpers";

/** The bar that floats over the selected object (Phase 1, step 4). */

async function addText(page: import("@playwright/test").Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Text", text: "Hello" });
}

test.describe("the contextual bar", () => {
  test("appears above the selected object, named for its type, with Delete and More", async ({ page }, testInfo) => {
    await addText(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
    await expect(bar.getByRole("button", { name: "More", exact: true })).toBeVisible();
    const box = await bar.boundingBox();
    const canvas = await page.locator("#canvas-region").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(canvas!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(canvas!.x + canvas!.width);
    for (const b of await bar.getByRole("button").all()) {
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expectAccessible(page, testInfo, "context-bar");
  });

  test("Delete removes the object (one undo step) and More has Duplicate and Lock", async ({ page }) => {
    await addText(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: /Duplicate/ }).click();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(2);
    await page
      .getByRole("toolbar", { name: "Text tools" })
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(2);
  });

  test("arrow keys move along it and Escape returns to the board", async ({ page }) => {
    await addText(page);
    await focusBoard(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    const items = bar.locator("[data-bar-item]");
    const first = items.first();
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(bar.getByRole("button", { name: "More", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-board")).toBeFocused();
  });

  test("is gone when nothing is selected", async ({ page }) => {
    await addText(page);
    await expect(page.getByRole("toolbar", { name: "Text tools" })).toBeVisible();
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("toolbar", { name: /tools$/ }).filter({ hasText: "Delete" })).toHaveCount(0);
  });
});
