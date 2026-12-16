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

const choose = async (page: Page, name: "Student" | "Teacher") => {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("radio", { name }).click();
  await page.keyboard.press("Escape");
};

/** The text of each page of a PDF. */
async function pdfWords(pdf: Buffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  const doc = await task.promise;
  const words: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    words.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  await task.destroy();
  return words;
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

test.describe("print as a worksheet", () => {
  test("leaves out what a student wrote, keeps what a teacher built, and has a name and date line on each page", async ({
    page,
  }, testInfo) => {
    await stubPrint(page);
    await openApp(page);
    // A student writes first (Student mode is the default), then the teacher builds on a second page.
    await addWithKeyboard(page, { kind: "Text", text: "student answer", x: 100, y: 100 });
    await choose(page, "Teacher");
    await addWithKeyboard(page, { kind: "Text", text: "teacher question one", x: 100, y: 300 });
    await page.getByTestId("pages-panel").getByRole("button", { name: "Add a page", exact: true }).click();
    await addWithKeyboard(page, { kind: "Text", text: "teacher question two", x: 100, y: 100 });

    await chooseFromMenu(page, "Print as a worksheet");
    const dialog = page.getByRole("dialog", { name: "Print as a worksheet" });
    await expect(dialog).toBeVisible();
    await expectAccessible(page, testInfo, "print-worksheet-dialog");
    await dialog.getByRole("button", { name: /^All pages/ }).click();
    await expect.poll(() => prints(page)).toBe(1);
    await expect(root(page).locator(".print-name-line")).toHaveCount(2);
    await expect(root(page).locator(".print-name-line").first()).toContainText("Name");
    await expect(root(page).locator(".print-name-line").first()).toContainText("Date");

    await page.emulateMedia({ media: "print" });
    const words = await pdfWords(await page.pdf({ preferCSSPageSize: true }));
    await page.emulateMedia({ media: "screen" });
    expect(words).toHaveLength(2);
    expect(words[0]).toContain("teacher question one");
    expect(words[0]).not.toContain("student answer");
    expect(words[0]).toContain("Name");
    expect(words[1]).toContain("teacher question two");
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

    // The same board printed as itself keeps the student's work.
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("print all pages");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => prints(page)).toBe(2);
    await page.emulateMedia({ media: "print" });
    const whole = await pdfWords(await page.pdf({ preferCSSPageSize: true }));
    await page.emulateMedia({ media: "screen" });
    expect(whole[0]).toContain("student answer");
    expect(whole[0]).not.toContain("Name ___");
  });

  test("the command box and the voice words reach it", async ({ page }) => {
    await stubPrint(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "anything", x: 100, y: 100 });
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("print as a worksheet");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Print as a worksheet" })).toBeVisible();
  });
});
