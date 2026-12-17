import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, openApp } from "./helpers";

/** Function labels beside a graph (P2, item 28): typeset math, dragged to the graph's sides, moved by key. */

async function graphWithEquations(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x: 300, y: 260 });
  const graph = (await boardObjects(page)).find((o) => o.type === "graph")!.id;
  await page.getByRole("toolbar", { name: "Graph tools" }).getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Show equations" }).focus();
  await page.keyboard.press("Enter");
  return graph;
}

const label = (page: Page) => page.locator("[data-function-label]").first();

test.describe("function labels on a graph", () => {
  test("a label is typeset math, not plain text", async ({ page }) => {
    await graphWithEquations(page);
    await expect(label(page).locator("button")).toBeVisible();
    await expect(label(page).locator(".mc-equation .ML__latex, .mc-equation .ML__base").first()).toBeVisible();
    await expect(label(page)).toHaveAttribute("data-side", "right");
  });

  test("dragging a label to the top of the graph snaps it there, and undo puts it back", async ({ page }) => {
    const id = await graphWithEquations(page);
    const body = label(page).locator("button");
    const graph = page.locator(`[data-object-id="${id}"]`).first();
    const g = (await graph.boundingBox())!;
    const from = (await body.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, g.y - 30, { steps: 8 });
    await page.mouse.up();
    await expect(label(page)).toHaveAttribute("data-side", "top");
    await page.keyboard.press("Control+z");
    await expect(label(page)).toHaveAttribute("data-side", "right");
  });

  test("by keyboard: M moves the focused label to the next side, arrows move it along", async ({ page }) => {
    await graphWithEquations(page);
    const body = label(page).locator("button");
    await body.focus();
    await expect(page.getByTestId("key-hint")).toContainText("next side");
    await page.keyboard.press("m");
    await expect(label(page)).toHaveAttribute("data-side", "bottom");
    const before = (await label(page).boundingBox())!;
    await page.keyboard.press("ArrowRight");
    await expect(async () => {
      const after = (await label(page).boundingBox())!;
      expect(after.x).toBeGreaterThan(before.x);
    }).toPass();
    await expect(body).toBeFocused();
  });

  test("by command: 'move label to the left'", async ({ page }) => {
    await graphWithEquations(page);
    await label(page).locator("button").focus();
    await page.keyboard.press("/");
    await page.keyboard.type("Move label to the left");
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveAttribute("data-side", "left");
  });
});
