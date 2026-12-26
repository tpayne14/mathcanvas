/**
 * Each test gets made-up people of its own from the bench (server/test/bench/server.ts), so tests run side by side and
 * lean on nothing another did.
 */
import type { Browser, Locator, Page, TestInfo } from "@playwright/test";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import type { BenchPerson, BenchSet, Role } from "../server/test/bench/types";
import { expectAccessible } from "../e2e/helpers";
import { expect, test as base } from "../e2e/test";

export { expect };

let addresses = 0;

export async function newPeople(page: Page, testInfo: TestInfo): Promise<BenchSet> {
  const reply = await page.request.post("/bench/people");
  const set = (await reply.json()) as BenchSet;
  // The made-up provider offers this set's people, and the Worker sees an address of this test's own.
  const address = `10.${testInfo.workerIndex}.${set.set}.${++addresses}`;
  await page.context().setExtraHTTPHeaders({ "x-bench-set": String(set.set), "x-bench-address": address });
  return set;
}

export const test = base.extend<{ people: BenchSet }>({
  people: async ({ page }, use, testInfo) => {
    await use(await newPeople(page, testInfo));
  },
});

/** From here on this page's requests are answered as the preview answers them (server/test/entry.ts). */
export async function onTestSite(page: Page) {
  await page.route("**/api/**", (route) =>
    route.continue({ headers: { ...route.request().headers(), "x-bench-test-site": "on" } }),
  );
}

export const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });

/** Tabs forward to a control, as someone with only a keyboard would. */
export async function tabTo(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  for (let i = 0; i < 80; i++) {
    if (await control.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(control).toBeFocused();
}

export async function press(page: Page, control: Locator, key = "Enter") {
  await tabTo(page, control);
  await page.keyboard.press(key);
}

export async function type(page: Page, control: Locator, text: string) {
  await tabTo(page, control);
  await page.keyboard.press("Control+a");
  await page.keyboard.type(text);
}

export const link = (page: Page, name: string | RegExp) => page.getByRole("link", { name });
export const button = (page: Page, name: string | RegExp, exact = true) => page.getByRole("button", { name, exact });

/** Signs in through the made-up provider's page. */
export async function signIn(page: Page, who: BenchPerson, path = "/class") {
  await page.goto(path);
  await press(page, link(page, "Sign in with Google"));
  await press(page, link(page, `Sign in as ${who.person.name}`));
  await expect(heading(page, "Your classes")).toBeFocused();
}

export async function signedIn(page: Page, people: BenchSet, role: Role) {
  await signIn(page, people.people[role]);
}

/** A second person in a browser of their own, with the same made-up people. */
export async function otherBrowser(browser: Browser, page: Page, set: BenchSet, role: Role) {
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-bench-set": String(set.set), "x-bench-address": `10.99.${set.set}.${++addresses}` },
  });
  const other = await context.newPage();
  await signIn(other, set.people[role]);
  return { other, close: () => context.close() };
}

/** Asks the server as the page would, to set a test up. */
export async function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await page.evaluate(
    async ([method, path, body]) => {
      const response = await fetch(`/api/${path}`, {
        method,
        ...(method !== "GET" && { headers: { "Content-Type": "application/json" }, body: body ?? "{}" }),
      });
      return { status: response.status, text: await response.text() };
    },
    [method, path, body === undefined ? undefined : JSON.stringify(body)] as const,
  );
  expect(reply.status, `${method} ${path}: ${reply.text}`).toBeLessThan(300);
  return JSON.parse(reply.text) as T;
}

export interface Class {
  id: string;
  version: number;
}

/** A class at the school, made by whoever is signed in. */
export async function schoolClass(page: Page, set: BenchSet, name: string, students: string[] = []) {
  const made = await api<Class>(page, "POST", "classes", { organizationId: set.school.id, name });
  const added = students.length
    ? (
        await api<{ students: { id: string; name: string }[] }>(page, "POST", `classes/${made.id}/students`, {
          students: students.map((n) => ({ name: n })),
        })
      ).students
    : [];
  return { ...made, students: added };
}

export const LONG_CLASS = "Integrated Mathematics One, Period Seven, Room 214 (second semester)";
export const LONG_NAME = "Maximiliano-Alexander V.";
export const LONGER_NAME = "Anastasia-Guinevere Oluwaseun-Fitzgerald-Ramanathan";

/**
 * The screen as it is now: no serious or critical axe finding in any theme, and the layout check at 360, 768 and 1366
 * wide with text at 100% and 200% (docs/phase3-plan.md, section 6). What is open (a dialog) stays open.
 */
export async function checkScreen(page: Page, testInfo: TestInfo, label: string) {
  const found = await page
    .locator("html")
    .evaluate((el) => [
      (el as HTMLElement).style.getPropertyValue("--mc-text-scale") || "1",
      (el as HTMLElement).dataset.theme!,
    ]);
  // Colors fade on a change of theme; checked half way they aren't any theme's.
  const motion = await page.locator("html").evaluate((el) => el.getAttribute("data-motion"));
  await page.locator("html").evaluate((el) => el.setAttribute("data-motion", "reduce"));
  for (const theme of ["dark", "high-contrast", "light"]) {
    await page.locator("html").evaluate((el, theme) => ((el as HTMLElement).dataset.theme = theme), theme);
    await expectAccessible(page, testInfo, `${label}-${theme}`);
  }
  await page.locator("html").evaluate((el, motion) => el.setAttribute("data-motion", motion ?? "full"), motion);
  const before = page.viewportSize()!;
  // Off every control: a pointer left resting on one brings up its tooltip where the control no longer is.
  await page.mouse.move(1, 400);
  for (const width of [360, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    for (const scale of ["1", "2"]) {
      await page.locator("html").evaluate((el, scale) => el.style.setProperty("--mc-text-scale", scale), scale);
      // Polled: a board lays itself out again (useCramped) a frame after the size changes.
      await expect
        .poll(() => findLayoutProblems(page), { message: `${label} at ${width} wide, text ${scale}00%` })
        .toEqual([]);
    }
  }
  await page.locator("html").evaluate((el, [scale, theme]) => {
    (el as HTMLElement).style.setProperty("--mc-text-scale", scale!);
    (el as HTMLElement).dataset.theme = theme;
  }, found);
  await page.setViewportSize(before);
}

/**
 * The board's open menu at the same widths and text sizes: what is in it holds its words and is big enough. (A menu lies
 * over the board, so what overlaps what is under it isn't a fault.)
 */
export async function checkMenu(page: Page, label: string) {
  const before = page.viewportSize()!;
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  for (const width of [360, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    for (const scale of ["1", "2"]) {
      await page.locator("html").evaluate((el, scale) => el.style.setProperty("--mc-text-scale", scale), scale);
      // Opened anew at each size: the board lays itself out only while no menu is open (useCramped).
      await menu.click();
      await expect(page.getByTestId("main-menu")).toBeVisible();
      await expect
        .poll(
          async () =>
            ((await findLayoutProblems(page)) as string[]).filter((p) =>
              /^(spills out|cut off|button holds|text under|too small|ellipsized|off the side|out of reach)/.test(p),
            ),
          { message: `${label} at ${width} wide, text ${scale}00%` },
        )
        .toEqual([]);
      await page.keyboard.press("Escape");
    }
  }
  await page.locator("html").evaluate((el) => el.style.removeProperty("--mc-text-scale"));
  await page.setViewportSize(before);
}

/** Chooses one of a row's actions, in the dialog its button opens. */
export async function choose(page: Page, trigger: Locator, item: string) {
  await press(page, trigger);
  await press(page, page.getByRole("dialog").getByRole("button", { name: item, exact: true }));
}

/** A student's own browser: not signed in, at an address of its own. */
export async function studentBrowser(browser: Browser, page: Page, set: BenchSet) {
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-bench-set": String(set.set), "x-bench-address": `10.88.${set.set}.${++addresses}` },
  });
  return { student: await context.newPage(), context };
}

export const newCard = async (page: Page, classId: string, studentId: string, kind: "own" | "shared") =>
  (await api<{ secret: string }>(page, "POST", `classes/${classId}/students/${studentId}/card`, { kind })).secret;
export const newCode = async (page: Page, classId: string, studentId: string) =>
  (await api<{ code: string }>(page, "POST", `classes/${classId}/students/${studentId}/code`)).code;
export const classCode = async (page: Page, classId: string) =>
  (await api<{ code: string }>(page, "POST", `classes/${classId}/code`)).code;

/** Opens the joining page as a student would, typing their code. */
export async function joinByCode(student: Page, code: string, { own = false } = {}) {
  await student.goto("/join");
  await expect(heading(student, "Join your class")).toBeFocused();
  if (own) await press(student, student.getByRole("radio", { name: "Shared device" }), "ArrowRight");
  await type(student, student.getByLabel("Your personal code"), code);
  await student.keyboard.press("Enter");
}

export async function confirmNotice(student: Page) {
  await expect(heading(student, "Before you start")).toBeFocused();
  await press(student, button(student, "I understand"));
  // The notice has a Sign out of its own, and the student's page takes the focus when it arrives. A key pressed
  // before then lands on neither, so wait until it is there.
  await expect(heading(student, /^Hello, /)).toBeFocused();
}

export interface GivenWork {
  /** The assignment (the teacher's), and the work each student of the class was given from it. */
  assignmentId: string;
  givenId: string;
}

/**
 * Makes an assignment with number questions (each with its right answer) and gives it to a class, as the signed-in
 * teacher, without the board. `test` makes it a test (minutes null: no limit). `studentIds` leaves others out.
 */
export async function giveWork(
  page: Page,
  set: BenchSet,
  classId: string,
  {
    title,
    due = null,
    test = null,
    points = false,
    questions = [{ prompt: "What is two and three?", answer: "5" }],
    studentIds,
  }: {
    title: string;
    due?: number | null;
    test?: { minutes: number | null } | null;
    points?: boolean;
    questions?: { prompt: string; answer: string }[];
    studentIds?: string[];
  },
): Promise<GivenWork> {
  const made = questions.map((q, i) => ({ id: `question-${i + 1}-abcd`, ...q }));
  const assignment = await api<{ id: string }>(page, "POST", "assignments", {
    organizationId: set.school.id,
    title,
    settings: {
      check: test ? "later" : "now",
      tries: null,
      points,
      partial: false,
      due: null,
      lockAfterDue: false,
      changeAfterHandIn: true,
      oneAtATime: false,
      test: test ? { shuffle: false, numbers: false, minutes: test.minutes } : null,
    },
    questions: made.map((q) => ({ id: q.id, type: "number", prompt: q.prompt, points: points ? 2 : null })),
    keys: Object.fromEntries(made.map((q) => [q.id, { answer: q.answer }])),
  });
  await api(page, "POST", `assignments/${assignment.id}/give`, {
    classId,
    ...(studentIds && { studentIds }),
    leaveOut: {},
    due,
  });
  const given = (await api<{ given: { id: string; title: string }[] }>(page, "GET", `classes/${classId}/given`)).given;
  return { assignmentId: assignment.id, givenId: given.find((g) => g.title === title)!.id };
}

/**
 * Sets a student's supports (extra time as a multiple: 1.5 is half as long again; the calculator and hints are off
 * unless given) as the signed-in teacher.
 */
export async function setSupports(
  page: Page,
  studentId: string,
  extraTime: number,
  more: { calculator?: boolean; hints?: boolean } = {},
) {
  const profile = await api<{ version: number }>(page, "GET", `students/${studentId}/profile`);
  await api(page, "PUT", `students/${studentId}/profile`, {
    extraTime,
    hints: more.hints ?? false,
    calculator: more.calculator ?? false,
    fewerQuestions: false,
    version: profile.version,
  });
}

/** A student with a made-up name signed in on their own browser, past the notice, on /join. */
export async function signedInStudent(browser: Browser, page: Page, set: BenchSet, classId: string, studentId: string) {
  const { student, context } = await studentBrowser(browser, page, set);
  await joinByCode(student, await newCode(page, classId, studentId));
  await confirmNotice(student);
  return { student, context };
}
