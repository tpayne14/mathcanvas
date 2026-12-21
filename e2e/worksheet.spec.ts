import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, lastAnnouncement, openApp, outlineItems } from "./helpers";

/** Bringing a worksheet in (roadmap 2.14, Track E step E1): a PDF as a page per sheet, each on its locked background. */

const FIXTURE = "e2e/fixtures/worksheet.pdf";
const pageMenu = (page: Page) => page.getByTestId("page-bar").getByRole("button", { name: /^Pages, / });
const backgroundList = (page: Page) => page.getByTestId("background-list");
type Obj = { type: string; alt?: string; onBackground?: true; page?: string; label: string };
const objects = async (page: Page) => (await boardObjects(page)) as unknown as Obj[];
const ask = async (page: Page, text: string) => {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
};

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

test.describe("a worksheet brought in as pages", () => {
  test("a student does not see Worksheet in Add object", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(page.getByRole("radio", { name: "Worksheet", exact: true })).toHaveCount(0);
  });

  test("Add object → Worksheet makes a page for each sheet, each with a locked background that reads its words", async ({
    page,
  }) => {
    await seed(page, { mode: "teacher" });
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Worksheet", exact: true }).focus();
    await page.keyboard.press("Space");
    await dialog.getByLabel("Worksheet file (PDF or picture)").setInputFiles(FIXTURE);
    await dialog.getByRole("button", { name: "Add the worksheet" }).focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();

    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Worksheet p. 1, page 2 of 3", { timeout: 20_000 });
    const sheets = (await objects(page)).filter((o) => o.type === "image");
    expect(sheets).toHaveLength(2);
    expect(sheets.every((o) => o.onBackground && o.page)).toBe(true);
    expect(sheets.map((o) => o.alt)).toEqual([
      expect.stringContaining("Solve for x on sheet one"),
      expect.stringContaining("Graph the line on sheet two"),
    ]);
    // A student has only what they write: the sheet is not in the outline, but is read as the background.
    await expect(outlineItems(page)).toHaveCount(0);
    await expect(backgroundList(page)).toContainText("Worksheet p. 1");
    await backgroundList(page).getByRole("button", { name: "Read the background" }).click();
    await expect.poll(() => lastAnnouncement(page)).toContain("Solve for x on sheet one");
    await page.getByTestId("page-bar").getByRole("button", { name: "Next page" }).click();
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Worksheet p. 2, page 3 of 3");
    // One undo takes both pages back.
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 1 of 1");
  });

  test("the page menu and the command box open the chooser, and a file that is not a worksheet is refused in words", async ({
    page,
  }) => {
    await seed(page, { mode: "teacher" });
    await openApp(page);
    const chooser = page.waitForEvent("filechooser");
    await pageMenu(page).click();
    await page.getByRole("menuitem", { name: "New pages from a worksheet…" }).click();
    await (await chooser).setFiles(FIXTURE);
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Worksheet p. 1, page 2 of 3", { timeout: 20_000 });

    const again = page.waitForEvent("filechooser");
    await ask(page, "bring in a worksheet");
    await (await again).setFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/isn't a PDF or a picture/);
    await expect(pageMenu(page)).toHaveAccessibleName(/of 3$/);
  });
});
