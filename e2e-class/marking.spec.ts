// Marking students' work (handoff step Q4a): the class's grid and its CSV, marking one student's work, sending it back,
// a test's late answers, keyboard only, and each screen checked. Found by role and name.
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import {
  api,
  button,
  checkScreen,
  expect,
  giveWork,
  heading,
  link,
  press,
  schoolClass,
  signedIn,
  signedInStudent,
  tabTo,
  test,
  type,
} from "./helpers";

const NAMES = ["Ana R.", "Ben K.", "Cleo M."];
const QUESTIONS = [1, 2, 3, 4, 5].map((n) => ({ prompt: `What is ${n} and ${n}?`, answer: String(2 * n) }));

/** As the student's own page would: opens the work and hands it in with these answers. */
async function handIn(student: Page, workId: string, answers: string[]) {
  await api(student, "POST", `work/${workId}/open`);
  const now = Date.now();
  await api(student, "POST", `work/${workId}/hand-in`, {
    id: `handin-${workId}`.slice(0, 40),
    round: 1,
    deviceAt: now,
    sentAt: now,
    answers: answers.map((text, i) => ({
      id: `entry-${i + 1}-${workId}`.slice(0, 40),
      questionId: `question-${i + 1}-abcd`,
      answer: { text },
      check: false,
      deviceAt: now,
      n: i,
    })),
  });
}

interface Detail {
  students: { workId: string; studentId: string; name: string }[];
}

/** Practice with five questions of 2 points, given to three students: Ana hands in, then Ben late, Cleo doesn't. */
async function setUp(
  page: Page,
  browser: Parameters<typeof signedInStudent>[0],
  people: Parameters<typeof signedIn>[1],
) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", NAMES);
  const given = await giveWork(page, people, made.id, { title: "Doubles", points: true, questions: QUESTIONS });
  const detail = await api<Detail>(page, "GET", `given/${given.givenId}`);
  const work = (name: string) => detail.students.find((s) => s.name === name)!.workId;
  const student = async (name: string) =>
    signedInStudent(browser, page, people, made.id, made.students.find((s) => s.name === name)!.id);
  const ana = await student("Ana R.");
  await handIn(ana.student, work("Ana R."), ["2", "4", "6", "8", "10"]);
  // Due between the two hand-ins, so that only Ben's is late.
  await api(page, "PATCH", `given/${given.givenId}`, { due: Date.now() });
  const ben = await student("Ben K.");
  await handIn(ben.student, work("Ben K."), ["2", "4", "6", "8", "11"]);
  return { made, given, work, ana: ana.student, ben: ben.student };
}

const cell = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}, Doubles:`) });

test("the grid says where each student stands, and downloads as a spreadsheet", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  const grid = page.getByRole("table", { name: /^Marks/ });
  await expect(grid.getByRole("columnheader", { name: /^Doubles/ })).toBeVisible();
  for (const name of NAMES) await expect(grid.getByRole("rowheader", { name })).toBeVisible();
  await expect(cell(page, "Ana R.")).toHaveAccessibleName("Ana R., Doubles: handed in, 10 of 10 points");
  await expect(cell(page, "Ben K.")).toHaveAccessibleName("Ben K., Doubles: handed in, 8 of 10 points, late");
  await expect(cell(page, "Cleo M.")).toHaveAccessibleName("Cleo M., Doubles: not started");
  await expect(cell(page, "Ben K.")).toContainText("Late");
  await checkScreen(page, testInfo, "marking-grid");

  const download = page.waitForEvent("download");
  await button(page, "Download as CSV").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("marks.csv");
  expect(await readFile(await file.path(), "utf8")).toBe(
    "\uFEFFName,Doubles,Doubles late\r\nAna R.,10,\r\nBen K.,8,Late\r\nCleo M.,Not yet,\r\n",
  );
});

test("marking one student's work by keyboard, the student reading it, and sending it back", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const { made, ben } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ben K."));
  await expect(heading(page, "Ben K.: Doubles")).toBeFocused();
  const about = page.getByRole("list", { name: "About this work" });
  await expect(about).toContainText("Status: Handed in.");
  await expect(about).toContainText("Handed in late.");
  await expect(about).toContainText("Mark now: 8 of 10 points.");
  const five = page.getByRole("region", { name: "Question 5" });
  await expect(five).toContainText("Their answer: 11");
  await expect(five).toContainText("Not right");
  // Nothing to press and nothing said until something is typed.
  await expect(button(page, "Save marks")).toHaveCount(0);
  const saved = page.getByRole("status").filter({ hasText: "All marks saved." });
  await expect(saved).toHaveCount(0);
  await checkScreen(page, testInfo, "marking-work");

  await tabTo(page, five.getByRole("radio", { name: "No mark" }));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(five.getByRole("radio", { name: "Not yet" })).toBeChecked();
  await type(page, five.getByRole("textbox", { name: "Comment" }), "Count five twice.");
  const whole = page.getByRole("region", { name: "The whole work" });
  await type(page, whole.getByRole("textbox", { name: "Points for the whole work" }), "7");
  // Points out of range for a question are said, and hold back only that question's mark.
  const points = five.getByRole("textbox", { name: "Points (0 to 2)" });
  await type(page, points, "3");
  await expect(
    page.getByRole("status").filter({ hasText: "Not saved: the points for Question 5 can't be read." }),
  ).toBeVisible();
  await expect(five).toContainText("Type a number from 0 to 2.");
  // The rest was saved: the whole work's 7 points are the mark.
  await expect(about).toContainText("Mark now: 7 of 10 points.");
  await type(page, points, "0");
  await expect(saved).toBeVisible();
  await expect(five).not.toContainText("Type a number from 0 to 2.");
  await page.reload();
  await expect(points).toHaveValue("0");
  await expect(five.getByRole("textbox", { name: "Comment" })).toHaveValue("Count five twice.");
  await expect(whole.getByRole("textbox", { name: "Points for the whole work" })).toHaveValue("7");
  await expect(about).toContainText("Mark now: 7 of 10 points.");

  // Practice checked right away: the student may know it at once.
  await ben.goto("/join");
  await expect(ben.getByRole("listitem").filter({ hasText: "Doubles" })).toContainText("7 of 10 points");

  await press(page, button(page, "Send back to fix"));
  const dialog = page.getByRole("dialog", { name: "Send it back to fix?" });
  await press(page, dialog.getByRole("button", { name: "Send back", exact: true }));
  await expect(page.getByRole("status").filter({ hasText: "Sent back to fix." })).toBeVisible();
  await expect(about).toContainText("Status: Sent back.");
  await expect(button(page, "Send back to fix")).toHaveCount(0);
  await ben.reload();
  await expect(ben.getByRole("listitem").filter({ hasText: "Doubles" })).toContainText("Sent back to fix");

  // Saved marks are what the page opens with again.
  await press(page, link(page, "Back to the class's work"));
  await expect(cell(page, "Ben K.")).toHaveAccessibleName(/sent back, 7 of 10 points, late$/);
  await press(page, cell(page, "Ben K."));
  await expect(five.getByRole("textbox", { name: "Comment" })).toHaveValue("Count five twice.");
  await expect(five.getByRole("radio", { name: "Not yet" })).toBeChecked();
});

test("from one student's work to the next, in the order of the grid, with what was typed saved on the way", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ana R."));
  const others = page.getByRole("navigation", { name: "Students with this work" });
  await expect(others).toContainText("1 of 3");
  await expect(others.getByRole("link")).toHaveCount(1);
  const comment = page.getByRole("region", { name: "Question 1" }).getByRole("textbox", { name: "Comment" });
  await type(page, comment, "Well done.");
  await press(page, others.getByRole("link", { name: "Next student: Ben K." }));
  await expect(heading(page, "Ben K.: Doubles")).toBeFocused();
  await expect(others).toContainText("2 of 3");
  await expect(comment).toHaveValue("");
  await press(page, others.getByRole("link", { name: "Next student: Cleo M." }));
  await expect(heading(page, "Cleo M.: Doubles")).toBeFocused();
  await expect(others.getByRole("link")).toHaveCount(1);
  await press(page, others.getByRole("link", { name: "Student before: Ben K." }));
  await press(page, others.getByRole("link", { name: "Student before: Ana R." }));
  await expect(comment).toHaveValue("Well done.");
});

test("with no internet the marks are held, the browser asks before leaving, and they go when it is back", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ana R."));
  const comment = page.getByRole("region", { name: "Question 1" }).getByRole("textbox", { name: "Comment" });
  await expect(comment).toBeVisible();
  await page.context().setOffline(true);
  await comment.fill("Good start.");
  await expect(page.getByRole("status").filter({ hasText: "No internet. Your marks aren't saved yet" })).toBeVisible();
  // Nothing about the student is written to the device.
  const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(kept).not.toContain("Good start.");
  const asked = page.waitForEvent("dialog");
  void page.close({ runBeforeUnload: true });
  const leaving = await asked;
  expect(leaving.type()).toBe("beforeunload");
  await leaving.dismiss();
  await page.context().setOffline(false);
  await expect(page.getByRole("status").filter({ hasText: "All marks saved." })).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(comment).toHaveValue("Good start.");
});

test("leaving the page right after typing still saves", async ({ page, people, browser }) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ana R."));
  const comment = page.getByRole("region", { name: "Question 1" }).getByRole("textbox", { name: "Comment" });
  await expect(comment).toBeVisible();
  const sent = page.waitForResponse((r) => r.url().includes("/marks") && r.request().method() === "PUT");
  await comment.fill("Quick one.");
  await link(page, "Back to the class's work").click();
  expect((await sent).ok()).toBe(true);
  await press(page, cell(page, "Ana R."));
  await expect(comment).toHaveValue("Quick one.");
});

const question = (page: Page) => page.getByRole("dialog", { name: "Leave without saving?" });

test("leaving with marks that can't be sent asks first: a link, and the browser's Back", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ana R."));
  const comment = page.getByRole("region", { name: "Question 1" }).getByRole("textbox", { name: "Comment" });
  await expect(comment).toBeVisible();
  const address = page.url();
  await page.context().setOffline(true);
  await comment.fill("Not sent yet.");
  const back = link(page, "Back to the class's work");
  const dialog = question(page);
  const stay = dialog.getByRole("button", { name: "Stay" });

  await press(page, back);
  await expect(dialog).toContainText("Some marks aren't saved: No internet.");
  await expect(stay).toBeFocused();
  await checkScreen(page, testInfo, "marking-leave");
  await press(page, stay);
  await expect(dialog).toHaveCount(0);
  await expect(comment).toHaveValue("Not sent yet.");

  // A link of the header that loads another page asks the same.
  await press(page, link(page, "Back to the board"));
  await press(page, stay);
  await expect(comment).toHaveValue("Not sent yet.");

  await page.evaluate(() => history.back());
  await expect(dialog).toBeVisible();
  await press(page, stay);
  expect(page.url()).toBe(address);
  await expect(comment).toHaveValue("Not sent yet.");

  await page.context().setOffline(false);
  await expect(page.getByRole("status").filter({ hasText: "All marks saved." })).toBeVisible({ timeout: 30_000 });
  // Nothing to lose now: no question.
  await page.evaluate(() => history.back());
  await expect(cell(page, "Ana R.")).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // Leaving without them does leave, by Back too.
  await press(page, cell(page, "Ana R."));
  await expect(comment).toHaveValue("Not sent yet.");
  await page.context().setOffline(true);
  await comment.fill("Given up.");
  await page.evaluate(() => history.back());
  await press(page, dialog.getByRole("button", { name: "Leave without them" }));
  await expect(cell(page, "Ana R.")).toHaveCount(0);
  await expect(comment).toHaveCount(0);
});

test("signing out with points that can't be read asks first", async ({ page, people, browser }) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ana R."));
  const points = page.getByRole("region", { name: "Question 1" }).getByRole("textbox", { name: "Points (0 to 2)" });
  await expect(points).toBeVisible();
  await type(page, points, "9");
  await press(page, button(page, "Your account"));
  const account = page.getByRole("dialog", { name: "Your account" });
  await press(page, account.getByRole("button", { name: "Sign out", exact: true }));
  const dialog = question(page);
  await expect(dialog).toContainText("the points for Question 1 can't be read.");
  await press(page, dialog.getByRole("button", { name: "Stay" }));
  await expect(dialog).toHaveCount(0);
  await press(page, account.getByRole("button", { name: "Close" }));
  await expect(points).toHaveValue("9");

  await press(page, button(page, "Your account"));
  await press(page, account.getByRole("button", { name: "Sign out", exact: true }));
  await press(page, dialog.getByRole("button", { name: "Leave without them" }));
  await expect(heading(page, "Sign in to AbleMath classes")).toBeVisible();
});

test("signed out while marking, the page stays with what was typed until they sign in again", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(240_000);
  const { made } = await setUp(page, browser, people);
  await page.goto(`/class/${made.id}/work`);
  await press(page, cell(page, "Ana R."));
  const comment = page.getByRole("region", { name: "Question 1" }).getByRole("textbox", { name: "Comment" });
  await expect(comment).toBeVisible();
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await comment.fill("Held for later.");
  await expect(page.getByRole("status").filter({ hasText: "You've been signed out." })).toBeVisible();
  await expect(comment).toHaveValue("Held for later.");
  // As signing in again in another tab does: the browser has the sign-in again.
  await page.context().addCookies(cookies);
  await press(page, button(page, "Try again"));
  await expect(page.getByRole("status").filter({ hasText: "All marks saved." })).toBeVisible();
  await page.reload();
  await expect(comment).toHaveValue("Held for later.");
});

test("a test is not sent back, and what came after its time is counted only if the teacher says", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Ana R."]);
  const given = await giveWork(page, people, made.id, { title: "Quiz", test: { minutes: null } });
  const detail = await api<Detail>(page, "GET", `given/${given.givenId}`);
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await handIn(student, detail.students[0]!.workId, ["5"]);
  await page.goto(`/class/${made.id}/work/${detail.students[0]!.workId}`);
  await expect(heading(page, "Ana R.: Quiz")).toBeVisible();
  await expect(button(page, "Send back to fix")).toHaveCount(0);
  await expect(button(page, "Count what came after the time")).toHaveCount(0);

  // Waiting for a test's time to run out takes too long here: the server's answer is made to say something came late.
  await page.route(`**/api/work/${detail.students[0]!.workId}?**`, async (route) => {
    const reply = await route.fetch();
    await route.fulfill({ response: reply, json: { ...((await reply.json()) as object), afterTime: true } });
  });
  await page.reload();
  const about = page.getByRole("list", { name: "About this work" });
  await expect(about).toContainText("It isn't counted.");
  await press(page, button(page, "Count what came after the time"));
  const dialog = page.getByRole("dialog", { name: "Count what came after the time?" });
  await press(page, dialog.getByRole("button", { name: "Count it" }));
  await expect(about).toContainText("It is counted.");
  await expect(button(page, "Stop counting what came late")).toBeVisible();
});

test("a quiet mark says whether the marks are saved, and the page takes in what is handed in while it is open", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const { made, work } = await setUp(page, browser, people);
  const cleo = await signedInStudent(browser, page, people, made.id, made.students[2]!.id);
  await page.goto(`/class/${made.id}/work/${work("Cleo M.")}`);
  await expect(heading(page, "Cleo M.: Doubles")).toBeVisible();
  const about = page.getByRole("list", { name: "About this work" });
  await expect(about).toContainText("Status: Not started.");
  const savedMark = button(page, "All marks saved");
  const notSaved = button(page, "Some marks aren't saved");
  await expect(savedMark).toBeVisible();
  const box = (await savedMark.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);

  const first = page.getByRole("region", { name: "Question 1" });
  const comment = first.getByRole("textbox", { name: "Comment" });
  await comment.fill("Say how you know.");
  await expect(button(page, "Saving…")).toBeVisible();
  await expect(savedMark).toBeVisible();
  // Its words show on keyboard focus too.
  await tabTo(page, savedMark);
  await expect(page.getByRole("tooltip")).toHaveText("All marks saved");
  await page.keyboard.press("Escape");
  await checkScreen(page, testInfo, "marking-saved-mark");

  // Handed in while the teacher is typing: it shows when the page is come back to, and what is typed stays.
  await handIn(cleo.student, work("Cleo M."), ["2", "4", "6", "8", "12"]);
  await page.route(`**/api/work/*/marks?**`, (route) => route.abort("internetdisconnected"));
  await comment.fill("Say how you know, please.");
  await expect(notSaved).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "No internet. Your marks aren't saved yet" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(about).toContainText("Status: Handed in.");
  await expect(page.getByRole("region", { name: "Question 5" })).toContainText("Their answer: 12");
  await expect(comment).toHaveValue("Say how you know, please.");
  await checkScreen(page, testInfo, "marking-not-saved-mark");

  await page.unroute(`**/api/work/*/marks?**`);
  await expect(savedMark).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(comment).toHaveValue("Say how you know, please.");

  // Wherever the teacher is on the page, on a narrow screen with large text too, the mark is on screen.
  await page.setViewportSize({ width: 360, height: 640 });
  await page.locator("html").evaluate((el) => el.style.setProperty("--mc-text-scale", "2"));
  await first.getByRole("heading", { name: "Question 1" }).evaluate((el) => el.scrollIntoView());
  await comment.fill("Once more.");
  await expect(button(page, "Saving…")).toBeInViewport();
  await expect(savedMark).toBeInViewport();
  await page.getByRole("region", { name: "The whole work" }).evaluate((el) => el.scrollIntoView());
  await expect(savedMark).toBeInViewport();
});
