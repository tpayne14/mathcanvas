import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, dragOnCanvas, openApp } from "./helpers";

/** A table made across or down by the shape dragged, and swapped by a button (owner item 57). */

/** The newest table on the board. */
const table = async (page: Page) => (await boardObjects(page)).filter((o) => o.type === "table").at(-1);

async function dragTable(page: Page, from: [number, number], to: [number, number]) {
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await dragOnCanvas(page, from, to);
}

const tools = (page: Page) => page.getByRole("toolbar", { name: "Table tools" });

test.describe("tables across or down", () => {
  test("a wide drag makes the variables rows, a tall one columns, and a tap the usual table", async ({ page }) => {
    await openApp(page);
    const editor = page.locator(".mc-table-editor");

    await dragTable(page, [300, 220], [700, 340]);
    await expect(editor.getByRole("textbox", { name: "x, value 1" })).toBeFocused();
    expect(await table(page)).toMatchObject({ layout: "across", size: { width: 400, height: 120 } });
    await page.keyboard.press("Escape");

    await dragTable(page, [300, 220], [380, 520]);
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    const tall = await table(page);
    expect(tall).toMatchObject({ size: { width: 80 } });
    expect(tall).not.toHaveProperty("layout");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.mouse.click(500, 300);
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    expect(await table(page)).toMatchObject({ size: { width: 160, height: 180 } });
    expect(await table(page)).not.toHaveProperty("layout");
  });

  test("typing across goes along each variable's values; the swap button keeps every value with its heading, in one undo step", async ({
    page,
  }) => {
    await openApp(page);
    const editor = page.locator(".mc-table-editor");
    await dragTable(page, [300, 220], [700, 340]);
    await expect(editor.getByRole("textbox", { name: "x, value 1" })).toBeFocused();
    await page.keyboard.type("1");
    await page.keyboard.press("Tab");
    await page.keyboard.type("2");
    await editor.getByRole("textbox", { name: "y, value 1" }).click();
    await page.keyboard.type("10");
    await page.keyboard.press("Tab");
    await page.keyboard.type("20");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    const typed = [
      ["x", "y"],
      ["1", "10"],
      ["2", "20"],
      ["", ""],
      ["", ""],
    ];
    expect((await table(page))!.cells).toEqual(typed);

    const swap = tools(page).getByRole("button", { name: "Swap rows and columns" });
    await swap.hover();
    await expect(page.getByRole("tooltip")).toHaveText("Show the values down instead of across");
    await swap.click();
    const down = await table(page);
    expect(down).not.toHaveProperty("layout");
    // Every value is still with its heading.
    expect(down!.cells).toEqual(typed);
    // The same cells, as the table now shows them: x's values go down.
    await tools(page).getByRole("button", { name: "Edit table" }).click();
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toHaveValue("1");
    await expect(editor.getByRole("textbox", { name: "y, row 2" })).toHaveValue("20");
    await page.keyboard.press("Escape");

    await tools(page).getByRole("button", { name: "Swap rows and columns" }).hover();
    await expect(page.getByRole("tooltip")).toHaveText("Show the values across instead of down");
    // One undo step puts it back across.
    await page.keyboard.press("ControlOrMeta+z");
    expect(await table(page)).toMatchObject({ layout: "across", cells: typed });
    await page.keyboard.press("ControlOrMeta+z");
    expect(await table(page)).toMatchObject({ layout: "across", size: { width: 400, height: 120 } });
  });

  test("the command box swaps it too, and a linked table still plots after swapping", async ({ page }) => {
    await openApp(page);
    const editor = page.locator(".mc-table-editor");
    await dragTable(page, [300, 220], [700, 340]);
    await expect(editor.getByRole("textbox", { name: "x, value 1" })).toBeFocused();
    await page.keyboard.type("2");
    await editor.getByRole("textbox", { name: "y, value 1" }).click();
    await page.keyboard.type("3");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);

    await tools(page).getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Link to graph…" }).click();
    const dialog = page.getByRole("dialog", { name: "Link to graph" });
    await dialog.getByRole("button", { name: "New graph beside the table" }).click();
    const points = page.locator('[data-testid="graph-pieces"] [data-point^="table:"]');
    await expect(points).toHaveCount(1);

    await page.getByRole("combobox", { name: "What would you like to do?" }).fill("swap rows and columns");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await table(page))?.layout).toBeUndefined();
    await expect(points).toHaveCount(1);
    expect((await table(page))!.cells[1]).toEqual(["2", "3"]);
  });
});
