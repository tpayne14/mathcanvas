import { expect, test } from "./test";
import { expectAccessible, openShell } from "./helpers";

/** Student and Teacher modes (Phase 1, 1.7): the choice is in the Display panel, the Class button is Teacher's. */

test.describe("student and teacher modes", () => {
  test("Student is the start; Teacher sets the Advanced view and opens the Class button; both are announced", async ({
    page,
  }, testInfo) => {
    await openShell(page);
    const choose = async (name: "Student" | "Teacher") => {
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("radio", { name }).click();
    };
    const display = page.getByRole("button", { name: "Settings", exact: true });
    await display.click();
    await expect(page.getByRole("radio", { name: "Student" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Class", exact: true })).toHaveCount(0);

    await choose("Teacher");
    await expect(page.getByTestId("announcer-polite")).toHaveText("Teacher mode, Advanced view");
    await page.keyboard.press("Escape");
    await choose("Student");
    await expect(page.getByTestId("announcer-polite")).toHaveText("Student mode, Simple view");
    await expect(page.getByRole("radio", { name: "Simple" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Class", exact: true })).toHaveCount(0);

    await choose("Teacher");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Class", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Classes" });
    await expect(dialog).toContainText("Phase 3");
    await expectAccessible(page, testInfo, "classes dialog");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // Remembered for the next visit.
    await page.reload();
    await display.click();
    await expect(page.getByRole("radio", { name: "Teacher" })).toBeChecked();
  });
});
