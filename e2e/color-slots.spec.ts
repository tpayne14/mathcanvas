import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, dragOnCanvas, openApp } from "./helpers";

/** Editing the color slots (owner list item 16): press the chosen color again to change it; Reset puts them back. */

test.describe("editing the color slots", () => {
  test("press the chosen color again, change the slot, then Reset", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    const bar = page.getByTestId("style-bar");
    const color = (name: string) => bar.getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
    // Nothing is changed: no Reset button.
    await expect(bar.getByRole("button", { name: "Reset colors" })).toHaveCount(0);
    // Pressing a color that is not chosen just chooses it; no palette.
    await color("Red").click();
    await expect(page.getByTestId("more-colors")).toHaveCount(0);
    await expect(color("Red")).toHaveAttribute("aria-pressed", "true");
    // Pressing the chosen one again opens the palette for that slot.
    await color("Red").click();
    const palette = page.getByRole("group", { name: "Colors", exact: true });
    await expect(palette).toBeVisible();
    await expect(page.getByTestId("palette-heading")).toContainText("Change red");
    await palette.getByRole("button", { name: "Teal", exact: true }).click();
    await expect(palette).toHaveCount(0);
    // The slot is teal now, chosen, and there is no red swatch.
    await expect(color("Teal")).toHaveAttribute("aria-pressed", "true");
    await expect(bar.getByRole("button", { name: /^Red/ })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Reset colors" })).toBeVisible();
    // It is kept when the page is opened again.
    await page.reload();
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await expect(bar.getByRole("button", { name: /^Teal/ })).toBeVisible();
    // Reset puts the original back and goes away.
    await bar.getByRole("button", { name: "Reset colors" }).click();
    await expect(bar.getByRole("button", { name: /^Red/ })).toBeVisible();
    await expect(bar.getByRole("button", { name: /^Teal/ })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Reset colors" })).toHaveCount(0);
  });

  test("by keyboard, and the changed slot colors the next stroke", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    const bar = page.getByTestId("style-bar");
    const blue = bar.getByRole("button", { name: /^Blue/ });
    await blue.focus();
    await page.keyboard.press("Enter");
    await expect(blue).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    const palette = page.getByRole("group", { name: "Colors", exact: true });
    await expect(palette).toBeVisible();
    await expect(palette.locator('[aria-pressed="true"]')).toBeFocused();
    await palette.getByRole("button", { name: "Pink", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(palette).toHaveCount(0);
    await expect(blue).toHaveCount(0);
    await expect(bar.getByRole("button", { name: /^Pink, chosen/ })).toBeFocused();
    await dragOnCanvas(page, [400, 300], [520, 380]);
    const objects = (await boardObjects(page)) as unknown as { style?: { stroke?: string } }[];
    expect(objects.at(-1)?.style?.stroke).toBe("#c2255c");
  });

  test("in a context bar one Color button opens the flyout; the chosen color pressed twice more opens, then closes, the editor (T42, T36)", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    const bar = page.getByRole("toolbar", { name: "Rectangle tools" });
    // No swatches in the bar: one button, named for its color.
    await expect(bar.getByRole("button", { name: "Blue" })).toHaveCount(0);
    const button = bar.getByRole("button", { name: "Color: black" });
    await button.click();
    const flyout = page.getByTestId("color-flyout");
    await expect(flyout).toBeVisible();
    // The chosen color, pressed again, opens the editor; a third time, it closes it. The flyout stays.
    await flyout.getByRole("button", { name: "Black, chosen" }).click();
    await expect(page.getByTestId("palette-heading")).toContainText("Change black");
    await flyout.getByRole("button", { name: "Black, chosen" }).click();
    await expect(page.getByTestId("palette-heading")).toHaveCount(0);
    await expect(flyout).toBeVisible();
    // Choosing another color closes the flyout, and the button shows it.
    await flyout.getByRole("button", { name: "Red", exact: true }).click();
    await expect(flyout).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Color: red" })).toBeFocused();
    // Escape and a press outside close it too.
    await bar.getByRole("button", { name: "Color: red" }).click();
    await page.keyboard.press("Escape");
    await expect(flyout).toHaveCount(0);
    await bar.getByRole("button", { name: "Color: red" }).click();
    await expect(flyout).toBeVisible();
    await page.mouse.click(5, 300);
    await expect(flyout).toHaveCount(0);
  });
});
