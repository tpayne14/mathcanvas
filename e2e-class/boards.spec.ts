// Boards saved online (handoff step F3), with two browsers: saving and opening elsewhere, offline and back, closing in
// the middle of sending, signing out with something waiting, no room, a board deleted elsewhere, My boards, and the
// board already on the device, which must never go online by itself.
import { readFile } from "node:fs/promises";
import type { Browser, Page } from "@playwright/test";
import { chooseFromMenu, expectAccessible } from "../e2e/helpers";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import { button, checkScreen, expect, heading, LONG_NAME, otherBrowser, signedIn, signIn, test } from "./helpers";
import type { BenchSet } from "../server/test/bench/types";

const LONG_BOARD = "Slope and intercept practice for the second semester, period seven (make-up work)";

/** The words written on the open board (each text object's own lines, not what is said of it). */
const onBoard = async (page: Page) =>
  (await page.locator(".mc-objects > [data-object-id] text.mc-text").allTextContents())
    .map((t) => t.trim())
    .filter(Boolean);
const sees = (page: Page, words: string[]) =>
  expect.poll(async () => [...new Set(await onBoard(page))].sort(), { timeout: 20_000 }).toEqual([...words].sort());

/** Writes words on the board with the Text tool, at a height of their own. */
async function write(page: Page, words: string, y: number) {
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.mouse.click(420, y);
  await page.keyboard.type(words);
  await page.keyboard.press("Escape");
  await expect(page.locator(".mc-objects > [data-object-id]").filter({ hasText: words }).first()).toBeAttached();
}

/** What the board says about where the work is (in its menu), once it says this. */
async function says(page: Page, words: string | RegExp) {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByTestId("save-status")).toContainText(words, { timeout: 20_000 });
  await page.keyboard.press("Escape");
}

const opened = async (page: Page) =>
  expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });

/** Makes a board from My boards, and waits for it to open. Returns its address. */
async function makeBoard(page: Page, name: string): Promise<string> {
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  await button(page, "New board").click();
  const dialog = page.getByRole("dialog", { name: "New board" });
  await dialog.getByRole("textbox", { name: "Board name" }).fill(name);
  await dialog.getByRole("button", { name: "Make it" }).click();
  await expect(page).toHaveURL(/\/class\/board\//);
  await opened(page);
  return new URL(page.url()).pathname;
}

async function elsewhere(browser: Browser, page: Page, people: BenchSet) {
  return otherBrowser(browser, page, people, "staff");
}

const posts = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && pathname.startsWith("/api/boards")) sent.push(pathname);
  });
  return sent;
};

test("a board is saved online, opens in another browser, and each sees the other's changes", async ({
  page,
  people,
  browser,
}) => {
  await signedIn(page, people, "staff");
  const at = await makeBoard(page, "Lines");
  await write(page, "from the first", 300);
  await says(page, "Saved online.");
  const { other, close } = await elsewhere(browser, page, people);
  await other.goto(at);
  await opened(other);
  await sees(other, ["from the first"]);
  await write(other, "from the second", 400);
  await says(other, "Saved online.");
  // Coming back to the tab looks again.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await sees(page, ["from the first", "from the second"]);
  // Undo takes back one's own only.
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await sees(page, ["from the second"]);
  await close();
});

test("offline, the work is kept on the device through a reload, and sent when the internet is back", async ({
  page,
  people,
  browser,
}) => {
  await signedIn(page, people, "staff");
  const at = await makeBoard(page, "Offline");
  await write(page, "before", 300);
  await says(page, "Saved online.");
  // The server can't be reached (the pages still load, as they are already on the device in a real app).
  await page.route("**/api/**", (route) => route.abort("internetdisconnected"));
  await write(page, "while away", 400);
  await says(page, "No internet. Saved on this device, waiting to send.");
  await page.reload();
  await opened(page);
  await sees(page, ["before", "while away"]);
  await says(page, "No internet.");
  await page.unroute("**/api/**");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await says(page, "Saved online.");
  const { other, close } = await elsewhere(browser, page, people);
  await other.goto(at);
  await opened(other);
  await sees(other, ["before", "while away"]);
  await close();
});

for (const lost of ["the request never arrived", "the answer was lost"] as const) {
  test(`closed in the middle of sending, where ${lost}: sent once, whole`, async ({ page, people, browser }) => {
    await signedIn(page, people, "staff");
    const at = await makeBoard(page, "Closing");
    const context = page.context();
    let held = 0;
    await page.route("**/api/boards/*/updates?*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      held++;
      if (lost === "the answer was lost") await route.fetch();
      // No answer ever comes back to this page.
    });
    await write(page, "half sent", 300);
    await expect.poll(() => held).toBeGreaterThan(0);
    await page.close();
    const again = await context.newPage();
    await again.goto(at);
    await opened(again);
    await sees(again, ["half sent"]);
    await says(again, "Saved online.");
    const { other, close } = await elsewhere(browser, again, people);
    await other.goto(at);
    await opened(other);
    await sees(other, ["half sent"]);
    expect(await other.locator(".mc-objects > [data-object-id]").count()).toBe(1);
    await close();
  });
}

test("signing out with something waiting says so; it is shown to no one else, and sent when they return", async ({
  page,
  people,
  browser,
}) => {
  await signedIn(page, people, "staff");
  const at = await makeBoard(page, "Waiting");
  await page.route("**/api/boards/*/updates?*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await write(page, "not sent yet", 300);
  await says(page, /waiting to send/);
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  await button(page, "Your account").click();
  const account = page.getByRole("dialog", { name: "Your account" });
  await expect(account.getByRole("alert")).toContainText("hasn't been sent yet");
  await account.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    button(page, "Sign in with Google", false).or(page.getByRole("link", { name: "Sign in with Google" })),
  ).toBeVisible();

  // Someone else signs in on this browser.
  await page.unroute("**/api/boards/*/updates?*");
  const sent = posts(page);
  await signIn(page, people.people.aide);
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  await expect(page.getByText("No boards online yet.")).toBeVisible();
  await page.goto(at);
  await expect(heading(page, "This board couldn't be opened")).toBeVisible();
  await expect(page.getByText("not sent yet")).toHaveCount(0);
  expect(sent).toEqual([]);
  await page.goto("/class");
  await button(page, "Your account").click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out", exact: true }).click();

  // The first comes back: it goes by itself.
  await signIn(page, people.people.staff);
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  const { other, close } = await elsewhere(browser, page, people);
  await other.goto(at);
  await opened(other);
  await sees(other, ["not sent yet"]);
  await close();
});

test("no room online is said plainly, nothing is lost, and Try again sends it", async ({ page, people }, testInfo) => {
  test.setTimeout(150_000);
  await signedIn(page, people, "staff");
  await makeBoard(page, "Full");
  await page.route("**/api/boards/*/updates?*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, contentType: "application/json", body: '{"error":{"code":"full"}}' })
      : route.continue(),
  );
  await write(page, "no room for me", 300);
  const warning = button(page, "Not sent");
  await expect(warning).toBeVisible();
  await page.reload();
  await opened(page);
  await sees(page, ["no room for me"]);
  // The warning is whole and within reach at the narrowest width and the largest text too, and so is what it opens.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("html").evaluate((el) => el.style.setProperty("--mc-text-scale", "2"));
  await expect(warning).toBeInViewport({ ratio: 1 });
  // Floating over the drawing is what every control on the board does.
  const problems = (await findLayoutProblems(page)) as string[];
  expect(problems.filter((p) => p.includes("Not sent") && !p.includes("and picture <svg"))).toEqual([]);
  await warning.click();
  const dialog = page.getByRole("dialog", { name: "Your work" });
  await expect(dialog).toContainText("No room left online.");
  expect(await findLayoutProblems(page)).toEqual([]);
  await expectAccessible(page, testInfo, "board-full");
  await page.locator("html").evaluate((el) => el.style.removeProperty("--mc-text-scale"));
  await page.setViewportSize(size);
  await page.unroute("**/api/boards/*/updates?*");
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(warning).toHaveCount(0);
  await page.keyboard.press("Escape");
  await says(page, "Saved online.");
});

test("a board deleted elsewhere stays on the device and can be saved to a file or removed", async ({
  page,
  people,
  browser,
}) => {
  await signedIn(page, people, "staff");
  await makeBoard(page, "Doomed");
  await write(page, "keep me", 300);
  await says(page, "Saved online.");
  const { other, close } = await elsewhere(browser, page, people);
  await other.goto("/class/boards");
  await button(other, "Options for Doomed").click();
  await other.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await other.getByRole("dialog", { name: "Delete this board?" }).getByRole("button", { name: "Delete board" }).click();
  await expect(other.getByText("No boards online yet.")).toBeVisible();
  await close();

  await write(page, "written after", 400);
  await button(page, "Not sent").click();
  await expect(page.getByRole("dialog", { name: "Your work" })).toContainText("This board isn't online any more.");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a copy" }).filter({ visible: true }).click();
  const saved = await readFile((await (await download).path())!, "utf8");
  expect(saved).toContain("keep me");
  expect(saved).toContain("written after");

  await page.goto("/class/boards");
  const gone = page.getByRole("list", { name: "Not online any more" });
  await expect(gone).toContainText("Doomed");
  await expect(gone).toContainText("never sent");
  await button(page, "Remove Doomed from this device").click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove it" }).click();
  await expect(gone).toHaveCount(0);
});

test("My boards: rename, someone else first, duplicate with what is on it, delete", async ({
  page,
  people,
  browser,
}) => {
  await signedIn(page, people, "staff");
  await makeBoard(page, "First name");
  await write(page, "copy this", 300);
  await says(page, "Saved online.");
  await chooseFromMenu(page, "My boards");
  await expect(heading(page, "My boards")).toBeVisible();

  const { other, close } = await elsewhere(browser, page, people);
  await other.goto("/class/boards");
  await expect(button(other, "Options for First name")).toBeVisible();
  const rename = async (who: Page, from: string, to: string) => {
    await button(who, `Options for ${from}`).click();
    await who.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    const dialog = who.getByRole("dialog", { name: "Rename board" });
    await dialog.getByRole("textbox", { name: "Board name" }).fill(to);
    await dialog.getByRole("button", { name: "Rename" }).click();
    return dialog;
  };
  await rename(page, "First name", "Second name");
  await expect(button(page, "Options for Second name")).toBeVisible();
  // The other browser still has the old version: told, and may try again from the newest.
  const dialog = await rename(other, "First name", "Third name");
  await expect(dialog.getByRole("alert")).toContainText("Someone else changed this first");
  // Once the newest has arrived behind the dialog.
  await expect(other.locator("li a", { hasText: "Second name" })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(button(other, "Options for Third name")).toBeVisible();
  await close();

  await page.reload();
  await button(page, "Options for Third name").click();
  await page.getByRole("dialog").getByRole("button", { name: "Duplicate" }).click();
  await expect(button(page, "Options for Copy of Third name")).toBeVisible();
  await page.getByRole("link", { name: "Copy of Third name" }).click();
  await opened(page);
  await sees(page, ["copy this"]);
  await chooseFromMenu(page, "My boards");
  await button(page, "Options for Copy of Third name").click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete board" }).click();
  await expect(page.getByRole("link", { name: "Copy of Third name" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Third name", exact: true })).toBeVisible();
});

test("the board already on the device is never uploaded unless the teacher asks, and stays as it is", async ({
  page,
  people,
}) => {
  const sent = posts(page);
  await page.goto("/");
  await opened(page);
  await write(page, "a family's own", 300);
  await page.waitForTimeout(1500);
  await signedIn(page, people, "staff");
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  const notice = page.getByRole("region", { name: "The board on this device" });
  await expect(notice).toContainText("isn't uploaded");
  // Making and using an online board doesn't take it along either.
  await makeBoard(page, "Mine");
  await says(page, "Saved online.");
  await sees(page, []);
  await page.goto("/class/boards");
  await notice.getByRole("button", { name: "Not now" }).click();
  await page.reload();
  await expect(button(page, "Copy the board on this device to My boards")).toBeVisible();
  await expect(notice.getByText("isn't uploaded")).toHaveCount(0);
  expect(sent.filter((path) => path.endsWith("/updates"))).toEqual([]);
  expect(sent).toEqual(["/api/boards"]);

  await button(page, "Copy the board on this device to My boards").click();
  await expect(page.getByRole("link", { name: "From this device" })).toBeVisible();
  await page.getByRole("link", { name: "From this device" }).click();
  await opened(page);
  await sees(page, ["a family's own"]);
  // The free app's board is what it was.
  await page.goto("/");
  await opened(page);
  await sees(page, ["a family's own"]);
});

test("My boards and its dialogs fit at every width and text size, and pass axe in every theme", async ({
  page,
  people,
}, testInfo) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  await page.goto("/class/boards");
  await expect(heading(page, "My boards")).toBeVisible();
  await checkScreen(page, testInfo, "boards-empty");
  await makeBoard(page, LONG_BOARD);
  await makeBoard(page, LONG_NAME);
  await page.goto("/class/boards");
  await expect(button(page, `Options for ${LONG_NAME}`)).toBeVisible();
  await checkScreen(page, testInfo, "boards");
  await button(page, "New board").click();
  await checkScreen(page, testInfo, "boards-new");
  await page.keyboard.press("Escape");
  await button(page, `Options for ${LONG_BOARD}`).click();
  await checkScreen(page, testInfo, "boards-options");
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await checkScreen(page, testInfo, "boards-delete");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: LONG_NAME }).click();
  await opened(page);
  await expectAccessible(page, testInfo, "board-online");
});
