import { expect, test } from "./test";
import { addWithKeyboard, expectAccessible, focusBoard, openApp, openShell } from "./helpers";

/** Course workspaces and the Simple and Advanced views (Phase 1, 1.6). */

/** The Display panel (Aa), where the workspace is chosen. */
const openDisplay = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Settings", exact: true }).click();

const dock = (page: import("@playwright/test").Page) => page.getByRole("group", { name: "Tools" });

test.describe("course workspaces", () => {
  test("All tools is the default, and a course shows only its tools after the everyday ones", async ({
    page,
  }, testInfo) => {
    await openShell(page);
    await openDisplay(page);
    await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("all");
    await expect(dock(page).getByRole("button", { name: "Shapes", exact: true })).toBeVisible();

    await page.getByRole("combobox", { name: "Workspace" }).selectOption("algebra");
    await page.keyboard.press("Escape");
    await expect(dock(page).getByText("Algebra", { exact: true })).toBeVisible();
    for (const name of [
      "Select",
      "Pen",
      "Highlighter",
      "Text",
      "Formula",
      "Move",
      "Eraser",
      "Graph",
      "Table",
      "Number line",
    ])
      await expect(dock(page).getByRole("button", { name, exact: true })).toBeVisible();
    for (const name of ["Shapes", "Geometry"])
      await expect(dock(page).getByRole("button", { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add object" })).toBeVisible();
    await expectAccessible(page, testInfo, "algebra workspace");

    // Remembered for the next visit.
    await page.reload();
    await openDisplay(page);
    await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("algebra");
  });

  test("a tool a course doesn't show is still one command away", async ({ page }) => {
    await openShell(page);
    await openDisplay(page);
    await page.getByRole("combobox", { name: "Workspace" }).selectOption("statistics");
    await page.keyboard.press("Escape");
    await expect(dock(page).getByRole("button", { name: "Graph", exact: true })).toHaveCount(0);
    await page.getByRole("combobox", { name: "What would you like to do?" }).click();
    await page.keyboard.type("graph tool");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
    // And the command box changes the workspace too.
    await page.getByRole("combobox", { name: "What would you like to do?" }).click();
    await page.keyboard.type("workspace algebra");
    await page.keyboard.press("Enter");
    await openDisplay(page);
    await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("algebra");
  });

  test("Simple keeps a selected object's bar to its main actions and More; Advanced brings the rest back", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hello" });
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await expect(bar.getByRole("button", { name: "Color: black" })).toBeVisible();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("radio", { name: "Simple", exact: true }).click();
    await expect(
      page.getByRole("toolbar", { name: "Text tools" }).getByRole("button", { name: /^Color: / }),
    ).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "More", exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Advanced", exact: true }).click();
    await expect(bar.getByRole("button", { name: "Color: black" })).toBeVisible();
    await focusBoard(page);
  });

  test("on a phone the workspace is chosen in the Aa panel", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openShell(page);
    await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveCount(0);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("combobox", { name: "Workspace" }).selectOption("middle");
    await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("middle");
  });
});
