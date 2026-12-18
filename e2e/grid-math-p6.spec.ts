import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, chooseFromMenu, expectAccessible, fakeSpeech, openApp } from "./helpers";
import type { GridMath } from "../src/doc/types";

/**
 * Grid math step P6 (roadmap 2.27): axe in every theme at the largest buttons over every state the track made (two rows
 * while writing and at rest, a widened term, a fraction row, a term picked up, read aloud box by box), and the
 * screenshots the design is checked against. Screenshots go to the scratchpad.
 */

const shots = "/tmp/claude-0/s/618840262453/scratchpad/track-p";
const blocks = async (page: Page) => (await boardObjects(page)).filter((o): o is GridMath => o.type === "gridMath");
const rows = (b: GridMath) => b.gridRows.map((r) => r.cells.map((c) => c.content));

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

async function writeAt(page: Page, x: number, y: number) {
  await page.mouse.click(x, y);
  await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
}

for (const theme of ["light", "dark", "high-contrast"] as const) {
  test.describe(`grid math, step P6, ${theme} theme at the largest buttons`, () => {
    test("every state of the track passes axe, and looks right", async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      await seed(page, { buttonSize: "largest", theme });
      await fakeSpeech(page);
      await openApp(page);
      await page.getByRole("button", { name: "Grid math", exact: true }).click();

      // Two rows while writing.
      await writeAt(page, 120, 340);
      await page.keyboard.type("2x+3=7");
      await page.keyboard.press("Enter");
      await page.keyboard.type("2x=4");
      await expect
        .poll(async () => (await blocks(page)).map(rows))
        .toEqual([
          [
            ["2x", "+", "3", "=", "7"],
            ["2x", "=", "4"],
          ],
        ]);
      await page.screenshot({ path: `${shots}/p6-two-rows-writing-${theme}.png` });
      await expectAccessible(page, testInfo, `p6-writing-${theme}`);

      // A term picked up, with the places it can go.
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Alt+m");
      await expect(page.getByTestId("grid-place")).toBeFocused();
      await page.screenshot({ path: `${shots}/p6-picked-up-${theme}.png` });
      await expectAccessible(page, testInfo, `p6-carrying-${theme}`);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("grid-place")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.locator(".mc-grid-editor")).toHaveCount(0);

      // A widened term, and a fraction row, in blocks of their own.
      await writeAt(page, 120, 540);
      await page.keyboard.type("-125x^2=1");
      await expect.poll(async () => (await blocks(page)).length).toBe(2);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await writeAt(page, 720, 540);
      await page.keyboard.type("1/2");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect.poll(async () => (await blocks(page)).length).toBe(3);
      await page.getByRole("button", { name: "Select", exact: true }).click();

      // At rest, the first block chosen with its bar over it.
      await page.mouse.click(140, 320);
      await expect(page.getByRole("toolbar", { name: "Grid math tools" })).toBeVisible();
      // The bar is placed, and wraps at the largest buttons, a moment after it appears.
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${shots}/p6-rest-${theme}.png` });
      await expectAccessible(page, testInfo, `p6-rest-${theme}`);

      // Read aloud, box by box.
      await page.getByRole("button", { name: "Read selected" }).click();
      await expect(page.getByTestId("grid-reading-box")).toBeVisible();
      await page.screenshot({ path: `${shots}/p6-reading-${theme}.png` });
      await expectAccessible(page, testInfo, `p6-reading-${theme}`);
    });
  });
}

test.describe("grid math, step P6: print", () => {
  test("a block prints as its faint boxes and its writing, checked in the print preview", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __prints: number };
      w.__prints = 0;
      window.print = () => {
        w.__prints++;
      };
    });
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await writeAt(page, 200, 280);
    await page.keyboard.type("2x+3=7");
    await page.keyboard.press("Enter");
    await page.keyboard.type("2x=4");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await writeAt(page, 200, 480);
    await page.keyboard.type("-125x^2=1");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await chooseFromMenu(page, "Print or save as PDF");
    await page
      .getByRole("dialog", { name: "Print or save as PDF" })
      .getByRole("button", { name: /^This page/ })
      .click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);
    await page.emulateMedia({ media: "print" });
    await page.screenshot({ path: `${shots}/p6-print.png` });
    await page.emulateMedia({ media: "screen" });
  });
});
