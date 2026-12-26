// A teacher replaying a student's work (handoff step Q4c): the board change by change, to watch and not to change, with
// play, pause, steps, a slider by keyboard, and the time of each change. Found by role and name.
import type { Page, TestInfo } from "@playwright/test";
import { chooseAdd, expectAccessible, openList, outlineItems } from "../e2e/helpers";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import { api, button, expect, heading, link, press, schoolClass, signedIn, signedInStudent, test } from "./helpers";
import { giveWithBoxes } from "./workHelpers";

const SUM = [{ prompt: "What is two and three?", answer: "5" }];

interface Detail {
  students: { workId: string; name: string }[];
}

/** Changes by one person within 5 seconds are kept as one (server/README.md, "History"): these are kept apart. */
const APART = 6_000;

const where = (page: Page) => page.getByRole("group", { name: "Your work" });

/** The student's own page: answers, and draws three things, each its own change, all of it sent. */
async function doWork(student: Page) {
  await link(student, /^(Open|Keep working on) Sums/).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  const box = student.getByRole("region", { name: "Question 1", exact: true });
  await box.getByRole("textbox", { name: "Your answer" }).focus();
  await student.keyboard.type("5");
  await expect(box.locator("math-field")).toHaveJSProperty("value", "5");
  for (const what of ["Rectangle", "Ellipse", "Rectangle"]) {
    await student.waitForTimeout(APART);
    await chooseAdd(student, what);
    await student.keyboard.press("Escape");
  }
  await expect(where(student)).toContainText("Saved", { timeout: 30_000 });
}

/** Axe in every theme, and the replay's own controls with nothing overlapping or cut off, small and large. */
async function replayFits(page: Page, testInfo: TestInfo) {
  const html = page.locator("html");
  for (const theme of ["dark", "high-contrast", "light"]) {
    await html.evaluate((el, theme) => ((el as HTMLElement).dataset.theme = theme), theme);
    await expectAccessible(page, testInfo, `replay-${theme}`);
  }
  const size = page.viewportSize()!;
  for (const width of [360, 768, 1366]) {
    await page.setViewportSize({ width, height: 1600 });
    for (const scale of ["1", "2"]) {
      await html.evaluate((el, scale) => el.style.setProperty("--mc-text-scale", scale), scale);
      const problems = ((await findLayoutProblems(page)) as string[]).filter(
        (p) =>
          /Back one step|Forward one step|"Play|Step \d+ of|Speed|after they started|as it was given/.test(p) &&
          !p.includes("and picture <svg") &&
          // The one line at the top is the board's own, cut short with dots at the largest sizes as for every tool.
          !/mc-key-hint|or step through|"Arrows"/.test(p),
      );
      if (problems.length) await page.screenshot({ path: testInfo.outputPath(`fit-${width}-${scale}.png`) });
      expect(problems, `the replay at ${width} wide, text ${scale}00%`).toEqual([]);
    }
  }
  await html.evaluate((el) => el.style.removeProperty("--mc-text-scale"));
  await page.setViewportSize(size);
}

test("a student's work is replayed change by change, by the buttons, playing, and the slider", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Ana R."]);
  const given = await giveWithBoxes(page, made.id, { title: "Sums", questions: SUM });
  const detail = await api<Detail>(page, "GET", `given/${given.givenId}`);
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await student.reload();
  await doWork(student);

  const marking = `/class/${made.id}/work/${detail.students[0]!.workId}`;
  await page.goto(marking);
  await expect(heading(page, "Ana R.: Sums")).toBeVisible();
  await press(page, link(page, "Replay their work"));
  await expect(page).toHaveURL(new RegExp(`${marking}/replay$`));

  const controls = page.getByRole("group", { name: "Replay" });
  const slider = controls.getByRole("slider", { name: /^Step \d+ of \d+$/ });
  const back = controls.getByRole("button", { name: "Back one step" });
  const forward = controls.getByRole("button", { name: "Forward one step" });
  const play = controls.getByRole("button", { name: "Play" });
  await expect(slider).toBeVisible({ timeout: 30_000 });
  const total = Number(await slider.getAttribute("max"));
  expect(total).toBeGreaterThanOrEqual(3);
  await expect(slider).toHaveValue("0");
  await expect(controls).toContainText("The board as it was given.");
  await expect(back).toBeDisabled();
  // There is nothing to draw or add with.
  await expect(button(page, "Add object")).toHaveCount(0);

  await openList(page);
  await expect(outlineItems(page)).toHaveCount(1);

  // Forward to the first thing drawn, then back again.
  let steps = 0;
  while ((await outlineItems(page).count()) === 1) {
    await press(page, forward);
    await expect(slider).toHaveValue(String(++steps));
  }
  await expect(outlineItems(page)).toHaveCount(2);
  await expect(controls).toContainText(/after they started.*Added something\./);
  await press(page, back);
  await expect(outlineItems(page)).toHaveCount(1);
  await expect(slider).toHaveValue(String(steps - 1));

  // The slider by keyboard.
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveValue(String(total));
  await expect(outlineItems(page)).toHaveCount(4);
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveValue(String(total - 1));
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("0");
  await expect(outlineItems(page)).toHaveCount(1);

  // Playing goes to the end and stops there, at the board as it is.
  await controls.getByRole("combobox", { name: "Speed" }).selectOption("4");
  await press(page, play);
  await expect(slider).toHaveValue(String(total), { timeout: 30_000 });
  await expect(play).toHaveAttribute("aria-pressed", "false");
  await expect(outlineItems(page)).toHaveCount(4);
  await expect(forward).toBeDisabled();

  // Nothing here changes the board.
  await outlineItems(page).last().click();
  await page.keyboard.press("Delete");
  await expect(outlineItems(page)).toHaveCount(4);
  // Nothing chosen: a chosen object's bar floats by the object, wherever that is, over whatever is there.
  await page.keyboard.press("Escape");
  await expect(button(page, "Delete")).toHaveCount(0);
  await replayFits(page, testInfo);

  // The student's board is as it was.
  await student.reload();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await openList(student);
  await expect(outlineItems(student)).toHaveCount(4);
});

test("the question boxes show each answer as it was at the step", async ({ page, people, browser }) => {
  test.setTimeout(300_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Ana R."]);
  const given = await giveWithBoxes(page, made.id, { title: "Sums", questions: SUM });
  const detail = await api<Detail>(page, "GET", `given/${given.givenId}`);
  const workId = detail.students[0]!.workId;
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  // As the student's own page would send them: two answers to the question, one after the other.
  await api(student, "POST", `work/${workId}/open`);
  const view = await api<{ questions: { id: string }[] }>(student, "GET", `work/${workId}`);
  for (const [n, text] of ["4", "5"].entries()) {
    const now = Date.now();
    await api(student, "POST", `work/${workId}/answers`, {
      sentAt: now,
      entries: [
        {
          id: `entry-${n}-${workId}`.slice(0, 40),
          questionId: view.questions[0]!.id,
          answer: { text },
          check: false,
          deviceAt: now,
          n,
        },
      ],
    });
  }

  await page.goto(`/class/${made.id}/work/${workId}/replay`);
  const controls = page.getByRole("group", { name: "Replay" });
  const forward = controls.getByRole("button", { name: "Forward one step" });
  const card = page.locator(".mc-board-html .mc-question-card");
  await expect(forward).toBeVisible({ timeout: 30_000 });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("Their answer: 5");
  await press(page, forward);
  await expect(controls).toContainText("Answered question 1.");
  await expect(card).toContainText("Their answer: 4");
  await press(page, forward);
  await expect(card).toContainText("Their answer: 5");
  await press(page, controls.getByRole("button", { name: "Back one step" }));
  await expect(card).toContainText("Their answer: 4");
});
