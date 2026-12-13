import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  say,
  selectedIds,
} from "./helpers";

/** Focus mode: one problem at a time (roadmap 2.18, Track I step I2). */

const banner = (page: Page) => page.getByTestId("focus-banner");
const dimmed = (page: Page) => page.locator("g.mc-dim");

async function threeProblems(page: Page) {
  for (const [i, y] of [100, 250, 400].entries())
    await addWithKeyboard(page, { kind: "Text", text: `Problem ${i + 1}`, x: 100, y });
  await focusBoard(page);
  // Nothing is selected, so focus starts on the first problem.
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await selectedIds(page)).length).toBe(0);
}

async function runCommand(page: Page, text: string) {
  await page.keyboard.press("/");
  await page.keyboard.type(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
}

test.describe("focus mode", () => {
  test("the command box starts it, the buttons and Escape move and leave it, and the rest is dimmed", async ({
    page,
  }) => {
    await openApp(page);
    await threeProblems(page);
    await expect(dimmed(page)).toHaveCount(0);
    await runCommand(page, "focus on one problem");
    await expect(banner(page)).toBeVisible();
    await expect(page.getByTestId("focus-text")).toContainText("problem 1 of 3");
    await expect(dimmed(page)).toHaveCount(2);
    await expect(page.locator("g[data-focus]")).toHaveCount(1);
    await banner(page).getByRole("button", { name: "Next problem" }).click();
    await expect(page.getByTestId("focus-text")).toContainText("problem 2 of 3");
    await expect(dimmed(page)).toHaveCount(2);
    await expect.poll(() => lastAnnouncement(page)).toContain("problem 2 of 3");
    await banner(page).getByRole("button", { name: "Next problem" }).click();
    await banner(page).getByRole("button", { name: "Next problem" }).click();
    await expect.poll(() => lastAnnouncement(page, "assertive")).toBe("That's the last problem.");
    await banner(page).getByRole("button", { name: "Previous problem" }).click();
    await expect(page.getByTestId("focus-text")).toContainText("problem 2 of 3");
    await page.keyboard.press("Escape");
    await expect(banner(page)).toBeHidden();
    await expect(dimmed(page)).toHaveCount(0);
  });

  test("by voice: focus, next problem, previous problem, exit focus", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await threeProblems(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("focus");
    await expect(page.getByTestId("focus-text")).toContainText("problem 1 of 3");
    await talk("next problem");
    await expect(page.getByTestId("focus-text")).toContainText("problem 2 of 3");
    await talk("previous problem");
    await expect(page.getByTestId("focus-text")).toContainText("problem 1 of 3");
    await talk("exit focus");
    await expect(banner(page)).toBeHidden();
    await expect(dimmed(page)).toHaveCount(0);
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with focus mode on at the largest buttons, ${theme} theme`, async ({ page }, testInfo) => {
      await page.addInitScript(
        (values) => {
          const k = "mathcanvas-settings";
          const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
          saved.state = { ...saved.state, ...values };
          localStorage.setItem(k, JSON.stringify(saved));
        },
        { theme, buttonSize: "largest", motion: "reduce" },
      );
      await openApp(page);
      await threeProblems(page);
      await runCommand(page, "focus on one problem");
      await expect(banner(page)).toBeVisible();
      await expectAccessible(page, testInfo, `focus-${theme}`);
    });
  }
});
