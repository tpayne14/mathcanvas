import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, fakeRecognition, fakeSpeech, openApp, say, openDetails } from "./helpers";

/** The glossary (roadmap 2.20, Track K step K3): opened four ways, a word at a time, with a picture and Read aloud. */

const dialog = (page: Page) => page.getByRole("dialog", { name: "Glossary" });

async function runCommand(page: Page, text: string) {
  await page.keyboard.press("/");
  await page.keyboard.type(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
}

async function talk(page: Page, words: string) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, words);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("glossary", () => {
  test("the command box opens it, a word shows its meaning, example, picture and Read aloud, and Escape closes it", async ({
    page,
  }) => {
    await fakeSpeech(page);
    await openApp(page);
    await runCommand(page, "glossary");
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("glossary-list").getByRole("button")).toHaveCount(20);

    // Typing narrows the list; choosing a word shows its entry.
    await dialog(page).getByRole("textbox", { name: "Find a word" }).fill("slo");
    await expect(page.getByTestId("glossary-list").getByRole("button")).toHaveCount(1);
    await page.getByRole("button", { name: "slope", exact: true }).click();
    await expect(page.getByTestId("glossary-definition")).toContainText("how steep a line is");
    const picture = page.getByTestId("glossary-picture");
    await expect(picture).toHaveAttribute("role", "img");
    await expect(picture).toHaveAttribute("aria-label", /rise/);

    await dialog(page).getByRole("button", { name: "Read aloud" }).click();
    await expect
      .poll(async () =>
        (await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? [])).join(" "),
      )
      .toContain("how steep a line is");

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
  });

  test("the main menu opens it with the keyboard", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("button", { name: "Glossary", exact: true }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("glossary-entry")).toContainText("Choose a word");
  });

  test("by voice: “what is a coefficient” opens it on that word, “open the glossary” on the list", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await talk(page, "what is a coefficient");
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { name: "coefficient" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await talk(page, "open the glossary");
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("glossary-entry")).toContainText("Choose a word");
  });

  test("a glossary word in a hint is a button that opens its entry, and the equation's details list its words", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "3x+2x=10" });
    await openDetails(page);
    const words = page.getByTestId("equation-words");
    await expect(words.getByRole("button", { name: "like terms" })).toBeVisible();
    await expect(words.getByRole("button", { name: "coefficient" })).toBeVisible();

    await page.locator("#details-region").getByRole("button", { name: "Start step by step", exact: true }).click();
    await page.locator("[data-solve-hint]").click();
    const word = page.getByTestId("solve-hints").locator("[data-glossary-word]").first();
    await expect(word).toHaveAccessibleName(/what does it mean/);
    await word.click();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toHaveText("term");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
  });
});
