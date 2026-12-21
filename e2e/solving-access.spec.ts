import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addSystem,
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  openApp,
  say,
  openDetails,
  openList,
} from "./helpers";

/**
 * Track A's check (Phase 2, Step A5): a quadratic and a system solved with no mouse at all (keyboard only, by
 * voice, and through the command box), the solving board in every theme (axe), and what is read aloud.
 */
const card = (page: Page) => page.getByTestId("solve-steps");
const lines = (page: Page) =>
  page.getByTestId("solve-step-list").locator('[role="listitem"]:not([data-testid="solve-new-line"])');
const marks = (page: Page) => card(page).locator("[data-mark]");
const solved = (page: Page) => page.getByTestId("solve-solved").filter({ hasText: "Solved:" });
const details = (page: Page) => page.locator("#details-region");
const hint = (page: Page) => page.locator("[data-solve-hint]");
const THEMES = ["light", "dark", "high-contrast"] as const;

/** Counts every mouse, pen and touch press, so a test can say it used none. */
async function countPointerPresses(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __presses: number };
    w.__presses = 0;
    for (const type of ["pointerdown", "mousedown", "touchstart", "click"])
      window.addEventListener(
        type,
        (e) => {
          // A click made by the keyboard (Enter or Space on a button) has no position.
          if (type === "click" && (e as MouseEvent).detail === 0) return;
          w.__presses++;
        },
        true,
      );
  });
}
const presses = (page: Page) => page.evaluate(() => (window as unknown as { __presses: number }).__presses);

/** Opens solving on the selected equation from the keyboard: the details panel's Start step by step button, with Enter. */
async function solveFromKeyboard(page: Page) {
  const solve = details(page).getByRole("button", { name: "Start step by step", exact: true });
  await openDetails(page);
  await solve.focus();
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeVisible();
}

/** One hint line, from the keyboard: the hint button three times writes the next line, Enter checks it. */
async function hintLine(page: Page, system: boolean) {
  const before = await lines(page).count();
  await hint(page).focus();
  for (let press = 0; press < 3; press++) await page.keyboard.press("Space");
  await page.getByTestId(system ? "solve-right-2" : "solve-right").focus();
  await page.keyboard.press("Enter");
  await expect(lines(page)).toHaveCount(before + 1);
  await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
}

async function keepGoingUntilSolved(page: Page, system: boolean) {
  for (let i = 0; i < 10 && !(await solved(page).isVisible()); i++) await hintLine(page, system);
  await expect(solved(page)).toBeVisible();
}

test.describe("Track A with no mouse", () => {
  test("keyboard only: a quadratic and a system, solved by the hints", async ({ page }) => {
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6=0" });
    await solveFromKeyboard(page);
    await keepGoingUntilSolved(page, false);
    await expect(solved(page)).toContainText("x=−2");
    await expect(solved(page)).toContainText("x=−3");
    await page.keyboard.press("Escape");
    await expect(card(page)).toBeHidden();

    await addSystem(page, "y=2x+1", "x+y=7", { x: 30, y: 400 });
    await solveFromKeyboard(page);
    await keepGoingUntilSolved(page, true);
    await expect(solved(page)).toContainText("x=2, y=5");
    await openDetails(page);
    expect(await presses(page)).toBe(0);
  });

  test("by voice: a quadratic is added, solved by factoring", async ({ page }) => {
    await countPointerPresses(page);
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("add equation x squared plus 5 x plus 6 equals 0");
    await expect(page.getByTestId("inline-math")).toBeVisible();
    await page.keyboard.press("Enter");
    await focusBoard(page);
    await talk("solve this");
    await expect(card(page)).toBeVisible();
    await hint(page).focus();
    await talk("factor");
    await expect(page.getByTestId("solve-right")).toHaveJSProperty("value", "0");
    // The line is in the boxes, where the focus now is: “done” there is Enter, which checks it.
    await talk("done");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    // The hints split it, then solve each branch; each line is checked by voice too.
    for (const done of [3, 4]) {
      await hint(page).focus();
      await talk("hint");
      await talk("hint");
      await talk("hint");
      await talk("done");
      await expect(lines(page)).toHaveCount(done);
    }
    await expect(solved(page)).toBeVisible();
    await hint(page).focus();
    await talk("done");
    await expect(card(page)).toBeHidden();
    expect(await presses(page)).toBe(0);
  });

  test("by voice: a system is added and dictated, then solved by substituting", async ({ page }) => {
    await countPointerPresses(page);
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("add a system of equations");
    // The System of Equations opens for typing: a box for each equation, the first one focused.
    const rows = page.getByTestId("inline-system-row");
    await expect(rows.first()).toBeFocused();
    await talk("y equals 2 x plus 1");
    const typed = (n: number) => rows.nth(n).evaluate((el) => (el as unknown as { value: string }).value);
    await expect.poll(() => typed(0)).toContain("y=2x+1");
    await page.keyboard.press("Enter");
    await expect(rows.nth(1)).toBeFocused();
    await talk("x plus y equals 7");
    // Dictation is typed a moment after it is heard: wait for both equations before finishing.
    await expect.poll(() => typed(1)).toContain("x+y=7");
    await talk("done");
    await expect(page.getByTestId("inline-system")).toBeHidden();
    await focusBoard(page);
    await talk("solve this");
    await expect(card(page)).toBeVisible();
    await hint(page).focus();
    await talk("substitute");
    await expect(page.getByTestId("solve-right-2")).not.toHaveJSProperty("value", "");
    await talk("done");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    for (let i = 0; i < 8 && !(await solved(page).isVisible()); i++) {
      const before = await lines(page).count();
      await hint(page).focus();
      await talk("hint");
      await talk("hint");
      await talk("hint");
      await talk("done");
      await expect(lines(page)).toHaveCount(before + 1);
    }
    await expect(solved(page)).toContainText("x=2, y=5");
    expect(await presses(page)).toBe(0);
  });

  test("through the command box: a system is added, then solved by eliminating", async ({ page }) => {
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    const ask = async (text: string) => {
      await box.fill(text);
      await page.keyboard.press("Enter");
    };
    await ask("Add a system of equations");
    // The System of Equations opens for typing: the first equation, Enter for the second, Enter to finish.
    await expect(page.getByTestId("inline-system-row").first()).toBeFocused();
    await page.keyboard.type("x+y=7");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-system-row").nth(1)).toBeFocused();
    await page.keyboard.type("2x-y=2");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-system")).toBeHidden();
    await focusBoard(page);
    await ask("Step by step on the equation");
    await expect(card(page)).toBeVisible();
    await hint(page).focus();
    await ask("add the equations");
    await expect(page.getByTestId("solve-right-2")).toHaveJSProperty("value", "9");
    await page.getByTestId("solve-right-2").focus();
    await page.keyboard.press("Enter");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    await keepGoingUntilSolved(page, true);
    await expect(solved(page)).toContainText("x=3, y=4");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("the solving board is read aloud", () => {
  test("a quadratic and a system say each step and how it was solved", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6=0" });
    await solveFromKeyboard(page);
    await keepGoingUntilSolved(page, false);
    await expect(card(page)).toHaveAccessibleName(/^Step by step on /);
    await expect(lines(page).first()).toHaveAccessibleName(/^Start: x squared plus 5 x plus 6 equals 0/);
    await expect(lines(page).nth(1)).toHaveAccessibleName(/^Step 1: /);
    await page.keyboard.press("Escape");
    // The board's copy of the equation says the whole solution.
    await openList(page);
    const outline = page.locator("#outline-region").getByRole("option").first();
    await expect(outline).toHaveAccessibleDescription(/Solving for x in \d steps\. Step 1: .*Solved: /);

    await addSystem(page, "y=2x+1", "x+y=7", { x: 30, y: 400 });
    await solveFromKeyboard(page);
    await expect(lines(page).first()).toHaveAccessibleName(
      /^Start: system of 2 equations\. First equation: y equals 2 x plus 1\. Second equation: x plus y equals 7/,
    );
    await keepGoingUntilSolved(page, true);
    await expect(lines(page).nth(1)).toHaveAccessibleName(/^Step 1: system of 2 equations\. First equation/);
    await expect(solved(page)).toContainText("In the first equation");
    await expect(solved(page)).toContainText("In the second equation");
    await page.keyboard.press("Escape");
    await openList(page);
    const options = page.locator("#outline-region").getByRole("option");
    await expect(options.last()).toHaveAccessibleDescription(
      /Solving the system in \d steps\. Step 1: system of 2 equations\. First equation: .*Solved: x equals 2 comma y equals 5/,
    );
  });
});

test.describe("axe on the solving board", () => {
  for (const theme of THEMES) {
    test(`a quadratic and a system being solved, ${theme} theme`, async ({ page }, testInfo) => {
      await page.addInitScript((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
      }, theme);
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6=0" });
      await solveFromKeyboard(page);
      await hintLine(page, false);
      await hintLine(page, false);
      await expectAccessible(page, testInfo, `quadratic-solving-${theme}`);
      await page.keyboard.press("Escape");
      await addSystem(page, "y=2x+1", "x+y=7", { x: 30, y: 400 });
      await solveFromKeyboard(page);
      await hintLine(page, true);
      await hintLine(page, true);
      await expectAccessible(page, testInfo, `system-solving-${theme}`);
    });
  }
});
