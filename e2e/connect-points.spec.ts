import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, expectAccessible, openApp } from "./helpers";

/** Attachment points and tap to connect (Track N, step N2). */

async function tableAndGraph(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.mouse.click(760, 400);
  const editor = page.locator(".mc-table-editor");
  await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
  await page.keyboard.type("2");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x: 0, y: 0 });
  const objects = await boardObjects(page);
  return {
    graph: objects.find((o) => o.type === "graph")!.id,
    table: objects.find((o) => o.type === "table")!.id,
  };
}

async function showEquations(page: Page) {
  await page.getByRole("toolbar", { name: "Graph tools" }).getByRole("button", { name: "More", exact: true }).click();
  // Pressed by key: at the largest buttons the floating bar can sit over the menu.
  await page.getByRole("menuitem", { name: "Show equations" }).focus();
  await page.keyboard.press("Enter");
}

/** What the table shows in its cells, filled ones included. */
const shown = (page: Page, table: string) => page.locator(`[data-object-id="${table}"] text`);

test.describe("attachment points", () => {
  test("tap a function's point, then a table column's point, and the column is filled from it", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    // Only the selected object shows its points; the function rows come with Show equations.
    await expect(page.getByRole("button", { name: /output: y=2x/ })).toHaveCount(0);
    await showEquations(page);
    const row = page.getByRole("button", { name: /Graph.*function 1, output/ });
    await expect(row).toBeVisible();
    await row.click();
    // While a connection is made, every end is shown and the ones that fit say so.
    await expect(page.getByTestId("key-hint")).toContainText("Tap the other end");
    const column = page.getByRole("button", { name: /Table.*column y, connect here/ });
    await expect(column).toBeVisible();
    await column.click();
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
  });

  test("Escape cancels a connection that was started", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("key-hint")).not.toContainText("Tap the other end");
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(0);
  });

  test("by keyboard: Tab to a point, Enter, Tab to the other, Enter", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await showEquations(page);
    const row = page.getByRole("button", { name: /Graph.*function 1, output/ });
    await row.focus();
    await page.keyboard.press("Enter");
    const column = page.getByRole("button", { name: /Table.*column y, connect here/ });
    await column.focus();
    await page.keyboard.press("Enter");
    await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1);
  });
});

async function tableAndGraphDwell(page: Page) {
  await page.addInitScript(() => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":17}');
    saved.state = { ...saved.state, dwell: true, dwellMs: 500, scanning: "off" };
    localStorage.setItem(k, JSON.stringify(saved));
  });
  const { table } = await tableAndGraph(page);
  await showEquations(page);
  const rest = async (el: Locator) => {
    await expect(el).toBeVisible();
    await page.mouse.move(2, 698);
    const box = (await el.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  await rest(page.getByRole("button", { name: /Graph.*function 1, output/ }));
  await expect(page.getByTestId("key-hint")).toContainText("Tap the other end", { timeout: 15_000 });
  await rest(page.getByRole("button", { name: /Table.*column y, connect here/ }));
  await expect(shown(page, table).filter({ hasText: /^4$/ })).toHaveCount(1, { timeout: 15_000 });
}

test.describe("attachment points with dwell only", () => {
  test("a point is chosen by resting on it, then the other, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await tableAndGraphDwell(page);
  });
});

test.describe("attachment points accessibility", () => {
  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with points shown and a connection started, ${theme} theme`, async ({ page }, testInfo) => {
      await page.addInitScript(
        (values) => {
          const k = "mathcanvas-settings";
          const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":17}');
          saved.state = { ...saved.state, ...values };
          localStorage.setItem(k, JSON.stringify(saved));
        },
        { theme, motion: "reduce" },
      );
      await tableAndGraph(page);
      await showEquations(page);
      await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
      await expect(page.getByRole("button", { name: /Table.*column y, connect here/ })).toBeVisible();
      await expectAccessible(page, testInfo, `connection-points-${theme}`);
    });
  }
});
