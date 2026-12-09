import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, boardToPage, focusBoard, openApp, openSettings, selectedIds } from "./helpers";

/** Dwell to click (roadmap 2.3): resting the pointer on a button, or on an object, does what a click does. */

async function turnDwellOn(page: Page, time = "0.5 seconds") {
  const dialog = await openSettings(page, "Drawing");
  await dialog.getByRole("switch", { name: "Dwell to click" }).click();
  await dialog.getByRole("radiogroup", { name: "How long to rest" }).getByRole("radio", { name: time }).click();
  await dialog.getByRole("button", { name: "Close settings" }).click();
  await expect(dialog).toBeHidden();
}

/** Rests the mouse in the middle of an element. */
async function rest(page: Page, el: Locator) {
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

test.describe("dwell to click", () => {
  test("a dock button and a bar button are pressed by resting on them, with a ring while waiting", async ({ page }) => {
    await openApp(page);
    await turnDwellOn(page);
    await expect(page.getByTestId("key-hint")).toContainText("Rest on a button to press it");

    // A bar button: Delete, on the selected text.
    await addWithKeyboard(page, { kind: "Text", text: "Hello", x: 100, y: 100 });
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    const remove = page
      .getByRole("toolbar", { name: "Text tools" })
      .getByRole("button", { name: "Delete", exact: true });
    await rest(page, remove);
    await expect(page.locator(".mc-dwell-ring")).toBeVisible();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(0);
    await expect(page.locator(".mc-dwell-ring")).toHaveCount(0);

    // A dock button: it is pressed once, and not again while the pointer stays.
    const table = page.getByRole("button", { name: "Table", exact: true });
    await expect(table).toHaveAttribute("aria-pressed", "false");
    await rest(page, table);
    await expect(table).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(1500);
    await expect(table).toHaveAttribute("aria-pressed", "true");
  });

  test("moving away before the time presses nothing", async ({ page }) => {
    await openApp(page);
    await turnDwellOn(page, "1 second");
    const table = page.getByRole("button", { name: "Table", exact: true });
    await rest(page, table);
    await page.waitForTimeout(400);
    await page.mouse.move(600, 400);
    await page.waitForTimeout(1500);
    await expect(table).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".mc-dwell-ring")).toHaveCount(0);
  });

  test("on the board it selects an object and never draws", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hello", x: 100, y: 100 });
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await expect.poll(() => selectedIds(page)).toHaveLength(0);
    const text = (await boardObjects(page))[0] as unknown as { position: { x: number; y: number }; id: string };
    await turnDwellOn(page);

    const at = await boardToPage(page, text.position.x + 8, text.position.y + 8);
    await page.mouse.move(at.x, at.y);
    await expect.poll(() => selectedIds(page)).toEqual([text.id]);

    // With a drawing tool in hand, resting on the board does nothing at all.
    const table = page.getByRole("button", { name: "Table", exact: true });
    await rest(page, table);
    await expect(table).toHaveAttribute("aria-pressed", "true");
    const empty = await boardToPage(page, text.position.x + 400, text.position.y + 250);
    await page.mouse.move(empty.x, empty.y);
    await page.waitForTimeout(1500);
    expect(await boardObjects(page)).toHaveLength(1);
  });

  test("with reduced motion the ring is a still, dashed outline", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    await turnDwellOn(page, "3 seconds");
    await rest(page, page.getByRole("button", { name: "Table", exact: true }));
    const ring = page.locator(".mc-dwell-ring");
    await expect(ring).toBeVisible();
    await expect(ring).toHaveCSS("outline-style", "dashed");
    await expect(ring.locator(".mc-dwell-fill")).toBeHidden();
  });

  test("the Eye gaze profile turns dwell on, with the largest buttons", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    await dialog.getByRole("button", { name: "Use Eye gaze" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
    await dialog.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect(dialog.getByRole("switch", { name: "Dwell to click" })).toBeChecked();
    await dialog.getByRole("button", { name: "Profiles", exact: true }).click();
    await dialog.getByRole("button", { name: "Use Keyboard only" }).click();
    await dialog.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect(dialog.getByRole("switch", { name: "Dwell to click" })).not.toBeChecked();
  });
});
