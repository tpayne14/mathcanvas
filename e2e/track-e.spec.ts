import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  chooseFromMenu,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  openApp,
  say,
} from "./helpers";

/**
 * Track E, the whole track (roadmap 2.14, Step E4): a two-sheet worksheet brought in, written on and printed, with
 * one way of working at a time. The pieces are in worksheet.spec.ts and print.spec.ts; these do the whole thing.
 */

const FIXTURE = "e2e/fixtures/worksheet.pdf";
const THEMES = ["light", "dark", "high-contrast"] as const;
const pageMenu = (page: Page) => page.getByTestId("page-bar").getByRole("button", { name: /^Pages, / });
const root = (page: Page) => page.getByTestId("print-root");
const prints = (page: Page) => page.evaluate(() => (window as unknown as { __prints: number }).__prints);

/** Stands in for the browser's print window, and counts every mouse, pen and touch press. */
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __prints: number; __presses: number };
    w.__prints = 0;
    w.__presses = 0;
    window.print = () => {
      w.__prints++;
    };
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

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

async function command(page: Page, text: string) {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
}

async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

/** The two sheets are in, on pages 2 and 3, and the board is on the first of them. */
async function expectImported(page: Page) {
  await expect(pageMenu(page)).toHaveAccessibleName("Pages, Worksheet p. 1, page 2 of 3", { timeout: 20_000 });
}

/** Three pages are printed, and the board stays where it was. */
async function expectPrintedAll(page: Page) {
  await expect.poll(() => prints(page)).toBe(1);
  await expect(root(page).locator("section.print-page")).toHaveCount(3);
  await expect(pageMenu(page)).toHaveAccessibleName(/^Pages, Worksheet p\. 1, page 2 of 3$/);
}

test.describe("Track E, one input method at a time", () => {
  test("with the keyboard only: bring a worksheet in, write on it, print all pages", async ({ page }) => {
    await seed(page, { mode: "teacher" });
    await instrument(page);
    await openApp(page);
    await focusBoard(page);
    const chooser = page.waitForEvent("filechooser");
    await command(page, "bring in a worksheet");
    await (await chooser).setFiles(FIXTURE);
    await expectImported(page);
    await addWithKeyboard(page, { kind: "Text", text: "x equals four", x: 300, y: 300 });
    await command(page, "print all pages");
    await expectPrintedAll(page);
    expect(await presses(page)).toBe(0);
  });

  test("by voice only: bring a worksheet in, print it as a blank worksheet", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await seed(page, { mode: "teacher" });
    await instrument(page);
    await openApp(page);
    await focusBoard(page);
    const chooser = page.waitForEvent("filechooser");
    await talk(page, "bring in a worksheet");
    await (await chooser).setFiles(FIXTURE);
    await expectImported(page);
    await talk(page, "print as a worksheet");
    const printing = page.getByRole("dialog", { name: "Print" });
    await expect(printing.getByRole("switch", { name: "Blank worksheet" })).toBeChecked();
    await printing.getByRole("radio", { name: /^All pages/ }).focus();
    await page.keyboard.press("Space");
    await printing.getByRole("button", { name: "Print", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => prints(page)).toBe(1);
    await expect(root(page).locator(".print-name-line")).toHaveCount(3);
  });
});

test.describe("Track E at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with the Worksheet tile and both print dialogs, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce", mode: "teacher" });
      await instrument(page);
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await page.getByRole("button", { name: "Add object" }).click();
      const add = page.getByRole("dialog", { name: "Add object" });
      await add.getByRole("radio", { name: "Worksheet", exact: true }).click();
      await expect(add.getByLabel("Worksheet file (PDF or picture)")).toBeVisible();
      await expectAccessible(page, testInfo, `track-e-tile-${theme}`);
      await add.getByLabel("Worksheet file (PDF or picture)").setInputFiles(FIXTURE);
      await add.getByRole("button", { name: "Add the worksheet" }).click();
      await expectImported(page);
      await addWithKeyboard(page, { kind: "Text", text: "answer", x: 300, y: 300 });
      await chooseFromMenu(page, "Print or save as PDF");
      const printing = page.getByRole("dialog", { name: "Print" });
      await expect(printing).toBeVisible();
      await expectAccessible(page, testInfo, `track-e-print-${theme}`);
      await printing.getByRole("switch", { name: "Blank worksheet" }).click();
      await expectAccessible(page, testInfo, `track-e-blank-${theme}`);
    });
  }
});

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 120) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

/** Chooses an item of the menu that has just been opened (the page bar's): the menu is a level of its own. */
async function chooseInMenu(page: Page, name: string) {
  await page.waitForTimeout(600);
  await choose(page, "Menu", name);
}

test.describe("Track E with two switches only", () => {
  test("a worksheet is brought in and printed with no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { scanning: "two", mode: "teacher" });
    await instrument(page);
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    const chooser = page.waitForEvent("filechooser");
    await choose(page, "Bottom corners", /^Pages, part \d+$/, /^Pages, Page /);
    await chooseInMenu(page, "New pages from a worksheet…");
    await (await chooser).setFiles(FIXTURE);
    await expectImported(page);
    // The ring goes into the top corners to the menu button; once the menu is open it lists the menu's items.
    await choose(page, "Top corners", "Top corners, part 1", "Menu");
    await choose(page, "Top corners", /^Top corners, part 1/, "Print or save as PDF");
    await choose(page, "Print", "Print, part 2");
    await choose(page, /^All pages/);
    await choose(page, "Print", "Print, part 3");
    await scanTo(page, "Print");
    await page.keyboard.press("Enter");
    await expectPrintedAll(page);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track E with dwell only", () => {
  test("a worksheet is brought in and printed with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off", mode: "teacher" });
    await instrument(page);
    await openApp(page);
    const slow = { timeout: 15_000 };
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const chooser = page.waitForEvent("filechooser");
    await rest(pageMenu(page));
    await rest(page.getByRole("menuitem", { name: "New pages from a worksheet…" }));
    await (await chooser).setFiles(FIXTURE);
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Worksheet p. 1, page 2 of 3", slow);
    await rest(page.getByRole("button", { name: "Menu", exact: true }));
    await rest(page.getByRole("button", { name: "Print or save as PDF", exact: true }));
    const allPages = page.getByRole("dialog", { name: "Print" }).getByRole("radio", { name: /^All pages/ });
    await rest(allPages);
    await expect(allPages).toBeChecked(slow);
    await rest(page.getByRole("dialog", { name: "Print" }).getByRole("button", { name: "Print", exact: true }));
    await expectPrintedAll(page);
    expect(await presses(page)).toBe(0);
  });
});
