import { expect, test } from "./test";
import { expectAccessible, openApp, openSettings } from "./helpers";

/** Accommodation profiles (roadmap 2.1): make one, switch away and back, and it survives a reload. */

test.describe("Accommodation profiles", () => {
  test("make a profile, switch away and back, and reload", async ({ page }) => {
    await openApp(page);
    const html = page.locator("html");
    const scale = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--mc-text-scale"));
    await expect(html).toHaveAttribute("data-targets", "compact");

    // Set things up the way a student needs them, then keep that as a profile.
    const dialog = await openSettings(page, "Look and text");
    await dialog.getByRole("switch", { name: "Accessible sizes" }).click();
    await dialog.getByRole("radio", { name: "150%" }).click();
    await expect(html).toHaveAttribute("data-targets", "accessible");
    await expect.poll(scale).toBe("1.5");

    await dialog.getByRole("button", { name: "Profiles", exact: true }).click();
    await expect(dialog.getByRole("list", { name: "Profiles" }).getByRole("listitem")).toHaveCount(4);
    await dialog.getByRole("textbox", { name: "Name for a new profile" }).fill("Maya at the desk");
    await dialog.getByRole("button", { name: "Make profile from current settings" }).click();
    const row = dialog.getByRole("listitem", { name: "Maya at the desk" });
    await expect(row).toContainText("(in use)");

    // Switch to a ready-made profile: Eye gaze is the largest buttons, with text at 125%.
    await dialog.getByRole("button", { name: "Use Eye gaze" }).click();
    await expect(html).toHaveAttribute("data-targets", "largest");
    await expect.poll(scale).toBe("1.25");

    // And back.
    await dialog.getByRole("button", { name: "Use Maya at the desk" }).click();
    await expect(html).toHaveAttribute("data-targets", "accessible");
    await expect.poll(scale).toBe("1.5");
    await dialog.getByRole("button", { name: "Close settings" }).click();

    // The Aa menu switches too.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const profile = page.getByRole("combobox", { name: "Profile" });
    await expect(profile).toHaveValue(/^p-/);
    await profile.selectOption({ label: "Keyboard only" });
    await expect(html).toHaveAttribute("data-targets", "compact");
    await expect.poll(scale).toBe("1");
    await profile.selectOption({ label: "Maya at the desk" });
    await expect(html).toHaveAttribute("data-targets", "accessible");

    // It is all still there after a reload.
    await page.reload();
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await expect(html).toHaveAttribute("data-targets", "accessible");
    await expect.poll(scale).toBe("1.5");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Profile" }).locator("option:checked")).toHaveText(
      "Maya at the desk",
    );
  });

  test("rename and delete a profile", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    const list = dialog.getByRole("list", { name: "Profiles" });
    await dialog.getByRole("button", { name: "Rename Voice" }).click();
    await dialog.getByRole("textbox", { name: "New name for Voice" }).fill("Talking");
    await dialog.getByRole("button", { name: "Save name" }).click();
    await expect(list.getByRole("listitem", { name: "Talking" })).toBeVisible();
    await dialog.getByRole("button", { name: "Delete Talking" }).click();
    await expect(list.getByRole("listitem", { name: "Talking" })).toHaveCount(0);
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await dialog.getByRole("button", { name: "Bring back the ready-made profiles" }).click();
    await expect(list.getByRole("listitem", { name: "Voice" })).toBeVisible();
    await expect(list.getByRole("listitem")).toHaveCount(4);
  });
});

test.describe("Accommodation profiles and axe", () => {
  test("the Profiles section and the Aa menu choice pass axe", async ({ page }, testInfo) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    await expect(dialog.getByRole("list", { name: "Profiles" })).toBeVisible();
    await expectAccessible(page, testInfo, "settings profiles");
    await dialog.getByRole("button", { name: "Close settings" }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Profile" })).toBeVisible();
    await expectAccessible(page, testInfo, "aa menu profiles");
  });
});
