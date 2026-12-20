import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardPanelButton, expectAccessible, openShell } from "./helpers";

/**
 * The new shell (Phase 1, step 2): the top bar, the tool dock, zoom and undo, and the Board panel,
 * in the prototype's three layouts: a wide screen, a portrait phone and a phone held sideways.
 */

const LAYOUTS = [
  { name: "wide", width: 1280, height: 800, scrolls: false },
  { name: "portrait phone", width: 390, height: 844, scrolls: true },
  { name: "landscape phone", width: 844, height: 390, scrolls: false },
] as const;

const box = async (locator: Locator) => (await locator.boundingBox())!;
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Every visible button, link and switch in the shell's own bars, as [name, box]. */
async function controls(page: Page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "header[data-canvas-bar=top] button, nav[aria-label=Tools] button, [data-canvas-bar=bottom] button, [role=group][aria-label=Zoom] button",
      ),
    ]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "",
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
        };
      })
      .filter((c) => c.width > 0 && c.height > 0),
  );
}

test.describe("the shell", () => {
  for (const layout of LAYOUTS) {
    test.describe(layout.name, () => {
      test.use({ viewport: { width: layout.width, height: layout.height } });

      test("the top bar, dock and zoom are laid out as the prototype says", async ({ page }) => {
        await openShell(page);
        const bar = await box(page.locator("header[data-canvas-bar=top]"));
        const dock = page.getByRole("navigation", { name: "Tools" });
        const dockBox = await box(dock);
        const zoom = await box(page.getByRole("group", { name: "Zoom" }));
        const history = await box(page.getByRole("group", { name: "History" }));

        // The top corners float 8 px in from the screen's edge.
        expect(bar.y).toBe(8);
        // The dock is one island at the bottom center on every layout, clear of the screen's edge.
        expect(dockBox.y + dockBox.height).toBeLessThanOrEqual(layout.height);
        expect(dockBox.y).toBeGreaterThan(layout.height / 2);
        expect(Math.abs(dockBox.x + dockBox.width / 2 - layout.width / 2)).toBeLessThanOrEqual(2);
        // It scrolls sideways only where it doesn't fit.
        const scrolls = await dock.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
        expect(scrolls).toBe(layout.scrolls);
        expect(overlap(bar, dockBox)).toBe(false);
        expect(overlap(dockBox, zoom)).toBe(false);
        expect(overlap(dockBox, history)).toBe(false);
        expect(overlap(zoom, history)).toBe(false);
        expect(overlap(bar, zoom)).toBe(false);

        // Compact: icons only, named by a tooltip.
        const select = page.getByRole("button", { name: "Select", exact: true });
        await expect(select.getByText("Select")).not.toBeInViewport();
        // The command field is there (on a portrait phone it is a search icon first).
        await expect(
          page
            .getByRole("combobox", { name: "What would you like to do?" })
            .or(page.getByRole("button", { name: "What would you like to do?" })),
        ).toBeVisible();
      });

      test("every control is at least 40 px (compact), and no two overlap", async ({ page }) => {
        await openShell(page);
        const all = await controls(page);
        expect(all.length).toBeGreaterThan(20);
        for (const c of all) {
          expect(c.width, `${c.name} width`).toBeGreaterThanOrEqual(40);
          expect(c.height, `${c.name} height`).toBeGreaterThanOrEqual(40);
        }
        for (const [i, a] of all.entries()) {
          for (const b of all.slice(i + 1)) {
            expect(overlap(a, b), `${a.name} and ${b.name} overlap`).toBe(false);
          }
        }
      });
    });
  }

  test("the top bar's settings button is a gear, and the zoom and history bars stand vertically", async ({ page }) => {
    await openShell(page);
    const gear = page.getByRole("button", { name: "Settings", exact: true });
    await expect(gear).toBeVisible();
    await expect(gear.locator("svg")).toHaveCount(1);
    await expect(gear).not.toContainText("Aa");

    for (const name of ["Zoom", "History"]) {
      const buttons = page.getByRole("group", { name, exact: true }).getByRole("button");
      const count = await buttons.count();
      expect(count).toBeGreaterThanOrEqual(2);
      const first = (await buttons.first().boundingBox())!;
      const last = (await buttons.nth(count - 1).boundingBox())!;
      expect(last.y, `${name} stands vertically`).toBeGreaterThan(first.y + first.height - 1);
      expect(Math.abs(last.x - first.x), `${name} is one column`).toBeLessThanOrEqual(first.width);
    }
  });

  test("the tools keep their names, keys and order, and the dock scrolls to reach them all", async ({ page }) => {
    await openShell(page);
    const names = await page
      .getByRole("group", { name: "Tools" })
      .getByRole("button")
      .evaluateAll((els) => els.map((el) => el.textContent?.trim()));
    expect(names).toEqual([
      "Select",
      "Move",
      "Pen",
      "Highlighter",
      "Eraser",
      "Shapes",
      "Text",
      "Formula",
      "Graph",
      "Number line",
      "Geometry",
      "Table",
      "Grid math",
      "Add object",
    ]);
    // A tool far down the dock is chosen by pressing it, and by its letter.
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await expect(page.getByRole("button", { name: "Table", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await page.locator("#canvas-region").focus();
    await page.keyboard.press("r");
    await expect(page.getByRole("button", { name: "Rectangle", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("a new visitor starts with the Board panel closed; it opens on the List, closes and returns focus", async ({
    page,
  }) => {
    await openShell(page);
    const button = boardPanelButton(page);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#board-panel")).toHaveCount(0);

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("complementary", { name: "Board" })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^List/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#outline-region")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#board-panel")).toHaveCount(0);
    await expect(button).toBeFocused();

    // It comes back on the tab it was on; Details has its own tab, and Close puts focus back on the button.
    await button.click();
    await page.getByRole("tab", { name: "Details" }).click();
    await page.getByRole("complementary", { name: "Board" }).getByRole("button", { name: "Close" }).click();
    await expect(button).toBeFocused();
    await button.click();
    await expect(page.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
  });

  test("the Aa menu changes the text size, the button size and high contrast", async ({ page }) => {
    await openShell(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Bigger text" }).click();
    await expect(page.locator("html")).toHaveCSS("--mc-text-scale", "1.25");
    await page.getByRole("switch", { name: "Accessible sizes" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "accessible");
    await page.getByRole("checkbox", { name: "Largest (64 px)" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
    await page.getByRole("radio", { name: "High contrast" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "high-contrast");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("switch", { name: "Accessible sizes" })).toHaveCount(0);
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`the shell passes axe in the ${theme} theme, with the Board panel open`, async ({ page }, testInfo) => {
      await page.addInitScript((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 6 }));
      }, theme);
      await openShell(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expectAccessible(page, testInfo, `shell-${theme}`);
      await boardPanelButton(page).click();
      await expectAccessible(page, testInfo, `shell-list-${theme}`);
      await page.getByRole("tab", { name: "Details" }).click();
      await expectAccessible(page, testInfo, `shell-drawers-${theme}`);
    });
  }
});
