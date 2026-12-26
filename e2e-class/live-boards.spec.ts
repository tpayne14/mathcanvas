// Live sockets (handoff step L1a): a change made on one screen is on the other in under two seconds. The 30-second
// look is switched off in these pages, so nothing but the socket can bring it. Found by role and name.
import type { Page } from "@playwright/test";
import { chooseAdd } from "../e2e/helpers";
import {
  api,
  button,
  expect,
  giveWork,
  heading,
  link,
  otherBrowser,
  schoolClass,
  signedIn,
  signedInStudent,
  test,
} from "./helpers";

const LIVE = { timeout: 2000 };

/** From the next page load on, nothing looks every 30 seconds. */
const noLooks = (page: Page) =>
  page.addInitScript(() => {
    const every = window.setInterval.bind(window);
    window.setInterval = ((run: TimerHandler, ms?: number, ...args: unknown[]) =>
      ms === 30_000 ? 0 : every(run, ms, ...args)) as typeof window.setInterval;
  });

const opened = (page: Page) => expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });

/** Writes words on a teacher's board with the Text tool. */
async function write(page: Page, words: string, y: number) {
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.mouse.click(420, y);
  await page.keyboard.type(words);
  await page.keyboard.press("Escape");
  await expect(said(page, words)).toBeAttached();
}
const said = (page: Page, words: string) =>
  page.locator(".mc-objects > [data-object-id]").filter({ hasText: words }).first();

/** What is drawn on a board from the other layer: there to be seen, out of reach. */
const reference = (page: Page) => page.locator(".mc-objects > [data-object-id][data-inert]");

/** Resolves once this page has a live socket open for an address containing `part`. */
function socketFor(page: Page, part: string) {
  return page.waitForEvent("websocket", { predicate: (socket) => socket.url().includes(part), timeout: 30_000 });
}

test("a teacher's board on two screens: a change on one is on the other at once", async ({ page, people, browser }) => {
  await signedIn(page, people, "staff");
  await noLooks(page);
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  await button(page, "New board").click();
  const dialog = page.getByRole("dialog", { name: "New board" });
  await dialog.getByRole("textbox", { name: "Board name" }).fill("Live");
  const first = socketFor(page, "/api/boards/");
  await dialog.getByRole("button", { name: "Make it" }).click();
  await expect(page).toHaveURL(/\/class\/board\//);
  await opened(page);
  await first;

  const { other, close } = await otherBrowser(browser, page, people, "staff");
  await noLooks(other);
  const second = socketFor(other, "/api/boards/");
  await other.goto(new URL(page.url()).pathname);
  await opened(other);
  await second;

  await write(page, "from the first", 300);
  await expect(said(other, "from the first")).toBeAttached(LIVE);
  await write(other, "from the second", 400);
  await expect(said(page, "from the second")).toBeAttached(LIVE);
  await close();
});

test("a student's drawing reaches the teacher's open review board, and the teacher's mark the student's", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(180_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Ana R."]);
  const given = await giveWork(page, people, made.id, { title: "Sums" });
  const detail = await api<{ students: { workId: string }[] }>(page, "GET", `given/${given.givenId}`);
  const workId = detail.students[0]!.workId;

  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await noLooks(student);
  await student.reload();
  const theirs = socketFor(student, "layer=marks");
  await link(student, /^(Open|Keep working on) Sums/).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await theirs;

  await noLooks(page);
  const watching = socketFor(page, `/api/work/${workId}/live`);
  await page.goto(`/class/${made.id}/work/${workId}/board`);
  await expect(button(page, "Add object")).toBeEnabled({ timeout: 30_000 });
  await watching;

  await chooseAdd(student, "Rectangle");
  await expect(
    reference(page)
      .filter({ has: page.locator("rect") })
      .first(),
  ).toBeAttached(LIVE);

  await chooseAdd(page, "Sticky note");
  await expect(page.locator("#canvas-region [contenteditable=true], #canvas-region textarea").first()).toBeFocused();
  await page.keyboard.type("Look again");
  await page.keyboard.press("Escape");
  await expect(reference(student).filter({ hasText: "Look again" }).first()).toBeAttached(LIVE);
});
