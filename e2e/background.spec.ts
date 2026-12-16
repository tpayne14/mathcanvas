import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  boardToPage,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  lastAnnouncement,
  openApp,
  openSettings,
  outlineItems,
  say,
  selectedIds,
} from "./helpers";

/** The locked background (roadmap 2.13, Track D step D2): drawn under the work, out of a student's reach, a teacher's to unlock. */

const THEMES = ["light", "dark", "high-contrast"] as const;
type Obj = { id: string; type: string; text?: string; onBackground?: true; position: { x: number; y: number } };
const objects = async (page: Page) => (await boardObjects(page)) as unknown as Obj[];
const backgroundList = (page: Page) => page.getByTestId("background-list");
const ask = async (page: Page, text: string) => {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
};
const display = (page: Page) => page.getByRole("button", { name: "Settings", exact: true });

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

/** A teacher's board: a worksheet (a rectangle) put on the background with the bar's More menu, then a student's text. */
async function worksheetBehindWork(page: Page) {
  await seed(page, { mode: "teacher" });
  await openApp(page);
  await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
  await outlineItems(page).first().click();
  const bar = page.getByRole("toolbar", { name: /tools$/ });
  await bar.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Put on the background" }).click();
  await expect.poll(async () => (await objects(page))[0]?.onBackground).toBe(true);
  await addWithKeyboard(page, { kind: "Text", text: "student work", x: 300, y: 300 });
}

test.describe("the locked background", () => {
  test("a teacher puts a worksheet on it from the bar's More menu: it leaves the outline, Select all and Tab, and is listed and read", async ({
    page,
  }) => {
    await worksheetBehindWork(page);
    // Out of the outline and the board's Tab stops; named in the List drawer's Background section.
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toContainText("student work");
    await expect(backgroundList(page)).toContainText("Rectangle");
    await expect(page.locator('#canvas-region [data-object-id][tabindex="0"]')).toHaveCount(1);
    await expect(page.locator("#canvas-region [data-inert]")).toHaveCount(1);
    // Select all takes only what a student can reach.
    await ask(page, "select all");
    expect(await selectedIds(page)).toHaveLength(1);
    // Read aloud says there is a worksheet, without reading it as an object.
    await backgroundList(page).getByRole("button", { name: "Read the background" }).click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Background: Rectangle/);
  });

  test("a student draws over it and cannot select, move or delete it, with the pointer or the keys", async ({
    page,
  }) => {
    await worksheetBehindWork(page);
    await display(page).click();
    await page.getByRole("radio", { name: "Student" }).click();
    await page.keyboard.press("Escape");
    const sheet = (await objects(page)).find((o) => o.onBackground)!;
    const where = { x: sheet.position.x, y: sheet.position.y };
    // Its left edge is under the pointer: the pointer goes through, and nothing is selected.
    const edge = await boardToPage(page, where.x, where.y + 40);
    await page.mouse.click(edge.x, edge.y);
    expect(await selectedIds(page)).toEqual([]);
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + 60, edge.y + 60, { steps: 4 });
    await page.mouse.up();
    // The keys: Select all, then Delete, take only the student's own work.
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await objects(page)).length).toBe(1);
    const left = (await objects(page))[0]!;
    expect(left.onBackground).toBe(true);
    expect(left.position).toEqual(where);
    // By name, a voice or typed command doesn't find it either; it can only be read.
    await ask(page, "select rectangle 1");
    expect(await selectedIds(page)).toEqual([]);
    // And a student has no way to unlock it.
    await display(page).click();
    await expect(page.getByRole("switch", { name: "Edit the background" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await ask(page, "edit the background");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("Only a teacher");
  });

  test("a teacher unlocks it with the switch, moves it, takes it off, and locks it again", async ({ page }) => {
    await worksheetBehindWork(page);
    await expect(outlineItems(page)).toHaveCount(1);
    await display(page).click();
    const unlock = page.getByRole("switch", { name: "Edit the background" });
    await unlock.focus();
    await page.keyboard.press("Space");
    await expect(unlock).toBeChecked();
    await page.keyboard.press("Escape");
    // Unlocked: it is in the outline (named as on the background), selectable, and moves with the keys.
    await expect(outlineItems(page)).toHaveCount(2);
    await expect(backgroundList(page)).toHaveCount(0);
    await expect(page.getByTestId("key-hint")).toContainText("Background unlocked");
    const sheet = (await objects(page)).find((o) => o.onBackground)!;
    await outlineItems(page).first().click();
    await page.locator(`#canvas-region [data-object-id="${sheet.id}"]`).focus();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await objects(page)).find((o) => o.id === sheet.id)!.position.x)
      .toBeGreaterThan(sheet.position.x);
    // Take it off the background by the bar's More menu: it is an ordinary object again.
    await page
      .getByRole("toolbar", { name: /tools$/ })
      .getByRole("button", { name: "More", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Take off the background" }).click();
    await expect.poll(async () => (await objects(page)).find((o) => o.id === sheet.id)!.onBackground).toBeUndefined();
    // Put it back by the command box, and lock.
    await ask(page, "put this on the background");
    await expect.poll(async () => (await objects(page)).find((o) => o.id === sheet.id)!.onBackground).toBe(true);
    await ask(page, "lock the background");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(backgroundList(page)).toBeVisible();
    // It is the same board after a reload, and the background is locked again.
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(backgroundList(page)).toBeVisible();
  });

  test("by voice: read it, unlock it, put the selection on it, and lock it", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await seed(page, { mode: "teacher" });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
    await focusBoard(page);
    const talk = async (...words: string[]) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, ...words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("read the background");
    await expect.poll(() => lastAnnouncement(page)).toContain("nothing on its background");
    await outlineItems(page).first().click();
    await focusBoard(page);
    await talk("put this on the background");
    await expect.poll(async () => (await objects(page))[0]?.onBackground).toBe(true);
    await expect(outlineItems(page)).toHaveCount(0);
    await talk("show the background");
    await expect
      .poll(async () =>
        (await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? [])).join(""),
      )
      .toMatch(/^Background: Rectangle/);
    await talk("edit the background");
    await expect(outlineItems(page)).toHaveCount(1);
    await outlineItems(page).first().click();
    await focusBoard(page);
    await talk("take this off the background");
    await expect.poll(async () => (await objects(page))[0]?.onBackground).toBeUndefined();
    await talk("lock the background");
    await expect(outlineItems(page)).toHaveCount(1);
  });

  for (const unlocked of [false, true]) {
    test(`with two switches, scanning stops on the student's work ${unlocked ? "and, with the background unlocked, on it too" : "and skips the background"}`, async ({
      page,
    }) => {
      await worksheetBehindWork(page);
      if (unlocked) {
        await page.evaluate(() =>
          (
            window as unknown as { __mathcanvas: { workspace: { actions: { editBackground(on: boolean): void } } } }
          ).__mathcanvas.workspace.actions.editBackground(true),
        );
      }
      const dialog = await openSettings(page, "Switch scanning");
      await dialog.getByRole("radio", { name: "Two switches" }).click();
      await dialog.getByRole("button", { name: "Close settings" }).click();
      await expect(dialog).toBeHidden();
      const label = page.getByTestId("scan-label");
      await focusBoard(page);
      await page.keyboard.press("Enter");
      for (let i = 0; i < 60 && !/^Board/.test((await label.textContent()) ?? ""); i++) {
        const was = await label.textContent();
        await page.keyboard.press("Space");
        await expect.poll(async () => label.textContent()).not.toBe(was);
      }
      await page.keyboard.press("Enter");
      const seen: string[] = [];
      for (let i = 0; i < 4; i++) {
        seen.push(((await label.textContent()) ?? "").trim());
        await page.keyboard.press("Space");
      }
      expect(seen.some((s) => /student/i.test(s))).toBe(true);
      expect(seen.some((s) => /^Rectangle/.test(s))).toBe(unlocked);
    });
  }
});

test.describe("the background at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with a locked background, its list, the switch and the bar's menu, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce" });
      await worksheetBehindWork(page);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await expect(backgroundList(page)).toBeVisible();
      await expectAccessible(page, testInfo, `background-locked-${theme}`);
      await display(page).click();
      await expect(page.getByRole("switch", { name: "Edit the background" })).toBeVisible();
      await expectAccessible(page, testInfo, `background-switch-${theme}`);
      await page.getByRole("switch", { name: "Edit the background" }).click();
      await page.keyboard.press("Escape");
      await outlineItems(page).first().click();
      await page
        .getByRole("toolbar", { name: /tools$/ })
        .getByRole("button", { name: "More", exact: true })
        .click();
      await expect(page.getByRole("menuitem", { name: "Take off the background" })).toBeVisible();
      await expectAccessible(page, testInfo, `background-unlocked-${theme}`);
    });
  }
});
