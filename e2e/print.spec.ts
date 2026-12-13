import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, chooseFromMenu, expectAccessible, focusBoard, lastAnnouncement, openApp } from "./helpers";

/** Print and save as PDF (roadmap 2.14, Track E step E2): each page is one printed page, drawn from the board. */

const pageMenu = (page: Page) => page.getByTestId("pages-panel").getByRole("button", { name: /^Pages, / });
const root = (page: Page) => page.getByTestId("print-root");

/** Stands in for the browser's print window: counts how often it opens, and leaves the print view where it is. */
async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __prints: number };
    w.__prints = 0;
    window.print = () => {
      w.__prints++;
    };
  });
}
const prints = (page: Page) => page.evaluate(() => (window as unknown as { __prints: number }).__prints);

async function twoPages(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Text", text: "first page words", x: 100, y: 100 });
  await page.getByTestId("pages-panel").getByRole("button", { name: "Add a page", exact: true }).click();
  await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");
  await addWithKeyboard(page, { kind: "Text", text: "second page words", x: 100, y: 100 });
}

test.describe("print or save as PDF", () => {
  test("the menu asks which pages; all pages become one printed page each, and the board stays where it was", async ({
    page,
  }, testInfo) => {
    await stubPrint(page);
    await twoPages(page);
    await chooseFromMenu(page, "Print or save as PDF");
    const dialog = page.getByRole("dialog", { name: "Print or save as PDF" });
    await expect(dialog).toBeVisible();
    await expectAccessible(page, testInfo, "print-dialog");
    await dialog.getByRole("button", { name: /^All pages/ }).click();
    await expect.poll(() => prints(page)).toBe(1);
    await expect(root(page).locator("section.print-page")).toHaveCount(2);
    await expect(root(page).locator(".print-footer").first()).toHaveText("Page 1, page 1 of 2");
    await expect(pageMenu(page)).toHaveAccessibleName("Pages, Page 2 of 2");

    // The print view as the browser prints it: two pages, with the words of both boards on them.
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ preferCSSPageSize: true });
    const pageCount = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pageCount).toBe(2);
    // The words are text in the PDF, not a flat picture, so they can be searched and read by a screen reader.
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
    const doc = await task.promise;
    const words: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      words.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    await task.destroy();
    expect(words[0]).toContain("first page words");
    expect(words[1]).toContain("second page words");
    await page.emulateMedia({ media: "screen" });
    // Printing ends: the view goes away.
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await expect(root(page)).toHaveCount(0);
  });

  test("the command box prints this page at once, and 'print' by itself asks which", async ({ page }) => {
    await stubPrint(page);
    await twoPages(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("print this page");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => prints(page)).toBe(1);
    await expect(root(page).locator("section.print-page")).toHaveCount(1);
    await expect(root(page).locator(".print-footer")).toHaveText("Page 2, page 1 of 1");
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("print or save as pdf");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Print or save as PDF" })).toBeVisible();
    await expect.poll(() => lastAnnouncement(page)).toBeDefined();
  });
});
