import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
} from "./helpers";

/** Pages (roadmap 2.12, Track D step D1): a lesson as a set of pages, gone between by tapping, keys, voice and a switch. */

const THEMES = ["light", "dark", "high-contrast"] as const;
const panel = (page: Page) => page.getByTestId("pages-panel");
const pageBar = (page: Page) => page.getByTestId("page-bar");
/** The List drawer's "Page 2 of 3" button, which opens the list of pages. */
const pageMenu = (page: Page) => panel(page).getByRole("button", { name: /^Pages, / });
const ask = async (page: Page, text: string) => {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
};
const texts = async (page: Page) =>
  ((await boardObjects(page)) as unknown as { type: string; text?: string; page?: string }[])
    .filter((o) => o.type === "text")
    .map((o) => ({ text: o.text, page: o.page }));

/** A button of the List drawer's pages panel, opening the list first when it is shut. */
async function fromPanel(page: Page, name: string) {
  const toggle = pageMenu(page);
  if (name !== "Add a page" && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await panel(page).getByRole("button", { name, exact: true }).click();
  // Deleting a page asks first (owner list item 50).
  if (name === "Delete this page")
    await page.getByRole("dialog", { name: "Delete this page?" }).getByRole("button", { name: "Delete page" }).click();
}

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

test.describe("pages", () => {
  test("a board with one page looks as it did: no page bar, and the List drawer has the pages panel", async ({
    page,
  }) => {
    await openApp(page);
    await expect(pageBar(page)).toHaveCount(0);
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 1 of 1");
    await expect(pageMenu(page)).toHaveAttribute("aria-expanded", "false");
    await expect(panel(page).getByRole("button", { name: "Next page" })).toBeDisabled();
    await addWithKeyboard(page, { kind: "Text", text: "first" });
    // Nothing is written on an object of the one default page: the board is saved as it always was.
    expect((await texts(page))[0]!.page).toBeUndefined();
  });

  test("add pages, draw on each, go between them by tapping, keys and words, reload, and undo a delete", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "page one work" });
    await expect(outlineItems(page)).toHaveCount(1);

    // A second page from the menu: empty, the page bar appears, and the arrival is said.
    await fromPanel(page, "Add a page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
    await expect(pageBar(page)).toBeVisible();
    await expect(outlineItems(page)).toHaveCount(0);
    await expect.poll(() => lastAnnouncement(page)).toContain("Page 2 of 2, nothing on it");
    await addWithKeyboard(page, { kind: "Text", text: "page two work" });
    await expect(outlineItems(page)).toHaveCount(1);
    const [one, two] = await texts(page);
    expect(one).toEqual({ text: "page one work", page: undefined });
    expect(two!.text).toBe("page two work");
    expect(two!.page).toMatch(/^page-/);

    // Tapping Previous page: page one's work, and only that.
    await pageBar(page).getByRole("button", { name: "Previous page" }).click();
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toContainText("page one work");
    await expect.poll(() => lastAnnouncement(page)).toBe("Page 1 of 2, 1 thing");
    await expect(pageBar(page).getByRole("button", { name: "Previous page" })).toBeDisabled();

    // The keys, from the board.
    await focusBoard(page);
    await page.keyboard.press("Alt+PageDown");
    await expect(outlineItems(page).first()).toContainText("page two work");
    await page.keyboard.press("Alt+PageDown");
    await expect.poll(() => lastAnnouncement(page)).toBe("That's the last page");
    await page.keyboard.press("Alt+PageUp");
    await expect(outlineItems(page).first()).toContainText("page one work");

    // Said or typed in the command box.
    await ask(page, "go to page 2");
    await expect(outlineItems(page).first()).toContainText("page two work");
    await ask(page, "previous page");
    await expect(outlineItems(page).first()).toContainText("page one work");
    await ask(page, "rename this page to Warm-up");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Warm-up, page 1 of 2");
    await ask(page, "last page");
    await expect.poll(() => lastAnnouncement(page)).toBe("Page 2 of 2, 1 thing");

    // Everything is still there after a reload (it opens on the first page).
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Warm-up, page 1 of 2");
    await expect(outlineItems(page).first()).toContainText("page one work");
    await pageBar(page).getByRole("button", { name: "Next page" }).click();
    await expect(outlineItems(page).first()).toContainText("page two work");

    // Delete page two with its work, then take it back.
    await fromPanel(page, "Delete this page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Warm-up, page 1 of 1");
    expect(await texts(page)).toHaveLength(1);
    await expect(pageBar(page)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await texts(page)).length).toBe(2);
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Warm-up, page 1 of 2");
  });

  test("one page's objects are not found, selected or read from another page", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "alpha" });
    await ask(page, "add a page");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
    await addWithKeyboard(page, { kind: "Text", text: "beta" });
    await ask(page, "select all");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toContainText("beta");
    await ask(page, "go to the first page");
    await ask(page, "select all");
    await expect(outlineItems(page).first()).toContainText("alpha");
    await expect(outlineItems(page)).toHaveCount(1);
  });

  test("with a switch or dwell: every control is a button of the usual size, reached by Tab and pressed by Enter", async ({
    page,
  }) => {
    await openApp(page);
    await fromPanel(page, "Add a page");
    await fromPanel(page, "Add a page");
    // No pointer: Tab to Previous page in the bar and press Enter, as a switch does.
    const previous = pageBar(page).getByRole("button", { name: "Previous page" });
    await previous.focus();
    await page.keyboard.press("Enter");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 3");
    // At Compact a target is 40 px (--mc-size-target), and none is smaller.
    const box = await previous.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(40);
    expect(box!.height).toBeGreaterThanOrEqual(40);
    // The list opens with Enter and a page is chosen with Enter.
    await pageMenu(page).focus();
    await page.keyboard.press("Enter");
    await panel(page).getByRole("button", { name: "Page 1", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 1 of 3");
    await expect(panel(page).getByRole("button", { name: /^Page 1\s*, this page$/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test.describe("pages at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with the page bar, the pages list, its menu and the naming dialog, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      // Reduced motion, so a dialog fading in is not measured half-way.
      await seed(page, { theme, buttonSize: "largest", motion: "reduce" });
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      await addWithKeyboard(page, { kind: "Text", text: "page one" });
      await ask(page, "add a page");
      await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
      await ask(page, "rename this page to Practice");
      await expect(pageMenu(page)).toHaveAccessibleName("Pages, Practice, page 2 of 2");
      await expect(pageBar(page)).toBeVisible();
      await expectAccessible(page, testInfo, `pages-${theme}`);
      // The panel's list open, then the bar's menu, then the naming dialog.
      await pageMenu(page).click();
      await expect(panel(page).getByRole("button", { name: "Name this page", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `pages-list-${theme}`);
      await pageBar(page)
        .getByRole("button", { name: /^Pages, / })
        .click();
      await expect(page.getByRole("menuitem", { name: "Add a page" })).toBeVisible();
      await expectAccessible(page, testInfo, `pages-menu-${theme}`);
      await page.getByRole("menuitem", { name: "Name this page" }).click();
      await expect(page.getByRole("dialog", { name: "Name this page" })).toBeVisible();
      await expectAccessible(page, testInfo, `pages-dialog-${theme}`);
      await page.keyboard.press("Escape");
      await panel(page).getByRole("button", { name: "Delete this page", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Delete this page?" })).toBeVisible();
      await expectAccessible(page, testInfo, `pages-delete-${theme}`);
    });
  }
});

test.describe("naming and deleting pages (owner list items 47, 48, 50)", () => {
  test("Add a page is an icon button with a tooltip, and Delete isn't offered with one page", async ({ page }) => {
    await openApp(page);
    const add = panel(page).getByRole("button", { name: "Add a page", exact: true });
    await expect(add).toHaveText("");
    await add.hover();
    await expect(page.getByRole("tooltip")).toHaveText(/Add a page/);
    await pageMenu(page).click();
    await expect(panel(page).getByRole("button", { name: "Delete this page", exact: true })).toHaveCount(0);
  });

  test("a page is renamed from the list, by the command box, by number, and the name survives a reload", async ({
    page,
  }) => {
    await openApp(page);
    await ask(page, "add a page");
    await ask(page, "add a page");
    // By page number, while looking at page 3.
    await ask(page, "rename page 2 to Warm-up");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 3 of 3");
    await pageMenu(page).click();
    await expect(panel(page).getByRole("button", { name: "Warm-up (page 2)" })).toBeVisible();
    // The command box's "Rename this page" opens the dialog on the page being looked at.
    await ask(page, "rename this page");
    const dialog = page.getByRole("dialog", { name: "Name this page" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Name of the page" }).fill("Exit ticket");
    await page.keyboard.press("Enter");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Exit ticket, page 3 of 3");
    // From the list drawer.
    await panel(page).getByRole("button", { name: "Name this page", exact: true }).click();
    await page.getByRole("textbox", { name: "Name of the page" }).fill("Practice");
    await page.keyboard.press("Enter");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Practice, page 3 of 3");
    // One undo takes the last name back.
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Exit ticket, page 3 of 3");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await pageMenu(page).click();
    await expect(panel(page).getByRole("button", { name: "Warm-up (page 2)" })).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Exit ticket (page 3)" })).toBeVisible();
  });

  test("Delete this page is red, asks first, and one undo brings the page and its work back", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "page one work" });
    await ask(page, "add a page");
    await addWithKeyboard(page, { kind: "Text", text: "page two work" });
    await pageMenu(page).click();
    const del = panel(page).getByRole("button", { name: "Delete this page", exact: true });
    await expect(del).toHaveCSS("color", "rgb(180, 35, 24)");
    await del.click();
    const dialog = page.getByRole("dialog", { name: "Delete this page?" });
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
    await del.click();
    await dialog.getByRole("button", { name: "Delete page" }).click();
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 1 of 1");
    await expect(del).toHaveCount(0);
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    // The page is back (the view stays on the page it went to).
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 1 of 2");
    await expect.poll(async () => (await texts(page)).length).toBe(2);
  });
});
