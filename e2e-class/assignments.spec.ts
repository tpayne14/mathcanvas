// Making and giving an assignment (handoff step Q2b): the board with its question boxes and the form of the same
// thing, settings, giving it to a class, what was given, supports; two tabs changing one question; giving without
// internet; and that a key never reaches a board, a preview or a student.
import type { Page } from "@playwright/test";
import { chooseFromMenu, openAddMenu } from "../e2e/helpers";
import {
  api,
  button,
  checkScreen,
  confirmNotice,
  expect,
  heading,
  joinByCode,
  link,
  LONG_NAME,
  newCode,
  press,
  schoolClass,
  signedIn,
  signIn,
  studentBrowser,
  test,
  type,
} from "./helpers";

/** A right answer no screen may show a student, and no board may hold. */
const SECRET = "987654";
const LONG_TITLE = "Slope and intercept practice for the second semester, period seven (make-up work)";

const opened = async (page: Page) =>
  expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });

/** Everything the page sends to a board, as text. */
function boardBytes(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "POST" && pathname.startsWith("/api/boards/"))
      sent.push(request.postDataBuffer()?.toString("utf8") ?? "");
  });
  return sent;
}

async function makeAssignment(page: Page, title: string) {
  await page.goto("/class/assignments");
  await expect(heading(page, "Assignments")).toBeFocused();
  await press(page, button(page, "New assignment"));
  const dialog = page.getByRole("dialog", { name: "New assignment" });
  await type(page, dialog.getByRole("textbox", { name: "Title" }), title);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/class\/assignment\//);
  await opened(page);
  return new URL(page.url()).pathname;
}

async function fillQuestion(page: Page, prompt: string, answer: string) {
  const dialog = page.getByRole("dialog", { name: "New question" });
  await type(page, dialog.getByRole("textbox", { name: "Question" }), prompt);
  await type(page, dialog.getByRole("textbox", { name: "Right answer" }), answer);
  await press(page, dialog.getByRole("button", { name: "Save", exact: true }));
  await expect(dialog).toBeHidden();
}

/** A question added from the board's + menu. */
async function addOnBoard(page: Page, prompt: string, answer: string) {
  const search = await openAddMenu(page);
  await search.fill("Number or equation");
  await page.keyboard.press("Enter");
  await fillQuestion(page, prompt, answer);
}

/** Waits until the menu says both are saved online. */
async function saved(page: Page) {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByTestId("save-status")).toContainText("Questions saved online. Board: Saved online.", {
    timeout: 20_000,
  });
  await page.keyboard.press("Escape");
}

const boxes = (page: Page) => page.getByRole("region", { name: /^Question \d$/ });

test("an assignment is made on the board and given, and its key stays with the teacher", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(120_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONG_NAME, "Bo K."]);
  const sent = boardBytes(page);
  const at = await makeAssignment(page, "Lines");
  await addOnBoard(page, "What is two and three?", SECRET);
  await addOnBoard(page, "What is four and four?", "8");
  await expect(boxes(page)).toHaveCount(2);
  await saved(page);
  // The + menu offers questions only here.
  await chooseFromMenu(page, "Assignment settings");
  await expect(heading(page, "Assignment settings: Lines")).toBeFocused();
  await press(page, page.getByRole("switch", { name: "Test" }), "Space");
  await expect(page.getByText("Answers stay off the student's device until you release them.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Questions saved online." })).toBeVisible();

  await press(page, link(page, "Give to a class"));
  await expect(heading(page, "Give the assignment: Lines")).toBeVisible();
  await press(page, button(page, "See what a student will see"));
  const preview = page.getByRole("dialog", { name: "What a student will see" });
  await expect(preview).toContainText("What is two and three?");
  await expect(preview).not.toContainText(SECRET);
  await page.keyboard.press("Escape");
  await press(page, button(page, "Give assignment"));
  await expect(page).toHaveURL(new RegExp(`/class/${made.id}/work`));
  await expect(page.getByRole("note")).toContainText("Given to 2 students");
  await expect(page.getByRole("list", { name: "Given to this class" })).toContainText("Lines");

  // Nothing with the answer in it went into a board.
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.join("")).not.toContain(SECRET);

  // A student gets the questions, and no key in anything.
  const code = await newCode(page, made.id, made.students[0]!.id);
  const { student, context } = await studentBrowser(browser, page, people);
  await joinByCode(student, code);
  await confirmNotice(student);
  const list = await api<{ work: { id: string }[] }>(student, "GET", "student/work");
  const work = await api(student, "POST", `work/${list.work[0]!.id}/open`);
  const seen = JSON.stringify([list, work, await api(student, "GET", `work/${list.work[0]!.id}`)]);
  expect(seen).toContain("What is two and three?");
  expect(seen).not.toContain(SECRET);
  await context.close();

  // Opened again, it is as it was left.
  await page.goto(at);
  await opened(page);
  await expect(boxes(page)).toHaveCount(2);
});

test("the form and the board are one assignment: added, moved and removed in the form", async ({ page, people }) => {
  await signedIn(page, people, "staff");
  const at = await makeAssignment(page, "Forms");
  await addOnBoard(page, "First asked", "1");
  await saved(page);
  await chooseFromMenu(page, "Use a form");
  await expect(heading(page, "The form: Forms")).toBeVisible();
  await press(page, button(page, "Add a question"));
  await fillQuestion(page, "Second asked", "2");
  const items = page.getByRole("list", { name: "Questions" }).getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("First asked");
  await press(page, button(page, /^Move up.*Question 2$/));
  await expect(items.first()).toContainText("Second asked");
  await press(page, button(page, "Number them in the order they read"));
  await expect(items.first().getByRole("heading")).toHaveText("Question 1 · Number or equation");
  await expect(items.first()).toContainText("Second asked");
  await expect(
    page.getByRole("status").filter({ hasText: "Questions saved online. Board: Saved online." }),
  ).toBeVisible();

  // Both boxes are on the board, neither over the other.
  await page.goto(at);
  await opened(page);
  await expect(boxes(page)).toHaveCount(2);
  const [a, b] = await boxes(page).evaluateAll((all) =>
    all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
  );
  expect(a!.bottom <= b!.top || b!.bottom <= a!.top || a!.right <= b!.left || b!.right <= a!.left).toBe(true);

  await chooseFromMenu(page, "Use a form");
  await press(page, button(page, "Remove Question 1"));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Remove it" }));
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText("First asked");
});

test("a box deleted on the board is asked about, and nothing is given while it is", async ({ page, people }) => {
  await signedIn(page, people, "staff");
  await schoolClass(page, people, "Algebra 1", ["Bo K."]);
  const at = await makeAssignment(page, "Deleted");
  await addOnBoard(page, "Keep my content", "1");
  await saved(page);
  await page.locator(".mc-board").focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await expect(boxes(page)).toHaveCount(0);
  await expect(button(page, "Check the questions")).toBeVisible();
  // Undo brings the box back with what was in it.
  await page.keyboard.press("Control+z");
  await expect(boxes(page)).toContainText("Keep my content");
  await expect(button(page, "Check the questions")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(boxes(page)).toHaveCount(0);
  await expect(button(page, "Check the questions")).toBeVisible();
  await saved(page);

  await page.goto(`${at}/give`);
  await press(page, button(page, "Give assignment"));
  await expect(page.getByRole("alert")).toContainText("A question has no box on the board.");
  await press(page, button(page, "Put on the board: Keep my content"));
  await press(page, button(page, "Give assignment"));
  await expect(page.getByRole("note")).toContainText("Given to 1 student");
});

test("without internet nothing is given, and what was changed is kept and saved later", async ({ page, people }) => {
  await signedIn(page, people, "staff");
  await schoolClass(page, people, "Algebra 1", ["Bo K."]);
  const at = await makeAssignment(page, "Offline");
  await addOnBoard(page, "Written online", "1");
  await saved(page);
  await page.goto(`${at}/give`);
  await expect(button(page, "Give assignment")).toBeEnabled();
  let given = 0;
  await page.route("**/api/**", (route) => {
    if (route.request().url().includes("/give?")) given++;
    return route.abort("internetdisconnected");
  });
  await press(page, link(page, "Form"));
  // The form opens from what is on this device, and keeps what is changed there.
  await type(page, page.getByRole("textbox", { name: "Title" }), "Offline, renamed");
  await expect(page.getByRole("status").filter({ hasText: "No internet." })).toBeVisible();
  // The give screen has what it loaded before the connection went.
  await page.unroute("**/api/**");
  await page.route("**/api/assignments/**", (route) => {
    if (route.request().url().includes("/give?")) given++;
    return route.request().method() === "GET" ? route.continue() : route.abort("internetdisconnected");
  });
  await press(page, link(page, "Give to a class"));
  await press(page, button(page, "Give assignment"));
  await expect(page.getByRole("alert").filter({ hasText: "Not given yet." })).toContainText(
    "The questions aren't saved online yet.",
  );
  expect(given).toBe(0);
  await page.unroute("**/api/assignments/**");
  await page.reload();
  await press(page, link(page, "Form"));
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Offline, renamed");
  await expect(page.getByRole("status").filter({ hasText: "Questions saved online." })).toBeVisible();
  await page.goto("/class/assignments");
  await expect(link(page, "Offline, renamed")).toBeVisible();
});

test("two tabs changing one question keep both, for the teacher to choose", async ({
  page,
  people,
  context,
}, testInfo) => {
  test.setTimeout(200_000);
  await signedIn(page, people, "staff");
  const at = await makeAssignment(page, "Two tabs");
  await addOnBoard(page, "As it began", "1");
  await saved(page);
  const other = await context.newPage();
  await page.goto(`${at}/form`);
  await other.goto(`${at}/form`);
  // Both open the editor on the same question, then both save.
  for (const tab of [page, other]) await press(tab, button(tab, "Edit Question 1"));
  for (const [tab, words] of [
    [page, "From the first tab"],
    [other, "From the second tab"],
  ] as const) {
    const dialog = tab.getByRole("dialog", { name: "Question 1" });
    await type(tab, dialog.getByRole("textbox", { name: "Question" }), words);
    await press(tab, dialog.getByRole("button", { name: "Save", exact: true }));
  }
  const clash = other.getByRole("region", { name: "Changed in two places" });
  await expect(clash).toContainText("From the first tab");
  await expect(clash).toContainText("From the second tab");
  await checkScreen(other, testInfo, "assignment-clash");
  await press(other, button(other, "Keep both"));
  await expect(clash).toHaveCount(0);
  await expect(
    other.getByRole("list", { name: "Not on the board" }).or(other.getByRole("region", { name: "Not on the board" })),
  ).toContainText("From the second tab");
  await other.close();
});

test("a teacher no longer in the class can't give to it or see what was given", async ({ page, people, browser }) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Bo K."]);
  await api(page, "POST", `classes/${made.id}/staff`, {
    email: people.people.admin.person.email,
    role: "co-teacher",
  });
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-bench-set": String(people.set), "x-bench-address": `10.77.${people.set}.1` },
  });
  const other = await context.newPage();
  await signIn(other, people.people.admin);
  const me = await api<{ user: { id: string } }>(other, "GET", "auth/me");
  await other.goto(`/class/${made.id}/work`);
  await expect(other.getByText("Nothing has been given to this class yet.")).toBeVisible();
  await api(page, "DELETE", `classes/${made.id}/staff/${me.user.id}`);
  await other.reload();
  await expect(other.getByText("That isn't here, or you're not allowed to see it.")).toBeVisible();
  await context.close();
});

test("supports are set on a student, and a student with fewer questions starts with every other one", async ({
  page,
  people,
}) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Bo K."]);
  await page.goto(`/class/${made.id}`);
  await press(page, button(page, "Actions for Bo K."));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Supports" }));
  const dialog = page.getByRole("dialog", { name: "Supports" });
  await press(page, dialog.getByRole("switch", { name: "Fewer questions" }), "Space");
  await press(page, dialog.getByRole("button", { name: "Save" }));
  await expect(dialog).toBeHidden();

  const at = await makeAssignment(page, "Fewer");
  await addOnBoard(page, "One", "1");
  await addOnBoard(page, "Two", "2");
  await saved(page);
  await page.goto(`${at}/give`);
  await expect(page.getByRole("heading", { name: "Fewer questions: 1 student" })).toBeVisible();
  await expect(button(page, "Question 1 for Bo K.")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Question 2 for Bo K.")).toHaveAttribute("aria-pressed", "false");
});

test("every screen of an assignment fits at every width and text size, and passes axe in every theme", async ({
  page,
  people,
}, testInfo) => {
  test.setTimeout(400_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONG_NAME]);
  await page.goto("/class/assignments");
  await checkScreen(page, testInfo, "assignments-empty");
  await press(page, button(page, "New assignment"));
  await checkScreen(page, testInfo, "assignments-new");
  await page.keyboard.press("Escape");
  const at = await makeAssignment(page, LONG_TITLE);
  await addOnBoard(page, "Solve for x: 2x + 3 = 11. Show each step and check the answer by putting it back in.", "4");
  await saved(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "About this assignment" }).click();
  await expect(page.getByRole("dialog", { name: "About this assignment" })).toHaveCSS("opacity", "1");
  await checkScreen(page, testInfo, "assignment-about");
  await page.goto("/class/assignments");
  await checkScreen(page, testInfo, "assignments");
  await press(page, button(page, `Options for ${LONG_TITLE}`));
  await checkScreen(page, testInfo, "assignments-options");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Delete" }));
  await checkScreen(page, testInfo, "assignments-delete");
  await page.keyboard.press("Escape");
  await page.goto(`${at}/form`);
  await expect(button(page, "Edit Question 1")).toBeVisible();
  await checkScreen(page, testInfo, "assignment-form");
  await page.goto(`${at}/settings`);
  await press(page, page.getByRole("switch", { name: "Test" }), "Space");
  await checkScreen(page, testInfo, "assignment-settings");
  await page.goto(`${at}/give`);
  await expect(button(page, "Give assignment")).toBeEnabled();
  await checkScreen(page, testInfo, "assignment-give");
  await press(page, button(page, "See what a student will see"));
  await checkScreen(page, testInfo, "assignment-preview");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, button(page, "Give assignment"));
  await expect(page.getByRole("note")).toContainText("Given to 1 student");
  await checkScreen(page, testInfo, "work");
  await press(page, button(page, `Options for ${LONG_TITLE}`));
  await checkScreen(page, testInfo, "work-options");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Release the answers" }));
  // Opens once the class's answer is here, and fades in.
  await expect(page.getByRole("dialog", { name: "Release the answers?" })).toHaveCSS("opacity", "1");
  await checkScreen(page, testInfo, "work-release");
  await page.keyboard.press("Escape");
  await page.goto(`/class/${made.id}`);
  await press(page, button(page, `Actions for ${LONG_NAME}`));
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Supports" }));
  await expect(page.getByRole("switch", { name: "Hints" })).toBeVisible();
  await checkScreen(page, testInfo, "supports");
});

test("what was given: due date, a correction, a student added later, the answers released, taken back", async ({
  page,
  people,
}) => {
  test.setTimeout(150_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Bo K."]);
  const at = await makeAssignment(page, "Given out");
  await addOnBoard(page, "What is two and three?", "4");
  await saved(page);
  await page.goto(`${at}/give`);
  await press(page, button(page, "Give assignment"));
  await expect(page.getByRole("note")).toContainText("Given to 1 student");
  const given = (await api<{ given: { id: string }[] }>(page, "GET", `classes/${made.id}/given`)).given[0]!.id;
  const read = () =>
    api<{ due: number | null; releasedAt: number | null; students: unknown[] }>(page, "GET", `given/${given}`);
  const list = page.getByRole("list", { name: "Given to this class" });
  const option = async (name: string) => {
    await press(page, button(page, "Options for Given out"));
    await press(page, page.getByRole("dialog").getByRole("button", { name, exact: true }));
  };

  await option("Change due date or lock");
  await page.getByRole("dialog").locator('input[type="date"]').fill("2027-03-05");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Save" }));
  await expect(list).toContainText("Due March 5, 2027");

  await option("Correct a question");
  await press(page, button(page, "Correct question 1: What is two and three?"));
  const editor = page.getByRole("dialog", { name: "Correction" });
  await type(page, editor.getByRole("textbox", { name: "Right answer" }), "5");
  await press(page, editor.getByRole("button", { name: "Save", exact: true }));
  await expect(page.getByRole("note").filter({ hasText: "Correction sent" })).toBeVisible();
  const key = await api<{ keys: Record<string, { answer: string }> }>(page, "GET", `given/${given}/key`);
  expect(Object.values(key.keys)[0]!.answer).toBe("5");

  await api(page, "POST", `classes/${made.id}/students`, { students: [{ name: "Cy L." }] });
  await page.reload();
  await option("Add students");
  await press(page, page.getByRole("dialog").getByRole("checkbox", { name: "Cy L." }), "Space");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Give it to them" }));
  await expect(page.getByRole("note").filter({ hasText: "Given to 1 more" })).toBeVisible();
  expect((await read()).students).toHaveLength(2);

  await option("Release the answers");
  const release = page.getByRole("dialog", { name: "Release the answers?" });
  await expect(release).toContainText("0 of 2 have handed in now.");
  await press(page, release.getByRole("button", { name: "Release", exact: true }));
  await expect(list).toContainText("Answers released");

  await option("Take it back");
  const back = page.getByRole("dialog", { name: "Take it back?" });
  await expect(back).toContainText("every student's work on it goes too");
  await press(page, back.getByRole("button", { name: "Take it back" }));
  await expect(page.getByText("Nothing has been given to this class yet.")).toBeVisible();
});

test("an assignment is copied, renamed and deleted, and what was given stays unless asked", async ({
  page,
  people,
}) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Bo K."]);
  const at = await makeAssignment(page, "Original");
  await addOnBoard(page, "Copied too", "1");
  await saved(page);
  await page.goto(`${at}/give`);
  await press(page, button(page, "Give assignment"));
  await expect(page.getByRole("note")).toContainText("Given to 1 student");
  await page.goto("/class/assignments");
  const option = async (title: string, name: string) => {
    await press(page, button(page, `Options for ${title}`));
    await press(page, page.getByRole("dialog").getByRole("button", { name, exact: true }));
  };
  await option("Original", "Duplicate");
  await expect(link(page, "Copy of Original")).toBeVisible();
  await option("Copy of Original", "Rename");
  const naming = page.getByRole("dialog", { name: "Rename assignment" });
  await type(page, naming.getByRole("textbox", { name: "Title" }), "The copy");
  await press(page, naming.getByRole("button", { name: "Rename" }));
  await press(page, link(page, "The copy"));
  await opened(page);
  await expect(boxes(page)).toContainText("Copied too");

  await page.goto("/class/assignments");
  await option("Original", "Delete");
  const dialog = page.getByRole("dialog", { name: "Delete this assignment?" });
  await expect(dialog).toContainText("stays there, with the students' work");
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await press(page, dialog.getByRole("button", { name: "Delete assignment" }));
  await expect(link(page, "Original")).toHaveCount(0);
  expect((await api<{ given: unknown[] }>(page, "GET", `classes/${made.id}/given`)).given).toHaveLength(1);
});
