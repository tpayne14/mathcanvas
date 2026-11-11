import { expect, test } from "@playwright/test";
import { addWithKeyboard, expectAccessible, fakeSpeech, openApp, outlineItems } from "./helpers";

test.describe("read aloud", () => {
  test.beforeEach(async ({ page }) => {
    await fakeSpeech(page);
  });

  test("nothing plays until a Read button is pressed", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello there" });
    await expect(page.getByTestId("reading-strip")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
  });

  test("reads the selected object with the current word highlighted, and stops", async ({ page }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "2x+3=7" });
    // Slow the fake voice so the strip is still up while axe scans it.
    await page.evaluate(() => ((window as unknown as { __speechWordMs: number }).__speechWordMs = 3000));
    await page.getByRole("button", { name: "Read selected" }).click();

    const strip = page.getByTestId("reading-strip");
    await expect(strip).toContainText("2 x plus 3 equals 7");
    await expect(strip.locator("mark")).toHaveText(/\S+/);
    await expectAccessible(page, testInfo, "reading");

    await strip.getByRole("button", { name: "Stop reading" }).click();
    await expect(strip).toHaveCount(0);
  });

  test("reads the whole board when nothing is selected", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Solve for x" });
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });
    await outlineItems(page).first().focus();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Read board" }).click();
    const strip = page.getByTestId("reading-strip");
    await expect(strip).toContainText("The board has 2 objects.");
    await expect(strip).toContainText("Line, slope 2, y-intercept 1");
  });

  test("speed, voice and highlighting are remembered", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings" }).click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("combobox", { name: "Voice" }).selectOption("test-voice");
    await dialog.getByRole("slider", { name: /Speed/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByText("Speed: 1.25×")).toBeVisible();
    await dialog.getByRole("checkbox", { name: "Highlight each word as it's read" }).uncheck();
    await page.reload();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("combobox", { name: "Voice" })).toHaveValue("test-voice");
    await expect(page.getByText("Speed: 1.25×")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Highlight each word as it's read" })).not.toBeChecked();
  });
});
