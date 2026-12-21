import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  putSelectionBehind,
  say,
} from "./helpers";

/**
 * Track D, the whole track (roadmap 2.12 and 2.13, Step D4): a lesson of three pages, one made from a template and a
 * worksheet put behind another, made and worked through with one way of working at a time. The pieces are in
 * pages.spec.ts, background.spec.ts and templates.spec.ts; these do the whole lesson.
 */

const THEMES = ["light", "dark", "high-contrast"] as const;
type Obj = { id: string; type: string; text?: string; onBackground?: true; page?: string };
const objects = async (page: Page) => (await boardObjects(page)) as unknown as Obj[];
const backgroundList = (page: Page) => page.getByTestId("background-list");
const pageMenu = (page: Page) => page.getByTestId("page-bar").getByRole("button", { name: /^Pages, / });

/** Counts every mouse, pen and touch press, so a test can say it used none. */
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

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

/** Types one line into the command box and presses Enter. */
async function command(page: Page, text: string) {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
}

/** Holds Shift + Space, says one thing, and lets go: every voice command. */
async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("Track D, one input method at a time", () => {
  test("with the keyboard only: a lesson of three pages, a template and a worksheet behind, worked on top", async ({
    page,
  }) => {
    await seed(page, { mode: "teacher" });
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);

    // Page 1: a warm-up.
    await addWithKeyboard(page, { kind: "Text", text: "Warm-up", x: 300, y: 300 });
    // Page 2: made from graph paper, and written on.
    await command(page, "new page with graph paper");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
    await expect(backgroundList(page)).toContainText("Graph paper");
    await addWithKeyboard(page, { kind: "Text", text: "on the grid", x: 300, y: 300 });
    // Page 3: a worksheet (a rectangle) behind, and an answer on top.
    await command(page, "add a page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
    await putSelectionBehind(page);
    await expect.poll(async () => (await objects(page)).filter((o) => o.onBackground).length).toBe(2);
    await addWithKeyboard(page, { kind: "Text", text: "my answer", x: 300, y: 300 });
    await expect(outlineItems(page)).toHaveCount(1);

    // Each page keeps its own work and its own background, gone between by keys.
    await focusBoard(page);
    await page.keyboard.press("Alt+PageUp");
    await expect(outlineItems(page).first()).toContainText("on the grid");
    await expect(backgroundList(page)).toContainText("Graph paper");
    await page.keyboard.press("Alt+PageUp");
    await expect(outlineItems(page).first()).toContainText("Warm-up");
    await expect(backgroundList(page)).toHaveCount(0);

    // Read aloud: the page's work, and its background by name.
    await page.keyboard.press("Alt+PageDown");
    await backgroundList(page).getByRole("button", { name: "Read the background" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Background: Graph paper/);
    expect(await presses(page)).toBe(0);
  });

  test("by voice only: a lesson of pages and templates, gone through and read", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await seed(page, { mode: "teacher" });
    await openApp(page);
    await focusBoard(page);
    await talk(page, "add cornell notes");
    await expect(backgroundList(page)).toContainText("Cornell notes");
    await talk(page, "new page with graph paper");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
    await talk(page, "add a page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
    await talk(page, "go to page 1");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 1 of 3");
    await expect(backgroundList(page)).toContainText("Cornell notes");
    await talk(page, "next page");
    await expect(backgroundList(page)).toContainText("Graph paper");
    await talk(page, "read the background");
    await expect
      .poll(async () =>
        (await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? [])).join(""),
      )
      .toContain("Background: Graph paper");
    await talk(page, "last page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
  });
});

test.describe("Track D at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with the page bar, a template behind work and a worksheet, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce", mode: "teacher" });
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await addWithKeyboard(page, { kind: "Text", text: "Warm-up", x: 300, y: 300 });
      await command(page, "new page with the frayer model");
      await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
      await addWithKeyboard(page, { kind: "Text", text: "word", x: 300, y: 300 });
      await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
      await pageMenu(page).click();
      await page.getByRole("menuitem", { name: "Add a page", exact: true }).click();
      await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
      await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
      await putSelectionBehind(page);
      await expect(backgroundList(page)).toContainText("Rectangle");
      await addWithKeyboard(page, { kind: "Text", text: "answer", x: 300, y: 300 });
      await expect(page.getByTestId("page-bar")).toBeVisible();
      await expectAccessible(page, testInfo, `track-d-worksheet-${theme}`);
      await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
      await page.getByTestId("page-bar").getByRole("button", { name: "Previous page" }).click();
      await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 3");
      await expect(backgroundList(page)).toContainText("Frayer model");
      await expectAccessible(page, testInfo, `track-d-template-${theme}`);
      await pageMenu(page).click();
      await expect(page.getByRole("menuitemradio", { name: "2. Page 2", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `track-d-list-${theme}`);
    });
  }
});

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 80) {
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
/**
 * Chooses an item of the menu that has just been opened (the page bar's): the ring is on the menu as a level of its
 * own, which is chosen to reach its items, and the item is then scanned to like any other.
 */
async function chooseInMenu(page: Page, name: string) {
  await page.waitForTimeout(600);
  await choose(page, "Menu", name);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

test.describe("Track D with two switches only", () => {
  test("pages are added, one from a template, and gone between, with no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { scanning: "two", mode: "teacher" });
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");

    // The menu opens as a level of its own: once it is placed, choose it, then the item.
    await choose(page, "Bottom corners", /^Pages, part \d+$/, /^Pages, Page /);
    await chooseInMenu(page, "Add a page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
    await choose(page, "Bottom corners", /^Pages, part \d+$/, /^Pages, Page /);
    await chooseInMenu(page, "New page from template…");
    await choose(page, "New page from template", /^Graph paper/);
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
    await expect(backgroundList(page)).toContainText("Graph paper");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track D with dwell only", () => {
  test("pages are added, one from a template, and gone between, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off", mode: "teacher" });
    await countPointerPresses(page);
    await openApp(page);
    const slow = { timeout: 15_000 };
    /** Rests the pointer on something until dwell presses it, after a quiet corner so nothing is "spent". */
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(pageMenu(page));
    await rest(page.getByRole("menuitem", { name: "New page from template…" }));
    const dialog = page.getByRole("dialog", { name: "New page from template" });
    await rest(dialog.getByRole("button", { name: /^Graph paper/ }));
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2", slow);
    await expect(backgroundList(page)).toContainText("Graph paper");
    await rest(pageMenu(page));
    await rest(page.getByRole("menuitem", { name: "Add a page", exact: true }));
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3", slow);
    await rest(page.getByTestId("page-bar").getByRole("button", { name: "Previous page" }));
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 3", slow);
    await expect(backgroundList(page)).toContainText("Graph paper");
    expect(await presses(page)).toBe(0);
  });
});
