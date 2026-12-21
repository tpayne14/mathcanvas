import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import type { GlossaryCard } from "../src/doc/types";
import { boardObjects, expectAccessible, fakeRecognition, focusBoard, openApp, say, openDetails } from "./helpers";

/** Glossary cards (the owner's list of 16 December 2026, item 58; Phase 2, P14). */

const cards = async (page: Page) =>
  (await boardObjects(page)).filter((o): o is GlossaryCard => o.type === "glossaryCard");

/** Opens the Add object menu and chooses the Glossary card tile. */
async function openAddPicker(page: Page) {
  await page.getByRole("button", { name: "Add object" }).click();
  const dialog = page.getByRole("dialog", { name: "Add object" });
  await dialog.getByRole("radio", { name: "Glossary card" }).click();
  return dialog;
}

test.describe("a glossary card", () => {
  test("is added from the Add object menu by searching, with the mouse", async ({ page }) => {
    await openApp(page);
    const dialog = await openAddPicker(page);
    await dialog.getByRole("combobox", { name: "Find a word" }).fill("slo");
    const rows = dialog.getByRole("option");
    await expect(rows.first()).toContainText("slope");
    expect(await rows.count()).toBeLessThanOrEqual(6);
    // Each row is at least 44 px tall.
    expect((await rows.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await rows.first().click();
    await expect.poll(async () => (await cards(page)).map((c) => c.term)).toEqual(["slope"]);
    // It is drawn as a card: the word as a heading, its meaning, an example and a picture.
    await expect(page.locator(`[data-part="card"]`)).toHaveCount(1);
    await expect(page.locator(`.mc-objects [data-part="heading"]`)).toContainText("slope");
    await expect(page.locator(`.mc-objects [data-part="picture"]`)).toHaveCount(1);
  });

  test("is added by keyboard: type, arrow down, Enter", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Glossary card", exact: true }).focus();
    await page.keyboard.press("Space");
    await dialog.getByRole("combobox", { name: "Find a word" }).focus();
    await page.keyboard.type("e");
    await page.keyboard.press("ArrowDown");
    const second = await dialog.getByRole("option", { selected: true }).getAttribute("data-glossary-result");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await cards(page)).map((c) => c.term)).toEqual([second]);
  });

  test("is added by the command box and by voice, and its word changed from its bar, undone in one step", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("add a glossary card");
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Add a glossary card" });
    await expect(picker).toBeVisible();
    await page.keyboard.type("vert");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await cards(page)).map((c) => c.term)).toEqual(["vertex"]);

    // Voice: with a word it adds at once.
    await focusBoard(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, "add a glossary card for root");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect.poll(async () => (await cards(page)).map((c) => c.term).sort()).toEqual(["root", "vertex"]);

    // The new card is selected: its bar changes the word.
    const bar = page.getByRole("toolbar", { name: "Glossary card tools" });
    await expect(bar).toBeVisible();
    await bar.getByRole("button", { name: "Change word" }).click();
    const change = page.getByRole("dialog", { name: "Change the word" });
    await expect(change).toBeVisible();
    await change.getByRole("combobox", { name: "Find a word" }).fill("coeff");
    await change.getByRole("option", { name: /coefficient/ }).click();
    await expect.poll(async () => (await cards(page)).map((c) => c.term).sort()).toEqual(["coefficient", "vertex"]);
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await cards(page)).map((c) => c.term).sort()).toEqual(["root", "vertex"]);
  });

  test("has text formatting in its bar: bigger, smaller, bold, italic, underline", async ({ page }) => {
    await openApp(page);
    const dialog = await openAddPicker(page);
    await dialog.getByRole("combobox", { name: "Find a word" }).fill("term");
    await dialog.getByRole("option").first().click();
    const bar = page.getByRole("toolbar", { name: "Glossary card tools" });
    await expect(bar).toBeVisible();
    const size = async () => (await cards(page))[0]!.fontSize;
    const before = await size();
    await bar.getByRole("button", { name: "Bigger text", exact: true }).click();
    await expect.poll(size).toBeGreaterThan(before);
    await bar.getByRole("button", { name: "Bold" }).click();
    await bar.getByRole("button", { name: "Underline" }).click();
    await expect.poll(async () => (await cards(page))[0]!).toMatchObject({ bold: true, underline: true });
    await expect(bar.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await expect(bar.getByRole("button", { name: "Italic" })).toHaveAttribute("aria-pressed", "false");
    await bar.getByRole("button", { name: "Bold" }).click();
    await expect.poll(async () => (await cards(page))[0]!.bold).toBeFalsy();
  });

  test("a word with a picture shows it, and the key hint says how to change the word", async ({ page }) => {
    await openApp(page);
    const dialog = await openAddPicker(page);
    await dialog.getByRole("combobox", { name: "Find a word" }).fill("parabola");
    await dialog.getByRole("option").first().click();
    await expect(page.locator(`.mc-objects [data-part="picture"]`)).toHaveCount(1);
    await openDetails(page);
    await expect(page.getByText("Change word in the bar picks another word")).toBeVisible();
  });
});

for (const theme of ["light", "dark", "high-contrast"] as const) {
  test(`axe: a board with a glossary card, its bar and the picker, ${theme} theme`, async ({ page }, testInfo) => {
    await openApp(page);
    await page.evaluate((t) => {
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
    }, theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await openApp(page);
    const dialog = await openAddPicker(page);
    await dialog.getByRole("combobox", { name: "Find a word" }).fill("slo");
    await expectAccessible(page, testInfo, `glossary-card-add-${theme}`);
    await dialog.getByRole("option").first().click();
    await expect(page.getByRole("toolbar", { name: "Glossary card tools" })).toBeVisible();
    await expectAccessible(page, testInfo, `glossary-card-${theme}`);
  });
}
