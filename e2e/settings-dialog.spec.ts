import { expect, test } from "./test";
import { expectAccessible, openApp, openSettings } from "./helpers";

/** Settings in Direction C (docs/dialogs-plan.md, Step 1): sections down the left, one at a time. */

test.describe("Settings", () => {
  test("the sections move with the arrow keys, Enter opens one, and the last one is remembered", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page);
    const nav = dialog.getByRole("navigation", { name: "Settings sections" });
    await expect(nav.getByRole("button", { name: "Look and text" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("button", { name: "Look and text" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(nav.getByRole("button", { name: "Reading aloud" })).toBeFocused();
    // Moving doesn't open: Enter does.
    await expect(dialog.getByRole("heading", { name: "Look and text" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("heading", { name: "Reading aloud" })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Reading aloud" })).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("End");
    await expect(nav.getByRole("button", { name: "About and source code" })).toBeFocused();
    await page.keyboard.press("Enter");
    // The AGPL's source offer (section 13): a link to the code.
    await expect(dialog.getByRole("link", { name: /Source code/ })).toHaveAttribute(
      "href",
      "https://github.com/tpayne14/mathcanvas",
    );
    await nav.getByRole("button", { name: "Privacy" }).click();
    await expect(dialog.getByText("saved only in this browser, on this device")).toBeVisible();
    await expect(dialog.getByText("class work is also kept on MathCanvas's server")).toBeVisible();
    await expect(dialog.getByRole("link", { name: /What is stored and who can see it/ })).toHaveAttribute(
      "href",
      "/class/about-for-schools",
    );
    await expect(dialog.getByText("sends the words being read to the maker of your browser")).toBeVisible();
    await expect(dialog.getByText("to the maker of your browser while the mic is on")).toBeVisible();
    // Closing returns focus, and opening again lands on the section used last.
    await dialog.getByRole("button", { name: "Close settings" }).click();
    await expect(dialog).toBeHidden();
    const again = await openSettings(page, "Privacy");
    await expect(again.getByRole("heading", { name: "Privacy" })).toBeVisible();
    // Every change applies at once: there is no Save button.
    await expect(again.getByRole("button", { name: /^Save/ })).toHaveCount(0);
    await expect(again.getByText("Changes apply straight away and are saved on this device.")).toBeVisible();
  });

  test("Button size and Show tool names are gone; Accessible sizes still sets data-targets", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Look and text");
    await expect(dialog.getByText("Show tool names")).toHaveCount(0);
    await expect(dialog.getByText("Button size")).toHaveCount(0);
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-targets", "compact");
    await dialog.getByRole("switch", { name: "Accessible sizes" }).click();
    await expect(html).toHaveAttribute("data-targets", "accessible");
    await dialog.getByRole("switch", { name: "Largest (64 px)" }).click();
    await expect(html).toHaveAttribute("data-targets", "largest");
  });

  test("Keys and shortcuts links to the shortcuts dialog", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Keys and shortcuts");
    await dialog.getByRole("button", { name: "See all shortcuts" }).click();
    await expect(page.getByRole("dialog", { name: /Keyboard shortcuts/ })).toBeVisible();
  });

  test("on a phone the list is the first screen and a section opens over it, with Back", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByTestId("main-menu").getByRole("button", { name: "Settings", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await expect(dialog.getByRole("heading", { name: "Look and text" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Voice input", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "Voice input" })).toBeVisible();
    await dialog.getByRole("button", { name: "Back" }).click();
    await expect(dialog.getByRole("navigation", { name: "Settings sections" })).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(389);
  });

  for (const theme of ["light", "dark", "high-contrast"]) {
    test(`passes axe in the ${theme} theme`, async ({ page }, testInfo) => {
      await page.addInitScript((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 9 }));
      }, theme);
      await openApp(page);
      for (const section of ["Look and text", "Voice input", "Keys and shortcuts"]) {
        await openSettings(page, section);
        await expectAccessible(page, testInfo, `settings-${theme}-${section}`);
        await page.keyboard.press("Escape");
      }
    });
  }
});
