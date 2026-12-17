import { expect, test } from "./test";
import type { Page } from "@playwright/test";
import { boardSelection, dragOnCanvas, focusBoard, openApp, outlineItems } from "./helpers";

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

const objectStops = (page: Page) => page.locator(".mc-objects > [data-object-id][tabindex]");
const focusedObject = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest("[data-object-id]")?.getAttribute("data-object-id") ?? null);

test.describe("the same groups on the board's Tab order and for screen readers", () => {
  async function writeWordAndShape(page: Page) {
    for (const x of [300, 340, 380]) {
      await page.getByRole("button", { name: "Pen", exact: true }).click();
      await dragOnCanvas(page, [x, 300], [x + 20, 340]);
    }
    // A stroke far away stays on its own, and comes after the word in reading order.
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await dragOnCanvas(page, [800, 500], [820, 540]);
    await page.getByRole("button", { name: "Select", exact: true }).click();
  }

  test("a written word is one Tab stop with one description; Enter goes in, Escape comes out", async ({ page }) => {
    await openApp(page);
    await writeWordAndShape(page);

    // Two stops, not four, and the word is named as in the list.
    await expect(objectStops(page)).toHaveCount(2);
    const word = objectStops(page).first();
    await expect(word).toHaveAccessibleName("Pen writing, 3 strokes, black");
    await expect(word).toHaveAttribute("aria-roledescription", "pen strokes");
    await expect(word).toHaveAccessibleDescription(/3 strokes written together/);
    // The strokes behind it are not in the accessibility tree.
    await expect(page.locator('.mc-objects > [data-stroke-group][aria-hidden="true"]')).toHaveCount(2);

    // Tab from the board: the word (selecting all three strokes), then the lone stroke, then off the board.
    await focusBoard(page);
    await page.keyboard.press("Tab");
    const lead = await focusedObject(page);
    expect(lead).not.toBeNull();
    await expect.poll(async () => (await boardSelection(page)).length).toBe(3);
    await page.keyboard.press("Tab");
    expect(await focusedObject(page)).not.toBe(lead);
    await expect.poll(async () => (await boardSelection(page)).length).toBe(1);
    await page.keyboard.press("Shift+Tab");
    expect(await focusedObject(page)).toBe(lead);

    // Enter opens the word: each stroke is a stop, one after another.
    await page.keyboard.press("Enter");
    await expect(objectStops(page)).toHaveCount(4);
    const seen: (string | null)[] = [lead];
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Tab");
      seen.push(await focusedObject(page));
    }
    // The word's three strokes, then the lone stroke (a different one: the word is not repeated).
    expect(new Set(seen).size).toBe(4);
    await page.keyboard.press("Shift+Tab");
    // Escape on a stroke closes the word and puts the focus back on its stop.
    await page.keyboard.press("Escape");
    await expect(objectStops(page)).toHaveCount(2);
    await expect.poll(() => focusedObject(page)).toBe(lead);
  });
});
