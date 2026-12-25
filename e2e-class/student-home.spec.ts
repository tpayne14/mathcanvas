// A student's home with the work given to them (handoff step Q3d): what applies to each piece, where it stands, and
// the way in.
import {
  button,
  checkScreen,
  expect,
  giveWork,
  heading,
  link,
  schoolClass,
  setSupports,
  signedIn,
  signedInStudent,
  test,
} from "./helpers";

const LONG_TITLE = "Slope and intercept practice for the second semester, period seven (make-up work)";
// Friday 14 January 2028, at noon UTC: the same day in every time zone.
const FRIDAY = Date.UTC(2028, 0, 14, 12);

test("the work given shows on the home with what applies, and opens at its own address", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const maya = made.students[0]!;
  await setSupports(page, maya.id, 1.5);
  await giveWork(page, people, made.id, { title: LONG_TITLE, due: FRIDAY });
  await giveWork(page, people, made.id, { title: "Unit 3 test", test: { minutes: 30 } });
  await giveWork(page, people, made.id, { title: "Quick quiz", test: { minutes: null } });

  const { student } = await signedInStudent(browser, page, people, made.id, maya.id);
  const work = student.getByRole("region", { name: "Your work" });
  const items = work.getByRole("listitem");
  await expect(items).toHaveCount(3);

  const practice = items.filter({ has: student.getByRole("heading", { level: 3, name: LONG_TITLE }) });
  await expect(practice).toContainText("Due Friday, January 14");
  await expect(practice).toContainText("Not started");
  const unit = items.filter({ has: student.getByRole("heading", { level: 3, name: "Unit 3 test" }) });
  await expect(unit).toContainText("45 minutes, with your extra time");
  await expect(items.filter({ hasText: "Quick quiz" })).toContainText("No time limit");

  await expect(link(student, "My own boards")).toHaveAttribute("href", "/");
  await checkScreen(student, testInfo, "student-home-work");

  const open = link(student, `Open ${LONG_TITLE}`);
  await expect(open).toHaveText("Open");
  const at = await open.getAttribute("href");
  expect(at).toMatch(/^\/join\/work\/[A-Za-z0-9_-]+$/);
  await open.click();
  await expect(student).toHaveURL(at!);
  // The work's own board takes the page; the way back is in its menu.
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await expect(student.getByRole("group", { name: "Your work" })).toContainText(LONG_TITLE);
  await button(student, "Menu").click();
  await button(student, "My work").click();
  await expect(student).toHaveURL(/\/join$/);
  await expect(heading(student, /^Hello, /)).toBeVisible();
  await expect(button(student, "Sign out")).toBeVisible();
});

test("with no work given the home says so, and a piece of work's address shows the joining page to someone not signed in", async ({
  page,
  people,
  browser,
}) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await expect(student.getByText("You don't have any work yet.")).toBeVisible();
  await student.context().clearCookies();
  await student.goto("/join/work/someone-elses-work");
  await expect(heading(student, "Join your class")).toBeVisible();
});
