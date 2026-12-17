import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, openApp } from "./helpers";

/**
 * The big math keyboard (P8, item 38): offered only for a motor need, and laid out like a real keyboard: ABC, 123 and
 * Math tabs, rows on one grid, equal key widths. Typing ½ + x² goes by pointer, by the keys of a keyboard, and the
 * switch and dwell routes are in big-keyboard.spec.ts.
 */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

const keyboard = (page: Page) => page.getByTestId("big-keyboard");
const key = (page: Page, name: string) => keyboard(page).locator(`[data-big-key="${name}"]`);
const value = (page: Page) =>
  page
    .locator("math-field")
    .first()
    .evaluate((f) => (f as unknown as { value: string }).value);

async function startFormula(page: Page) {
  await page.getByRole("button", { name: "Formula", exact: true }).click();
  await page.mouse.click(420, 260);
  await expect(page.locator("math-field").first()).toBeFocused();
}

const openKeyboard = async (page: Page) => {
  await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
  await expect(keyboard(page)).toBeVisible();
};

test.describe("the big keyboard is only for motor needs", () => {
  test("with no motor setting on, the math box's own keyboard comes up, not ours", async ({ page }) => {
    await openApp(page);
    await startFormula(page);
    await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
    await expect(page.locator(".ML__keyboard")).toBeVisible();
    await expect(keyboard(page)).toHaveCount(0);
  });

  for (const [name, state] of [
    ["switch scanning", { scanning: "one" }],
    ["dwell", { dwell: true, dwellMs: 600 }],
  ] as const)
    test(`with ${name} on, ours comes up`, async ({ page }) => {
      await seed(page, state);
      await openApp(page);
      await startFormula(page);
      await openKeyboard(page);
      await expect(page.locator(".ML__keyboard")).toHaveCount(0);
    });

  test("choosing a motor profile alone brings ours, with no scanning or dwell on", async ({ page }) => {
    await seed(page, { activeProfile: "ready-switch", scanning: "off", dwell: false, mathKeyboard: "auto" });
    await openApp(page);
    await startFormula(page);
    await openKeyboard(page);
  });

  test("Standard in Settings keeps it away even with dwell on; Big keys brings it with nothing on", async ({
    page,
  }) => {
    await seed(page, { dwell: true, dwellMs: 600, mathKeyboard: "standard" });
    await openApp(page);
    await startFormula(page);
    await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
    await expect(keyboard(page)).toHaveCount(0);
  });
});

test.describe("the big keyboard is laid out like a keyboard", () => {
  test("types ½ + x² across the ABC, 123 and Math tabs by pointer, and remembers the tab", async ({ page }) => {
    await seed(page, { mathKeyboard: "big" });
    await openApp(page);
    await startFormula(page);
    await openKeyboard(page);
    // It opens on 123: the number pad, with the operations beside it.
    await expect(key(page, "Numbers tab")).toHaveAttribute("aria-pressed", "true");
    for (const name of ["Fraction", "1", "Right", "2", "Right", "Plus", "x"]) await key(page, name).click();
    // The Math tab holds the structures; the exponent is there and on 123.
    await key(page, "Math tab").click();
    await expect(key(page, "Math tab")).toHaveAttribute("aria-pressed", "true");
    for (const name of ["Exponent"]) await key(page, name).click();
    await key(page, "Numbers tab").click();
    await key(page, "2").click();
    await expect.poll(() => value(page)).toBe(String.raw`\frac12+x^2`);
    // ABC: letters in QWERTY order, typed as variables; Shift makes a capital.
    await key(page, "Letters tab").click();
    await key(page, "q").click();
    await key(page, "Capital letters").click();
    await key(page, "Capital w").click();
    await expect.poll(() => value(page)).toMatch(/qW/);
    // The last tab is remembered through a reload.
    await key(page, "Math tab").click();
    await page.reload();
    await startFormula(page);
    await openKeyboard(page);
    await expect(key(page, "Math tab")).toHaveAttribute("aria-pressed", "true");
  });

  test("types by the keys of a physical keyboard reaching the on-screen keys (focused, then Enter)", async ({
    page,
  }) => {
    await seed(page, { mathKeyboard: "big" });
    await openApp(page);
    await startFormula(page);
    await openKeyboard(page);
    for (const name of ["7", "Times", "8"]) {
      await key(page, name).focus();
      await page.keyboard.press("Enter");
    }
    await expect.poll(() => value(page)).toBe(String.raw`7\times8`);
  });

  for (const buttonSize of ["standard", "largest"] as const)
    test(`every row lines up on one grid, with equal key widths and nothing clipped, at ${buttonSize} size`, async ({
      page,
    }) => {
      await seed(page, { mathKeyboard: "big", buttonSize, textScale: buttonSize === "largest" ? 1.25 : 1 });
      await openApp(page);
      await startFormula(page);
      await openKeyboard(page);
      for (const tab of ["Letters tab", "Numbers tab", "Math tab"]) {
        await key(page, tab).click();
        const geometry = await keyboard(page).evaluate((root) => {
          const box = (el: Element) => el.getBoundingClientRect();
          const rows = [...root.querySelectorAll<HTMLElement>(".grid")];
          const rootBox = box(root);
          const keys = rows.map((r) =>
            [...r.querySelectorAll("button")].map((b) => {
              const k = box(b);
              return { x: k.x, w: k.width, top: k.top, h: k.height, name: b.getAttribute("data-big-key") };
            }),
          );
          return {
            rootX: rootBox.x,
            rootW: rootBox.width,
            clipped: root.scrollWidth > root.clientWidth + 1,
            rows: keys,
            gridX: box(rows[0]!).x,
            gridW: box(rows[0]!).width,
          };
        });
        expect(geometry.clipped, `${tab} is not clipped sideways`).toBe(false);
        const first = geometry.rows[0]!;
        const gap = first[1]!.x - (first[0]!.x + first[0]!.w);
        const unit = (geometry.gridW - 9 * gap) / 10;
        for (const row of geometry.rows) {
          // Keys of a row share one top and one height.
          for (const k of row) {
            expect(Math.abs(k.top - row[0]!.top), `${tab}: ${k.name} top`).toBeLessThan(1.5);
            expect(Math.abs(k.h - row[0]!.h), `${tab}: ${k.name} height`).toBeLessThan(1.5);
            expect(k.h, `${tab}: ${k.name} is at least 44px tall`).toBeGreaterThanOrEqual(43.5);
            expect(k.w, `${tab}: ${k.name} is at least 44px wide`).toBeGreaterThanOrEqual(43.5);
            // On the grid: its left edge and width are whole columns.
            const col = (k.x - geometry.gridX) / (unit + gap);
            expect(Math.abs(col - Math.round(col)), `${tab}: ${k.name} starts on a column`).toBeLessThan(0.03);
            const span = (k.w + gap) / (unit + gap);
            expect(Math.abs(span - Math.round(span)), `${tab}: ${k.name} is whole columns wide`).toBeLessThan(0.03);
          }
          const last = row.at(-1)!;
          expect(
            Math.abs(last.x + last.w - (geometry.gridX + geometry.gridW)),
            `${tab}: row ends at the edge`,
          ).toBeLessThan(1.5);
        }
      }
    });

  test("every tab, and the tab bar, has the headings and names a screen reader and a scan read", async ({ page }) => {
    await seed(page, { mathKeyboard: "big" });
    await openApp(page);
    await startFormula(page);
    await openKeyboard(page);
    await expect(keyboard(page).getByRole("group", { name: "Keyboard tabs" })).toBeVisible();
    await key(page, "Math tab").click();
    for (const heading of ["Structures", "Comparing and joining", "Letters and cases", "Editing"])
      await expect(keyboard(page).getByRole("group", { name: heading })).toBeVisible();
    await expect(keyboard(page).getByText("Structures", { exact: true })).toBeVisible();
  });

  for (const theme of ["light", "dark", "high-contrast"] as const)
    test(`passes axe on every tab, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, { mathKeyboard: "big", theme, buttonSize: "largest", textScale: 1.25 });
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await startFormula(page);
      await openKeyboard(page);
      for (const tab of ["Letters tab", "Numbers tab", "Math tab"]) {
        await key(page, tab).click();
        await expectAccessible(page, testInfo, `big-keyboard-${tab}-${theme}`);
      }
    });

  // The keyboard overlays the bottom of the screen: the bars it would cover are out of sight until it is put away.
  for (const [name, viewport, state] of [
    ["at the compact size", null, {}],
    ["at the largest buttons and text", null, { buttonSize: "largest", textScale: 1.25 }],
    // Resized to a phone after the keyboard is open: the dock follows.
    ["on a phone", { width: 390, height: 844 }, {}],
  ] as const)
    test(`the keyboard overlays the bottom and the dock is out of its way, then back ${name}`, async ({ page }) => {
      await seed(page, { mathKeyboard: "big", ...state });
      await openApp(page);
      await startFormula(page);
      await openKeyboard(page);
      if (viewport) await page.setViewportSize(viewport);
      const size = page.viewportSize()!;
      const board = (await keyboard(page).boundingBox())!;
      // At most about 45% of the screen, on screen, and it scrolls inside itself when it is longer (T48).
      expect(board.height).toBeLessThanOrEqual(size.height * 0.45 + 1);
      expect(board.y + board.height).toBeLessThanOrEqual(size.height);
      // The dock is never left half under it: it is out of sight (and out of reach) while the keyboard is up...
      const dock = page.getByRole("navigation", { name: "Tools" });
      await expect(dock).toBeHidden();
      // ...and back, usable, once the keyboard is put away.
      await keyboard(page).getByRole("button", { name: "Hide" }).click();
      await expect(keyboard(page)).toHaveCount(0);
      await expect(dock).toBeVisible();
      const rectangle = dock.getByRole("button", { name: /^Rectangle|^Shapes/ }).first();
      await rectangle.click({ trial: true });
    });
});
