// A class's students (handoff step F1): typing, pasting and CSV, possible matches, rename, take out, delete and case
// managers.
import {
  api,
  button,
  checkScreen,
  choose,
  expect,
  heading,
  link,
  LONG_CLASS,
  LONG_NAME,
  LONGER_NAME,
  press,
  schoolClass,
  signedIn,
  test,
  type,
} from "./helpers";

const students = (page: import("@playwright/test").Page) => page.getByRole("list", { name: "Students" });
const actions = (page: import("@playwright/test").Page, name: string) => button(page, `Actions for ${name}`);

test("students are added by typing or pasting, then from a CSV file", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, LONG_CLASS);
  await page.goto(`/class/${made.id}`);
  await press(page, link(page, "Add students"));
  await expect(heading(page, `${LONG_CLASS}: Add students`)).toBeFocused();
  await type(page, page.getByLabel("Names, one on each line"), `${LONG_NAME}\n${LONGER_NAME}\nMaya R.\nMaya R.`);
  await expect(page.getByRole("status").filter({ hasText: "4 names." })).toContainText("twice");
  await checkScreen(page, testInfo, "add-students");
  await press(page, button(page, "Add students"));
  await expect(page.getByRole("note")).toContainText("4 students added.");
  await expect(students(page).getByRole("listitem")).toHaveCount(4);
  await checkScreen(page, testInfo, "students");

  await press(page, link(page, "Add students"));
  await page.getByLabel("Or choose a CSV file").setInputFiles({
    name: "list.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('First name,Last name\n"Sam",T.\nPriya,N.\n'),
  });
  await expect(page.getByText("list.csv is in the box above.")).toBeVisible();
  await press(page, button(page, "Add students"));
  await expect(students(page)).toContainText("Sam T.");
  await expect(students(page)).toContainText("Priya N.");

  await press(page, link(page, "Add students"));
  await type(page, page.getByLabel("Names, one on each line"), '"Unclosed\n');
  await expect(page.getByText("has a quote mark that is never closed")).toBeVisible();
  await expect(button(page, "Add students")).toHaveAttribute("aria-disabled", "true");
});

test("a student taught already is offered as the same person, never joined unasked", async ({
  page,
  people,
}, testInfo) => {
  await signedIn(page, people, "staff");
  const first = await schoolClass(page, people, "Period 1", [LONGER_NAME, "Maya R."]);
  const second = await schoolClass(page, people, "Period 2");
  await page.goto(`/class/${second.id}/add`);
  await type(page, page.getByLabel("Names, one on each line"), `${LONGER_NAME}\nMaya R.`);
  await press(page, button(page, "Add students"));
  const matches = page.getByRole("list", { name: "Possible matches" });
  await expect(matches.getByRole("listitem")).toHaveCount(2);
  // A new student unless said otherwise.
  await expect(matches.getByRole("radio", { name: "A new student" }).first()).toBeChecked();
  await checkScreen(page, testInfo, "matches");
  await press(page, matches.getByRole("group", { name: LONGER_NAME }).getByRole("radio").first(), "ArrowDown");
  await press(page, button(page, "Add students"));
  await expect(students(page).getByRole("listitem")).toHaveCount(2);
  const ids = async (classId: string) =>
    (await api<{ students: { id: string; name: string }[] }>(page, "GET", `classes/${classId}/students`)).students;
  const [one, two] = [await ids(first.id), await ids(second.id)];
  const same = two.filter((s) => one.some((o) => o.id === s.id));
  expect(same.map((s) => s.name)).toEqual([LONGER_NAME]);
});

test("rename a student, without overwriting someone else's change", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONG_NAME]);
  const [student] = made.students;
  await page.goto(`/class/${made.id}`);
  await press(page, actions(page, LONG_NAME));
  await checkScreen(page, testInfo, "student-actions");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Rename" }));
  const dialog = page.getByRole("dialog", { name: "Rename" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await api(page, "PATCH", `students/${student!.id}`, { name: "Changed Elsewhere", version: 1 });
  await page.keyboard.press("Control+a");
  await page.keyboard.type("My New Name");
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("It is now Changed Elsewhere.");
  await expect(students(page)).toContainText("Changed Elsewhere");
  await checkScreen(page, testInfo, "rename-conflict");
  await press(page, dialog.getByRole("button", { name: "Save" }));
  await expect(page.getByRole("status").filter({ hasText: "Renamed to My New Name." })).toBeVisible();
  await expect(students(page)).toContainText("My New Name");
  await expect(actions(page, "My New Name")).toBeFocused();
});

test("take a student out of a class, and delete one", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Period 1", [LONG_NAME, "Maya R."]);
  const other = await schoolClass(page, people, "Period 2");
  await api(page, "POST", `classes/${other.id}/students`, { students: [{ studentId: made.students[0]!.id }] });
  await page.goto(`/class/${made.id}`);

  // Their only class: they can't be taken out, only deleted.
  await choose(page, actions(page, "Maya R."), "Take out of this class");
  const takeOut = page.getByRole("dialog", { name: "Take this student out of the class?" });
  await press(page, takeOut.getByRole("button", { name: "Take out" }));
  await expect(takeOut.getByRole("alert")).toContainText("Delete the student instead.");
  await checkScreen(page, testInfo, "take-out");
  await press(page, takeOut.getByRole("button", { name: "Keep them" }));
  await expect(actions(page, "Maya R.")).toBeFocused();

  await choose(page, actions(page, LONG_NAME), "Take out of this class");
  await press(page, takeOut.getByRole("button", { name: "Take out" }));
  await expect(students(page).getByRole("listitem")).toHaveCount(1);
  await expect(heading(page, "Period 1: Students")).toBeFocused();

  await choose(page, actions(page, "Maya R."), "Delete the student");
  const remove = page.getByRole("dialog", { name: "Delete this student?" });
  await expect(remove).toContainText("class work, supports, goals and reports");
  await expect(remove.getByRole("button", { name: "Keep them" })).toBeFocused();
  await checkScreen(page, testInfo, "delete-student");
  await press(page, remove.getByRole("button", { name: "Delete the student" }));
  await expect(page.getByText("No students yet.")).toBeVisible();
  await expect(heading(page, "Period 1: Students")).toBeFocused();
});

test("link and unlink a case manager", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONG_NAME]);
  const { case: manager, stranger } = people.people;
  await page.goto(`/class/${made.id}`);
  await choose(page, actions(page, LONG_NAME), "Case managers");
  const dialog = page.getByRole("dialog", { name: `Case managers for ${LONG_NAME}` });
  await expect(dialog).toContainText("None yet.");
  await type(page, dialog.getByLabel("Their email address"), stranger.person.email!);
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("Nobody in your school has that address.");
  await type(page, dialog.getByLabel("Their email address"), manager.person.email!);
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("list", { name: "Case managers" })).toContainText(manager.person.name!);
  await checkScreen(page, testInfo, "case-managers");
  await press(page, dialog.getByRole("button", { name: `Remove ${manager.person.name}` }));
  await expect(dialog).toContainText("None yet.");
});
