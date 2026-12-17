import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, focusBoard, openApp } from "./helpers";

/**
 * Track K, the check (roadmap 2.20, Step K4): the hint count and the glossary with only the keyboard, only two
 * switches and only dwell (counting the pointer presses, none), and axe in every theme at the largest buttons.
 * The voice ways in are in glossary.spec.ts.
 */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, state);
}

async function countPointerPresses(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __presses: number };
    w.__presses = 0;
    for (const type of ["pointerdown", "mousedown", "touchstart", "click"])
      window.addEventListener(
        type,
        (e) => {
          if (type === "click" && (e as MouseEvent).detail === 0) return;
          w.__presses++;
        },
        true,
      );
  });
}
const presses = (page: Page) => page.evaluate(() => (window as unknown as { __presses: number }).__presses);

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 160) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.slice(0, 40).join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

async function reopenWith(page: Page, settings: Record<string, unknown>) {
  await page.waitForTimeout(1500);
  await page.evaluate((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, settings);
  await page.reload();
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Glossary" });
const hintsUsed = (page: Page) => page.getByTestId("hints-used");

async function runCommand(page: Page, text: string, option: RegExp) {
  await focusBoard(page);
  await page.keyboard.press("/");
  await page.keyboard.type(text);
  await page.getByRole("option", { name: option }).first().waitFor();
  await page.keyboard.press("Enter");
}

/** An equation on the board, being solved: the bar's Hint button is there. */
async function solving(page: Page, latex = "3x+2x=10") {
  await focusBoard(page);
  await page.keyboard.press("/");
  await page.keyboard.type(latex);
  await page.getByRole("option", { name: /^Step by step on / }).click();
  await expect(page.getByTestId("solve-steps")).toBeVisible();
}

test.describe("Track K with only the keyboard", () => {
  test("hints are counted, and the glossary is opened, read through and left, with no pointer press", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await openApp(page);
    // The command box and keys only: type the problem and press Enter on "Step by step".
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("3x+2x=10");
    await page
      .getByRole("option", { name: /^Step by step on / })
      .first()
      .waitFor();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("solve-steps")).toBeVisible();
    await expect(hintsUsed(page)).toHaveCount(0);
    await page.locator("[data-solve-hint]").focus();
    await page.keyboard.press("Enter");
    await expect(hintsUsed(page)).toHaveText("Hints used: 1");
    await page.keyboard.press("Enter");
    await expect(hintsUsed(page)).toHaveText("Hints used: 2");

    // A glossary word in the hint, reached with Tab, opens its entry; Escape closes it and focus comes back.
    const word = page.getByTestId("solve-hints").locator("[data-glossary-word]").first();
    await word.focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toBeVisible();
    // Tab stays inside the dialog.
    for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.closest("dialog") !== null)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await expect(word).toBeFocused();

    // The list: Tab to a word, Enter shows it.
    await page.keyboard.press("Escape");
    await runCommand(page, "glossary", /glossary/i);
    await expect(dialog(page)).toBeVisible();
    await page.getByRole("button", { name: "vertex", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toHaveText("vertex");
    await expect(page.getByTestId("glossary-picture")).toHaveAttribute("aria-label", /vertex/);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track K with dwell only", () => {
  test("a hint is taken and the glossary opened and read by resting on buttons, with no pointer press", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    await solving(page);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(page.locator("[data-solve-hint]"));
    await page.waitForTimeout(1500);
    await expect(hintsUsed(page)).toHaveText("Hints used: 1", { timeout: 15_000 });
    await rest(page.getByTestId("solve-hints").locator("[data-glossary-word]").first());
    await expect(dialog(page)).toBeVisible({ timeout: 15_000 });
    await rest(dialog(page).getByRole("button", { name: "slope", exact: true }));
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toHaveText("slope", {
      timeout: 15_000,
    });
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track K with two switches only", () => {
  test("the glossary is opened from the menu and a word chosen with only Space and Enter, and no pointer press", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await countPointerPresses(page);
    await openApp(page);
    await reopenWith(page, { scanning: "two" });
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Top corners", /^Top corners, part 1/, "Menu");
    await choose(page, "Top corners", /^Top corners, part 1/, "Glossary");
    await expect(dialog(page)).toBeVisible();
    // The dialog's words are read in parts; each part is tried until the ring reaches "vertex".
    await choose(page, "Glossary");
    let found = false;
    for (let part = 1; part <= 8 && !found; part++) {
      try {
        await choose(page, new RegExp(`^Glossary, part ${part}$`));
        try {
          await scanTo(page, /^vertex/, 30);
          await page.keyboard.press("Enter");
          found = true;
        } catch {
          await choose(page, "Back");
        }
      } catch {
        break;
      }
    }
    expect(found).toBe(true);
    await expect(page.getByTestId("glossary-entry").getByRole("heading", { level: 3 })).toHaveText("vertex");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track K accessibility", () => {
  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with the glossary open on a picture, and with the hint count showing, at the largest buttons, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce" });
      await openApp(page);
      await solving(page);
      await page.locator("[data-solve-hint]").click();
      await expect(hintsUsed(page)).toHaveText("Hints used: 1");
      await expectAccessible(page, testInfo, `hint-count-${theme}`);
      await page.getByTestId("solve-hints").locator("[data-glossary-word]").first().click();
      await dialog(page).getByRole("button", { name: "slope", exact: true }).click();
      await expect(page.getByTestId("glossary-picture")).toBeVisible();
      await expectAccessible(page, testInfo, `glossary-${theme}`);
    });
  }
});
