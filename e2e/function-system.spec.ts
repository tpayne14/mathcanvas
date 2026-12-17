import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import type { System } from "../src/doc/types";
import { addWithKeyboard, boardObjects, expectAccessible, focusBoard, openApp } from "./helpers";

/** The Function tool's flyout and systems (the owner's list of 16 December 2026, item 39; Phase 2). */

const systems = async (page: Page) => (await boardObjects(page)).filter((o): o is System => o.type === "system");

/** Chooses the tool and its System choice, clicks the board, and types the functions (Enter after each). */
async function placeSystem(page: Page, at: { x: number; y: number }, functions: string[]) {
  await page.getByRole("button", { name: "Formula", exact: true }).click();
  const flyout = page.getByTestId("function-flyout");
  await expect(flyout).toBeVisible();
  await flyout.getByRole("button", { name: "System" }).click();
  await page.mouse.click(at.x, at.y);
  const rows = page.getByTestId("inline-system-row");
  await expect(rows).toHaveCount(2);
  for (const [i, latex] of functions.entries()) {
    if (i >= 2 && i === functions.length - 1) await page.getByTestId("system-add-function").click();
    await expect(rows.nth(i)).toBeFocused();
    await page.keyboard.type(latex);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByTestId("inline-system")).toHaveCount(0);
}

test.describe("the Function tool's flyout", () => {
  test("opens with Function and System, and the last choice is remembered", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    const flyout = page.getByTestId("function-flyout");
    await expect(flyout.getByRole("button", { name: "Function" })).toHaveAttribute("aria-pressed", "true");
    await expect(flyout.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "false");
    await flyout.getByRole("button", { name: "System" }).click();
    await expect(flyout.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
    await expectAccessible(page, testInfo, "function-flyout");
    // Another tool puts the flyout away; the formula tool brings it back with the same choice.
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await expect(flyout).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await expect(page.getByTestId("function-flyout").getByRole("button", { name: "System" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("with Function chosen the tool still places one formula", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.getByTestId("function-flyout").getByRole("button", { name: "Function" }).click();
    await page.mouse.click(700, 400);
    await page.getByTestId("inline-math").focus();
    await page.keyboard.type("y=2x");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["equation"]);
  });
});

test.describe("a system", () => {
  test("is placed with two functions typed in turn, each in its own box, under a brace", async ({ page }) => {
    await openApp(page);
    await placeSystem(page, { x: 700, y: 400 }, ["y=2x+1", "y=-x+7"]);

    await expect(page.locator(`[data-math="system"]`)).toBeVisible();
    await expect(page.locator(`[data-math="system"]`)).toContainText("y=2x+1");
  });

  test("has buttons to add a function and delete one in its editor, and none in its bar (T44)", async ({ page }) => {
    await openApp(page);
    await placeSystem(page, { x: 250, y: 350 }, ["y=x", "y=2x"]);
    const system = (await systems(page))[0]!;
    await focusBoard(page);
    await page.evaluate((id) => document.querySelector<SVGElement>(`g[data-object-id="${id}"]`)?.focus(), system.id);
    const bar = page.getByRole("toolbar", { name: "System of equations tools" });
    await expect(bar).toBeVisible();
    // The bar has no Add function or Delete function: they are in the edit menu (T44).
    await expect(bar.getByRole("button", { name: "Add function" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Delete function" })).toHaveCount(0);
    await bar.getByRole("button", { name: "Edit" }).click();
    await page.getByTestId("system-add-function").click();
    const rows = page.getByTestId("inline-system-row");
    await expect(rows).toHaveCount(3);
    // The new function goes after the one the cursor was in (the first) and has the cursor.
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.type("y=3");
    // Delete function in the editor takes away the one the cursor is in; Done keeps the rest.
    await rows.nth(0).focus();
    await page.getByTestId("system-delete-function").click();
    await expect(rows).toHaveCount(2);
    await page.getByRole("button", { name: "Done" }).click();
    expect((await systems(page))[0]!.rows.map((r) => r.latex)).toEqual(["y=3", "y=2x"]);
    // Delete function in the editor again, down to one function; the bar still offers neither.
    await page.evaluate((id) => document.querySelector<SVGElement>(`g[data-object-id="${id}"]`)?.focus(), system.id);
    await bar.getByRole("button", { name: "Edit" }).click();
    await page.getByTestId("system-delete-function").click();
    await expect(page.getByTestId("system-delete-function")).toHaveCount(0);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(bar.getByRole("button", { name: "Delete function" })).toHaveCount(0);
    expect((await systems(page))[0]!.rows).toHaveLength(1);
  });

  test("linked to a graph it puts all its functions on it, and unlinking takes them all away", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 100 });
    await placeSystem(page, { x: 200, y: 450 }, ["y=2x+1", "y=-x+7"]);
    const curves = page.locator('[data-math="graph"] [data-function^="equation:"]');
    await expect(curves).toHaveCount(0);
    const system = (await systems(page))[0]!;
    await page.evaluate((id) => document.querySelector<SVGElement>(`g[data-object-id="${id}"]`)?.focus(), system.id);
    await page
      .getByRole("toolbar", { name: "System of equations tools" })
      .getByRole("button", { name: "Link to graph" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", { name: /^Graph/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(curves).toHaveCount(2);
    // They follow the system as its functions change.
    await page.getByTestId("details-description").waitFor({ state: "attached" });
    await page
      .getByRole("toolbar", { name: "System of equations tools" })
      .getByRole("button", { name: "Edit" })
      .click();
    await page.getByTestId("system-add-function").click();
    await page.keyboard.type("y=4");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(curves).toHaveCount(3);
    // Unlink: Disconnect… in More.
    await page.evaluate((id) => document.querySelector<SVGElement>(`g[data-object-id="${id}"]`)?.focus(), system.id);
    await page
      .getByRole("toolbar", { name: "System of equations tools" })
      .getByRole("button", { name: "More", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Disconnect…" }).focus();
    await page.keyboard.press("Enter");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /shown on/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(curves).toHaveCount(0);
  });

  test("is added by the command box and by the Add object menu", async ({ page }) => {
    await openApp(page);
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await box.fill("add a system of functions");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-system-row")).toHaveCount(2);
    await expect(page.getByTestId("inline-system-row").first()).toBeFocused();
    await page.keyboard.type("y=x");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-system-row").nth(1)).toBeFocused();
    await page.keyboard.type("y=-x");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await systems(page))[0]?.rows.map((r) => r.latex)).toEqual(["y=x", "y=-x"]);
    await addWithKeyboard(page, { kind: "System of equations", x: 600, y: 500 });
    await expect.poll(async () => (await systems(page)).length).toBe(2);
  });

  test("an empty one is not kept, and Escape finishes", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.getByTestId("function-flyout").getByRole("button", { name: "System" }).click();
    await page.mouse.click(700, 400);
    await expect(page.getByTestId("inline-system-row").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("inline-system")).toHaveCount(0);
    expect(await systems(page)).toHaveLength(0);
  });

  test("passes axe while it is edited and when it sits on the board", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.getByTestId("function-flyout").getByRole("button", { name: "System" }).click();
    await page.mouse.click(700, 400);
    await expect(page.getByTestId("inline-system-row")).toHaveCount(2);
    await expectAccessible(page, testInfo, "system-editor");
    await page.keyboard.type("y=x");
    await page.keyboard.press("Enter");
    await page.keyboard.type("y=2");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-system")).toHaveCount(0);
    await expectAccessible(page, testInfo, "system-board");
  });
});
