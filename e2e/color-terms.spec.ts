import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  openSettings,
  say,
} from "./helpers";

/** Color-coded terms (roadmap 2.19, Track J step J2): on every equation on the board, never by color alone. */

const equation = (page: Page) => page.locator('[data-math="equation"] .mc-equation').first();

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, state);
}

async function addEquation(page: Page, latex = "3x+5=x+2") {
  await addWithKeyboard(page, { kind: "Formula", latex, x: 100, y: 100 });
}

const colors = (page: Page) =>
  equation(page).evaluate((el) => [
    ...new Set([...el.querySelectorAll<HTMLElement>("[style*='color']")].map((e) => getComputedStyle(e).color)),
  ]);

test.describe("color-coded terms", () => {
  test("off by default; the Settings switch (keyboard) colors like terms, adds lines and tints, and says them in words", async ({
    page,
  }) => {
    await openApp(page);
    await addEquation(page);
    expect(await colors(page)).toEqual([]);
    await expect(equation(page).locator(".underline-line")).toHaveCount(0);
    await openSettings(page);
    await page.getByRole("switch", { name: "Color-coded terms" }).focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
    // Light theme: terms with x blue, numbers orange.
    await expect.poll(() => colors(page)).toEqual(expect.arrayContaining(["rgb(29, 78, 216)", "rgb(162, 71, 10)"]));
    await expect(equation(page).locator(".underline-line").first()).toBeVisible();
    await expect(equation(page).locator(".overline-line").first()).toBeVisible();
    await expect(equation(page).locator(".ML__box").first()).toBeVisible();
    // Said in words in the details, so color is not the only cue.
    await expect(page.getByTestId("like-terms")).toContainText("Like terms");
    await expect(page.getByTestId("like-terms")).toContainText("5 and 2");
  });

  test("the command box turns it on and off", async ({ page }) => {
    await openApp(page);
    await addEquation(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("color the terms");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => colors(page)).not.toEqual([]);
    await expect.poll(() => lastAnnouncement(page)).toContain("Color-coded terms on");
    await page.keyboard.press("/");
    await page.keyboard.type("plain terms");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => colors(page)).toEqual([]);
  });

  test("by voice: color the terms, plain terms", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addEquation(page);
    await focusBoard(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("color the terms");
    await expect.poll(() => colors(page)).not.toEqual([]);
    await talk("plain terms");
    await expect.poll(() => colors(page)).toEqual([]);
  });

  test("the dark theme uses its own colors, worked back through the dark board's inversion", async ({ page }) => {
    await seed(page, { theme: "dark", colorTerms: true });
    await openApp(page);
    await addEquation(page);
    await expect.poll(() => colors(page)).toEqual(expect.arrayContaining(["rgb(26, 75, 162)", "rgb(116, 38, 0)"]));
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with colored terms on the board and in the details at the largest buttons, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce", colorTerms: true });
      await openApp(page);
      await addEquation(page);
      await expect.poll(() => colors(page)).not.toEqual([]);
      await expectAccessible(page, testInfo, `color-terms-${theme}`);
    });
  }
});
