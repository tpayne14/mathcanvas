import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, expectAccessible, mathOnBoard, openApp, openDetails, typeMath } from "./helpers";

/** Menu Q9: one function row, the same in the floating Functions panel and in Details. */

const details = (page: Page) => page.locator("#details-region");

async function editOnBoard(page: Page) {
  const graph = (await mathOnBoard(page).boundingBox())!;
  await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
  const panel = page.getByTestId("graph-edit");
  await expect(panel).toBeVisible();
  // The first function takes the focus as the panel opens: wait for it, so it doesn't take it back from a click.
  await expect(panel.getByTestId("graph-function").first()).toBeFocused();
  return panel;
}

test.describe("the function row", () => {
  test("has the same parts in the floating panel and in Details", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    await openDetails(page);
    // Two functions, so the first can be deleted: the empty row under them is typed into.
    await typeMath(page, details(page).locator("math-field").nth(1), "y=2x+1");
    await page.keyboard.press("Enter");
    await expect(details(page).locator("[data-function-row]")).toHaveCount(3);

    const parts = async (scope: ReturnType<Page["locator"]>) => {
      const row = scope.locator("[data-function-row]").first();
      await expect(row.getByRole("button", { name: "Color of function 1: blue" })).toBeVisible();
      await expect(row.getByTestId("graph-function")).toBeVisible();
      await expect(row.getByRole("button", { name: "Delete function 1" })).toBeVisible();
      await expect(row.getByRole("button", { name: "Options for function 1" })).toBeVisible();
    };
    await parts(details(page));
    const panel = await editOnBoard(page);
    await parts(panel);
    // One Close X, a title that is the graph's name, and worded Listen and Move points buttons.
    await expect(panel.getByRole("button", { name: /^Close/ })).toHaveCount(1);
    await expect(panel.getByRole("heading", { name: "Graph 1" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Listen" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Move points" })).toBeVisible();
    await expect(panel.getByRole("button", { name: /Interactive|Add a function/ })).toHaveCount(0);
  });

  test("the empty row at the end adds a function, in the panel and in Details", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    const panel = await editOnBoard(page);
    const fields = panel.getByTestId("graph-function");
    await expect(fields).toHaveCount(2);
    await expect(fields.nth(1)).toHaveAttribute("aria-label", "New function");
    await fields.nth(1).click();
    await expect(fields.nth(1)).toBeFocused();
    await page.keyboard.type("y=-x");
    await expect(fields).toHaveCount(3);
    await expect(fields.nth(2)).toHaveAttribute("aria-label", "New function");
    await page.keyboard.press("Enter");
    await expect(panel).toBeHidden();

    await openDetails(page);
    await expect(details(page).locator("[data-function-row]")).toHaveCount(3);
    await typeMath(page, details(page).locator("math-field").nth(2), "y=3");
    await page.keyboard.press("Enter");
    await expect(details(page).locator("[data-function-row]")).toHaveCount(4);
  });

  test("the only function has no delete button, and deleting returns to one", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    await openDetails(page);
    await expect(details(page).getByRole("button", { name: /^Delete function/ })).toHaveCount(0);
    await typeMath(page, details(page).locator("math-field").nth(1), "y=2x");
    await page.keyboard.press("Enter");
    await expect(details(page).getByRole("button", { name: /^Delete function/ })).toHaveCount(2);
    await details(page).getByRole("button", { name: "Delete function 2" }).click();
    await expect(details(page).getByRole("button", { name: /^Delete function/ })).toHaveCount(0);
    await expect(details(page).locator("[data-function-row]")).toHaveCount(2);

    const panel = await editOnBoard(page);
    await expect(panel.getByRole("button", { name: /^Delete function/ })).toHaveCount(0);
  });

  test("a function's color is chosen from the swatch menu, and its line from the options menu", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    await openDetails(page);
    await details(page).getByRole("button", { name: "Color of function 1: blue" }).click();
    await page.getByRole("menuitemcheckbox", { name: "red", exact: true }).click();
    await expect(details(page).getByRole("button", { name: "Color of function 1: red" })).toBeVisible();
    await details(page).getByRole("button", { name: "Options for function 1" }).click();
    await page.getByRole("menuitemradio", { name: "Dashed line" }).click();

    // The same menus in the panel, kept when it closes.
    const panel = await editOnBoard(page);
    await expect(panel.getByRole("button", { name: "Color of function 1: red" })).toBeVisible();
    await panel.getByRole("button", { name: "Color of function 1: red" }).click();
    await page.getByRole("menuitemcheckbox", { name: "green", exact: true }).click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Options for function 1" }).click();
    await expect(page.getByRole("menuitemradio", { name: "Dashed line" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await panel.getByRole("button", { name: /^Close/ }).click();
    await expect(panel).toBeHidden();
    await expect(details(page).getByRole("button", { name: "Color of function 1: green" })).toBeVisible();
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    for (const buttonSize of ["compact", "largest"] as const) {
      test(`axe: the panel and Details, ${theme} theme, ${buttonSize} buttons`, async ({ page }, testInfo) => {
        await page.addInitScript(
          ([t, b]) =>
            localStorage.setItem(
              "mathcanvas-settings",
              JSON.stringify({ state: { theme: t, buttonSize: b }, version: 3 }),
            ),
          [theme, buttonSize],
        );
        await openApp(page);
        await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
        await openDetails(page);
        await typeMath(page, details(page).locator("math-field").nth(1), "y=2x");
        await page.keyboard.press("Enter");
        await expectAccessible(page, testInfo, `function-rows-details-${theme}-${buttonSize}`);
        await editOnBoard(page);
        await expectAccessible(page, testInfo, `function-rows-panel-${theme}-${buttonSize}`);
      });
    }
  }
});
