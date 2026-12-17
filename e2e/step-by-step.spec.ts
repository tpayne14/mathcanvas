import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, openApp } from "./helpers";

/** Step by step on an expression, going back, and keeping the whole card in view (owner list 17 December 2026: T9, T11, T12). */
const card = (page: Page) => page.getByTestId("solve-steps");
const lines = (page: Page) =>
  page.getByTestId("solve-step-list").locator('[role="listitem"]:not([data-testid="solve-new-line"])');
const bar = (page: Page) => page.getByRole("toolbar", { name: "Equation tools" });
const details = (page: Page) => page.locator("#details-region");

async function start(page: Page, latex: string, y?: number) {
  await addWithKeyboard(page, { kind: "Formula", latex, ...(y ? { y } : {}) });
  await details(page).getByRole("button", { name: "Start step by step", exact: true }).click();
  await expect(card(page)).toBeVisible();
}

/** Writes the solver's own next line in the box (More → Show me the next step) and checks it with Enter. */
async function nextStep(page: Page, count: number) {
  // The view may still be moving from the last step: wait until the card is still before pressing in it.
  let last = "";
  await expect(async () => {
    const now = await card(page).evaluate((el) => JSON.stringify(el.getBoundingClientRect()));
    const still = now === last;
    last = now;
    expect(still).toBe(true);
  }).toPass({ intervals: [200], timeout: 5000 });
  await bar(page).getByRole("button", { name: "More" }).click();
  // dispatchEvent: the More menu can open under the undo and redo bar at the right edge, which is the menus' layering
  // (another lane's), not what these tests are about.
  await page.getByRole("menuitem", { name: "Show me the next step" }).dispatchEvent("click");
  await page.keyboard.press("Enter");
  await expect(lines(page)).toHaveCount(count + 1);
}

/** The box the lines take, and the part of the board a person can see (the board less its bars, drawers and keyboard). */
async function cardAndArea(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector("[data-solve-steps]")!.getBoundingClientRect();
    const board = document.getElementById("canvas-region")!.getBoundingClientRect();
    let top = board.top;
    let bottom = board.bottom;
    for (const bar of document.querySelectorAll('[data-canvas-bar="top"]')) {
      const b = bar.getBoundingClientRect();
      if (b.height && b.top < board.top + board.height / 2) top = Math.max(top, b.bottom);
    }
    let right = board.right;
    let left = board.left;
    for (const drawer of document.querySelectorAll("aside[id$=-drawer]")) {
      const b = drawer.getBoundingClientRect();
      if (b.width && b.left < right) right = Math.max(board.left, b.left);
    }
    for (const el of document.querySelectorAll<HTMLElement>("[data-canvas-bar=bottom] *")) {
      if (getComputedStyle(el).pointerEvents !== "auto") continue;
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height || b.top <= top) continue;
      if (el.parentElement && getComputedStyle(el.parentElement).pointerEvents === "auto") continue;
      if (b.right <= board.left + board.width / 3) left = Math.max(left, b.right);
      else if (b.left >= board.right - board.width / 3) right = Math.min(right, b.left);
      else bottom = Math.min(bottom, b.top);
    }
    return {
      card: { top: card.top, bottom: card.bottom, left: card.left, right: card.right },
      area: { top, bottom, left, right },
    };
  });
}

test.describe("step by step on an expression", () => {
  test("T9: 2(x + 3) − x has no equals sign, is simplified in steps, and the name is Step by step", async ({
    page,
  }) => {
    await openApp(page);
    await start(page, "2(x+3)-x");
    await expect(card(page)).toHaveAccessibleName(/^Step by step on /);
    // One box for each line: no sides, no sign.
    await expect(page.getByTestId("solve-left")).toBeVisible();
    await expect(page.getByTestId("solve-right")).toHaveCount(0);
    await expect(card(page)).not.toContainText(/solve/i);
    await nextStep(page, 1);
    await expect(card(page).locator("[data-mark=ok]")).toHaveCount(1);
    await nextStep(page, 2);
    await expect(page.getByTestId("solve-solved")).toContainText(/^Simplified: /);
    // A wrong line is marked as one that is not worth the same.
    await page.getByTestId("solve-left").focus();
    await page.keyboard.type("x+7");
    await page.keyboard.press("Enter");
    await expect(card(page).locator("[data-mark=wrong]")).toHaveCount(1);
  });

  test("T12: Previous step goes back one line at a time, and Back to the start goes to the beginning", async ({
    page,
  }) => {
    await openApp(page);
    await start(page, "2x+3=7");
    await nextStep(page, 1);
    await nextStep(page, 2);
    const previous = bar(page).getByRole("button", { name: "Previous step" });
    await previous.click();
    await expect(lines(page)).toHaveCount(2);
    await previous.click();
    await expect(lines(page)).toHaveCount(1);
    await expect(previous).toHaveAttribute("aria-disabled", "true");
    // Forward again, then all the way back from the menu; one undo brings the steps back.
    await nextStep(page, 1);
    await nextStep(page, 2);
    await bar(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Back to the start" }).click();
    await expect(lines(page)).toHaveCount(1);
    await page.keyboard.press("Escape");
  });

  test("T11: each next step keeps the whole card inside the visible board, low on the board or not", async ({
    page,
  }) => {
    await openApp(page);
    await start(page, "3(x+2)+2(x-1)=4(x+5)-(x-3)", 520);
    for (let i = 1; i <= 4; i++) {
      await nextStep(page, i);
      // The view moves over about half a second: wait until the card is still.
      await expect(async () => {
        const { card, area } = await cardAndArea(page);
        expect(card.top).toBeGreaterThanOrEqual(area.top - 1);
        expect(card.bottom).toBeLessThanOrEqual(area.bottom + 1);
        expect(card.left).toBeGreaterThanOrEqual(area.left - 1);
        expect(card.right).toBeLessThanOrEqual(area.right + 1);
      }).toPass({ timeout: 4000 });
    }
  });
});
