import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, chooseTableBarItem, expectAccessible, openApp } from "./helpers";

/** Editing a table in place (the redesign of 8 December 2026): the bar, the grips and the keys. */

const cells = async (page: Page) =>
  (await boardObjects(page)).find((o) => o.type === "table")?.cells as string[][] | undefined;

async function openTable(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.mouse.click(500, 300);
  const editor = page.locator(".mc-table-editor");
  await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
  return editor;
}

test.describe("the table editor", () => {
  test("insert and delete in the middle, each its own undo step", async ({ page }) => {
    const editor = await openTable(page);
    await page.keyboard.type("1");
    await editor.getByRole("textbox", { name: "x, row 3" }).click();
    await page.keyboard.type("3");
    await editor.getByRole("textbox", { name: "x, row 1" }).click();
    await chooseTableBarItem(editor, "Row", "Add a row below");
    await expect.poll(async () => (await cells(page))?.map((r) => r[0])).toEqual(["x", "1", "", "", "3", ""]);
    // The caret is in the new row, so typing carries on there.
    await expect(editor.getByRole("textbox", { name: "x, row 2" })).toBeFocused();
    await chooseTableBarItem(editor, "Column", "Add a column to the right");
    // Right of the caret's column, so in the middle, and the caret is in it.
    await expect.poll(async () => (await cells(page))?.[0]).toEqual(["x", "", "y"]);
    await chooseTableBarItem(editor, "Column", "Delete this column");
    await expect.poll(async () => (await cells(page))?.[0]).toEqual(["x", "y"]);
    await chooseTableBarItem(editor, "Row", "Delete this row");
    await expect.poll(async () => (await cells(page))?.map((r) => r[0])).toEqual(["x", "1", "", "3", ""]);
    // Ctrl + Z takes each back, in turn, while still editing.
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells(page))?.length).toBe(6);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells(page))?.[0]).toEqual(["x", "", "y"]);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells(page))?.map((r) => r[0])).toEqual(["x", "1", "", "3", ""]);
  });

  test("the first row is always the headings: it can't be deleted, and nothing goes above it", async ({ page }) => {
    const editor = await openTable(page);
    await editor.getByRole("textbox", { name: "Heading of column 1" }).click();
    const bar = editor.getByRole("group", { name: "Table actions" });
    await bar.getByRole("button", { name: "Row", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Delete this row" })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("menuitem", { name: "Add a row above" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(bar.getByRole("button", { name: "Row", exact: true })).toBeFocused();
    await editor.getByRole("button", { name: "Headings row options" }).click();
    const menu = page.getByRole("menu", { name: "Headings row" });
    await expect(menu.getByRole("menuitem")).toHaveText(["Insert row below", "Clear row"]);
  });

  test("the grips' menus work by keyboard and give the focus back to the cell", async ({ page }) => {
    const editor = await openTable(page);
    await page.keyboard.type("7");
    const grip = editor.getByRole("button", { name: "Row 1 options" });
    await grip.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "Row 1" });
    await expect(menu.getByRole("menuitem", { name: "Insert row above" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Insert row below" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Delete row" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Insert row above" })).toBeFocused();
    // Escape closes it, the table stays open, and the caret is back in its cell.
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(editor).toBeVisible();
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    // Clear row empties it; the column's menu inserts to the left.
    await grip.click();
    await page.getByRole("menuitem", { name: "Clear row" }).click();
    await expect.poll(async () => (await cells(page))?.[1]).toEqual(["", ""]);
    await editor.getByRole("button", { name: "Column 1 options" }).click();
    await page.getByRole("menuitem", { name: "Insert column left" }).click();
    await expect.poll(async () => (await cells(page))?.[0]).toEqual(["", "x", "y"]);
    await expect(editor.getByRole("textbox", { name: "Column 1, row 1" })).toBeFocused();
  });

  test("keys: Ctrl + Enter inserts a row, arrows move between cells, Ctrl + Shift + Backspace deletes the row", async ({
    page,
  }) => {
    const editor = await openTable(page);
    await page.keyboard.type("5");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect.poll(async () => (await cells(page))?.length).toBe(6);
    await expect(editor.getByRole("textbox", { name: "x, row 2" })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    // The caret is at the end of "5": Right goes to the next cell, Left (at the start) goes back.
    await page.keyboard.press("ArrowRight");
    await expect(editor.getByRole("textbox", { name: "y, row 1" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+Shift+Backspace");
    await expect.poll(async () => (await cells(page))?.length).toBe(5);
    expect((await cells(page))?.[1]).toEqual(["", ""]);
  });

  test("the bar is under the table, never over it, with no edge pills or cell label", async ({ page }) => {
    const editor = await openTable(page);
    const grid = (await editor.locator(".mc-table-editor-cells").boundingBox())!;
    const bar = (await editor.getByRole("group", { name: "Table actions" }).boundingBox())!;
    expect(bar.y).toBeGreaterThanOrEqual(grid.y + grid.height);
    await expect(editor).not.toContainText(/Table\s*·|\+ Row|\+ Column/);
    // Compact: buttons at least 40 px; the key hint says it at the top of the screen.
    for (const name of ["Row", "Column", "More", "Done"]) {
      const box = (await editor.getByRole("button", { name, exact: true }).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(39.5);
      expect(box.height).toBeGreaterThanOrEqual(39.5);
    }
    const hint = page.getByTestId("key-hint");
    await expect(hint).toHaveText("Tab next cell · Enter next row · Ctrl+Enter insert row · Esc done");
    const top = (await hint.boundingBox())!;
    expect(top.y).toBeLessThan(grid.y);
  });

  test("in the dark theme the headings are readable", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "mathcanvas-settings",
        JSON.stringify({
          state: { theme: "dark", listOpen: true, detailsOpen: true, e2eBothDrawers: true },
          version: 9,
        }),
      );
    });
    const editor = await openTable(page);
    const heading = editor.getByRole("textbox", { name: "Heading of column 1" });
    const [text, fill] = await heading.evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.color, style.backgroundColor];
    });
    expect(text).not.toBe(fill);
    await expectAccessible(page, testInfo, "table-editor-dark");
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    for (const size of ["standard", "largest"] as const) {
      test(`the bar and its Row menu are accessible, ${theme} theme, ${size} buttons`, async ({ page }, testInfo) => {
        await page.addInitScript(
          ([t, b]) => {
            localStorage.setItem(
              "mathcanvas-settings",
              JSON.stringify({
                state: { theme: t, buttonSize: b, listOpen: true, detailsOpen: true, e2eBothDrawers: true },
                version: 9,
              }),
            );
          },
          [theme, size],
        );
        const editor = await openTable(page);
        const bar = editor.getByRole("group", { name: "Table actions" });
        await expectAccessible(page, testInfo, `table-bar-${theme}-${size}`);
        await bar.getByRole("button", { name: "Row", exact: true }).click();
        await expect(page.getByRole("menuitem", { name: "Delete this row" })).toBeVisible();
        await expectAccessible(page, testInfo, `table-bar-row-menu-${theme}-${size}`);
      });
    }
  }
});
