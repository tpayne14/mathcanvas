import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardView, openApp } from "./helpers";

/** Phone screens (the owner's report from an iPhone, 5 December 2026): the editors that open over the board fit, and touch moves the board. */

const PHONE = { width: 390, height: 844 };

type Touch = { x: number; y: number };
async function touches(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (type: "touchStart" | "touchMove" | "touchEnd", points: Touch[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
}

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("Geometry's header and shapes are each one row that scrolls sideways, leaving room for the figure", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(195, 500);
    await expect(page.getByRole("heading", { name: /^Geometry:/ })).toBeVisible();
    const sidebar = page.getByTestId("geometry-sidebar");
    const bar = await sidebar.evaluate((el) => ({
      scrolls: el.scrollWidth > el.clientWidth,
      height: el.getBoundingClientRect().height,
    }));
    expect(bar.scrolls).toBe(true);
    expect(bar.height).toBeLessThan(130);
    const header = (await page.locator("header").filter({ hasText: "Geometry:" }).boundingBox())!;
    expect(header.height).toBeLessThan(150);
    // The figure is as wide as the phone, so what matters is the room between the header and the shapes.
    const shapes = (await sidebar.boundingBox())!;
    expect(shapes.y - (header.y + header.height)).toBeGreaterThan(400);
  });

  test("the box being typed in while solving stays above the math keyboard", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "5x=30", x: 20, y: 20 });
    await page
      .getByRole("toolbar", { name: /tools$/ })
      .getByRole("button", { name: "Solve step by step" })
      .click();
    const field = page.getByTestId("solve-steps").locator("math-field");
    await expect(field).toBeVisible();
    await page.evaluate(() =>
      (window as unknown as { mathVirtualKeyboard?: { show(): void } }).mathVirtualKeyboard?.show(),
    );
    await expect(page.locator(".ML__keyboard .MLK__plate").first()).toBeVisible();
    const keyboardTop = (await page.locator(".ML__keyboard .MLK__plate").first().boundingBox())!.y;
    await expect
      .poll(async () => (await field.boundingBox())!.y + (await field.boundingBox())!.height)
      .toBeLessThan(keyboardTop);
  });

  test("two fingers going the same way pan the board, even when one sets off first", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Rectangle", exact: true }).tap();
    const before = await boardView(page);
    // Two fingers 100 px apart; the left one gets 40 px ahead before the right one moves.
    const a = { x: 150, y: 400 };
    const b = { x: 250, y: 400 };
    const touch = await touches(page);
    await touch("touchStart", [a, b]);
    await touch("touchMove", [{ x: a.x, y: a.y + 40 }, b]);
    await touch("touchMove", [
      { x: a.x, y: a.y + 80 },
      { x: b.x, y: b.y + 40 },
    ]);
    await touch("touchMove", [
      { x: a.x, y: a.y + 160 },
      { x: b.x, y: b.y + 120 },
    ]);
    await touch("touchEnd", []);
    const after = await boardView(page);
    expect(after.zoom).toBeCloseTo(before.zoom, 5);
    expect(after.scrollY).not.toBeCloseTo(before.scrollY, 0);
  });
});
