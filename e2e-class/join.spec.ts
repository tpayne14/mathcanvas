// Students joining (handoff step F2): every way from start to finish, every refusal, waiting, the notice and the home
// page, by keyboard.
import {
  api,
  button,
  checkScreen,
  classCode,
  confirmNotice,
  expect,
  heading,
  joinByCode,
  LONG_CLASS,
  LONG_NAME,
  LONGER_NAME,
  newCard,
  newCode,
  press,
  schoolClass,
  signedIn,
  studentBrowser,
  test,
  type,
} from "./helpers";

/** A signed-in teacher with a class of two, and a browser for a student. */
async function setUp(page: import("@playwright/test").Page, people: Parameters<typeof schoolClass>[1]) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, LONG_CLASS, [LONGER_NAME, "Maya R."]);
  return { made, sam: made.students[0]! };
}

test("a personal code signs a student in, after the notice, to their own page", async ({
  page,
  people,
  browser,
}, testInfo) => {
  const { made, sam } = await setUp(page, people);
  const code = await newCode(page, made.id, sam.id);
  const { student, context } = await studentBrowser(browser, page, people);
  await student.goto("/join");
  await expect(heading(student, "Join your class")).toBeFocused();
  // Shared unless said otherwise.
  await expect(student.getByRole("radio", { name: "Shared device" })).toBeChecked();
  await checkScreen(student, testInfo, "join");
  await type(student, student.getByLabel("Your personal code"), "ABC");
  await student.keyboard.press("Enter");
  await expect(student.getByRole("alert")).toContainText("isn't a whole code");
  await type(student, student.getByLabel("Your personal code"), "23456789");
  await student.keyboard.press("Enter");
  await expect(student.getByRole("alert")).toContainText("That code didn't work.");
  await checkScreen(student, testInfo, "wrong-code");
  // As typed: small letters and spaces.
  await type(student, student.getByLabel("Your personal code"), `${code.slice(0, 4)} ${code.slice(4)}`.toLowerCase());
  await student.keyboard.press("Enter");

  await expect(heading(student, "Before you start")).toBeFocused();
  await expect(student.getByText("Your teachers can see your class work at any time")).toBeVisible();
  // Nothing else is reachable before it: not the classes' names, and not by reloading.
  await expect(student.getByText(LONG_CLASS)).toHaveCount(0);
  const refused = await student.evaluate(async () => (await fetch("/api/student/work")).status);
  expect(refused).toBe(409);
  await student.reload();
  await expect(heading(student, "Before you start")).toBeFocused();
  await checkScreen(student, testInfo, "notice");
  await press(student, button(student, "I understand"));

  await expect(heading(student, `Hello, ${LONGER_NAME}`)).toBeFocused();
  await expect(student.getByRole("list", { name: "Your class" })).toContainText(LONG_CLASS);
  await expect(student.getByText("You don't have any work yet.")).toBeVisible();
  await expect(student).toHaveURL(/\/join$/);
  await checkScreen(student, testInfo, "student-home");
  await student.reload();
  await expect(heading(student, `Hello, ${LONGER_NAME}`)).toBeFocused();

  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  await expect(student.getByRole("note")).toContainText("You're signed out.");
  await student.goBack();
  await student.goForward();
  await expect(student.getByText(LONGER_NAME)).toHaveCount(0);
  await context.close();
});

test("a card opened with the camera app: read, taken out of the address, and used once", async ({
  page,
  people,
  browser,
}, testInfo) => {
  const { made, sam } = await setUp(page, people);
  const secret = await newCard(page, made.id, sam.id, "own");
  const { student, context } = await studentBrowser(browser, page, people);
  const addresses: string[] = [];
  student.on("request", (request) => addresses.push(request.url()));
  await student.goto(`/join#o.${secret}`);
  await expect(heading(student, "Join your class")).toBeFocused();
  await expect(student).toHaveURL(/\/join$/);
  // The secret reached no address the server or its logs see.
  expect(addresses.filter((url) => url.includes(secret))).toEqual([]);
  // Asked first, with both answers alike.
  const card = student.getByRole("region", { name: "Your card" });
  await expect(card.getByText("Is this your own device?")).toBeVisible();
  const looks = await Promise.all(
    ["Yes, it's my own", "No, it's shared"].map((name) =>
      button(student, name).evaluate((el) => [el.className, el.tagName]),
    ),
  );
  expect(looks[0]).toEqual(looks[1]);
  await checkScreen(student, testInfo, "card-opened");
  await press(student, button(student, "Yes, it's my own"));
  await confirmNotice(student);
  await expect(heading(student, `Hello, ${LONGER_NAME}`)).toBeFocused();
  expect(await api(student, "GET", "student/me")).toMatchObject({ sharedDevice: false });
  const kept = await student.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]));
  expect(kept).not.toContain(secret);
  await context.close();

  // Used up: a second device gets nowhere with it.
  const second = await studentBrowser(browser, page, people);
  await second.student.goto(`/join#o.${secret}`);
  await press(second.student, button(second.student, "No, it's shared"));
  await expect(second.student.getByRole("alert")).toContainText("That card doesn't work.");
  await checkScreen(second.student, testInfo, "used-card");
  await second.student.goto("/join#nonsense");
  await expect(second.student.getByRole("note")).toContainText("That card link isn't right.");
  await second.context.close();
});

test("an own-device card on a shared computer signs in for 8 hours and is wiped", async ({ page, people, browser }) => {
  const { made, sam } = await setUp(page, people);
  const { student, context } = await studentBrowser(browser, page, people);
  await student.goto(`/join#o.${await newCard(page, made.id, sam.id, "own")}`);
  await press(student, button(student, "No, it's shared"));
  await confirmNotice(student);
  expect(await api(student, "GET", "student/me")).toMatchObject({ sharedDevice: true });
  const cookie = (await context.cookies()).find((c) => c.name === "__Host-mathcanvas-session");
  // Forgotten when the browser closes.
  expect(cookie?.expires).toBe(-1);
  const record = await student.evaluate(() => JSON.parse(localStorage.getItem("mathcanvas-student-on-device")!));
  expect(record).toMatchObject({ shared: true });
  expect(record.until).toBeLessThan(Date.now() + 8 * 60 * 60 * 1000 + 60_000);
  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  expect(await student.evaluate(() => localStorage.getItem("mathcanvas-student-on-device"))).toBeNull();
  await context.close();
});

test("a mark that lies about a card changes nothing the server decides", async ({ page, people, browser }) => {
  const { made, sam } = await setUp(page, people);
  const { student, context } = await studentBrowser(browser, page, people);
  // A shared card marked as one's own: asked, answered "my own", and still a shared sign-in.
  await student.goto(`/join#o.${await newCard(page, made.id, sam.id, "shared")}`);
  await press(student, button(student, "Yes, it's my own"));
  await confirmNotice(student);
  expect(await api(student, "GET", "student/me")).toMatchObject({ sharedDevice: true });
  await press(student, button(student, "Sign out"));
  await expect(heading(student, "Join your class")).toBeFocused();
  // An own card marked as shared: not asked, and taken as shared.
  await student.goto(`/join#s.${await newCard(page, made.id, sam.id, "own")}`);
  await expect(button(student, "Yes, it's my own")).toHaveCount(0);
  await press(student, button(student, "Sign in with this card"));
  await expect(heading(student, /^Hello, /)).toBeVisible();
  expect(await api(student, "GET", "student/me")).toMatchObject({ sharedDevice: true });
  await context.close();
});

test("cancelled cards and codes, and replaced ones, don't work", async ({ page, people, browser }) => {
  const { made, sam } = await setUp(page, people);
  const oldCard = await newCard(page, made.id, sam.id, "shared");
  const newer = await newCard(page, made.id, sam.id, "shared");
  const code = await newCode(page, made.id, sam.id);
  await api(page, "DELETE", `classes/${made.id}/students/${sam.id}/code`);
  const { student, context } = await studentBrowser(browser, page, people);
  await student.goto(`/join#s.${oldCard}`);
  await press(student, button(student, "Sign in with this card"));
  await expect(student.getByRole("alert").filter({ hasText: "That card doesn't work." })).toBeVisible();
  await joinByCode(student, code);
  await expect(student.getByRole("alert")).toContainText("That code didn't work.");
  await api(page, "DELETE", `classes/${made.id}/students/${sam.id}/card/shared`);
  await student.goto(`/join#s.${newer}`);
  await press(student, button(student, "Sign in with this card"));
  await expect(student.getByRole("alert").filter({ hasText: "That card doesn't work." })).toBeVisible();
  await context.close();
});

test("too many tries from one address are told to wait", async ({ page, people, browser }, testInfo) => {
  await setUp(page, people);
  const { student, context } = await studentBrowser(browser, page, people);
  await student.goto("/join");
  await expect(heading(student, "Join your class")).toBeFocused();
  await student.evaluate(async () => {
    // Past the limit of 120 a minute, even across the turn of a minute.
    for (let i = 0; i < 250; i++) {
      const reply = await fetch("/api/join/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "22222222" }),
      });
      if (reply.status === 429) return;
    }
    throw new Error("never limited");
  });
  await type(student, student.getByLabel("Your personal code"), "23456789");
  await student.keyboard.press("Enter");
  await expect(student.getByRole("alert")).toContainText("Too many tries.");
  await checkScreen(student, testInfo, "rate-limited");
  await context.close();
});

test("a class code asks to join: let in as new, as a student already there, or turned away", async ({
  page,
  people,
  browser,
}, testInfo) => {
  const { made } = await setUp(page, people);
  await page.goto(`/class/${made.id}/joining`);
  await press(page, button(page, "Start a class code"));
  const code = (await page.getByTestId("class-code").innerText()).replace(" ", "");

  const ask = async (name: string) => {
    const { student, context } = await studentBrowser(browser, page, people);
    await student.goto("/join");
    await expect(heading(student, "Join your class")).toBeFocused();
    await type(student, student.getByLabel("Class code", { exact: true }), code);
    await type(student, student.getByLabel("Your first name and last initial"), name);
    await student.keyboard.press("Enter");
    await expect(heading(student, "Waiting for your teacher")).toBeFocused();
    return { student, context };
  };
  const fresh = await ask(LONG_NAME);
  await checkScreen(fresh.student, testInfo, "waiting");
  // A reload is still waiting.
  await fresh.student.reload();
  await expect(heading(fresh.student, "Waiting for your teacher")).toBeFocused();
  const known = await ask("Mya");
  const other = await ask("Not Me");

  const list = page.getByRole("list", { name: "Waiting to join" });
  await expect(list.getByRole("listitem")).toHaveCount(3, { timeout: 15_000 });
  await checkScreen(page, testInfo, "joining-tab");
  await press(page, button(page, `Let in ${LONG_NAME}`));
  await expect(page.getByRole("status").filter({ hasText: `${LONG_NAME} is in.` })).toBeVisible();
  await page.getByLabel("Who is Mya?").selectOption({ label: "Maya R." });
  await press(page, button(page, "Let in Mya"));
  await press(page, button(page, "Not this class: Not Me"));
  await expect(page.getByText("Nobody is waiting.")).toBeVisible();

  await confirmNotice(fresh.student);
  await expect(heading(fresh.student, `Hello, ${LONG_NAME}`)).toBeFocused();
  await confirmNotice(known.student);
  await expect(heading(known.student, "Hello, Maya R.")).toBeFocused();
  await expect(heading(other.student, "Join your class")).toBeFocused({ timeout: 15_000 });
  await expect(other.student.getByRole("note")).toContainText("didn't let you in");
  await checkScreen(other.student, testInfo, "turned-away");
  const students = await api<{ students: { name: string }[] }>(page, "GET", `classes/${made.id}/students`);
  expect(students.students.map((s) => s.name).sort()).toEqual([LONGER_NAME, LONG_NAME, "Maya R."].sort());
  for (const each of [fresh, known, other]) await each.context.close();
});

test("a wrong class code, and stopping waiting", async ({ page, people, browser }) => {
  const { made } = await setUp(page, people);
  const code = await classCode(page, made.id);
  const { student, context } = await studentBrowser(browser, page, people);
  await student.goto("/join");
  await type(student, student.getByLabel("Class code", { exact: true }), code === "222222" ? "333333" : "222222");
  await type(student, student.getByLabel("Your first name and last initial"), "Sam T.");
  await student.keyboard.press("Enter");
  await expect(student.getByRole("alert")).toContainText("No class is open with that code");
  await type(student, student.getByLabel("Class code", { exact: true }), code);
  await press(student, button(student, "Ask to join"));
  await press(student, button(student, "Stop waiting"));
  await expect(heading(student, "Join your class")).toBeFocused();
  await expect
    .poll(async () => (await api<{ waiting: unknown[] }>(page, "GET", `classes/${made.id}/waiting`)).waiting.length)
    .toBe(0);
  await context.close();
});

test("a signed-in student joins another class as themselves", async ({ page, people, browser }) => {
  const { made, sam } = await setUp(page, people);
  const second = await schoolClass(page, people, "Period 2");
  const { student, context } = await studentBrowser(browser, page, people);
  await joinByCode(student, await newCode(page, made.id, sam.id));
  await confirmNotice(student);
  await press(student, button(student, "Join another class"));
  await type(student, student.getByLabel("Class code", { exact: true }), await classCode(page, second.id));
  await expect(student.getByLabel("Your first name and last initial")).toHaveCount(0);
  await student.keyboard.press("Enter");
  await expect(heading(student, "Waiting for your teacher")).toBeFocused();
  await page.goto(`/class/${second.id}/joining`);
  await expect(page.getByRole("list", { name: "Waiting to join" })).toContainText("Already a student of yours", {
    timeout: 15_000,
  });
  await press(page, button(page, `Let in ${LONGER_NAME}`));
  await expect(student.getByRole("list", { name: "Your classes" }).getByRole("listitem")).toHaveCount(2, {
    timeout: 20_000,
  });
  const there = await api<{ students: { id: string }[] }>(page, "GET", `classes/${second.id}/students`);
  expect(there.students.map((s) => s.id)).toEqual([sam.id]);
  await context.close();
});

test("a teacher signed in on the browser is told before joining signs them out", async ({ page, people }, testInfo) => {
  const { made, sam } = await setUp(page, people);
  const code = await newCode(page, made.id, sam.id);
  await page.goto("/join");
  await expect(heading(page, "Join your class")).toBeFocused();
  await expect(page.getByText(`${people.people.staff.person.name} (a teacher) is signed in`)).toBeVisible();
  await expect(page.getByLabel("Your personal code")).toHaveCount(0);
  await checkScreen(page, testInfo, "teacher-signed-in");
  await press(page, button(page, "Go on and join"));
  await type(page, page.getByLabel("Your personal code"), code);
  await page.keyboard.press("Enter");
  await expect(heading(page, "Before you start")).toBeFocused();
  await page.goto("/class");
  await expect(heading(page, "Sign in to MathCanvas classes")).toBeFocused();
});

test("with no server, the joining page says classes aren't here", async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ "x-bench-no-server": "1" });
  await page.goto("/join");
  await expect(heading(page, "Classes aren't available here yet")).toBeFocused();
});
