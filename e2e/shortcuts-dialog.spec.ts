import { expect, test } from "./test";
import { expectAccessible, focusBoard, openApp } from "./helpers";

/** The shortcuts list (docs/dialogs-plan.md, Step 2): search, and a second view for voice commands. */

test.describe("Keyboard shortcuts", () => {
  test("? opens it, the field finds a shortcut, and the Voice commands view lists the commands", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Tools" })).toBeVisible();
    await expectAccessible(page, testInfo, "shortcuts-dialog");
    await dialog.getByRole("textbox", { name: "Find a shortcut" }).fill("duplicate");
    await expect(dialog.getByText("Duplicate", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Undo", { exact: true })).toHaveCount(0);
    await dialog.getByRole("radio", { name: "Voice commands" }).click();
    await dialog.getByRole("textbox", { name: "Find a shortcut" }).fill("plot");
    await expect(dialog.getByTestId("voice-commands")).toContainText("plot y equals x squared");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
});
