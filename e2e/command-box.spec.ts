import { expect, test } from "./test";
import { expectAccessible, focusBoard, openApp, outlineItems } from "./helpers";

/** The "What do you want to do?" box (Phase 1, step 3): typed commands run the same way spoken ones do. */

const box = (page: import("@playwright/test").Page) => page.getByRole("combobox", { name: /what you want to do/i });

test.describe("the command box", () => {
  test("/ opens it from the board, arrow keys choose, Enter runs, and Escape gives focus back", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await expect(page.getByRole("dialog", { name: "What do you want to do?" })).toBeVisible();
    await expect(box(page)).toBeFocused();
    await expectAccessible(page, testInfo, "command-box");

    await page.keyboard.type("rect");
    await expect(
      page.getByRole("dialog", { name: "What do you want to do?" }).getByRole("option").first(),
    ).toHaveAccessibleName(/Rectangle/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "What do you want to do?" })).toHaveCount(0);

    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("rectangle tool");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Rectangle", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("the top bar button and Ctrl + K open it too, and an empty search says so", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: /What do you want to do/ }).click();
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("qwertyuiop");
    await expect(page.getByText("Nothing matches yet. Try “graph y = 3x − 2” or “solve”.")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Menu", exact: true }).focus();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(box(page)).toBeFocused();
  });

  test("“graph y = 3x − 2” starts a graph with that function, to check before it's placed", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("graph y = 3x − 2");
    await expect(
      page.getByRole("dialog", { name: "What do you want to do?" }).getByRole("option").first(),
    ).toHaveAccessibleName(/Graph y = 3x − 2/);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-math")).toBeVisible();
    await expect(page.getByTestId("inline-math")).toContainText("3");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toHaveAccessibleName(/Graph 1/);
  });

  test("typed math can be added as an equation, or solved step by step", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("2x+5=13");
    await page.getByRole("option", { name: /Add the equation 2x\+5=13/ }).click();
    await expect(outlineItems(page)).toHaveCount(1);

    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("2x+5=13");
    await page.getByRole("option", { name: /Solve 2x\+5=13 step by step/ }).click();
    await expect(page.getByTestId("solve-steps")).toBeVisible();
  });

  test("a typed command does what the same words said aloud do", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("add rectangle");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toHaveAccessibleName(/Rectangle/);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("undo");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page)).toHaveCount(0);
  });
});
