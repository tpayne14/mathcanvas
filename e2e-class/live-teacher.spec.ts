// The teacher's Live tab (handoff step L2a): the wall of boards, who is stuck or away, what the teacher does to every
// screen, and helping on one board. Keyboard alone on the teacher's screens. Made-up names only.
import { request, type APIRequestContext, type Browser, type Locator, type Page } from "@playwright/test";
import { NOTICE_VERSION } from "../shared/join";
import { boardElement, boardPanelButton, chooseAdd, openList, outlineItems } from "../e2e/helpers";
import type { BenchSet } from "../server/test/bench/types";
import {
  api,
  button,
  checkScreen,
  expect,
  heading,
  link,
  newCode,
  press,
  schoolClass,
  signedIn,
  signedInStudent,
  test,
  type,
} from "./helpers";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import { giveWithBoxes } from "./workHelpers";

const SUM = [{ prompt: "What is two and three?", answer: "5" }];

interface Roster {
  students: { id: string; name: string }[];
}

/** A student with their work open, and (as their screen for the room isn't built yet) a page in the class's room. */
async function student(
  browser: Browser,
  page: Page,
  people: BenchSet,
  classId: string,
  studentId: string,
  title: string,
) {
  const { student: work, context } = await signedInStudent(browser, page, people, classId, studentId);
  await work.reload();
  await link(work, new RegExp(`^(Open|Keep working on) ${title}`)).click();
  await expect(button(work, "Add object")).toBeEnabled({ timeout: 30_000 });
  const room = await context.newPage();
  await room.goto(`/e2e-class/page/live.html?class=${classId}&as=${studentId}`);
  await expect(room.getByRole("status")).toContainText("Connected as a student");
  return { work, room, context };
}

const tile = (page: Page, name: string) =>
  page.getByRole("list", { name: "Student boards" }).getByRole("listitem").filter({ hasText: name });
const tileNames = (page: Page) =>
  page
    .getByRole("list", { name: "Student boards" })
    .locator("li > div > button > span:first-child, li > div > span:first-child:not([aria-hidden])")
    .allTextContents();

async function openLiveTab(page: Page, classId: string) {
  await page.goto(`/class/${classId}`);
  await press(page, link(page, "Live"));
  await expect(page).toHaveURL(new RegExp(`/class/${classId}/live$`));
  await expect(page.getByRole("status").filter({ hasText: "Connected." })).toBeVisible();
}

async function setUp(page: Page, people: BenchSet, names: string[]) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", names);
  await giveWithBoxes(page, made.id, { title: "Sums", questions: SUM });
  return made;
}

const state = (room: Page) =>
  room.evaluate(() => JSON.parse(document.body.dataset.room ?? "null") as Record<string, never>);

test("the wall shows who is working, stuck and away, and a student's drawing arrives", async ({
  page,
  browser,
  people,
}, testInfo) => {
  const cls = await setUp(page, people, ["Ana R.", "Ben T.", "Cleo M."]);
  const [ana, ben] = cls.students;
  await openLiveTab(page, cls.id);
  await expect(tile(page, "Cleo M.")).toContainText("Away");
  await expect(page.getByRole("list", { name: "Not on AbleMath now" }).getByRole("listitem")).toHaveCount(3);

  const first = await student(browser, page, people, cls.id, ana!.id, "Sums");
  const second = await student(browser, page, people, cls.id, ben!.id, "Sums");
  await expect(tile(page, "Ana R.")).toHaveAttribute("data-presence", "here");
  await expect(tile(page, "Ben T.")).toHaveAttribute("data-presence", "here");
  await expect(tile(page, "Cleo M.")).toHaveAttribute("data-presence", "away");

  // Ana draws; her tile follows.
  const shapes = tile(page, "Ana R.").locator('[data-object-type="shape"]');
  await expect(tile(page, "Ana R.").locator('[data-object-type="question"]').first()).toBeAttached();
  await expect(shapes).toHaveCount(0);
  await chooseAdd(first.work, "Rectangle");
  await expect(shapes).toHaveCount(1, { timeout: 8000 });

  // Ben is stuck: he goes first, in words and an icon, and is listed.
  await api(second.room, "POST", `classes/${cls.id}/live/stuck`, { stuck: true });
  await expect(tile(page, "Ben T.")).toContainText("I'm stuck", { timeout: 2000 });
  await expect.poll(() => tileNames(page)).toEqual(["Ben T.", "Ana R.", "Cleo M."]);
  await checkScreen(page, testInfo, "live-wall-stuck");
  await press(page, button(page, "Clear stuck for Ben T."));
  await expect(tile(page, "Ben T.")).toHaveAttribute("data-presence", "here");
  await expect.poll(() => tileNames(page)).toEqual(["Ana R.", "Ben T.", "Cleo M."]);

  // Ben closes their pages.
  await second.context.close();
  await expect(tile(page, "Ben T.")).toHaveAttribute("data-presence", "away", { timeout: 5000 });
  await first.context.close();
});

test("pause, tools, show my board, show without a name and a quick question", async ({
  page,
  browser,
  people,
}, testInfo) => {
  const cls = await setUp(page, people, ["Ana R.", "Ben T."]);
  const [ana] = cls.students;
  const me = await api<{ user: { id: string } }>(page, "GET", "auth/me");
  await api(page, "POST", `boards?as=${me.user.id}`, { organizationId: people.school.id, name: "Warm-up board" });
  await openLiveTab(page, cls.id);
  const s = await student(browser, page, people, cls.id, ana!.id, "Sums");
  const theirs = s.room.getByRole("status");

  // Pause, with words; and resume.
  await press(page, button(page, "Pause all screens"));
  await type(page, page.getByRole("textbox", { name: /Words for the screens/ }), "Eyes up, please.");
  await press(page, button(page, "Pause"));
  await expect(theirs).toContainText("Paused: Eyes up, please.", { timeout: 2000 });
  await expect(page.getByText("All screens are paused.", { exact: false })).toBeVisible();
  await checkScreen(page, testInfo, "live-paused");
  await press(page, button(page, "Resume all screens"));
  await expect(theirs).toContainText("Not paused.", { timeout: 2000 });

  // Tools, kept in the room.
  await press(page, button(page, "Tools"));
  const tools = page.getByRole("dialog", { name: "Tools for everyone" });
  await expect(tools).toContainText("never switched off");
  await press(page, tools.getByRole("switch", { name: "Calculator" }), "Space");
  await expect.poll(async () => (await state(s.room)).tools).toEqual({ calculator: false, hints: true });
  await press(page, tools.getByRole("button", { name: "Done" }));
  await expect(button(page, "Tools: calculator off")).toBeVisible();

  // The teacher's board, then stop.
  await press(page, button(page, "Show my board"));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Warm-up board" }));
  await expect(page.getByText('Your board "Warm-up board" is showing on every screen.')).toBeVisible();
  await expect.poll(async () => (await state(s.room)).shown).not.toBeNull();
  await press(page, button(page, "Stop showing"));
  await expect.poll(async () => (await state(s.room)).shown).toBeNull();

  // Ana's board, without a name.
  await press(page, button(page, "Options for Ana R."));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Show to the class without a name" }));
  await expect(page.getByText("A student's board is showing on every screen, without a name.")).toBeVisible();
  await expect.poll(async () => (await state(s.room)).shown).not.toBeNull();
  // The help on it starts hidden; the button shows and hides it, by keyboard.
  const hidden = page.getByText("Your help on it is hidden from the class.");
  await expect(hidden).toBeVisible();
  await expect.poll(async () => (await state(s.room)).shownHelp).toBe(false);
  await expect(page.locator("body")).toContainText("Show help");
  await press(page, button(page, "Show help"));
  await expect(page.getByText("The class can see your help on it.")).toBeVisible();
  await expect.poll(async () => (await state(s.room)).shownHelp).toBe(true);
  await checkScreen(page, testInfo, "live-shown-help");
  await press(page, button(page, "Hide help"));
  await expect(hidden).toBeVisible();
  await expect.poll(async () => (await state(s.room)).shownHelp).toBe(false);
  // Left showing, then stopped and shown again: hidden again.
  await press(page, button(page, "Show help"));
  await expect.poll(async () => (await state(s.room)).shownHelp).toBe(true);
  await press(page, button(page, "Stop showing"));
  await expect.poll(async () => (await state(s.room)).shown).toBeNull();
  await press(page, button(page, "Options for Ana R."));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Show to the class without a name" }));
  await expect(hidden).toBeVisible();
  await expect(button(page, "Show help")).toBeVisible();
  await expect.poll(async () => (await state(s.room)).shownHelp).toBe(false);
  await press(page, button(page, "Stop showing"));
  await expect.poll(async () => (await state(s.room)).shown).toBeNull();

  // A quick question and its answer.
  await press(page, button(page, "Quick question"));
  const ask = page.getByRole("dialog", { name: "Quick question" });
  await type(page, ask.getByRole("textbox", { name: "Your question" }), "Is 5 a prime number?");
  await press(page, ask.getByRole("combobox", { name: "Students answer with" }), "ArrowDown");
  await ask.getByRole("combobox", { name: "Students answer with" }).selectOption("yes");
  await press(page, ask.getByRole("button", { name: "Ask the class" }));
  const answers = page.getByRole("region", { name: "Quick question" });
  await expect(answers).toContainText("Answers: 0 of 2");
  await expect.poll(async () => (await state(s.room)).question).not.toBeNull();
  const { question } = (await state(s.room)) as unknown as {
    question: { asked: number; question: { choices: { id: string; text: string }[] } };
  };
  await api(s.room, "POST", `classes/${cls.id}/live/answer`, {
    asked: question.asked,
    answer: { chosen: [question.question.choices[0]!.id] },
  });
  const list = answers.getByRole("list", { name: "Answers" });
  await expect(list).toContainText("Ana R.", { timeout: 2000 });
  await expect(list).toContainText("Yes");
  await press(page, answers.getByRole("switch", { name: "Show answers without names" }), "Space");
  await expect(list).toContainText("Answer 1");
  await expect(list).not.toContainText("Ana");
  await checkScreen(page, testInfo, "live-question");
  await press(page, answers.getByRole("button", { name: "Close question" }));
  await expect(answers).toBeHidden();
  await expect.poll(async () => (await state(s.room)).question).toBeNull();
  await s.context.close();
});

test("opening a board and writing on it", async ({ page, browser, people }, testInfo) => {
  const cls = await setUp(page, people, ["Ana R."]);
  const [ana] = cls.students;
  const s = await student(browser, page, people, cls.id, ana!.id, "Sums");
  await openLiveTab(page, cls.id);
  await press(page, page.getByRole("button", { name: /^Ana R\..*Open their board$/ }));
  await expect(page).toHaveURL(new RegExp(`/class/${cls.id}/live/`));
  await expect(page.locator("[data-help-banner]")).toContainText(
    "You are writing on Ana R.'s board, on a layer of your own. Ana R. sees it at once.",
  );
  await expect(button(page, "Add object")).toBeEnabled({ timeout: 30_000 });
  await checkScreen(page, testInfo, "live-help");
  await chooseAdd(page, "Rectangle");
  await expect(s.work.locator('.mc-objects > [data-object-type="shape"]')).toHaveCount(1, { timeout: 15_000 });
  // With something chosen, its style bar and handles are up too.
  await checkScreen(page, testInfo, "live-help-selected");
  // A wider, shorter window too: there the banner and the bar over the selection once met whatever the fonts.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator("html").evaluate((el) => el.style.setProperty("--mc-text-scale", "2"));
  await expect
    .poll(() => findLayoutProblems(page), { message: "live-help-selected at 1024 wide, text 200%" })
    .toEqual([]);
  await page.locator("html").evaluate((el) => el.style.removeProperty("--mc-text-scale"));
  await page.setViewportSize(size);

  // The wall shows it over their work.
  const roster = await api<Roster>(page, "GET", `classes/${cls.id}/students`);
  expect(roster.students).toHaveLength(1);
  await press(page, button(page, "Back to all boards"));
  await expect(heading(page, "Algebra 1")).toBeVisible();
  await expect(tile(page, "Ana R.").locator('[data-object-type="shape"]')).toHaveCount(1, { timeout: 8000 });
  await s.context.close();
});

test("answers show on the wall, and handed in work opens locked", async ({ page, browser, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const cls = await schoolClass(page, people, "Algebra 1", ["Ana R."]);
  await giveWithBoxes(page, cls.id, { title: "Sums", questions: SUM, settings: { changeAfterHandIn: false } });
  const s = await student(browser, page, people, cls.id, cls.students[0]!.id, "Sums");
  await openLiveTab(page, cls.id);
  const answers = tile(page, "Ana R.").getByRole("list", { name: "Ana R.'s answers" });
  await expect(tile(page, "Ana R.").locator('[data-object-type="question"]').first()).toBeAttached();
  await expect(answers).toHaveCount(0);

  const card = s.work.getByRole("region", { name: "Question 1", exact: true });
  const box = card.getByRole("textbox", { name: "Your answer" });
  await box.focus();
  await expect(box).toBeFocused();
  await s.work.keyboard.type("5");
  await expect(card.locator("math-field")).toHaveJSProperty("value", "5");
  await expect(answers).toContainText("Question 1: 5", { timeout: 8000 });
  // In the box on the small board too.
  await expect(tile(page, "Ana R.").locator('[data-math="question"]')).toContainText("5");
  await checkScreen(page, testInfo, "live-wall-answers");

  await press(s.work, button(s.work, "Hand in"));
  await press(
    s.work,
    s.work.getByRole("dialog", { name: "Hand in now?" }).getByRole("button", { name: "Yes, hand in" }),
  );
  await expect(button(s.work, "Hand in")).toHaveCount(0);
  await press(page, page.getByRole("button", { name: /^Ana R\..*Open their board$/ }));
  await expect(page.locator("[data-help-banner]")).toHaveText("This work is handed in, so it can't be changed.");
  await expect(button(page, "Back to all boards")).toBeVisible();
  // The board is read-only: what is asked for isn't put on it.
  await expect(page.locator('.mc-objects [data-object-type="question"]')).toHaveCount(1);
  await chooseAdd(page, "Rectangle");
  await expect(page.locator('.mc-objects [data-object-type="shape"]')).toHaveCount(0);
  await checkScreen(page, testInfo, "live-help-locked");
  await s.context.close();
});

/** A student with no browser: signed in by their code, with a socket to the class's room, from Node. */
async function roomOnly(
  page: Page,
  people: BenchSet,
  classId: string,
  studentId: string,
  n: number,
): Promise<{ ask: APIRequestContext; close(): void }> {
  const origin = new URL(page.url()).origin;
  const ask = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: {
      "x-bench-set": String(people.set),
      "x-bench-address": `10.77.${people.set}.${n}`,
      Origin: origin,
    },
  });
  const code = await newCode(page, classId, studentId);
  expect((await ask.post("/api/join/code", { data: { code, shared: false } })).ok()).toBe(true);
  expect((await ask.post("/api/student/notice", { data: { version: NOTICE_VERSION } })).ok()).toBe(true);
  const { cookies } = await ask.storageState();
  const url = `${origin.replace(/^http/, "ws")}/api/classes/${classId}/live?as=${studentId}`;
  // Node's socket takes headers; a browser's can't.
  const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
  const socket = new Socket(url, {
    headers: { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "), Origin: origin },
  });
  await new Promise<void>((open, failed) => {
    socket.onmessage = () => open();
    socket.onerror = () => failed(new Error(`Student ${n} didn't reach the room.`));
  });
  return {
    ask,
    close() {
      socket.close();
      void ask.dispose();
    },
  };
}

test("a class of 35: every tile is there, and stuck goes first within two seconds", async ({ page, people }) => {
  test.setTimeout(240_000);
  const names = Array.from({ length: 35 }, (_, i) => `Student ${String(i + 1).padStart(2, "0")}`);
  const cls = await setUp(page, people, names);
  await openLiveTab(page, cls.id);
  const students = [];
  for (const [i, s] of cls.students.entries()) students.push(await roomOnly(page, people, cls.id, s.id, i + 1));
  const tiles = page.getByRole("list", { name: "Student boards" }).locator(":scope > li");
  await expect(tiles).toHaveCount(35);
  await expect(page.locator('li[data-presence="here"]')).toHaveCount(35, { timeout: 10_000 });
  // What is on screen is drawn; what is far below isn't read until it is scrolled to.
  await expect(tiles.first().locator('[data-object-type="question"]').first()).toBeAttached({ timeout: 15_000 });
  await expect(tiles.last().locator("[data-still]")).toHaveCount(0);
  await tiles.last().scrollIntoViewIfNeeded();
  await expect(tiles.last().locator('[data-object-type="question"]').first()).toBeAttached({ timeout: 15_000 });

  const last = cls.students[34]!;
  const reply = await students[34]!.ask.post(`/api/classes/${cls.id}/live/stuck?as=${last.id}`, {
    data: { stuck: true },
  });
  expect(reply.ok()).toBe(true);
  await expect(tiles.first()).toContainText(last.name, { timeout: 2000 });
  await expect(tiles.first()).toHaveAttribute("data-presence", "stuck");
  await press(page, button(page, `Clear stuck for ${last.name}`));
  await expect(page.locator('li[data-presence="stuck"]')).toHaveCount(0, { timeout: 2000 });
  for (const s of students) s.close();
  await expect(page.locator('li[data-presence="away"]')).toHaveCount(35, { timeout: 10_000 });
});

/** The List put away again, so the screen checked is the board's. */
async function closeList(page: Page) {
  await boardPanelButton(page).focus();
  await page.keyboard.press("Enter");
}

/**
 * Enter on a control given the focus directly. Tabbing from the top of a student's work board stops at question 1's
 * answer field (a fault of the card, there before this), so `press` can't always get to the bottom strip.
 */
async function keyOn(page: Page, control: Locator) {
  await control.focus();
  await expect(control).toBeFocused();
  await page.keyboard.press("Enter");
}

/** A note with these words on the board the teacher is helping on, by keyboard alone. */
async function writeNote(page: Page, words: string) {
  await chooseAdd(page, "Sticky note");
  await expect(page.locator("#canvas-region [contenteditable=true], #canvas-region textarea").first()).toBeFocused();
  await page.keyboard.type(words);
  await page.keyboard.press("Escape");
}

test("help goes on the teacher's own layer, is seen at once, and the student can hide it", async ({
  page,
  browser,
  people,
}, testInfo) => {
  test.setTimeout(240_000);
  const cls = await setUp(page, people, ["Ana R."]);
  const s = await student(browser, page, people, cls.id, cls.students[0]!.id, "Sums");
  const hide = s.work.getByRole("button", { name: "Hide your teacher's marks" });
  const show = s.work.getByRole("button", { name: "Show your teacher's marks" });
  // Nothing of the teacher's yet: nothing to hide.
  await expect(hide).toHaveCount(0);
  await openLiveTab(page, cls.id);
  await press(page, page.getByRole("button", { name: /^Ana R\..*Open their board$/ }));
  await expect(button(page, "Add object")).toBeEnabled({ timeout: 30_000 });
  // Their work is under it, out of reach.
  await expect(page.locator('.mc-objects > [data-object-type="question"][data-inert]')).toHaveCount(1);

  const note = s.work.locator('.mc-objects > [data-object-type="note"]');
  await writeNote(page, "Start with 2");
  await expect(note).toContainText("Start with 2", { timeout: 2000 });
  await expect(note).toHaveAttribute("data-inert", /.*/);
  await openList(s.work);
  const help = s.work.getByRole("region", { name: "Your teacher's help" });
  await expect(help).toContainText("A note: 'Start with 2'");
  // It isn't among their own things, and choosing everything doesn't choose it.
  await expect(outlineItems(s.work).filter({ hasText: "Start with 2" })).toHaveCount(0);
  await boardElement(s.work).focus();
  await s.work.keyboard.press("Control+a");
  await expect(s.work.locator('#outline [role="option"]').filter({ hasText: "Start with 2" })).toHaveCount(0);
  await s.work.keyboard.press("Escape");
  // Nor in their own work, as the server holds it.
  const workId = new URL(page.url()).pathname.split("/").at(-1)!;
  const mine = await s.work.request.get(`/api/work/${workId}/updates?layer=work&as=${cls.students[0]!.id}`);
  expect(mine.ok()).toBe(true);
  expect((await mine.body()).includes("Start with 2")).toBe(false);
  await closeList(s.work);
  await expect(help).toBeHidden();

  // By keyboard alone, there and back and there again.
  await press(s.work, hide, "Enter");
  await expect(note).toHaveCount(0);
  await press(s.work, show, "Enter");
  await expect(note).toHaveCount(1);
  await checkScreen(s.work, testInfo, "live-help-student");

  await keyOn(s.work, hide);
  await expect(show).not.toHaveAttribute("aria-pressed");
  await expect(note).toHaveCount(0);
  await openList(s.work);
  await expect(help).toHaveCount(0);
  await expect(s.work.locator("#board-panel").getByText("Your teacher's marks are hidden.")).toBeVisible();
  await closeList(s.work);
  await checkScreen(s.work, testInfo, "live-help-hidden");

  // As it was left after a reload of the tab.
  await s.work.reload();
  await expect(show).toBeVisible({ timeout: 30_000 });
  await expect(note).toHaveCount(0);

  // More arrives: said, with a way to it, and not put back by itself.
  await writeNote(page, "Then add 3");
  await expect(s.work.getByText("Your teacher added something. Show it?").first()).toBeVisible({ timeout: 10_000 });
  await expect(note).toHaveCount(0);
  await keyOn(s.work, button(s.work, "Show it"));
  await expect(note).toHaveCount(2);
  await expect(hide).not.toHaveAttribute("aria-pressed");
  await keyOn(s.work, hide);
  await expect(note).toHaveCount(0);

  const kept = () => s.work.evaluate(() => Object.keys(sessionStorage).filter((k) => k.includes("teacher-hidden")));
  expect(await kept()).toHaveLength(1);
  await s.work.goto("/join");
  await press(s.work, button(s.work, "Sign out"));
  // Signing out loads /join afresh: what the new page says shows it is there, so storage isn't read while it loads.
  await expect(s.work.getByRole("note")).toContainText("You're signed out.");
  expect(await kept()).toEqual([]);
  await s.context.close();
});
