// Shared devices (handoff step F2): signing out, or the sign-in running out, leaves nothing of a student behind, in any
// tab, and the board's own saved work is not touched.
import type { Page } from "@playwright/test";
import { openApp } from "../e2e/helpers";
import {
  api,
  button,
  confirmNotice,
  expect,
  heading,
  joinByCode,
  newCard,
  newCode,
  press,
  schoolClass,
  signedIn,
  studentBrowser,
  test,
  type,
} from "./helpers";

const FIRST = "Anastasia-Guinevere F.";
const SECOND = "Bartholomew S.";

/** Everything kept for this site in the browser, as text. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const databases = (await indexedDB.databases()).map((d) => d.name);
    const cached = await caches.keys();
    return JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, databases, cached });
  });

const theme = (page: Page) => page.locator("html").getAttribute("data-theme");

/** Leaves things for a student where the later steps will keep them (src/persistence/studentDevice.ts). */
const leave = (page: Page, id: string, name: string) =>
  page.evaluate(
    async ([id, name]) => {
      const at = (what: string) => `mathcanvas-student:${id}:${what}`;
      localStorage.setItem(at("work"), name!);
      sessionStorage.setItem(at("draft"), name!);
      localStorage.setItem(at("unsent-answer"), "not sent yet");
      await caches.open(at("files"));
      await new Promise<void>((done, failed) => {
        const request = indexedDB.open(at("work"));
        request.onsuccess = () => {
          request.result.close();
          done();
        };
        request.onerror = () => failed(request.error);
      });
    },
    [id, name] as const,
  );

const idOf = async (page: Page) => (await api<{ student: { id: string } }>(page, "GET", "student/me")).student.id;

/** A class of two, and a device with a board of its own on it. */
async function setUp(
  page: Page,
  people: Parameters<typeof schoolClass>[1],
  browser: import("@playwright/test").Browser,
) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [FIRST, SECOND]);
  const [first, second] = made.students;
  const codes = [await newCode(page, made.id, first!.id), await newCode(page, made.id, second!.id)];
  const device = await studentBrowser(browser, page, people);
  // The free board, used on this device before any student signs in.
  await openApp(device.student);
  await device.student.getByRole("button", { name: "Settings", exact: true }).click();
  await device.student.getByRole("radio", { name: "High contrast" }).click();
  await device.student.keyboard.press("Escape");
  await device.student.keyboard.press("Control+k");
  await device.student.keyboard.type("add text");
  await device.student.keyboard.press("Enter");
  await expect(device.student.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  return { made, first: first!, second: second!, codes, ...device };
}

const boardObjects = (page: Page) => page.locator(".mc-objects > [data-object-type=text]");

async function signInAndDarken(student: Page, code: string) {
  await joinByCode(student, code);
  await confirmNotice(student);
  await expect(heading(student, /^Hello, /)).toBeFocused();
  await press(student, button(student, "Display settings"));
  await student.getByRole("radio", { name: "Dark" }).click();
  await student.keyboard.press("Escape");
  expect(await theme(student)).toBe("dark");
}

test("two students one after the other: the second finds nothing of the first", async ({ page, people, browser }) => {
  const { student, context, codes, first } = await setUp(page, people, browser);
  await signInAndDarken(student, codes[0]!);
  await leave(student, first.id, FIRST);
  // A second tab of the same student.
  const tab = await context.newPage();
  await tab.goto("/join");
  await expect(heading(tab, `Hello, ${FIRST}`)).toBeVisible();

  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  await expect(heading(tab, "Join your class")).toBeVisible();
  await expect(tab.getByText(FIRST)).toHaveCount(0);
  const after = await kept(student);
  expect(after).not.toContain(FIRST);
  // Only what isn't sent yet is left, under its own student's name.
  expect(after.split(first.id)).toHaveLength(2);
  expect(after).toContain(`mathcanvas-student:${first.id}:unsent-answer`);
  expect(await theme(student)).toBe("high-contrast");

  await signInAndDarken(student, codes[1]!);
  await expect(heading(student, `Hello, ${SECOND}`)).toBeVisible();
  await expect(student.getByText(FIRST)).toHaveCount(0);
  expect(await kept(student)).not.toContain(FIRST);
  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  const left = await kept(student);
  for (const gone of [FIRST, SECOND]) expect(left).not.toContain(gone);

  await student.goto("/");
  await expect(boardObjects(student)).toHaveCount(1);
  expect(await theme(student)).toBe("high-contrast");
  await context.close();
});

test("a second student signing in over the first clears the first", async ({ page, people, browser }) => {
  const { student, context, codes, first, second, made } = await setUp(page, people, browser);
  await signInAndDarken(student, codes[0]!);
  await leave(student, first.id, FIRST);
  const secret = await newCard(page, made.id, second.id, "shared");
  await student.goto(`/join#s.${secret}`);
  await expect(heading(student, "Use this card?")).toBeFocused();
  await expect(student.getByText(`${FIRST} is signed in here.`)).toBeVisible();
  await press(student, button(student, "Sign in with this card"));
  await confirmNotice(student);
  await expect(heading(student, `Hello, ${SECOND}`)).toBeFocused();
  expect(await kept(student)).not.toContain(FIRST);
  expect(await theme(student)).toBe("high-contrast");
  // The device's own settings are what come back after the second too, not the app's defaults.
  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  expect(await theme(student)).toBe("high-contrast");
  await context.close();
});

test("a teacher ending the sign-in clears the device", async ({ page, people, browser }) => {
  const { student, context, codes, first } = await setUp(page, people, browser);
  await signInAndDarken(student, codes[0]!);
  await leave(student, first.id, FIRST);
  await student.reload();
  await expect(heading(student, `Hello, ${FIRST}`)).toBeFocused();
  expect(await idOf(student)).toBe(first.id);
  await api(page, "POST", `students/${first.id}/sign-out`);
  // The page asks again when it is looked at.
  await student.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(heading(student, "Join your class")).toBeFocused();
  await expect(student.getByRole("note")).toContainText("You've been signed out.");
  expect(await kept(student)).not.toContain(FIRST);
  expect(await theme(student)).toBe("high-contrast");
  // The next one signs in on the same page, without reloading it, and leaves the device's settings as they were.
  await type(student, student.getByLabel("Your personal code"), codes[1]!);
  await student.keyboard.press("Enter");
  await confirmNotice(student);
  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  expect(await theme(student)).toBe("high-contrast");
  await context.close();
});

test("once a shared sign-in's 8 hours are over, the board's page clears the device too", async ({
  page,
  people,
  browser,
}) => {
  const { student, context, codes, first } = await setUp(page, people, browser);
  await signInAndDarken(student, codes[0]!);
  await leave(student, first.id, FIRST);
  const until = await student.evaluate(() => JSON.parse(localStorage.getItem("mathcanvas-student-on-device")!).until);
  const eight = 8 * 60 * 60 * 1000;
  expect(until).toBeGreaterThan(Date.now() + eight - 60_000);
  expect(until).toBeLessThan(Date.now() + eight + 60_000);
  await student.clock.install({ time: until + 1000 });
  await student.goto("/");
  await expect.poll(async () => await kept(student)).not.toContain(FIRST);
  await expect(boardObjects(student)).toHaveCount(1);
  await expect.poll(() => theme(student)).toBe("high-contrast");
  await context.close();
});

test("on one's own device the settings stay, and signing out still clears the work", async ({
  page,
  people,
  browser,
}) => {
  const { student, context, codes, first } = await setUp(page, people, browser);
  await joinByCode(student, codes[0]!, { own: true });
  await confirmNotice(student);
  await press(student, button(student, "Display settings"));
  await student.getByRole("radio", { name: "Dark" }).click();
  await student.keyboard.press("Escape");
  await leave(student, first.id, FIRST);
  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  expect(await kept(student)).not.toContain(FIRST);
  expect(await theme(student)).toBe("dark");
  await context.close();
});

test("with no internet, signing out says the student is still signed in", async ({ page, people, browser }) => {
  const { student, context, codes } = await setUp(page, people, browser);
  await signInAndDarken(student, codes[0]!);
  await student.route("**/api/auth/sign-out", (route) => route.abort("internetdisconnected"));
  await press(student, button(student, "Sign out"));
  await expect(student.getByRole("alert")).toContainText("no internet connection");
  await expect(heading(student, `Hello, ${FIRST}`)).toBeVisible();
  await context.close();
});
