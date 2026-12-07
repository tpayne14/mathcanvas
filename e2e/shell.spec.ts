import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, openShell } from "./helpers";

/**
 * The new shell (Phase 1, step 2): the top bar, the tool dock, zoom and undo, and the List and Details drawers,
 * in the prototype's three layouts: a wide screen, a portrait phone and a phone held sideways.
 */

const LAYOUTS = [
  { name: "wide", width: 1280, height: 800, dock: "column", words: true },
  { name: "portrait phone", width: 390, height: 844, dock: "row", words: true },
  { name: "landscape phone", width: 844, height: 390, dock: "column", words: false },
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

        expect(bar.y).toBe(0);
        if (layout.dock === "column") {
          expect(dockBox.x).toBe(0);
          expect(dockBox.y).toBeGreaterThanOrEqual(bar.height - 1);
          expect(dockBox.height).toBeLessThanOrEqual(layout.height - bar.height + 1);
        } else {
          // A row along the bottom of the screen.
          expect(Math.round(dockBox.y + dockBox.height)).toBe(layout.height);
          expect(dockBox.width).toBe(layout.width);
        }
        expect(overlap(bar, dockBox)).toBe(false);
        expect(overlap(dockBox, zoom)).toBe(false);
        expect(overlap(dockBox, history)).toBe(false);
        expect(overlap(zoom, history)).toBe(false);
        expect(overlap(bar, zoom)).toBe(false);

        // Words: always under the tools' icons, except on a phone held sideways, where they're still the names.
        const select = page.getByRole("button", { name: "Select", exact: true });
        if (layout.words) await expect(select.getByText("Select")).toBeInViewport();
        else await expect(select.getByText("Select")).not.toBeInViewport();
        await expect(page.getByRole("button", { name: "What do you want to do?" })).toBeVisible();
        // The wordmark shows only when there is room.
        const wordmark = page.locator("header[data-canvas-bar=top] span[aria-hidden=true]", { hasText: "MathCanvas" });
        if (layout.width >= 1000) await expect(wordmark).toBeVisible();
        else await expect(wordmark).toHaveCount(0);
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

  test("the tools keep their names, keys and order, and the dock scrolls to reach them all", async ({ page }) => {
    await openShell(page);
    const names = await page
      .getByRole("group", { name: "Tools" })
      .getByRole("button")
      .evaluateAll((els) => els.map((el) => el.textContent?.trim()));
    expect(names).toEqual([
      "Select",
      "Pen",
      "Highlighter",
      "Text",
      "Formula",
      "Move",
      "Eraser",
      "Rectangle",
      "Oval",
      "Diamond",
      "Line",
      "Arrow",
      "Graph",
      "Number line",
      "Geometry",
      "Table",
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

  test("a new visitor starts with the List and Details drawers closed; each opens, closes and returns focus", async ({
    page,
  }) => {
    await openShell(page);
    const list = page.getByRole("button", { name: "List", exact: true });
    const details = page.getByRole("button", { name: "Details", exact: true });
    for (const button of [list, details]) await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#list-drawer")).toHaveCount(0);

    await list.click();
    await expect(page.getByRole("complementary", { name: "List" })).toBeVisible();
    await expect(page.locator("#outline-region")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#list-drawer")).toHaveCount(0);
    await expect(list).toBeFocused();

    await details.click();
    await expect(page.getByRole("complementary", { name: "Details" })).toBeVisible();
    await page.getByRole("complementary", { name: "Details" }).getByRole("button", { name: "Close" }).click();
    await expect(details).toBeFocused();
  });

  test("the Aa menu changes the text size, the button size and high contrast", async ({ page }) => {
    await openShell(page);
    await page.getByRole("button", { name: "Aa", exact: true }).click();
    await page.getByRole("button", { name: "Bigger text" }).click();
    await expect(page.locator("html")).toHaveCSS("--mc-text-scale", "1.25");
    await page.getByRole("switch", { name: "Accessible sizes" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "accessible");
    await page.getByRole("checkbox", { name: "Largest (64 px)" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
    await page.getByRole("switch", { name: "High contrast" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "high-contrast");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("switch", { name: "Accessible sizes" })).toHaveCount(0);
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`the shell passes axe in the ${theme} theme, with the drawers open`, async ({ page }, testInfo) => {
      await page.addInitScript((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 6 }));
      }, theme);
      await openShell(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expectAccessible(page, testInfo, `shell-${theme}`);
      await page.getByRole("button", { name: "List", exact: true }).click();
      await page.getByRole("button", { name: "Details", exact: true }).click();
      await expectAccessible(page, testInfo, `shell-drawers-${theme}`);
    });
  }
});
