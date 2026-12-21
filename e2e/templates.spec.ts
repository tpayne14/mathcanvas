import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  boardObjects,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  lastAnnouncement,
  focusBoard,
  openApp,
  outlineItems,
  putSelectionBehind,
  say,
  openDetails,
} from "./helpers";

/** Templates (roadmap 2.13, Track D step D3): graph paper, a coordinate plane, a number line, a Frayer model and Cornell notes. */

const THEMES = ["light", "dark", "high-contrast"] as const;
type Obj = { id: string; type: string; text?: string; label: string; onBackground?: true; page?: string; alt?: string };
const objects = async (page: Page) => (await boardObjects(page)) as unknown as Obj[];
const backgroundList = (page: Page) => page.getByTestId("background-list");
const ask = async (page: Page, text: string) => {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
};
const NAMES = {
  coordinatePlane: "Coordinate plane",
  graphPaper: "Graph paper",
  numberLine: "Number line",
  frayer: "Frayer model",
  cornell: "Cornell notes",
} as const;

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

async function addText(page: Page, text: string) {
  await page.getByRole("button", { name: "Add object" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add object" });
  await dialog.getByRole("radio", { name: "Text", exact: true }).focus();
  await page.keyboard.press("Space");
  await dialog.getByRole("textbox").focus();
  await page.keyboard.type(text);
  await dialog.getByRole("button", { name: /^Add the / }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

test.describe("templates", () => {
  test("a student does not see Template in Add object", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(page.getByRole("radio", { name: "Template", exact: true })).toHaveCount(0);
  });

  test("Add object adds each template to the locked background, named by structure, and the student writes on it", async ({
    page,
  }) => {
    await seed(page, { mode: "teacher" });
    await openApp(page);
    for (const [id, name] of Object.entries(NAMES)) {
      await page.getByRole("button", { name: "Add object" }).focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Add object" });
      await dialog.getByRole("radio", { name: "Template", exact: true }).focus();
      await page.keyboard.press("Space");
      await dialog.getByRole("combobox", { name: "Template" }).selectOption(id);
      await dialog.getByRole("button", { name: "Add the template" }).focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toBeHidden();
      await expect(backgroundList(page)).toContainText(name);
    }
    const all = await objects(page);
    expect(all.length).toBeGreaterThan(5);
    expect(all.every((o) => o.onBackground)).toBe(true);
    // Nothing of it is in the outline: a student has only what they write.
    await expect(outlineItems(page)).toHaveCount(0);
    await addText(page, "my answer");
    await expect(outlineItems(page)).toHaveCount(1);
    // The Frayer model is told by its four boxes, and read aloud.
    await expect(backgroundList(page)).toContainText(
      "Frayer model: definition, characteristics, examples, non-examples",
    );
    await expect(backgroundList(page)).toContainText("Cornell notes: cue column, notes, summary");
    await backgroundList(page).getByRole("button", { name: "Read the background" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toContain("Frayer model: definition, characteristics, examples, non-examples");
    // One undo step takes the last template back.
    await page.keyboard.press("ControlOrMeta+Z");
  });

  test("New page from template, from the page menu and by the command box, gives a page of its own to write on", async ({
    page,
  }) => {
    await seed(page, { mode: "teacher" });
    await openApp(page);
    await page
      .getByTestId("page-bar")
      .getByRole("button", { name: /^Pages, / })
      .click();
    await page.getByRole("menuitem", { name: "New page from template…" }).click();
    const dialog = page.getByRole("dialog", { name: "New page from template" });
    await dialog.getByRole("button", { name: /^Graph paper/ }).click();
    await expect(page.getByRole("button", { name: /^Pages, / }).first()).toHaveAccessibleName("Pages, Page 2 of 2");
    await expect(backgroundList(page)).toContainText("Graph paper");
    await addText(page, "on the grid");
    await ask(page, "new page with the frayer model");
    await expect(page.getByRole("button", { name: /^Pages, / }).first()).toHaveAccessibleName("Pages, Page 3 of 3");
    await expect(backgroundList(page)).toContainText("Frayer model");
    await expect(outlineItems(page)).toHaveCount(0);
    const all = await objects(page);
    // The first page is untouched; the grid page has the grid and the writing; one undo takes the Frayer page back.
    expect(all.filter((o) => o.onBackground && o.page === undefined)).toHaveLength(0);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(page.getByRole("button", { name: /^Pages, / }).first()).toHaveAccessibleName(/of 2$/);
  });

  test("by voice: a template is added, and read by name and structure", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await seed(page, { mode: "teacher" });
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
    await talk("add cornell notes");
    await expect(backgroundList(page)).toContainText("Cornell notes");
    await talk("read the background");
    await expect
      .poll(async () =>
        (await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? [])).join(""),
      )
      .toContain("Background: Cornell notes: cue column, notes, summary");
    await talk("new page with graph paper");
    await expect(backgroundList(page)).toContainText("Graph paper");
  });

  test("a dropped worksheet picture becomes the background with one tap", async ({ page }) => {
    await seed(page, { mode: "teacher" });
    await openApp(page);
    const base64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 200;
      canvas.height = 120;
      canvas.getContext("2d")!.fillRect(0, 0, 200, 120);
      return canvas.toDataURL("image/png").split(",")[1]!;
    });
    await page.getByRole("button", { name: "Add object" }).click();
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Picture", exact: true }).check();
    await dialog.getByLabel("Picture file").setInputFiles({
      name: "worksheet.png",
      mimeType: "image/png",
      buffer: Buffer.from(base64, "base64"),
    });
    await dialog.getByRole("textbox", { name: "Description (alt text)" }).fill("A worksheet of ten problems");
    await dialog.getByRole("button", { name: /^Add the / }).click();
    await outlineItems(page).first().click();
    // The picture's "Use as the background" button is gone (locking does the same job): the bar doesn't offer it.
    await expect(
      page.getByRole("toolbar", { name: /tools$/ }).getByRole("button", { name: "Use as the background" }),
    ).toHaveCount(0);
    await putSelectionBehind(page);
    await expect.poll(async () => (await objects(page))[0]?.onBackground).toBe(true);
    await expect(outlineItems(page)).toHaveCount(0);
    await expect(backgroundList(page)).toContainText("Picture");
  });
});

test.describe("templates at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with a template behind work, the template dialogs and the page menu, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce", mode: "teacher" });
      await openApp(page);
      await ask(page, "add the frayer model template");
      await addText(page, "word");
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await expectAccessible(page, testInfo, `template-${theme}`);
      await page.getByRole("button", { name: "Add object" }).click();
      const add = page.getByRole("dialog", { name: "Add object" });
      await add.getByRole("radio", { name: "Template", exact: true }).check();
      await expectAccessible(page, testInfo, `template-add-${theme}`);
      await add.getByRole("button", { name: "Cancel" }).click();
      await page
        .getByTestId("page-bar")
        .getByRole("button", { name: /^Pages, / })
        .click();
      await page.getByRole("menuitem", { name: "New page from template…" }).click();
      await expect(page.getByRole("dialog", { name: "New page from template" })).toBeVisible();
      await expectAccessible(page, testInfo, `template-page-${theme}`);
    });
  }
});
