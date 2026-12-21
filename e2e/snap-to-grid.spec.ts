import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, boardView, focusBoard, lastAnnouncement, openApp } from "./helpers";

/** Snap to the board grid (owner list P10, item 20). Objects are placed clear of the board's top-left corner. */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((value) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { listOpen: true, detailsOpen: true, e2eBothDrawers: true, ...saved.state, ...value };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

type Positioned = { position: { x: number; y: number } };
const positionOf = async (page: Page) => ((await boardObjects(page))[0] as unknown as Positioned).position;

/** Drags the one object by (dx, dy) board units, holding Alt when asked. */
async function dragIt(page: Page, dx: number, dy: number, alt = false) {
  const outline = page.locator(".mc-objects > [data-object-id]").first();
  const at = (await outline.boundingBox())!;
  const { zoom } = await boardView(page);
  const from = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  await page.mouse.move(from.x, from.y);
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.down();
  await page.mouse.move(from.x + (dx * zoom) / 2, from.y + (dy * zoom) / 2, { steps: 4 });
  await page.mouse.move(from.x + dx * zoom, from.y + dy * zoom, { steps: 4 });
  await page.mouse.up();
  if (alt) await page.keyboard.up("Alt");
}

test.describe("snap to grid", () => {
  test("a drag lands on the grid with it on, goes where it's let go with it off or Alt held", async ({ page }) => {
    await seed(page, { boardGrid: true, snapToGrid: true });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 203, y: 207 });
    await dragIt(page, 33, 27);
    await expect.poll(async () => (await positionOf(page)).x % 20).toBe(0);
    const snapped = await positionOf(page);
    expect(snapped.y % 20).toBe(0);
    // Alt turns it off for that drag.
    await dragIt(page, 13, 7, true);
    await expect.poll(async () => (await positionOf(page)).x).not.toBe(snapped.x);
    const free = await positionOf(page);
    expect(free.x % 20 !== 0 || free.y % 20 !== 0).toBe(true);
  });

  test("a drag goes where it's let go with the setting off, or with the grid hidden", async ({ page }) => {
    await seed(page, { boardGrid: true, snapToGrid: false });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 203, y: 207 });
    const start = await positionOf(page);
    await dragIt(page, 33, 27);
    await expect.poll(async () => (await positionOf(page)).x).not.toBe(start.x);
    const moved = await positionOf(page);
    expect(moved.x % 20 !== 0 || moved.y % 20 !== 0).toBe(true);

    await seed(page, { boardGrid: false, snapToGrid: true });
    await page.reload();
    await addWithKeyboard(page, { kind: "Rectangle", x: 203, y: 207 });
    await dragIt(page, 33, 27);
    await expect.poll(async () => (await positionOf(page)).x).not.toBe(203);
    const hidden = await positionOf(page);
    expect(hidden.x % 20 !== 0 || hidden.y % 20 !== 0).toBe(true);
  });

  test("the arrow keys move one grid step, and Shift five, leaving it on the grid", async ({ page }) => {
    await seed(page, { boardGrid: true, snapToGrid: true });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 203, y: 207 });
    await focusBoard(page);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await positionOf(page)).x).toBe(220);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await positionOf(page)).x).toBe(240);
    await page.keyboard.press("ArrowDown");
    await expect.poll(async () => (await positionOf(page)).y).toBe(220);
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(async () => (await positionOf(page)).x).toBe(140);
    expect(await lastAnnouncement(page)).toBe("Moved left");
  });

  test("Snap to grid is in the right-click menu, and the command box turns it on", async ({ page }) => {
    await seed(page, { boardGrid: true });
    await openApp(page);
    const board = (await page.locator(".mc-board").boundingBox())!;
    await page.mouse.click(board.x + board.width * 0.5, board.y + 24, { button: "right" });
    await page.getByRole("menuitemcheckbox", { name: "Snap to grid", exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("mathcanvas-settings")!).state.snapToGrid))
      .toBe(true);
    await page.mouse.click(board.x + board.width * 0.5, board.y + 24, { button: "right" });
    await expect(page.getByRole("menuitemcheckbox", { name: "Snap to grid", exact: true })).toBeChecked();
    await page.keyboard.press("Escape");
    // The command box.
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await box.fill("snap to grid off");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("mathcanvas-settings")!).state.snapToGrid))
      .toBe(false);
  });
});
