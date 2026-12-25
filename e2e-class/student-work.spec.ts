// A student doing a piece of work (handoff step Q3d): the board with its questions, checking, handing in, a test and
// its clock, no internet, one at a time, keyboard only, and every screen checked. Found by role and name.
import type { Locator, Page, TestInfo } from "@playwright/test";
import { expectAccessible } from "../e2e/helpers";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import {
  api,
  button,
  checkScreen,
  expect,
  link,
  schoolClass,
  setSupports,
  signedIn,
  signedInStudent,
  tabTo,
  test,
} from "./helpers";
import { giveWithBoxes } from "./workHelpers";

const card = (page: Page, n: number) => page.getByRole("region", { name: `Question ${n}`, exact: true });
const answerBox = (page: Page, n: number) => card(page, n).getByRole("textbox", { name: "Your answer" });
const SUMS = [
  { prompt: "What is two and three?", answer: "5" },
  { prompt: "What is four and four?", answer: "8" },
];

/** Opens the work from the student's home and waits for its board. */
async function openWork(student: Page, title: string) {
  await link(student, new RegExp(`^(Open|Keep working on|Fix and hand in) ${title}`)).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await expect(card(student, 1)).toBeVisible();
}

/** Types into a question's answer, from the keyboard: a box off the screen is brought into view by its focus. */
async function answer(page: Page, n: number, text: string) {
  await answerBox(page, n).focus();
  await expect(answerBox(page, n)).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type(text);
  // Checked only once the field has what was typed: a math field takes a key a moment after it is pressed.
  await expect(card(page, n).locator("math-field")).toHaveJSProperty("value", text);
}

async function check(page: Page, n: number) {
  const check = card(page, n).getByRole("button", { name: `Check Question ${n}` });
  await check.focus();
  await page.keyboard.press("Enter");
}

/**
 * The board with the work's own controls: axe in every theme, and at the narrowest width and the largest text none of
 * them overlaps or is cut off (floating over the drawing is what every control on a board does, so over the board's
 * picture doesn't count; the board's other loose ends are the handoff's, "the largest sizes").
 */
async function boardFits(page: Page, testInfo: TestInfo, label: string) {
  const html = page.locator("html");
  for (const theme of ["dark", "high-contrast", "light"]) {
    await html.evaluate((el, theme) => ((el as HTMLElement).dataset.theme = theme), theme);
    await expectAccessible(page, testInfo, `${label}-${theme}`);
  }
  const size = page.viewportSize()!;
  const mine = /Hand in|One at a time|Previous question|Next question|Hide the time|Show the time|Question \d of/;
  for (const width of [360, 768, 1366]) {
    await page.setViewportSize({ width, height: 1600 });
    for (const scale of ["1", "2"]) {
      await html.evaluate((el, scale) => el.style.setProperty("--mc-text-scale", scale), scale);
      const problems = ((await findLayoutProblems(page)) as string[]).filter(
        (p) => mine.test(p) && !p.includes("and picture <svg"),
      );
      if (problems.length)
        await page.screenshot({ path: `/tmp/claude-0/s/654909354121/scratchpad/fit-${width}-${scale}.png` });
      expect(problems, `${label} at ${width} wide, text ${scale}00%`).toEqual([]);
    }
  }
  await html.evaluate((el) => el.style.removeProperty("--mc-text-scale"));
  await page.setViewportSize(size);
}

/** Tabs to the answer's field, which a math field shows as a hidden "keyboard sink" (so it is never "visible"). */
async function tabToBox(page: Page, control: Locator) {
  // The field's own sink is inside the math field's shadow root, where the focus is the root's, not the page's.
  const there = () => control.evaluate((el) => (el.getRootNode() as Document | ShadowRoot).activeElement === el);
  for (let i = 0; i < 80 && !(await there()); i++) await page.keyboard.press("Tab");
  await expect(control).toBeFocused();
}

/** Back to the list of work, by the menu. */
async function goHome(page: Page) {
  await button(page, "Menu").click();
  await button(page, "My work").click();
}

/** What the student reads about where the work is. */
const where = (page: Page) => page.getByRole("group", { name: "Your work" });

/** How many objects are on the board. */
const objectCount = (page: Page) => page.locator("#canvas-region .mc-objects > [data-object-id]").count();

/** Draws a rectangle with the Shapes tool, which a read-only board refuses. */
async function draw(page: Page) {
  await button(page, "Shapes").click();
  const area = page.locator("#canvas-region");
  const box = (await area.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 200, { steps: 5 });
  await page.mouse.up();
}

test("practice checked right away: a wrong try, the right one, and it is all there after a reload", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  await giveWithBoxes(page, made.id, { title: "Sums", questions: SUMS.slice(0, 1), settings: { tries: 2 } });
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await openWork(student, "Sums");
  await expect(where(student)).toContainText("Saved");
  await expect(button(student, "Hand in")).toBeVisible();
  await boardFits(student, testInfo, "student-work");

  await answer(student, 1, "4");
  await check(student, 1);
  await expect(card(student, 1).getByText("Check this again")).toBeVisible();
  await answer(student, 1, "5");
  await check(student, 1);
  await expect(card(student, 1).getByText("That's right")).toBeVisible();
  await expect(where(student)).toContainText("Saved", { timeout: 20_000 });

  await student.reload();
  await expect(card(student, 1)).toBeVisible({ timeout: 30_000 });
  await expect(card(student, 1).getByText("That's right")).toBeVisible();
  await expect(card(student, 1).locator("math-field")).toHaveJSProperty("value", "5");

  await goHome(student);
  await expect(student).toHaveURL(/\/join$/);
  await expect(student.getByRole("listitem").filter({ hasText: "Sums" })).toContainText("Started");
});

test("handing in asks first, then the work is handed in; the home and the teacher see it", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const given = await giveWithBoxes(page, made.id, { title: "Sums", questions: SUMS.slice(0, 1) });
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await openWork(student, "Sums");
  await answer(student, 1, "5");
  await check(student, 1);
  await expect(card(student, 1).getByText("That's right")).toBeVisible();

  await button(student, "Hand in").click();
  const dialog = student.getByRole("dialog", { name: "Hand in now?" });
  await expect(dialog).toContainText("You can still change it after.");
  await expect(dialog).toHaveCSS("opacity", "1");
  await checkScreen(student, testInfo, "student-hand-in");
  // Not yet: nothing is handed in.
  await dialog.getByRole("button", { name: "Not yet" }).click();
  await expect(dialog).toBeHidden();
  await expect(where(student)).not.toContainText("Handed in");

  await button(student, "Hand in").click();
  await student.getByRole("dialog", { name: "Hand in now?" }).getByRole("button", { name: "Yes, hand in" }).click();
  await expect(where(student)).toContainText("Handed in", { timeout: 20_000 });
  await expect(button(student, "Hand in")).toHaveCount(0);

  await goHome(student);
  await expect(student.getByRole("listitem").filter({ hasText: "Sums" })).toContainText("Handed in");
  const detail = await api<{ students: { name: string; status: string }[] }>(page, "GET", `given/${given.givenId}`);
  expect(detail.students).toEqual([expect.objectContaining({ name: "Maya R.", status: "handed_in" })]);
});

test("a test shows its time with the extra time, hides it, and handing in by itself when it runs out", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const maya = made.students[0]!;
  await setSupports(page, maya.id, 1.5);
  await giveWithBoxes(page, made.id, {
    title: "Unit test",
    questions: SUMS.slice(0, 1),
    settings: { check: "later", test: { shuffle: false, numbers: false, minutes: 1 } },
  });
  const { student, context } = await signedInStudent(browser, page, people, made.id, maya.id);
  await student.clock.install();
  await link(student, /^Open Unit test/).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await expect(button(student, "Hand in the test")).toBeVisible();
  await expect(where(student)).toContainText("2 minutes left, with your extra time");

  await button(student, "Hide the time").click();
  await expect(where(student)).toContainText("Time hidden");
  await expect(where(student)).not.toContainText("minutes left");
  await button(student, "Show the time").click();
  await expect(where(student)).toContainText("minutes left");

  // Nothing here checks a test: the answer waits for the teacher.
  await expect(card(student, 1).getByRole("button", { name: /^Check/ })).toHaveCount(0);
  await answer(student, 1, "5");
  // The calculator isn't offered in a test unless the student's profile gives it.
  await button(student, "Add object").click();
  await expect(student.getByRole("option", { name: "Calculator" })).toHaveCount(0);
  await student.keyboard.press("Escape");
  const before = await objectCount(student);
  await draw(student);
  expect(await objectCount(student)).toBe(before + 1);

  // The server's clock is real and the page's is Playwright's, so the page is cut off from the server while its own
  // clock runs: the device counts the time out, as it does with no internet.
  await context.setOffline(true);
  await student.clock.runFor(95_000);
  await expect(where(student)).toContainText("Time's up. Your test was handed in.", { timeout: 20_000 });
  await expect(button(student, "Hand in the test")).toHaveCount(0);
  const now = await objectCount(student);
  await draw(student);
  expect(await objectCount(student)).toBe(now);

  // Back online, the hand-in the device made goes to the server.
  await context.setOffline(false);
  await goHome(student);
  await expect(student.getByRole("listitem").filter({ hasText: "Unit test" })).toContainText("Handed in", {
    timeout: 30_000,
  });
});

test("with no internet the answer is kept on the device, and goes when the internet is back", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  await giveWithBoxes(page, made.id, { title: "Sums", questions: SUMS.slice(0, 1) });
  const { student, context } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await openWork(student, "Sums");
  await expect(where(student)).toContainText("Saved");

  await context.setOffline(true);
  await answer(student, 1, "5");
  await expect(where(student)).toContainText("No internet. Saved on this device.", { timeout: 30_000 });
  await context.setOffline(false);
  await expect(where(student)).toContainText("Back online. Sent.", { timeout: 60_000 });

  // The server has it: a new page, as it was left.
  await student.reload();
  await expect(card(student, 1)).toBeVisible({ timeout: 30_000 });
  await expect(card(student, 1).locator("math-field")).toHaveJSProperty("value", "5");
});

test("one at a time goes from question to question", async ({ page, people, browser }) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  await giveWithBoxes(page, made.id, { title: "Sums", questions: SUMS, settings: { oneAtATime: true } });
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await openWork(student, "Sums");
  const toggle = button(student, "One at a time");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(where(student)).toContainText("Question 1 of 2");
  await expect(button(student, "Previous question")).toBeDisabled();
  await button(student, "Next question").click();
  await expect(where(student)).toContainText("Question 2 of 2");
  await expect(card(student, 2)).toBeInViewport({ ratio: 1 });
  await expect(button(student, "Next question")).toBeDisabled();
  await button(student, "Previous question").click();
  await expect(where(student)).toContainText("Question 1 of 2");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(button(student, "Next question")).toHaveCount(0);
});

test("the whole practice can be done with only the keyboard", async ({ page, people, browser }) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  await giveWithBoxes(page, made.id, { title: "Sums", questions: SUMS.slice(0, 1) });
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  // Opened from the home with the keyboard, too.
  await tabTo(student, link(student, /^Open Sums/));
  await student.keyboard.press("Enter");
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  // From the top of the page into the question's box and on into it, as someone with only a keyboard does.
  await student.getByRole("link", { name: "Skip to canvas" }).focus();
  await student.keyboard.press("Enter");
  for (let i = 0; i < 120; i++) {
    const there = await student.evaluate(
      () =>
        !!document.activeElement?.getAttribute("data-object-id") &&
        /Question 1/.test(document.activeElement.textContent ?? ""),
    );
    if (there) break;
    await student.keyboard.press("Tab");
  }
  await student.keyboard.press("Enter");
  await expect(card(student, 1).getByRole("button", { name: "Open larger: Question 1" })).toBeFocused();
  await tabToBox(student, answerBox(student, 1));
  await student.keyboard.type("5");
  await expect(card(student, 1).locator("math-field")).toHaveJSProperty("value", "5");
  await tabTo(student, card(student, 1).getByRole("button", { name: "Check Question 1" }));
  await student.keyboard.press("Enter");
  await expect(card(student, 1).getByText("That's right")).toBeVisible();
  await tabTo(student, button(student, "Hand in"));
  await student.keyboard.press("Enter");
  const dialog = student.getByRole("dialog", { name: "Hand in now?" });
  await expect(dialog).toBeVisible();
  await tabTo(student, dialog.getByRole("button", { name: "Yes, hand in" }));
  await student.keyboard.press("Enter");
  await expect(where(student)).toContainText("Handed in", { timeout: 20_000 });
});
