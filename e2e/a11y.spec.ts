import { expect, test } from "@playwright/test";
import { addWithKeyboard, expectAccessible, openApp, outlineItems } from "./helpers";

const THEMES = ["light", "dark", "high-contrast"] as const;

async function setTheme(page: import("@playwright/test").Page, theme: (typeof THEMES)[number]) {
  await page.evaluate((t) => {
    localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
  }, theme);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

test.describe("axe: no serious or critical violations", () => {
  for (const theme of THEMES) {
    test(`empty board, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await expectAccessible(page, testInfo, `empty-${theme}`);
    });

    test(`board with objects and details, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Text", text: "2x + 3 = 7" });
      await addWithKeyboard(page, { kind: "Rectangle", text: "Area", x: 50, y: 300 });
      await addWithKeyboard(page, { kind: "Arrow" });
      await expect(outlineItems(page)).toHaveCount(3);
      await outlineItems(page).nth(1).click();
      await expect(page.getByRole("heading", { name: /^Details: Rectangle 1/ })).toBeVisible();
      await expectAccessible(page, testInfo, `objects-${theme}`);
    });

    test(`equations and graphs with their editors, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Equation", latex: "x^2+3x=10", x: 0, y: 0 });
      await expect(page.locator("#details-region math-field")).toBeVisible();
      await expectAccessible(page, testInfo, `equation-${theme}`);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 300, y: 0 });
      await page.getByRole("button", { name: "Add point" }).click();
      await expect(page.getByRole("slider", { name: /^m =/ })).toBeVisible();
      await expectAccessible(page, testInfo, `graph-${theme}`);
    });
  }

  test("math keyboard open in the Add dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await page.getByRole("radio", { name: "Equation" }).check();
    await page.getByRole("button", { name: "Math keyboard for Equation" }).click();
    await expect(page.locator("dialog .ML__keyboard .MLK__plate")).toBeVisible();
    await expectAccessible(page, testInfo, "math-keyboard");
  });

  test("Add object dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(page.getByRole("dialog", { name: "Add object" })).toBeVisible();
    await page.getByRole("radio", { name: "Arrow" }).check();
    await expectAccessible(page, testInfo, "add-dialog");
  });

  test("Settings dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expectAccessible(page, testInfo, "settings-dialog");
  });

  test("phone-sized screen", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Ellipse" });
    await expectAccessible(page, testInfo, "phone");
  });
});

test.describe("layout and targets", () => {
  test("every visible button and option is at least 44 by 44 pixels", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello" });
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "button, [role=option], select, input:not([type=radio]):not([type=file]), textarea, label:has(input[type=radio])",
        ),
      ]
        .filter((el) => !el.closest(".excalidraw"))
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44))
        .map(
          ({ el, r }) =>
            `${el.tagName} "${el.textContent?.trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`,
        ),
    );
    expect(small).toEqual([]);
  });

  for (const width of [1280, 375]) {
    test(`text at 200% reflows without sideways scrolling at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openApp(page);
      await page.evaluate(() =>
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { textScale: 2 }, version: 1 })),
      );
      await page.reload();
      await expect(page.locator("html")).toHaveCSS("font-size", "32px");
      await addWithKeyboard(page, { kind: "Rectangle", text: "A long label to wrap" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("follows the device's dark and reduced-motion preferences", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  });
});
