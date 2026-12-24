// What a teacher does so students can join (handoff step F2): cards to print, personal codes, the class code, who is
// waiting, and when each student last joined.
import type { Page } from "@playwright/test";
import {
  api,
  button,
  checkScreen,
  choose,
  classCode,
  confirmNotice,
  expect,
  heading,
  joinByCode,
  link,
  LONG_CLASS,
  LONG_NAME,
  LONGER_NAME,
  newCode,
  otherBrowser,
  press,
  schoolClass,
  signedIn,
  studentBrowser,
  test,
} from "./helpers";

/** Everything a page keeps, and its address. */
const stored = (page: Page) =>
  page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, location.href]));

test("make, show, print and cancel one student's cards and code", async ({ page, people, browser }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, LONG_CLASS, [LONGER_NAME]);
  await page.goto(`/class/${made.id}`);
  const secrets: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith("/card") && response.request().method() === "POST") {
      secrets.push(((await response.json()) as { secret: string }).secret);
    }
  });
  const actions = button(page, `Actions for ${LONGER_NAME}`);
  await choose(page, actions, "Cards and code");
  const dialog = page.getByRole("dialog", { name: "Ways to join" });
  await expect(dialog).toContainText(LONGER_NAME);
  await expect(dialog).toContainText("Making a new one stops the old one");
  await checkScreen(page, testInfo, "ways-to-join");

  await press(page, button(page, "Make and show a personal code"));
  const code = (await dialog.getByTestId("personal-code").innerText()).replace(" ", "");
  expect(code).toMatch(/^[2-9A-Z]{8}$/);
  await checkScreen(page, testInfo, "personal-code");
  await press(page, button(page, "Make and show a card for their own device"));
  await expect(page.getByRole("heading", { name: "Cards to print" })).toBeFocused();
  const sheet = page.getByRole("list", { name: "Cards" });
  await expect(sheet.getByRole("listitem")).toHaveCount(1);
  await expect(sheet.getByRole("img", { name: `QR code for ${LONGER_NAME}` })).toBeVisible();
  await expect(sheet).toContainText(LONG_CLASS);
  await checkScreen(page, testInfo, "one-card");
  // The secret is on the screen and nowhere else.
  expect(await stored(page)).not.toContain(secrets[0]);
  await press(page, button(page, "Done"));
  await expect(heading(page, `${LONG_CLASS}: Students`)).toBeFocused();

  const { student, context } = await studentBrowser(browser, page, people);
  await joinByCode(student, code);
  await confirmNotice(student);
  await choose(page, actions, "Cards and code");
  await press(page, button(page, "Cancel the card for their own device"));
  await expect(dialog.getByRole("status")).toContainText("That card no longer works.");
  await press(page, button(page, "Cancel the personal code"));
  await expect(dialog.getByRole("status")).toContainText("That code no longer works.");
  await student.goto(`/join#${secrets[0]}`);
  await press(student, button(student, "Sign in with this card"));
  await expect(student.getByRole("alert")).toContainText("That card doesn't work.");
  await context.close();
});

test("a card for everyone in the class, printed with nothing else on the page", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const names = [LONGER_NAME, LONG_NAME, "Maya R.", "Sam T.", "Priya N.", "Jo W.", "Ola K.", "Tam D."];
  const made = await schoolClass(page, people, LONG_CLASS, names);
  await page.goto(`/class/${made.id}/joining`);
  await expect(heading(page, `${LONG_CLASS}: Joining`)).toBeFocused();
  let made2 = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/cards")) made2++;
  });
  await press(page, button(page, "Make cards for the class"));
  const asking = page.getByRole("dialog", { name: "Make new cards?" });
  await expect(asking).toContainText("stop working");
  await checkScreen(page, testInfo, "replace-cards");
  await press(page, button(page, "Keep the old ones"));
  expect(made2).toBe(0);
  await press(page, button(page, "Make cards for the class"));
  await press(page, button(page, "Make the cards"));
  const sheet = page.getByRole("list", { name: "Cards" });
  await expect(sheet.getByRole("img")).toHaveCount(names.length);
  await checkScreen(page, testInfo, "card-sheet");

  await page.emulateMedia({ media: "print" });
  await expect(sheet.getByRole("listitem").first()).toBeVisible();
  for (const hidden of [link(page, "Back to the board"), button(page, "Print"), heading(page, /Joining/)]) {
    await expect(hidden).toBeHidden();
  }
  await expect(page.getByRole("navigation", { name: "Class" })).toBeHidden();
  const cards = await sheet
    .getByRole("listitem")
    .evaluateAll((items) =>
      items.map((item) => ({ split: getComputedStyle(item).breakInside, line: getComputedStyle(item).borderTopStyle })),
    );
  expect(cards).toEqual(names.map(() => ({ split: "avoid", line: "dashed" })));
  await testInfo.attach("cards.pdf", { body: await page.pdf({ format: "Letter" }), contentType: "application/pdf" });
});

test("the class code: start, show large, stop", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, LONG_CLASS);
  await page.goto(`/class/${made.id}/joining`);
  await expect(page.getByText("No class code is running.")).toBeVisible();
  // Cards, personal codes and the class code are presented alike.
  for (const name of ["QR cards", "Personal codes", "Class code"]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await press(page, button(page, "Start a class code"));
  const code = await page.getByTestId("class-code").innerText();
  expect(code).toMatch(/^[2-9A-Z]{3} [2-9A-Z]{3}$/);
  await press(page, button(page, "Show it large"));
  await expect(page.getByRole("dialog", { name: "Class code" })).toContainText(code);
  await checkScreen(page, testInfo, "large-code");
  await page.keyboard.press("Escape");
  await press(page, button(page, "Stop the code"));
  await expect(page.getByText("No class code is running.")).toBeVisible();
});

test("the waiting list is asked only while it is on screen and seen", async ({ page, people }) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1");
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/waiting")) asked++;
  });
  await page.clock.install();
  await page.goto(`/class/${made.id}/joining`);
  await expect(page.getByText("Nobody is waiting.")).toBeVisible();
  const after = async (ms: number) => {
    const before = asked;
    for (let gone = 0; gone < ms; gone += 1000) {
      await page.clock.runFor(1000);
      await page.waitForTimeout(100);
    }
    return asked - before;
  };
  expect(await after(9000)).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await after(9000)).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await after(5000)).toBeGreaterThanOrEqual(1);
  await press(page, page.getByRole("navigation", { name: "Class" }).getByRole("link", { name: "Students" }));
  expect(await after(9000)).toBe(0);
});

test("when each student last joined, and signing one out everywhere", async ({ page, people, browser }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONGER_NAME, "Maya R."]);
  const { student, context } = await studentBrowser(browser, page, people);
  await joinByCode(student, await newCode(page, made.id, made.students[0]!.id));
  await confirmNotice(student);
  await page.goto(`/class/${made.id}/joining`);
  const list = page.getByRole("list", { name: "When each student last joined" });
  await expect(list.getByRole("listitem").filter({ hasText: LONGER_NAME })).toContainText("with a personal code");
  await expect(list.getByRole("listitem").filter({ hasText: "Maya R." })).toContainText("Not yet");
  await checkScreen(page, testInfo, "last-joined");
  await press(page, button(page, `Sign out everywhere: ${LONGER_NAME}`));
  await expect(page.getByRole("status").filter({ hasText: "signed out on every device" })).toBeVisible();
  await student.reload();
  await expect(heading(student, "Join your class")).toBeFocused();
  await context.close();
});

test("an aide and an ended class get no Joining page", async ({ page, people, browser }) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  await classCode(page, made.id);
  await api(page, "POST", `classes/${made.id}/staff`, { email: people.people.aide.person.email, role: "aide" });
  const second = await otherBrowser(browser, page, people, "aide");
  await second.other.goto(`/class/${made.id}/joining`);
  await expect(second.other.getByText("Only teachers and co-teachers of an open class")).toBeVisible();
  await expect(second.other.getByRole("link", { name: "Joining" })).toHaveCount(0);
  await expect(second.other.getByTestId("class-code")).toHaveCount(0);
  await second.close();
});
