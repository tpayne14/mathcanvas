// A teacher marking on a student's board (handoff step Q4b): the pen and notes are kept apart from the work, the student
// sees them over theirs once they may, can't touch them, and hears them named. Found by role and name.
import type { Page, TestInfo } from "@playwright/test";
import { boardElement, chooseAdd, dragOnCanvas, expectAccessible, openList, outlineItems } from "../e2e/helpers";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import { api, button, expect, heading, link, press, schoolClass, signedIn, signedInStudent, test } from "./helpers";
import { giveWithBoxes } from "./workHelpers";

const SUM = [{ prompt: "What is two and three?", answer: "5" }];
const MARKS = "Your teacher's marks are shown on your board.";

interface Detail {
  students: { workId: string; name: string }[];
}

/** The student's own page: opens the work, draws a rectangle on it, answers and hands in. */
async function doWork(student: Page, title: string) {
  await link(student, new RegExp(`^(Open|Keep working on) ${title}`)).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await chooseAdd(student, "Rectangle");
  const box = student.getByRole("region", { name: "Question 1", exact: true });
  await box.getByRole("textbox", { name: "Your answer" }).focus();
  await student.keyboard.type("6");
  await expect(box.locator("math-field")).toHaveJSProperty("value", "6");
  await press(student, button(student, "Hand in"));
  await press(student, student.getByRole("button", { name: "Yes, hand in" }));
  await expect(student.getByRole("group", { name: "Your work" })).toContainText(/handed in/i, { timeout: 20_000 });
}

/** What is on the board that is the board's own, and what is drawn with it out of reach. */
const own = (page: Page) => page.locator(".mc-objects > [data-object-id]:not([data-inert])");
const reference = (page: Page) => page.locator(".mc-objects > [data-object-id][data-inert]");
const types = (page: Page, of: ReturnType<typeof own>) =>
  of.evaluateAll((all) => all.map((el) => el.getAttribute("data-object-type")).sort());

/** A note with these words, by keyboard alone: the Add menu, then typing in it. */
async function addNote(page: Page, text: string) {
  await chooseAdd(page, "Sticky note");
  await expect(page.locator("#canvas-region [contenteditable=true], #canvas-region textarea").first()).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
}

async function setUp(
  page: Page,
  browser: Parameters<typeof signedInStudent>[0],
  people: Parameters<typeof signedIn>[1],
  settings: { check?: "now" | "later" } = {},
) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Ana R."]);
  const given = await giveWithBoxes(page, made.id, { title: "Sums", questions: SUM, settings });
  const detail = await api<Detail>(page, "GET", `given/${given.givenId}`);
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await student.reload();
  await doWork(student, "Sums");
  return { made, given, student, marking: `/class/${made.id}/work/${detail.students[0]!.workId}` };
}

/** From the marking page to the board, and waits for the student's work under it. */
async function openTheirBoard(page: Page, marking: string) {
  await page.goto(marking);
  await expect(heading(page, "Ana R.: Sums")).toBeVisible();
  await press(page, link(page, "Open their board"));
  await expect(page).toHaveURL(new RegExp(`${marking}/board$`));
  await expect(button(page, "Add object")).toBeEnabled({ timeout: 30_000 });
  await expect(
    reference(page)
      .filter({ has: page.locator("rect") })
      .first(),
  ).toBeAttached();
}

/**
 * The review page: axe in every theme with the list open, and what is its own (the words and the way back, in the
 * menu) with nothing overlapping or cut off at the narrowest width and the largest text. The board's other loose ends
 * at those sizes are the handoff's ("the largest sizes").
 */
async function reviewFits(page: Page, testInfo: TestInfo) {
  const html = page.locator("html");
  for (const theme of ["dark", "high-contrast", "light"]) {
    await html.evaluate((el, theme) => ((el as HTMLElement).dataset.theme = theme), theme);
    await expectAccessible(page, testInfo, `marks-review-${theme}`);
  }
  const size = page.viewportSize()!;
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByTestId("main-menu").getByRole("button", { name: "Marking", exact: true })).toBeVisible();
  for (const width of [360, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    for (const scale of ["1", "2"]) {
      await html.evaluate((el, scale) => el.style.setProperty("--mc-text-scale", scale), scale);
      const problems = ((await findLayoutProblems(page)) as string[]).filter(
        // The open menu lies over the board's own controls and drawing, as any menu does: those aren't its overlaps.
        (p) =>
          /kept apart|Marking|Saved online/.test(p.split(" by <")[0]!) &&
          !/and picture <svg|"(Zoom|Undo|Redo|Reset zoom)|text "100"/.test(p),
      );
      expect(problems, `the review page at ${width} wide, text ${scale}00%`).toEqual([]);
    }
  }
  await html.evaluate((el) => el.style.removeProperty("--mc-text-scale"));
  await page.setViewportSize(size);
  await page.keyboard.press("Escape");
}

const saved = async (page: Page) => {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByTestId("save-status")).toContainText("your marks are kept apart from it");
  await expect(page.getByTestId("save-status")).toContainText("Saved online", { timeout: 20_000 });
  await page.keyboard.press("Escape");
};

test("a teacher's pen and note go over the student's board, which is not changed, and the student reads them", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const { student, marking } = await setUp(page, browser, people);
  await expect(own(student)).not.toHaveCount(0);
  const before = await types(student, own(student));

  await openTheirBoard(page, marking);
  // Their work is there to look at: the question with their answer, and their rectangle.
  const card = page.locator(".mc-board-html .mc-question-card");
  await expect(card).toContainText("Their answer: 6");
  expect(await types(page, reference(page))).toEqual(before);
  await expect(own(page)).toHaveCount(0);
  await expect(page.getByText("their work underneath can't be changed")).toBeVisible();

  await boardElement(page).focus();
  await page.keyboard.press("p");
  await dragOnCanvas(page, [120, 120], [260, 200]);
  await expect(own(page)).toHaveCount(1);
  await page.keyboard.press("v");
  await addNote(page, "Check line 2");
  await expect(own(page)).toHaveCount(2);
  await openList(page);
  await expect(outlineItems(page)).toHaveCount(2);
  await expect(page.getByRole("region", { name: "The student's work, locked" })).toContainText("Question 1");
  await saved(page);
  await reviewFits(page, testInfo);

  // Back and in again: the marks are kept.
  await page.reload();
  await expect(own(page)).toHaveCount(2, { timeout: 30_000 });

  await student.reload();
  await expect(student.getByRole("group", { name: "Your work" })).toContainText(MARKS, { timeout: 30_000 });
  await expect(reference(student)).toHaveCount(2);
  // Their own board is as they left it.
  expect(await types(student, own(student))).toEqual(before);
  await expect(reference(student).first()).toHaveAttribute("aria-hidden", "true");
  await openList(student);
  const marks = student.getByRole("region", { name: "Your teacher's marks" });
  await expect(marks).toContainText("A pen mark");
  await expect(marks).toContainText("A note: 'Check line 2'");
  // The list of their board has none of it, and a press where the note is chooses nothing.
  await expect(outlineItems(student).filter({ hasText: "Check line 2" })).toHaveCount(0);
  const note = await student.locator('.mc-objects > [data-object-type="note"]').boundingBox();
  await student.mouse.click(note!.x + 5, note!.y + 5);
  await expect(student.locator('#outline [role="option"][aria-selected="true"]')).toHaveCount(0);
});

test("marks wait with the answers when the key is held back", async ({ page, people, browser }) => {
  test.setTimeout(300_000);
  const { given, student, marking } = await setUp(page, browser, people, { check: "later" });
  await openTheirBoard(page, marking);
  await addNote(page, "Check line 2");
  await expect(own(page)).toHaveCount(1);
  await saved(page);

  await student.reload();
  await expect(button(student, "Add object")).toBeAttached({ timeout: 30_000 });
  // The server has been asked for the marks, and gave none.
  await student.waitForResponse((r) => r.url().includes("layer=marks"), { timeout: 60_000 });
  await expect(reference(student)).toHaveCount(0);
  await expect(student.getByText(MARKS)).toHaveCount(0);

  await api(page, "PATCH", `given/${given.givenId}`, { released: true });
  await student.reload();
  await expect(student.getByRole("group", { name: "Your work" })).toContainText(MARKS, { timeout: 30_000 });
  await expect(reference(student)).toHaveCount(1);
});

test("a teacher's sticker, added from the + menu by keyboard, is named to the student, who can't change it", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const { student, marking } = await setUp(page, browser, people);
  const before = await types(student, own(student));
  await openTheirBoard(page, marking);

  await press(page, button(page, "Add object"));
  const search = page.getByRole("combobox", { name: "Search what to add" });
  await expect(search).toBeFocused();
  await expect(page.getByRole("group", { name: "Stickers", exact: true }).getByRole("option")).toHaveText([
    "Well done",
    "Good effort",
    "Great thinking",
    "Check this",
    "Nearly there",
    "Neat work",
  ]);
  await page.keyboard.type("good effort");
  await page.keyboard.press("Enter");
  await expect(own(page)).toHaveCount(1);
  await expect(page.getByTestId("key-hint")).toContainText("to nudge");
  await expect(page.locator(".mc-objects").getByText("Good effort", { exact: true })).toBeVisible();
  await openList(page);
  await expect(outlineItems(page)).toHaveText([/Sticker: Good effort/]);
  await saved(page);
  for (const theme of ["dark", "high-contrast", "light"]) {
    await page.locator("html").evaluate((el, theme) => ((el as HTMLElement).dataset.theme = theme), theme);
    await expectAccessible(page, testInfo, `sticker-teacher-${theme}`);
  }

  await student.reload();
  await expect(student.getByRole("group", { name: "Your work" })).toContainText(MARKS, { timeout: 30_000 });
  await expect(reference(student)).toHaveCount(1);
  await expect(reference(student)).toContainText("Good effort");
  await expect(reference(student)).toHaveAttribute("aria-hidden", "true");
  await openList(student);
  const marks = student.getByRole("region", { name: "Your teacher's marks" });
  await expect(marks).toContainText("Sticker: Good effort");
  await expect(outlineItems(student).filter({ hasText: "Good effort" })).toHaveCount(0);
  const sticker = await student.locator('.mc-objects > [data-object-type="sticker"]').boundingBox();
  await student.mouse.click(sticker!.x + sticker!.width / 2, sticker!.y + sticker!.height / 2);
  // Their own things under it may be chosen by that press; the sticker never is, even with everything chosen.
  await boardElement(student).focus();
  await student.keyboard.press("Control+a");
  await expect(student.locator('#outline [role="option"]').filter({ hasText: "Sticker" })).toHaveCount(0);
  await expect(reference(student)).toHaveCount(1);
  expect(await types(student, own(student))).toEqual(before);
  for (const theme of ["dark", "high-contrast", "light"]) {
    await student.locator("html").evaluate((el, theme) => ((el as HTMLElement).dataset.theme = theme), theme);
    await expectAccessible(student, testInfo, `sticker-student-${theme}`);
  }
});

/** Prints by the menu with the print window stood in for, and gives back the printed page's picture. */
async function printed(page: Page): Promise<string> {
  await page.evaluate(() => void (window.print = () => {}));
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByTestId("main-menu").getByRole("button", { name: "Print or save as PDF" }).click();
  await page.getByRole("dialog", { name: "Print" }).getByRole("button", { name: "Print", exact: true }).click();
  const picture = page.getByTestId("print-root").locator("img");
  await expect(picture).toHaveCount(1);
  const svg = decodeURIComponent((await picture.getAttribute("src"))!.split(",")[1]!);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  return svg;
}

/** The words of a picture, without the line breaks its drawing puts in them. */
const wordsOf = (svg: string) => svg.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

test("printing has the teacher's marks over the student's work, for both, and the board shows that marks are saved", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(300_000);
  const { student, marking } = await setUp(page, browser, people);
  await openTheirBoard(page, marking);
  await expect(button(page, "All marks saved")).toBeVisible();
  await addNote(page, "Check line 2");
  await expect(own(page)).toHaveCount(1);
  await expect(button(page, "All marks saved")).toBeVisible({ timeout: 30_000 });

  const theirs = await printed(page);
  expect(wordsOf(theirs)).toContain("Check line 2");
  // The student's question and rectangle are under it.
  expect(wordsOf(theirs)).toContain("What is two and three?");
  expect(theirs.match(/<rect/g)!.length).toBeGreaterThan(2);

  await student.reload();
  await expect(student.getByRole("group", { name: "Your work" })).toContainText(MARKS, { timeout: 30_000 });
  await expect(reference(student)).toHaveCount(1);
  const mine = await printed(student);
  expect(wordsOf(mine)).toContain("Check line 2");
  expect(wordsOf(mine)).toContain("What is two and three?");

  await page.route("**/api/work/*/updates?**", (route) =>
    route.request().method() === "POST" ? route.abort("internetdisconnected") : route.fallback(),
  );
  await addNote(page, "And line 3");
  await expect(button(page, "Not sent")).toBeVisible({ timeout: 30_000 });
});
