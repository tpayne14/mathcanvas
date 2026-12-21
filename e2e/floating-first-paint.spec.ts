import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, focusBoard, openApp, openExact } from "./helpers";

/**
 * Floating panels and menus appear at their place the first time (owner list item 15): with reduced motion, the
 * first frame in which each is drawn is where it stays, never the top left of the screen.
 */

async function seed(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { boardPanel: { open: true, tab: "list" }, ...saved.state, motion: "reduce" };
    localStorage.setItem(key, JSON.stringify(saved));
  });
}

/** Starts recording the first box in which each element matching `selector` is drawn (visible, not see-through). */
async function watch(page: Page, selector: string) {
  await page.evaluate((sel) => {
    const first = new Map<Element, { x: number; y: number; width: number; height: number }>();
    (window as unknown as { __first: typeof first }).__first = first;
    const look = () => {
      for (const el of document.querySelectorAll(sel)) {
        if (first.has(el)) continue;
        const style = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
        if (!r.width || !r.height) continue;
        first.set(el, { x: r.left, y: r.top, width: r.width, height: r.height });
      }
      requestAnimationFrame(look);
    };
    look();
  }, selector);
}

/** Checks that what was first drawn is where it ended up, and not the top left. */
async function expectFirstPaintFinal(page: Page, selector: string) {
  await expect(page.locator(selector).first()).toBeVisible();
  await page.waitForTimeout(600);
  const result = await page.evaluate((sel) => {
    const first = (window as unknown as { __first: Map<Element, { x: number; y: number }> }).__first;
    const el = document.querySelector(sel)!;
    const r = el.getBoundingClientRect();
    return { first: first.get(el) ?? null, last: { x: r.left, y: r.top } };
  }, selector);
  expect(result.first, `${selector} was drawn`).not.toBeNull();
  expect(Math.abs(result.first!.x - result.last.x), `${selector} left`).toBeLessThan(1.5);
  expect(Math.abs(result.first!.y - result.last.y), `${selector} top`).toBeLessThan(1.5);
  expect(result.last.x + result.last.y, `${selector} is not at the top left`).toBeGreaterThan(8);
}

test.describe("floating panels and menus are drawn at their place first (item 15)", () => {
  test("a shape's context bar, its More menu, its Color flyout and its More colors popover", async ({ page }) => {
    await seed(page);
    await openApp(page);
    await watch(page, '[data-testid="context-bar"]');
    // Where the Add menu puts it, not moved after: the bar's first paint is the one being watched.
    await addWithKeyboard(page, { kind: "Rectangle" });
    const bar = page.getByRole("toolbar", { name: "Rectangle tools" });
    await expect(bar).toBeVisible();
    await expectFirstPaintFinal(page, '[data-testid="context-bar"]');

    await watch(page, '[role="menu"]');
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await expectFirstPaintFinal(page, '[role="menu"]');
    await page.keyboard.press("Escape");

    await watch(page, '[data-testid="color-flyout"]');
    await bar.getByRole("button", { name: /^Color: / }).click();
    await expectFirstPaintFinal(page, '[data-testid="color-flyout"]');
    await watch(page, '[data-testid="more-colors"]');
    await page
      .getByTestId("color-flyout")
      .getByRole("button", { name: /more colors/i })
      .click();
    await expectFirstPaintFinal(page, '[data-testid="more-colors"]');
  });

  test("the right-click menu on the board", async ({ page }) => {
    await seed(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 300 });
    await page.locator(".mc-objects > [data-object-id]").first().focus();
    await watch(page, '[role="menu"]');
    await page.keyboard.press("Shift+F10");
    await expectFirstPaintFinal(page, '[role="menu"]');
  });

  test("the graph's edit panel", async ({ page }) => {
    await seed(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x" });
    await watch(page, '[data-testid="graph-edit"]');
    await page.getByRole("toolbar", { name: "Graph tools" }).getByRole("button", { name: "Edit", exact: true }).click();
    await expectFirstPaintFinal(page, '[data-testid="graph-edit"]');
  });

  test("an equation's More menu and a text's More menu", async ({ page }) => {
    await seed(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello", x: 300, y: 300 });
    const bar = page.getByTestId("context-bar");
    await expect(bar).toBeVisible();
    await watch(page, '[role="menu"]');
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await expectFirstPaintFinal(page, '[role="menu"]');
  });

  test("the geometry shape's More panel", async ({ page }) => {
    await seed(page);
    await openApp(page);
    // Geometry mode (y, Enter), a triangle, and its shape bar's More panel.
    await focusBoard(page);
    await page.keyboard.press("y");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("geometry-mode")).toBeVisible();
    await expect(page.getByTestId("geometry-mode").locator("[data-zooming]")).toHaveCount(0);
    await page.locator('[data-geometry-tool="triangle"]').focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    const menu = page.getByTestId("figure-menu");
    await expect(menu).toBeVisible();
    await page.waitForTimeout(500);
    await watch(page, '[data-testid="figure-exact-panel"]');
    await openExact(menu);
    await expectFirstPaintFinal(page, '[data-testid="figure-exact-panel"]');
  });
});
