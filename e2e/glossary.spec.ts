import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  openApp,
  say,
  openDetails,
  openDetailsSection,
} from "./helpers";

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
    await expect(page.getByTestId("glossary-list").getByRole("option")).toHaveCount(20);

    // Typing narrows the list; choosing a word shows its entry.
    await dialog(page).getByRole("textbox", { name: "Find a word" }).fill("slo");
    await expect(page.getByTestId("glossary-list").getByRole("option")).toHaveCount(1);
    await page.getByRole("option", { name: "slope", exact: true }).click();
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
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toHaveText("term");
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
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toHaveText("term");
  });

  test("a glossary word in a hint is a button that opens its entry, and the equation's details list its words", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "3x+2x=10" });
    await openDetails(page);
    await openDetailsSection(page, "Words");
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

  test("it opens on the first word, the arrow keys, Home, End and a letter move through the words, and the chosen one is marked", async ({
    page,
  }) => {
    await openApp(page);
    await runCommand(page, "glossary");
    const heading = page.getByTestId("glossary-entry").getByRole("heading", { level: 3 });
    const list = page.getByTestId("glossary-list");
    const options = list.getByRole("option");
    const first = options.first();
    await expect(first).toHaveAttribute("aria-selected", "true");
    await expect(heading).toHaveText((await first.textContent())!.trim());
    const firstWord = (await first.textContent())!.trim();

    // The chosen row: the accent bar on its leading edge, bold text, and the selected fill.
    const look = (loc: import("@playwright/test").Locator) =>
      loc.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { bar: cs.borderInlineStartWidth, barColor: cs.borderInlineStartColor, weight: Number(cs.fontWeight) };
      });
    const on = await look(first);
    const off = await look(options.nth(1));
    expect(on.bar).toBe("3px");
    expect(on.weight).toBeGreaterThanOrEqual(700);
    expect(off.weight).toBeLessThan(700);
    expect(on.barColor).not.toBe(off.barColor);
    expect(await first.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(40);

    await first.focus();
    await page.keyboard.press("ArrowDown");
    const second = (await options.nth(1).textContent())!.trim();
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(options.nth(1)).toBeFocused();
    await expect(heading).toHaveText(second);
    await page.keyboard.press("ArrowUp");
    await expect(heading).toHaveText(firstWord);
    await page.keyboard.press("End");
    await expect(heading).toHaveText((await options.last().textContent())!.trim());
    await page.keyboard.press("Home");
    await expect(heading).toHaveText(firstWord);
    await page.keyboard.press("v");
    await expect(heading).toHaveText("variable");
    await expect(options.filter({ hasText: "variable" })).toHaveAttribute("aria-selected", "true");
  });

  test("Find chooses the first match, and with no match says so in plain words", async ({ page }) => {
    await openApp(page);
    await runCommand(page, "glossary");
    const find = dialog(page).getByRole("textbox", { name: "Find a word" });
    const entry = page.getByTestId("glossary-entry");
    await find.fill("slo");
    await expect(entry.getByRole("heading", { level: 3 })).toHaveText("slope");
    await find.fill("zzzq");
    await expect(page.getByTestId("glossary-list").getByRole("option")).toHaveCount(0);
    await expect(entry).toHaveText("No word matches “zzzq”. Try another spelling.");
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    for (const buttonSize of ["compact", "largest"] as const) {
      test(`the glossary has no serious accessibility problems, ${theme}, ${buttonSize} buttons`, async ({
        page,
      }, testInfo) => {
        await page.addInitScript(
          ([t, b]) =>
            localStorage.setItem(
              "mathcanvas-settings",
              JSON.stringify({ state: { theme: t, buttonSize: b }, version: 3 }),
            ),
          [theme, buttonSize],
        );
        await openApp(page);
        await runCommand(page, "glossary");
        await expect(dialog(page)).toBeVisible();
        await expectAccessible(page, testInfo, `glossary-${theme}-${buttonSize}`);
      });
    }
  }
});
