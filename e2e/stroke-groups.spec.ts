import { expect, test } from "./test";
import { boardSelection, dragOnCanvas, openApp, outlineItems } from "./helpers";

/** Pen strokes written together are one entry in the list (owner list item 32). */

test.describe("grouping pen strokes in the list", () => {
  test("a written word is one entry; it selects every stroke and opens to list each", async ({ page }) => {
    await openApp(page);
    // Three strokes side by side, well clear of the top-left corner (the command box floats there).
    for (const x of [300, 340, 380]) {
      await page.getByRole("button", { name: "Pen", exact: true }).click();
      await dragOnCanvas(page, [x, 300], [x + 20, 340]);
    }
    await expect(outlineItems(page)).toHaveCount(1);
    const group = outlineItems(page).first();
    await expect(group).toHaveAccessibleName(/^Pen writing, 3 strokes/);
    await group.click();
    await expect.poll(async () => (await boardSelection(page)).length).toBe(3);
    await group.focus();
    await page.keyboard.press("ArrowRight");
    await expect(outlineItems(page)).toHaveCount(4);
    await page.keyboard.press("ArrowLeft");
    await expect(outlineItems(page)).toHaveCount(1);
  });

  test("a stroke far away is its own entry", async ({ page }) => {
    await openApp(page);
    for (const x of [300, 340, 800]) {
      await page.getByRole("button", { name: "Pen", exact: true }).click();
      await dragOnCanvas(page, [x, 300], [x + 20, 340]);
    }
    await expect(outlineItems(page)).toHaveCount(2);
  });
});
