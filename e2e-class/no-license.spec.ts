/**
 * Without a license (Phase 3, K1b): the Class button's page and the demo class, by keyboard only, with nothing sent to
 * the server and nothing kept on the device. On the class bench (a build with classes), where a server is there to be asked.
 */
import type { Page } from "@playwright/test";
import { button, checkScreen, heading, link, press, tabTo, type } from "./helpers";
import { openShell } from "../e2e/helpers";
import { expect, test } from "../e2e/test";

const KEPT = () =>
  Promise.all([indexedDB.databases()]).then(([dbs]) => ({
    local: Object.keys(localStorage).sort(),
    session: Object.keys(sessionStorage).sort(),
    databases: dbs.map((d) => d.name).sort(),
  }));

/** Everything the page asks of /api, over HTTP or a socket. */
function watchApi(page: Page) {
  const asked: string[] = [];
  const note = (url: string) => {
    if (new URL(url).pathname.startsWith("/api/")) asked.push(url);
  };
  page.on("request", (request) => note(request.url()));
  page.on("websocket", (socket) => note(socket.url()));
  return asked;
}

async function toLicense(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("ablemath-settings"))
      localStorage.setItem("ablemath-settings", JSON.stringify({ state: { mode: "teacher" }, version: 16 }));
  });
  await openShell(page);
  await press(page, button(page, "Class"));
  await expect(heading(page, "Classes are part of the paid version")).toBeFocused();
}

/** The demo marks every screen, and its title. */
async function marked(page: Page, name: string | RegExp) {
  await expect(heading(page, name)).toBeFocused();
  await expect(page.getByText("Demo class: made-up students. Nothing is sent or saved.")).toBeVisible();
  await expect(page).toHaveTitle(/Demo · AbleMath$/);
}

test("the Class button's page says what the paid version is", async ({ page }, testInfo) => {
  const asked = watchApi(page);
  await toLicense(page);
  await expect(page.getByText("Nothing on your board changes.", { exact: false })).toBeVisible();
  await expect(page.getByText("Contact: support@ablemath.app.", { exact: false })).toBeVisible();
  await expect(link(page, "Try the demo class")).toBeVisible();
  await checkScreen(page, testInfo, "license");
  await press(page, link(page, "Back to the board"));
  await expect(button(page, "Class")).toBeVisible();
  expect(asked).toEqual([]);
});

test("the demo class: marks, the live wall and goals, nothing sent and nothing kept", async ({ page }, testInfo) => {
  test.slow();
  const asked = watchApi(page);
  await toLicense(page);
  const before = await page.evaluate(KEPT);
  await press(page, link(page, "Try the demo class"));

  await marked(page, "Algebra 1, Period 2: Work");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Maximiliano-Alexander V." })).toBeVisible();
  await checkScreen(page, testInfo, "demo-work");

  // A mark is opened, marked, and held in the page.
  await press(page, page.getByRole("table").getByRole("cell").getByRole("button").first());
  await marked(page, /Maximiliano-Alexander V\./);
  await type(page, page.getByLabel("Comment").first(), "Nice working.");
  await checkScreen(page, testInfo, "demo-marking");

  await press(page, link(page, "Classes"));
  await press(page, link(page, "Algebra 1, Period 2"));
  await marked(page, "Algebra 1, Period 2: Students");
  await press(page, link(page, "Live"));
  await marked(page, "Algebra 1, Period 2: Live");
  await expect(page.getByText("Stuck: 1. Not on AbleMath now: 2.")).toBeVisible();
  // The pretend boards are drawn, and their answers listed.
  await expect(page.getByRole("list", { name: "Maximiliano-Alexander V.'s answers" })).toBeVisible();
  await expect(page.locator("[data-student='demo-student-2'] svg").first()).toBeAttached();
  await press(page, button(page, "Pause all screens"));
  await press(page, page.getByRole("dialog").getByRole("button", { name: /^Pause/ }));
  await expect(button(page, "Resume all screens")).toBeVisible();
  await checkScreen(page, testInfo, "demo-live");

  await press(page, link(page, "Goals"));
  await marked(page, "Algebra 1, Period 2: Goals");
  await checkScreen(page, testInfo, "demo-goals");
  await press(page, link(page, /two-step linear equations/));
  await marked(page, /./);
  await press(page, link(page, /report/i));
  await expect(page.getByRole("heading", { name: /Preview/ })).toBeVisible();
  await checkScreen(page, testInfo, "demo-report");

  // Something the demo doesn't keep says so.
  await press(page, link(page, "Classes"));
  await press(page, link(page, "Algebra 1, Period 2"));
  await press(page, link(page, "Class settings"));
  await press(page, button(page, "Delete the class"));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Delete the class" }));
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("In the demo, this isn't saved.");
  await page.keyboard.press("Escape");

  expect(await page.evaluate(KEPT)).toEqual(before);
  expect(asked).toEqual([]);

  // A reload starts the demo afresh, still asking nothing.
  await page.reload();
  await marked(page, "Algebra 1, Period 2: Class settings");
  await press(page, link(page, "Leave the demo"));
  await expect(heading(page, "Classes are part of the paid version")).toBeFocused();
  expect(asked).toEqual([]);
});

test("a whole board isn't part of the demo", async ({ page }) => {
  const asked = watchApi(page);
  await page.goto("/class/demo/demo-class/live/demo-given-1-demo-student-1");
  await marked(page, "This isn't part of the demo");
  await tabTo(page, link(page, "Back to the demo class"));
  expect(asked).toEqual([]);
});
