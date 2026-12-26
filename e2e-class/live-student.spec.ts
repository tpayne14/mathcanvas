// A student in a live lesson (handoff step L2b): paused, tools off, what the teacher shows, a quick question, "I'm
// stuck", all by keyboard. The teacher's side is done through the room's endpoints, as their Live tab does.
import type { Browser, Page } from "@playwright/test";
import { fakeSpeech, openAddMenu } from "../e2e/helpers";
import {
  api,
  button,
  checkScreen,
  expect,
  heading,
  link,
  press,
  schoolClass,
  signedIn,
  signedInStudent,
  test,
} from "./helpers";
import { giveWithBoxes } from "./workHelpers";
import type { BenchSet } from "../server/test/bench/types";

const SUMS = [{ prompt: "What is two and three?", answer: "5" }];
const card = (page: Page) => page.getByRole("region", { name: "Question 1", exact: true });
const lesson = (page: Page) => page.getByRole("group", { name: "Your work" });
const paused = (page: Page) => page.getByRole("region", { name: "Paused" });
const objects = (page: Page) => page.locator("#canvas-region .mc-objects > [data-object-id]").count();

/** A class with one assignment, and a student signed in on their own browser with it open. */
async function inLesson(page: Page, people: BenchSet, browser: Browser, { open = true } = {}) {
  await signedIn(page, people, "staff");
  const cls = await schoolClass(page, people, "Algebra 1", ["Juniper", "Marigold"]);
  const given = await giveWithBoxes(page, cls.id, { title: "Sums", questions: SUMS });
  const [juniper, marigold] = cls.students;
  const { student, context } = await signedInStudent(browser, page, people, cls.id, juniper!.id);
  await fakeSpeech(student);
  await student.reload();
  await expect(heading(student, /^Hello, /)).toBeVisible();
  if (open) await openWork(student);
  const say = (path: string, body: unknown) => api(page, "POST", `classes/${cls.id}/live/${path}`, body);
  return { cls, given, juniper: juniper!, marigold: marigold!, student, context, say };
}

/** Types an answer in the question's math field. */
async function answer(page: Page, text: string) {
  const box = card(page).getByRole("textbox", { name: "Your answer" });
  await box.focus();
  await expect(box).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type(text);
  await expect(card(page).locator("math-field")).toHaveJSProperty("value", text);
}

async function openWork(student: Page) {
  await link(student, /^(Open|Keep working on) Sums/).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await expect(card(student)).toBeVisible();
}

/** What the room tells staff, as a new page of the teacher's would hear it. */
const roomState = (page: Page, classId: string) =>
  page.evaluate(async (classId) => {
    const me = (await (await fetch("/api/auth/me")).json()) as { user: { id: string } };
    return new Promise<{ students: { id: string; stuck: boolean; answer: unknown }[] }>((done) => {
      const socket = new WebSocket(`ws://${location.host}/api/classes/${classId}/live?as=${me.user.id}`);
      socket.onmessage = (event) => {
        socket.close();
        done(JSON.parse(event.data as string));
      };
    });
  }, classId);
const theirs = async (page: Page, classId: string, studentId: string) =>
  (await roomState(page, classId)).students.find((s) => s.id === studentId);

const spoken = (page: Page) =>
  page.evaluate(() => ((window as unknown as { __spoken?: string[] }).__spoken ?? []).join(" "));

/** Draws a rectangle with its tool's key, which does nothing on a paused board. */
async function draw(page: Page, across = 60) {
  await page.locator("#canvas-region").focus();
  await page.keyboard.press("r");
  await drag(page, across);
}
async function drag(page: Page, across = 60) {
  const box = (await page.locator("#canvas-region").boundingBox())!;
  await page.mouse.move(box.x + across, box.y + 160);
  await page.mouse.down();
  await page.mouse.move(box.x + across + 100, box.y + 240, { steps: 5 });
  await page.mouse.up();
}

test("a pause reaches the work at once: dimmed and out of reach, read aloud still works, and it lifts", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const { student, say } = await inLesson(page, people, browser);
  await draw(student);
  const before = await objects(student);

  await say("pause", { paused: true, words: "Eyes up here, please." });
  await expect(paused(student)).toContainText("Eyes up here, please.", { timeout: 2000 });
  await expect(paused(student)).toContainText("Your teacher has paused the class.");
  await expect(paused(student)).toBeFocused();
  await expect(student.getByTestId("announcer-polite").filter({ hasText: "Eyes up here" })).toHaveCount(1);
  await expect(button(student, "Shapes")).toHaveCount(0);
  await expect(button(student, "Hand in")).toHaveCount(0);
  await expect(button(student, "Undo")).toHaveCount(0);
  await drag(student);
  await student.keyboard.press("Delete");
  expect(await objects(student)).toBe(before);
  // Nothing can be typed into the question.
  await expect(card(student).getByRole("textbox", { name: "Your answer" })).toHaveCount(0);

  await checkScreen(student, testInfo, "live-paused");

  // By keyboard: read aloud, then Settings, and on out of the panel (no trap).
  await press(student, paused(student).getByRole("button", { name: "Read board" }));
  await expect.poll(() => spoken(student)).toContain("two and three");
  await press(student, button(student, "Menu"));
  await press(student, student.getByTestId("main-menu").getByRole("button", { name: "Settings" }));
  await expect(student.getByRole("dialog")).toBeVisible();
  await student.keyboard.press("Escape");
  await expect(student.getByRole("dialog")).toHaveCount(0);

  await say("pause", { paused: false, words: "" });
  await expect(paused(student)).toHaveCount(0, { timeout: 2000 });
  await draw(student);
  expect(await objects(student)).toBe(before + 1);
  // (The math field's text box is inside it, and counts as hidden to Playwright.)
  await expect(card(student).getByRole("textbox", { name: "Your answer" })).toHaveCount(1);
  await expect(lesson(student)).toContainText("Saved", { timeout: 20_000 });
});

test("tools the class turned off are gone, access supports stay, and they come back", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(300_000);
  const { student, say } = await inLesson(page, people, browser);
  const offered = async (n: number) => {
    await openAddMenu(student);
    await expect(student.getByRole("option", { name: "Calculator" })).toHaveCount(n);
    await student.keyboard.press("Escape");
    await expect(student.getByRole("option")).toHaveCount(0);
  };
  await offered(1);
  await say("tools", { calculator: false, hints: false });
  await offered(0);
  // Read aloud and the settings are still there.
  await expect(button(student, "Read board")).toBeVisible();
  await button(student, "Menu").click();
  await expect(student.getByTestId("main-menu").getByRole("button", { name: "Settings" })).toBeVisible();
  await student.keyboard.press("Escape");
  await say("tools", { calculator: true, hints: true });
  await offered(1);
});

test("a calculator already on the board stops working while the class has calculators off", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(300_000);
  const { student, say } = await inLesson(page, people, browser);
  const search = await openAddMenu(student);
  await search.fill("Calculator");
  await student.keyboard.press("Enter");
  const calculator = student.locator('#canvas-region [data-object-id]:has([data-part="calculator-input"])');
  await expect(calculator).toHaveCount(1);
  const typing = student.getByTestId("calculator-math");
  const note = student.locator('#canvas-region [data-part="calculator-off"]');
  const tryToType = () => calculator.dblclick();
  await tryToType();
  await expect(typing).toBeVisible();
  await student.keyboard.press("Escape");
  await expect(typing).toHaveCount(0);

  await say("tools", { calculator: false, hints: true });
  await expect(note).toHaveText("Your teacher has turned the calculator off.", { timeout: 2000 });
  await expect(calculator).toHaveCount(1);
  await tryToType();
  await expect(typing).toHaveCount(0);
  // Its details say so too, and the field there can't be typed in.
  await button(student, "Board panel").click();
  await student.getByRole("tab", { name: /^List/ }).click();
  await student.getByRole("tabpanel").getByText("Calculator").first().click();
  await student.getByRole("tab", { name: "Details" }).click();
  await expect(student.getByTestId("calculator-off")).toBeVisible();
  await expect(student.getByRole("textbox", { name: "Sum to work out" })).toHaveAttribute("readonly");
  await button(student, "Board panel").click();

  await say("tools", { calculator: true, hints: true });
  await expect(note).toHaveCount(0, { timeout: 2000 });
  await tryToType();
  await expect(typing).toBeVisible();
});

test("what the teacher shows is seen read-only, without a name, and one can step back and return", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(400_000);
  const { cls, given, marigold, student, say } = await inLesson(page, people, browser, { open: false });
  // Marigold writes on their work, which the teacher then shows.
  const other = await signedInStudent(browser, page, people, cls.id, marigold.id);
  await openWork(other.student);
  await draw(other.student);
  await answer(other.student, "7");
  await expect(lesson(other.student)).toContainText("Saved", { timeout: 20_000 });
  const detail = await api<{ students: { name: string; workId: string }[] }>(page, "GET", `given/${given.givenId}`);
  const workId = detail.students.find((s) => s.name === "Marigold")!.workId;

  await openWork(student);
  await say("show", { shown: { kind: "work", workId } });
  const screen = student.getByRole("group", { name: "Your teacher's screen" });
  await expect(screen).toContainText("Your teacher is showing someone's work.", { timeout: 5000 });
  await expect.poll(() => objects(student), { timeout: 10_000 }).toBe(2);
  await expect(button(student, "Shapes")).toHaveCount(0);
  await drag(student);
  expect(await objects(student)).toBe(2);
  // Their answer is in the question's box, to look at: nothing to type, check or be marked by.
  await expect(card(student)).toContainText("Their answer:", { timeout: 10_000 });
  await expect(card(student).getByRole("img", { name: "7", exact: true })).toBeVisible();
  await expect(card(student).getByRole("textbox")).toHaveCount(0);
  await expect(card(student).getByRole("button", { name: /^Check/ })).toHaveCount(0);
  // No name anywhere: not in the text, and not in any accessible name.
  const everything = await student.evaluate(() => document.documentElement.outerHTML);
  expect(everything).not.toContain("Marigold");
  expect(await student.locator("body").ariaSnapshot()).not.toContain("Marigold");

  // A change to what is shown arrives.
  // Marigold is shown it too (without a name), and steps back to go on.
  await press(other.student, button(other.student, "Back to my work"));
  await expect(lesson(other.student)).toBeVisible();
  await draw(other.student, 200);
  await expect.poll(() => objects(other.student)).toBe(3);
  await expect.poll(() => objects(student), { timeout: 10_000 }).toBe(3);
  // And so does a changed answer.
  await answer(other.student, "9");
  await expect(card(student).getByRole("img", { name: "9", exact: true })).toBeVisible({ timeout: 10_000 });

  await checkScreen(student, testInfo, "live-shown");

  await press(student, screen.getByRole("button", { name: "Back to my work" }));
  await expect(lesson(student)).toBeVisible();
  await expect(card(student)).toBeVisible();
  await press(student, button(student, "See what's shown"));
  await expect(screen).toBeVisible();

  await say("show", { shown: null });
  await expect(screen).toHaveCount(0, { timeout: 5000 });
  await expect(card(student)).toBeVisible();
  await expect(lesson(student)).toContainText("Your teacher stopped showing it.");
});

test("a teacher's board shows on the home page, and goes back to it", async ({ page, people, browser }) => {
  test.setTimeout(300_000);
  const { student, say } = await inLesson(page, people, browser, { open: false });
  await page.goto("/class/boards");
  await button(page, "New board").click();
  const dialog = page.getByRole("dialog", { name: "New board" });
  await dialog.getByRole("textbox", { name: "Board name" }).fill("Lesson");
  await dialog.getByRole("button", { name: "Make it" }).click();
  await expect(page).toHaveURL(/\/class\/board\//);
  await expect(button(page, "Shapes")).toBeEnabled({ timeout: 30_000 });
  await draw(page);
  await button(page, "Menu").click();
  await expect(page.getByTestId("save-status")).toContainText("Saved online", { timeout: 20_000 });
  await page.keyboard.press("Escape");
  const boardId = new URL(page.url()).pathname.split("/").pop()!;

  await say("show", { shown: { kind: "board", boardId } });
  const screen = student.getByRole("group", { name: "Your teacher's screen" });
  await expect(screen).toContainText("Your teacher is showing this.", { timeout: 5000 });
  await expect.poll(() => objects(student), { timeout: 10_000 }).toBe(1);
  await press(student, screen.getByRole("button", { name: "Back to my work" }));
  await expect(heading(student, /^Hello, /)).toBeVisible();
  await press(student, button(student, "See what's shown"));
  await expect(screen).toBeVisible();
  await say("show", { shown: null });
  await expect(heading(student, /^Hello, /)).toBeVisible({ timeout: 5000 });
});

test("a quick question is answered, changed and closed", async ({ page, people, browser }, testInfo) => {
  test.setTimeout(300_000);
  const { cls, juniper, student, say } = await inLesson(page, people, browser);
  const question = {
    id: "question-quick-abcd",
    type: "choice",
    prompt: "Which is bigger?",
    points: null,
    several: false,
    choices: [
      { id: "choice-a-0001", text: "Two thirds" },
      { id: "choice-b-0001", text: "Three fifths" },
    ],
  };
  await say("question", { question });
  const dialog = student.getByRole("dialog", { name: "Quick question" });
  await expect(dialog).toContainText("Which is bigger?", { timeout: 2000 });
  await expect(dialog).toHaveCSS("opacity", "1");
  await checkScreen(student, testInfo, "live-question");
  await press(student, dialog.getByRole("button", { name: "Two thirds" }), "Space");
  await press(student, dialog.getByRole("button", { name: "Send my answer" }));
  await expect(dialog).toContainText("Sent.");
  const first = (await theirs(page, cls.id, juniper.id))!.answer;
  expect(first).toBeTruthy();
  await press(student, dialog.getByRole("button", { name: "Three fifths" }), "Space");
  await press(student, dialog.getByRole("button", { name: "Send again" }));
  await expect
    .poll(async () => JSON.stringify((await theirs(page, cls.id, juniper.id))!.answer))
    .toContain("choice-b-0001");

  // Closed, it can be opened again while the question is open.
  await press(student, dialog.getByRole("button", { name: "Close", exact: true }).last());
  await expect(dialog).toHaveCount(0);
  await press(student, button(student, "Quick question"));
  await expect(dialog).toContainText("Which is bigger?");
  await say("question", { question: null });
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
  await expect(button(student, "Quick question")).toHaveCount(0);
  await expect(lesson(student)).toContainText("Your teacher closed the question.");
});

test("I'm stuck is told to the teacher, from the work and from home, until it is cleared", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(300_000);
  const { cls, juniper, student, say } = await inLesson(page, people, browser);
  const stuck = () => theirs(page, cls.id, juniper.id).then((s) => s?.stuck ?? false);
  await press(student, button(student, "I'm stuck"));
  const undo = button(student, "I'm not stuck any more");
  await expect(undo).toHaveAttribute("aria-pressed", "true");
  await expect.poll(stuck).toBe(true);
  await say("clear-stuck", { studentId: juniper.id });
  await expect(button(student, "I'm stuck")).toHaveAttribute("aria-pressed", "false", { timeout: 2000 });

  // Still asked after moving to the home page (a new socket says it again).
  await press(student, button(student, "I'm stuck"));
  await expect.poll(stuck).toBe(true);
  await button(student, "Menu").click();
  await button(student, "My work").click();
  await expect(heading(student, /^Hello, /)).toBeVisible();
  await expect(button(student, "I'm not stuck any more")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(stuck).toBe(true);
  await press(student, button(student, "I'm not stuck any more"));
  await expect.poll(stuck).toBe(false);
});

test("a pause stops a timed test's clock: it says so, and the work doesn't lock at its first end", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(400_000);
  await signedIn(page, people, "staff");
  const cls = await schoolClass(page, people, "Algebra 1", ["Juniper"]);
  await giveWithBoxes(page, cls.id, {
    title: "Quiz",
    questions: SUMS,
    settings: { check: "later", test: { shuffle: false, numbers: false, minutes: 1 } },
  });
  const { student } = await signedInStudent(browser, page, people, cls.id, cls.students[0]!.id);
  await link(student, /^Open Quiz/).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  const opened = Date.now();
  const workId = new URL(student.url()).pathname.split("/").pop()!;
  const say = (paused: boolean) => api(page, "POST", `classes/${cls.id}/live/pause`, { paused, words: "" });
  const clock = lesson(student).getByText(/seconds? left/);
  await expect(clock).toBeVisible();

  await say(true);
  await expect(clock).toHaveText(/^Paused: \d+ seconds? left$/, { timeout: 5000 });
  const said = student.getByTestId("announcer-polite");
  await expect(said.filter({ hasText: "Your test's clock is paused." })).toHaveCount(1);
  // What the server says is left, asked for as the pause arrived.
  await student.waitForTimeout(3000);
  const held = await clock.textContent();
  const left = Number(/\d+/.exec(held!)![0]);
  // Past the first end, the half minute allowed for the network too.
  await student.waitForTimeout(Math.max(0, opened + 95_000 - Date.now()));
  await expect(clock).toHaveText(held!);
  await expect(button(student, "Hand in the test")).toHaveCount(0);

  await say(false);
  await expect(said.filter({ hasText: "Your test's clock is going again." })).toHaveCount(1);
  await expect(clock).toHaveText(/^\d+ seconds? left$/, { timeout: 5000 });
  const after = Number(/\d+/.exec((await clock.textContent())!)![0]);
  expect(after).toBeLessThanOrEqual(left + 1);
  expect(after).toBeGreaterThan(left - 8);
  // Still open: the answer is taken and counts, and the server hasn't locked it.
  await expect(button(student, "Hand in the test")).toBeVisible();
  await answer(student, "5");
  await expect(lesson(student)).toContainText("Saved", { timeout: 20_000 });
  const view = await api<{ locked: boolean; timeLeft: number; notCounted: object }>(student, "GET", `work/${workId}`);
  expect([view.locked, view.notCounted]).toEqual([false, {}]);
  expect(view.timeLeft).toBeGreaterThan(0);
});
