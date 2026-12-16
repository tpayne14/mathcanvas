import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardElement, boardObjects, expectAccessible, openApp } from "./helpers";

/** A table linked to a graph (Phase 2, step G2): its rows are plotted as points, live as cells are typed. */

const points = (page: Page) => page.locator('[data-testid="graph-pieces"] [data-point^="table:"]');

async function tableWithRow(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.mouse.click(300, 300);
  const editor = page.locator(".mc-table-editor");
  await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
  await page.keyboard.type("2");
  await page.keyboard.press("Tab");
  await page.keyboard.type("3");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  return editor;
}

async function linkToNewGraph(page: Page) {
  const bar = page.getByRole("toolbar", { name: "Table tools" });
  await bar.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Link to graph…" }).click();
  const dialog = page.getByRole("dialog", { name: "Link to graph" });
  await dialog.getByRole("button", { name: "New graph beside the table" }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe("a table linked to a graph", () => {
  test("a typed row is a point on the graph, and a row that isn't numbers is marked as skipped", async ({
    page,
  }, testInfo) => {
    const editor = await tableWithRow(page);
    await linkToNewGraph(page);
    const objects = await boardObjects(page);
    const table = objects.find((o) => o.type === "table")!;
    const graph = objects.find((o) => o.type === "graph")!;
    expect(table).toMatchObject({ graphLink: graph.id });
    // The graph's own data holds no points: the table's rows are drawn from the table.
    expect(graph).toMatchObject({ plotPoints: [] });
    await expect(points(page)).toHaveCount(1);

    // Back into the table: a second row, typed, is a second point at once.
    await page.getByRole("toolbar", { name: "Table tools" }).getByRole("button", { name: "Edit table" }).click();
    await editor.getByRole("textbox", { name: "x, row 2" }).click();
    await page.keyboard.type("-1");
    await page.keyboard.press("Tab");
    await page.keyboard.type("4");
    await expect(points(page)).toHaveCount(2);

    // Words in a cell: the row leaves the graph and the table says so.
    await editor.getByRole("textbox", { name: "x, row 3" }).click();
    await page.keyboard.type("five");
    await page.keyboard.press("Tab");
    await page.keyboard.type("6");
    await expect(points(page)).toHaveCount(2);
    await expect(editor.getByTestId("table-skipped-row")).toHaveText("⚠");
    await expect(editor.getByTestId("table-skipped-row")).toHaveAccessibleName("Not plotted: missing x or y value");
    // Only the editor's icon is drawn while editing, not the board's too.
    await expect(page.locator('[data-part="skipped"]:visible')).toHaveCount(0);
    await editor.getByTestId("table-skipped-row").hover();
    await expect(page.getByRole("tooltip")).toHaveText("Not plotted: missing x or y value");
    await expectAccessible(page, testInfo, "a table linked to a graph, with a skipped row");

    // Putting a number there plots it, and the note goes.
    await editor.getByRole("textbox", { name: "x, row 3" }).fill("5");
    await expect(points(page)).toHaveCount(3);
    await expect(editor.getByTestId("table-skipped-row")).toHaveCount(0);
  });

  test("Unlink takes the points away, and Ctrl + Z brings the link back", async ({ page }) => {
    await tableWithRow(page);
    await linkToNewGraph(page);
    await expect(points(page)).toHaveCount(1);
    const bar = page.getByRole("toolbar", { name: "Table tools" });
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Unlink from graph" }).click();
    await expect(points(page)).toHaveCount(0);
    expect((await boardObjects(page)).find((o) => o.type === "table")).not.toHaveProperty("graphLink");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(points(page)).toHaveCount(1);
  });

  test("the right-click menu links a table to a graph already on the board", async ({ page }) => {
    await tableWithRow(page);
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    await page.mouse.click(700, 250);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-object-type="graph"], [data-math="graph"]').first()).toBeVisible();
    // Finishing the graph's field hands the focus back to the board a frame later; a menu opened before that
    // is closed by it, so the right-click waits for the board to have the focus.
    await expect(boardElement(page)).toBeFocused();
    await page.mouse.click(340, 340, { button: "right" });
    await page.getByRole("menuitem", { name: "Link to graph…" }).click();
    const dialog = page.getByRole("dialog", { name: "Link to graph" });
    await dialog
      .getByRole("button", { name: /^Graph/ })
      .first()
      .click();
    await expect(points(page)).toHaveCount(1);
    const graph = (await boardObjects(page)).find((o) => o.type === "graph")!;
    expect((await boardObjects(page)).find((o) => o.type === "table")).toMatchObject({ graphLink: graph.id });
  });

  test("a table filled from the graph's function: typing an x adds its y, and Ctrl + Z takes it back", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1", x: 500, y: 0 });
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.mouse.click(300, 300);
    const editor = page.locator(".mc-table-editor");
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    await page.keyboard.type("2");
    await page.keyboard.press("Escape");

    const bar = page.getByRole("toolbar", { name: "Table tools" });
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Link to graph…" }).click();
    const dialog = page.getByRole("dialog", { name: "Link to graph" });
    await dialog.getByRole("switch", { name: /Fill the y column from the graph/ }).click();
    await dialog
      .getByRole("button", { name: /^Graph/ })
      .first()
      .click();
    await expect(points(page)).toHaveCount(1);

    await bar.getByRole("button", { name: "Edit table", exact: true }).click();
    // y = 2 * 2 + 1, filled in, and not something to type in.
    const y1 = editor.getByRole("textbox", { name: /^y, row 1/ });
    await expect(y1).toHaveValue("5");
    await expect(y1).toHaveJSProperty("readOnly", true);
    await expect(editor.getByTestId("table-y-filled")).toBeVisible();
    await expectAccessible(page, testInfo, "a table with its y column filled from a graph");

    // A new x, and its y and its point appear; one undo step takes them away.
    await editor.getByRole("textbox", { name: "x, row 2" }).click();
    await page.keyboard.type("3");
    await expect(editor.getByRole("textbox", { name: /^y, row 2/ })).toHaveValue("7");
    await expect(points(page)).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor.getByRole("textbox", { name: /^y, row 2/ })).toHaveValue("");
    await expect(points(page)).toHaveCount(1);
    // The graph's own data holds none of it: the stored table has just the x it was typed.
    const table = (await boardObjects(page)).find((o) => o.type === "table") as unknown as {
      cells: string[][];
      fillY: boolean;
    };
    expect(table.fillY).toBe(true);
    expect(table.cells[1]![0]).toBe("2");
  });
});
