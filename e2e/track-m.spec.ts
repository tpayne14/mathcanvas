import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, fakeRecognition, focusBoard, openApp, say, selectedIds, openDetails } from "./helpers";
import { chooseKeyByName } from "./bigKeyboardKeys";

/**
 * Track M's check (Phase 2, Step M9): one Algebra 1 problem, 2x + 3 = 11, added, solved a step at a time and finished with
 * only dwell, with only switches, and with only voice; and the big keyboard with its suggestions in every theme at the
 * Largest button size (axe). Each test counts the presses it makes by a means it should not use.
 */

type Seed = Record<string, unknown>;

async function seed(page: Page, state: Seed) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

const keyboard = (page: Page) => page.getByTestId("big-keyboard");
const key = (page: Page, name: string) => keyboard(page).locator(`[data-big-key="${name}"]`);
const card = (page: Page) => page.getByTestId("solve-steps");
const lines = (page: Page) =>
  page.getByTestId("solve-step-list").locator('[role="listitem"]:not([data-testid="solve-new-line"])');
const solved = (page: Page) => page.getByTestId("solve-solved").filter({ hasText: "Solved:" });
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";

/** Counts the presses of the mouse and the keyboard's own keys, so a test can say what it did not use. */
async function countInput(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __clicks: number; __keys: number };
    w.__clicks = 0;
    w.__keys = 0;
    for (const type of ["pointerdown", "mousedown", "touchstart"])
      window.addEventListener(type, () => w.__clicks++, true);
    window.addEventListener("keydown", () => w.__keys++, true);
  });
}
const counts = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __clicks: number; __keys: number };
    return { clicks: w.__clicks, keys: w.__keys };
  });

const SETUP = { mathKeyboard: "big", mathSuggestions: true };

test.describe("Track M: 2x + 3 = 11 with one kind of input", () => {
  test("dwell only: the pointer rests, nothing is clicked and no key is pressed", async ({ page }) => {
    // The Board panel starts on its Details tab, where the equation's Start step by step is: a dwell test presses nothing else.
    await seed(page, {
      ...SETUP,
      dwell: true,
      dwellMs: 300,
      buttonSize: "largest",
      boardPanel: { open: true, tab: "details" },
    });
    await countInput(page);
    await openApp(page);
    let at = 0;
    const dwellOn = async (target: Locator) => {
      // A press has a short cooldown, so the next rest starts after it.
      await page.waitForTimeout(650);
      await target.scrollIntoViewIfNeeded();
      const box = (await target.boundingBox())!;
      // Leave first, so resting on the next one starts afresh.
      await page.mouse.move(10, 10 + (at++ % 2));
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    };

    // Add object, Equation, the keyboard, and the keys.
    await dwellOn(page.getByRole("button", { name: "Add object" }));
    await dwellOn(page.getByRole("option", { name: "Equation", exact: true }));
    await dwellOn(page.getByRole("button", { name: "Math keyboard", exact: true }));
    await expect(keyboard(page)).toBeVisible();
    for (const name of ["2", "x", "Plus", "3", "Equals", "1", "1"]) {
      await dwellOn(key(page, name));
      await expect(page.locator(".mc-dwell-ring")).toHaveCount(0);
    }
    const field = page.getByTestId("inline-math");
    await expect(field).toHaveJSProperty("value", "2x+3=11");
    await dwellOn(page.getByRole("button", { name: "Done", exact: true }));
    await expect(field).toBeHidden();

    // Solve it: the details panel's Solve, then the solver's own next step, checked, until solved.
    await dwellOn(page.locator("#details-region").getByRole("button", { name: "Start step by step", exact: true }));
    await expect(card(page)).toBeVisible();
    for (let i = 0; i < 8 && !(await solved(page).isVisible()); i++) {
      const before = await lines(page).count();
      const next = keyboard(page).getByRole("button", { name: /^Suggestion \d: Next step/ });
      await dwellOn(next);
      await expect(page.getByTestId("solve-right")).not.toHaveJSProperty("value", "");
      await dwellOn(key(page, "Check the line"));
      await expect(lines(page)).toHaveCount(before + 1);
    }
    await expect(solved(page)).toContainText("x=4");
    expect(await counts(page)).toEqual({ clicks: 0, keys: 0 });
  });

  test("two switches only: Space moves the ring and Enter chooses, no other key and no pointer", async ({ page }) => {
    await seed(page, { ...SETUP, scanning: "two", typingKeys: "scan", buttonSize: "largest" });
    await page.addInitScript(() => {
      const w = window as unknown as { __other: string[] };
      w.__other = [];
      window.addEventListener(
        "keydown",
        (e) => {
          // Only keys a person pressed: Done typing sends the field its own Escape.
          if (e.isTrusted && e.key !== " " && e.key !== "Enter") w.__other.push(e.key);
        },
        true,
      );
    });
    await countInput(page);
    await openApp(page);
    await focusBoard(page);

    const press = (name: string) => page.keyboard.press(name);
    const scanTo = async (name: RegExp | string, max = 80) => {
      for (let i = 0; i < max; i++) {
        const text = await labelText(page);
        if (typeof name === "string" ? text === name : name.test(text)) return;
        await press("Space");
        await expect.poll(() => labelText(page)).not.toBe(text);
      }
      throw new Error(`The ring never reached ${String(name)}; it is on ${await labelText(page)}`);
    };
    const matches = (text: string, name: RegExp | string) =>
      typeof name === "string" ? text === name : name.test(text);
    /** Looks through this level, and into each "part" of it, for the item; chooses it. False at the end of the level. */
    const visited = new Set<string>();
    const find = async (name: RegExp | string, depth = 0): Promise<boolean> => {
      for (let i = 0; i < 40; i++) {
        const text = await labelText(page);
        if (matches(text, name)) {
          await press("Enter");
          return true;
        }
        if (text === "Back" || text === "Exit scanning") return false;
        if (/, part \d+$|^Equation tools/.test(text) && !visited.has(`${depth}:${text}`)) {
          visited.add(`${depth}:${text}`);
          await press("Enter");
          if (await find(name, depth + 1)) return true;
          await scanTo("Back");
          await press("Enter");
          visited.add(`${depth}:${text}`);
          continue;
        }
        await press("Space");
        await expect.poll(() => labelText(page)).not.toBe(text);
      }
      return false;
    };
    /** Chooses an item in a dialog, wherever it is among the parts. */
    const chooseIn = async (name: RegExp | string) => {
      visited.clear();
      // A choice starts the ring again from the top: the open dialog is one level of its own.
      await choose("Add object");
      expect(await find(name), `the ring found ${String(name)}`).toBe(true);
      // The ring starts again from the top once the page has drawn what that did.
      await page.waitForTimeout(400);
    };
    const choose = async (name: RegExp | string) => {
      await scanTo(name);
      await press("Enter");
    };
    /** A key of the on-screen keyboard: its keys, the group, then the key. */
    const chooseGroupKey = async (group: RegExp, name: RegExp | string) => {
      await choose("On-screen keyboard");
      await choose(group);
      await choose(name);
    };
    const chooseKey = (name: string) =>
      chooseKeyByName(
        page,
        async (group, k) => {
          await chooseGroupKey(group, k);
        },
        name,
      );

    // Start scanning, then Add object, Equation and the keyboard.
    await press("Enter");
    await choose("Dock");
    await choose(/^Tools, part 5/);
    await choose("Add object");
    await choose("Add");
    await choose(/^Math, part 1/);
    await choose("Equation");
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await page.waitForTimeout(300);
    // The field's typing panel has Keyboard, which is the big one.
    await choose("Keyboard");
    await expect(keyboard(page)).toBeVisible();
    await page.waitForTimeout(400);
    await chooseKey("2");
    await chooseGroupKey(/^Suggestions/, "Suggestion 1: x");
    await chooseKey("Plus");
    await chooseKey("3");
    await chooseKey("Equals");
    await chooseKey("1");
    await chooseKey("1");
    await expect(field).toHaveJSProperty("value", "2x+3=11");
    await choose("Done typing");
    await expect(field).toBeHidden();
    await page.waitForTimeout(500);

    // The new equation is selected: its bar, Solve.
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    visited.clear();
    expect(await find("Step by step"), "the ring found Step by step").toBe(true);
    await expect(card(page)).toBeVisible();
    for (let i = 0; i < 8 && !(await solved(page).isVisible()); i++) {
      const before = await lines(page).count();
      await chooseGroupKey(/^Suggestions/, /^Suggestion \d: Next step/);
      await expect(page.getByTestId("solve-right")).not.toHaveJSProperty("value", "");
      await chooseGroupKey(/^Step by step keys/, "Check the line");
      await expect(lines(page)).toHaveCount(before + 1);
    }
    await expect(solved(page)).toContainText("x=4");
    const other = await page.evaluate(() => (window as unknown as { __other: string[] }).__other);
    expect(other).toEqual([]);
    expect((await counts(page)).clicks).toBe(0);
  });

  test("voice only: the problem is added, solved and finished by saying it, with no pointer", async ({ page }) => {
    await countInput(page);
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    // The mic is held with Shift + Space; that is the only key used, and every command is spoken.
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("add equation 2 x plus 3 equals 11");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "2x+3=11");
    await talk("done");
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    await talk("solve this");
    await expect(card(page)).toBeVisible();
    for (let i = 0; i < 8 && !(await solved(page).isVisible()); i++) {
      const before = await lines(page).count();
      await talk("hint");
      await talk("hint");
      await talk("hint");
      await expect(page.getByTestId("solve-right")).not.toHaveJSProperty("value", "");
      await talk("done");
      await expect(lines(page)).toHaveCount(before + 1);
    }
    await expect(solved(page)).toContainText("x=4");
    await talk("stop solving");
    await expect(card(page)).toBeHidden();
    expect((await counts(page)).clicks).toBe(0);
  });
});

const THEMES = ["light", "dark", "high-contrast"] as const;

test.describe("Track M passes axe at the Largest size, in every theme", () => {
  for (const theme of THEMES) {
    test(`the big keyboard with suggestions, in a formula and while solving, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { ...SETUP, buttonSize: "largest", theme, textScale: 1.25 });
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await page.getByRole("button", { name: "Formula", exact: true }).click();
      await page.mouse.click(420, 260);
      const field = page.locator("math-field").first();
      await expect(field).toBeFocused();
      await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
      await expect(keyboard(page)).toBeVisible();
      for (const name of ["2", "x", "Plus"]) await key(page, name).click();
      await expect(page.getByTestId("big-suggestions")).toBeVisible();
      await expectAccessible(page, testInfo, `suggestions-${theme}`);

      for (const name of ["3", "Equals", "1", "1"]) await key(page, name).click();
      await page.keyboard.press("Enter");
      await openDetails(page);
      await page.locator("#details-region").getByRole("button", { name: "Start step by step", exact: true }).click();
      await expect(page.getByTestId("solve-left")).toBeFocused();
      await expect(keyboard(page).getByRole("button", { name: /^Suggestion \d: Next step/ })).toBeVisible();
      await expectAccessible(page, testInfo, `suggestions-solving-${theme}`);
    });
  }

  test("the Formula tool's island names its Fraction and Power buttons by what they show (WCAG 2.5.3)", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.click(420, 420);
    await expect(page.locator("math-field").first()).toBeFocused();
    await expect(page.getByRole("button", { name: "a⁄b fraction" })).toBeVisible();
    await expect(page.getByRole("button", { name: "x² power" })).toBeVisible();
    await expectAccessible(page, testInfo, "formula-island");
  });
});
