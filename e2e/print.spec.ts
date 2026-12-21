import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  chooseFromMenu,
  chooseShape,
  dragOnCanvas,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
} from "./helpers";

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
      (w as unknown as { __atPrint: string[] }).__atPrint = [...document.querySelectorAll("#print-root img")].map(
        (i) => `${(i as HTMLImageElement).complete}/${(i as HTMLImageElement).naturalWidth}`,
      );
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
    const dialog = page.getByRole("dialog", { name: "Print" });
    await expect(dialog).toBeVisible();
    await expectAccessible(page, testInfo, "print-dialog");
    await dialog.getByRole("radio", { name: /^All pages/ }).click();
    await dialog.getByRole("button", { name: "Print", exact: true }).click();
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
    await expect(page.getByRole("dialog", { name: "Print" })).toBeVisible();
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

    await chooseFromMenu(page, "Print or save as PDF");
    const dialog = page.getByRole("dialog", { name: "Print" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("switch", { name: "Blank worksheet" }).click();
    await expectAccessible(page, testInfo, "print-worksheet-dialog");
    await dialog.getByRole("radio", { name: /^All pages/ }).click();
    await dialog.getByRole("button", { name: "Print", exact: true }).click();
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
    const sheet = page.getByRole("dialog", { name: "Print" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("switch", { name: "Blank worksheet" })).toBeChecked();
  });
});

test.describe("what each printed page holds (owner list item 51)", () => {
  test("pages with a template and a worksheet behind them print with their objects on them", async ({ page }) => {
    await stubPrint(page);
    await page.addInitScript(() => {
      const key = "mathcanvas-settings";
      const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
      saved.state = { ...saved.state, mode: "teacher" };
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "alpha words", x: 300, y: 300 });
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+1", x: 300, y: 450 });
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await dragOnCanvas(page, [700, 100], [800, 160]);
    await chooseShape(page, "Rectangle");
    await dragOnCanvas(page, [700, 250], [850, 330]);
    await page.keyboard.press("Escape");
    await addWithKeyboard(page, { kind: "Graph", x: 300, y: 600 });
    const panel = page.getByTestId("pages-panel");
    await panel.getByRole("button", { name: "New page from template" }).click();
    await page
      .getByRole("dialog", { name: "New page from template" })
      .getByRole("button", { name: /^Graph paper/ })
      .click();
    await addWithKeyboard(page, { kind: "Text", text: "beta words", x: 300, y: 300 });
    await page.getByRole("button", { name: "Add object" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Worksheet", exact: true }).focus();
    await page.keyboard.press("Space");
    await dialog.getByLabel("Worksheet file (PDF or picture)").setInputFiles("e2e/fixtures/worksheet.pdf");
    await dialog.getByRole("button", { name: "Add the worksheet" }).focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(pageMenu(page)).toHaveAccessibleName(/Worksheet p\. 1, page 3 of 4/, { timeout: 20_000 });
    await addWithKeyboard(page, { kind: "Text", text: "gamma words", x: 300, y: 300 });

    await chooseFromMenu(page, "Print or save as PDF");
    await page
      .getByRole("dialog", { name: "Print" })
      .getByRole("radio", { name: /^All pages/ })
      .click();
    await page.getByRole("dialog", { name: "Print" }).getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => prints(page)).toBe(1);
    // The browser takes its snapshot when print() is called: every page's picture has to be in by then.
    const atPrint = await page.evaluate(() => (window as unknown as { __atPrint: string[] }).__atPrint);
    expect(atPrint).toHaveLength(4);
    for (const state of atPrint) expect(state).toMatch(/^true\/[1-9]/);
    await page.emulateMedia({ media: "print" });
    const words = await pdfWords(await page.pdf({ preferCSSPageSize: true }));
    await page.emulateMedia({ media: "screen" });
    expect(words).toHaveLength(4);
    expect(words[0]).toContain("alpha words");
    expect(words[0]).toContain("1"); // the formula and the graph's axis numbers
    expect(words[0]).toContain("−5"); // the graph
    expect(words[1]).toContain("beta words");
    expect(words[2]).toContain("gamma words");
  });
});
