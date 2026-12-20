import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  openApp,
  openExact,
  openFlyout,
  openShapeMenu,
  zoomSettled,
} from "./helpers";

/** Bugs found by the UI audit of 20 December 2026. */

const mode = (page: Page) => page.getByTestId("geometry-mode");

async function newGeometry(page: Page) {
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
  await zoomSettled(page);
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

test.describe("Add object dialog", () => {
  test("reopened, the chosen tile, the focused tile and the button's words agree", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Table" });
    await page.getByRole("button", { name: "Add object" }).click();
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(1);
    await expect(dialog.getByRole("radio", { name: "Text", exact: true })).toBeChecked();
    await expect(dialog.getByRole("button", { name: "Add the text" })).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "Text", exact: true })).toBeFocused();
    await dialog.getByRole("radio", { name: "Table", exact: true }).click();
    await expect(dialog.getByRole("button", { name: "Add the table" })).toBeVisible();
  });
});

test.describe("Geometry and tile editors", () => {
  test("no board handle shows in Geometry mode, and the hint sits on a solid strip", async ({ page }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    await expect(page.locator(".mc-handle-dot:visible")).toHaveCount(0);
    await expect(page.locator(".mc-handles").first()).toBeHidden();
    await expect(page.getByTestId("mode-hint-strip")).toHaveCSS("background-color", /rgb/);
    await expectAccessible(page, testInfo, "geometry-hint");
  });

  test("the tiles editor has no lone 0, and the hint has a strip", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
    await page
      .getByRole("toolbar", { name: "Algebra tiles tools" })
      .getByRole("button", { name: "Edit tiles" })
      .click();
    await expect(page.getByTestId("tile-mode")).toBeVisible();
    await expect(page.getByTestId("tile-sum")).toHaveCount(0);
    await expect(page.getByTestId("mode-hint-strip")).toBeVisible();
    await expect(page.locator(".mc-handle-dot:visible")).toHaveCount(0);
  });

  for (const theme of ["light", "dark", "high-contrast"]) {
    test(`the hint reaches contrast in the ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
      await page
        .getByRole("toolbar", { name: "Algebra tiles tools" })
        .getByRole("button", { name: "Edit tiles" })
        .click();
      await expect(page.getByTestId("tile-mode")).toBeVisible();
      await page.waitForTimeout(800);
      await expectAccessible(page, testInfo, `tiles-hint-${theme}`);
    });
  }
});

test("right-click offers Flip for a shape but not for a graph", async ({ page }) => {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", x: 100, y: 100 });
  await page.keyboard.press("Escape");
  await page.mouse.click(300, 300, { button: "right" });
  await expect(page.getByRole("menuitem", { name: "Duplicate" }).first()).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Flip horizontal" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Flip vertical" })).toHaveCount(0);
});

test.describe("Geometry menus", () => {
  test("the shape bar's Style menu and Exact panel fit the window, their last row reachable", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    const plot = (await page.getByTestId("geometry-plot").boundingBox())!;
    const from = await page.locator('[data-geometry-tool="triangle"]').boundingBox();
    await drag(
      page,
      { x: from!.x + from!.width / 2, y: from!.y + from!.height / 2 },
      { x: plot.x + (4 / 12) * plot.width, y: plot.y + ((8.5 - 4) / 9) * plot.height },
    );
    const body = (await page
      .locator("[data-handle]")
      .and(page.getByRole("button", { name: /^Triangle ABC, the whole shape/ }))
      .boundingBox())!;
    await page.mouse.click(body.x + body.width / 2, body.y + body.height / 2);
    const menu = page.getByTestId("figure-menu");
    await expect(menu).toBeVisible();
    const bar = (await menu.boundingBox())!;
    const height = page.viewportSize()!.height;
    const list = await openShapeMenu(menu, "Style");
    await expect(list).toBeVisible();
    const box = (await list.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    // Not over the bar it hangs from.
    expect(box.y >= bar.y + bar.height - 1 || box.y + box.height <= bar.y + 1).toBe(true);
    // Scrolled to the end, the last row is wholly inside the menu.
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const last = (await list.locator(":scope > [role^=menuitem]").last().boundingBox())!;
    const after = (await list.boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(after.y + after.height + 1);
    await page.keyboard.press("Escape");
    // The Exact panel too: inside the window, its last section reachable.
    const panel = await openExact(menu);
    const pbox = (await panel.boundingBox())!;
    expect(pbox.y).toBeGreaterThanOrEqual(0);
    expect(pbox.y + pbox.height).toBeLessThanOrEqual(height);
    await panel.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const lastSection = (await panel.locator("section").last().boundingBox())!;
    const pafter = (await panel.boundingBox())!;
    expect(lastSection.y + lastSection.height).toBeLessThanOrEqual(pafter.y + pafter.height + 1);
  });

  test("a dock button's tooltip hides while its flyout is open", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    // Focus by keyboard, so the tooltip shows, then open the menu with ArrowUp.
    const button = page.getByRole("button", { name: /^Constructions: / });
    await button.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await expect(page.getByRole("tooltip")).toBeVisible();
    const menu = await openFlyout(page, "Constructions");
    await expect(menu).toBeVisible();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(menu.getByRole("menuitemradio").last()).toBeVisible();
  });
});
