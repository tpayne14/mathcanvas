import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, expectAccessible, openApp } from "./helpers";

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
    await expect(editor.getByTestId("table-skipped-row")).toHaveText("⚠ Not plotted");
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
    await page.mouse.click(300, 300, { button: "right" });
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
});
