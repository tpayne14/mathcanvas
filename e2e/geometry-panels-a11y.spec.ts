import { expect, test } from "./test";
import { expectAccessible, openApp, openFlyout, openMoreShapes, openSnapPanel } from "./helpers";

const THEMES = ["light", "dark", "high-contrast"] as const;
const SIZES = [
  ["compact", 40],
  ["largest", 64],
] as const;

for (const theme of THEMES) {
  for (const [buttonSize, min] of SIZES) {
    test.describe(`Geometry panels, ${theme} theme, ${buttonSize} buttons`, () => {
      test.beforeEach(async ({ page }) => {
        await page.addInitScript(
          ([t, b]) =>
            localStorage.setItem(
              "mathcanvas-settings",
              JSON.stringify({ state: { theme: t, buttonSize: b }, version: 3 }),
            ),
          [theme, buttonSize],
        );
        await openApp(page);
        await page.getByRole("button", { name: "Geometry", exact: true }).click();
        await page.mouse.click(420, 420);
        await expect(page.getByTestId("geometry-mode")).toBeVisible();
        await expect(page.getByTestId("geometry-mode").locator("[data-zooming]")).toHaveCount(0);
      });

      test("Snap and labels is axe-clean, its text size segments are big enough and fit", async ({
        page,
      }, testInfo) => {
        await openSnapPanel(page);
        await expectAccessible(page, testInfo, `snap-${theme}-${buttonSize}`);
        const panel = page.getByTestId("snap-panel");
        const box = (await panel.boundingBox())!;
        for (const radio of await page.getByTestId("geometry-text-size").getByRole("radio").all()) {
          const r = (await radio.boundingBox())!;
          expect(r.height).toBeGreaterThanOrEqual(min - 0.5);
          expect(r.x).toBeGreaterThanOrEqual(box.x - 0.5);
          expect(r.x + r.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
        }
        expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      });

      test("More shapes is axe-clean on each tab, with tiles big enough and inside the panel", async ({
        page,
      }, testInfo) => {
        await openMoreShapes(page);
        const panel = page.getByTestId("more-shapes");
        await expect(panel).toBeVisible();
        for (const tab of ["Triangles", "Quadrilaterals", "Polygons"]) {
          await panel.getByRole("radio", { name: tab }).click();
          await expectAccessible(page, testInfo, `more-shapes-${tab}-${theme}-${buttonSize}`);
          const box = (await panel.boundingBox())!;
          for (const tile of await panel.locator("[data-preset]").all()) {
            const r = (await tile.boundingBox())!;
            expect(r.height).toBeGreaterThanOrEqual(min - 0.5);
            expect(r.width).toBeGreaterThanOrEqual(min - 0.5);
            expect(r.x).toBeGreaterThanOrEqual(box.x - 0.5);
            expect(r.x + r.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
          }
          expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        }
      });

      test("the Constructions flyout is axe-clean", async ({ page }, testInfo) => {
        const menu = await openFlyout(page, "Constructions");
        await expect(menu).toBeVisible();
        await expectAccessible(page, testInfo, `constructions-${theme}-${buttonSize}`);
      });
    });
  }
}
