import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible } from "./helpers";

/** MathCanvas's own board (docs/canvas-plan.md), opened with ?canvas=svg. Step 1: the empty board, pan and zoom. */

async function openBoard(page: Page) {
  await page.goto("/?canvas=svg");
  await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Rectangle" })).toBeEnabled();
}

/** The view's transform: where canvas point (0, 0) is drawn on the board, and the zoom. */
async function view(page: Page): Promise<{ tx: number; ty: number; s: number }> {
  const transform = (await page.locator(".mc-view").getAttribute("transform")) ?? "";
  const [tx, ty, s] = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(transform)!.slice(1).map(Number);
  return { tx: tx!, ty: ty!, s: s! };
}

const zoomPercent = (page: Page) => page.getByRole("button", { name: /^Reset zoom/ });

async function boardMiddle(page: Page) {
  const box = (await page.locator(".mc-board").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe("the SVG board", () => {
  test("opens with ?canvas=svg instead of Excalidraw, and keeps the choice", async ({ page }) => {
    await openBoard(page);
    await expect(page.locator(".excalidraw")).toHaveCount(0);
    await page.goto("/");
    await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
    await page.goto("/?canvas=excalidraw");
    await expect(page.locator("#canvas-region .excalidraw")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".mc-board")).toHaveCount(0);
  });

  test("the zoom buttons change the percentage", async ({ page }) => {
    await openBoard(page);
    await expect(zoomPercent(page)).toContainText("100%");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoomPercent(page)).toContainText("125%");
    await expect.poll(async () => (await view(page)).s).toBeCloseTo(1.25);
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(zoomPercent(page)).toContainText("80%");
    await zoomPercent(page).click();
    await expect(zoomPercent(page)).toContainText("100%");
  });

  test("Ctrl + scroll zooms around the pointer; scrolling pans", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(0, 120);
    await expect.poll(async () => (await view(page)).ty).toBe(-120);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect(zoomPercent(page)).toContainText("122%");
    // The point under the pointer stayed under it.
    const v = await view(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    const local = { x: middle.x - box.x, y: middle.y - box.y };
    expect((local.y - v.ty) / v.s).toBeCloseTo(local.y + 120, 3);
    expect((local.x - v.tx) / v.s).toBeCloseTo(local.x, 3);
  });

  test("dragging the empty board pans it", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x + 80, middle.y + 40, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => view(page)).toEqual({ tx: 80, ty: 40, s: 1 });
  });

  test("F6 reaches the board, and arrow keys pan it", async ({ page }) => {
    await openBoard(page);
    await page.locator("header button").first().focus();
    await page.keyboard.press("F6");
    await expect(page.locator(".mc-board")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => view(page)).toEqual({ tx: -60, ty: -240, s: 1 });
  });

  test("two fingers pinch to zoom around them", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    const board = page.locator(".mc-board");
    const touch = (type: string, pointerId: number, dx: number) =>
      board.dispatchEvent(type, {
        pointerId,
        pointerType: "touch",
        isPrimary: pointerId === 1,
        bubbles: true,
        cancelable: true,
        clientX: middle.x + dx,
        clientY: middle.y,
      });
    await touch("pointerdown", 1, -100);
    await touch("pointerdown", 2, 100);
    for (const spread of [130, 160, 200, 250, 300]) {
      await touch("pointermove", 1, -spread);
      await touch("pointermove", 2, spread);
    }
    await touch("pointerup", 1, -300);
    await touch("pointerup", 2, 300);
    // Zooming starts past the threshold (260 pixels apart) and follows the fingers from there: 600 / 260.
    await expect(zoomPercent(page)).toContainText("231%");
    const v = await view(page);
    const box = (await board.boundingBox())!;
    const local = { x: middle.x - box.x, y: middle.y - box.y };
    expect((local.x - v.tx) / v.s).toBeCloseTo(local.x, 3);
    expect((local.y - v.ty) / v.s).toBeCloseTo(local.y, 3);
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe: the empty board, ${theme} theme`, async ({ page }, testInfo) => {
      await page.goto("/");
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t, canvas: "svg" }, version: 3 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
      await expectAccessible(page, testInfo, `svg-board-${theme}`);
    });
  }
});
