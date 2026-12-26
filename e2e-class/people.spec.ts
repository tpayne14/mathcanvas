// Co-teachers, aides, case managers, a school's members and invitations (handoff step F1).
import {
  api,
  button,
  checkScreen,
  expect,
  heading,
  link,
  LONG_NAME,
  otherBrowser,
  press,
  schoolClass,
  signedIn,
  signIn,
  test,
  type,
} from "./helpers";

test("add an aide and a co-teacher to a class, and see what each gets", async ({ page, people, browser }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONG_NAME, "Maya R."]);
  const { aide, admin } = people.people;
  await page.goto(`/class/${made.id}/people`);
  const list = page.getByRole("list", { name: "Teachers and helpers" });
  await expect(list.getByRole("listitem")).toHaveCount(1);

  await press(page, button(page, "Add a person"));
  const dialog = page.getByRole("dialog", { name: "Add a person" });
  await type(page, dialog.getByLabel("Their email address"), aide.person.email!);
  await checkScreen(page, testInfo, "add-person");
  await press(page, dialog.getByRole("button", { name: "Add" }));
  await expect(list).toContainText(aide.person.name!);
  await press(page, button(page, "Add a person"));
  await type(page, dialog.getByLabel("Their email address"), admin.person.email!);
  await dialog.getByLabel("What they do").selectOption("co-teacher");
  await press(page, dialog.getByRole("button", { name: "Add" }));
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await checkScreen(page, testInfo, "people");

  const second = await otherBrowser(browser, page, people, "aide");
  await second.other.goto(`/class/${made.id}`);
  await expect(second.other.getByRole("list", { name: "Students" }).getByRole("listitem")).toHaveCount(2);
  await expect(second.other.getByRole("link", { name: "Add students" })).toHaveCount(0);
  await expect(second.other.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
  await expect(second.other.getByRole("link", { name: "Class settings" })).toHaveCount(0);
  await checkScreen(second.other, testInfo, "as-aide");
  await second.other.getByRole("link", { name: "People" }).click();
  await expect(second.other.getByText("Only teachers and co-teachers see who else is in the class.")).toBeVisible();
  await second.close();

  await press(page, button(page, `Remove ${aide.person.name}`));
  const remove = page.getByRole("dialog", { name: "Remove this person from the class?" });
  await checkScreen(page, testInfo, "remove-person");
  await press(page, remove.getByRole("button", { name: "Remove" }));
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(heading(page, "Algebra 1: Teachers and helpers")).toBeFocused();
});

test("a case manager sees only the students linked to them", async ({ page, people, browser }) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONG_NAME, "Maya R."]);
  await api(page, "POST", `students/${made.students[0]!.id}/case-managers`, { email: people.people.case.person.email });
  const second = await otherBrowser(browser, page, people, "case");
  await expect(second.other.getByRole("list", { name: "Classes" })).toContainText("Case manager");
  await second.other.getByRole("link", { name: "Algebra 1" }).click();
  const list = second.other.getByRole("list", { name: "Students" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText(LONG_NAME);
  await second.close();
});

test("a school's admin invites and removes people", async ({ page, people, browser }, testInfo) => {
  await signedIn(page, people, "admin");
  await press(page, link(page, people.school.name));
  await expect(heading(page, people.school.name)).toBeFocused();
  const list = page.getByRole("list", { name: "People" });
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await checkScreen(page, testInfo, "school");
  // What to read, or print, before approving it.
  await press(page, link(page, /^What MathCanvas stores/));
  await expect(heading(page, "MathCanvas: information for school review")).toBeFocused();
  await page.goBack();
  await expect(list.getByRole("listitem")).toHaveCount(4);

  const email = people.people.stranger.person.email!;
  await type(page, page.getByLabel("Email address"), "not an address");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("doesn't look like an email address");
  await type(page, page.getByLabel("Email address"), email);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: `Invited ${email}.` })).toContainText("sends no email");
  const waiting = page.getByRole("list", { name: "Waiting invitations" });
  await expect(waiting).toContainText(email);
  await checkScreen(page, testInfo, "invited");
  await press(page, button(page, `Withdraw the invitation for ${email}`));
  await expect(page.getByText("Nobody is waiting to sign in.")).toBeVisible();

  // Invited again, they can make an account.
  await type(page, page.getByLabel("Email address"), email);
  await page.keyboard.press("Enter");
  await expect(waiting).toContainText(email);
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-bench-set": String(people.set) },
  });
  const invited = await context.newPage();
  await signIn(invited, people.people.stranger);
  await context.close();
  await page.reload();
  await expect(list.getByRole("listitem")).toHaveCount(5);

  const aide = people.people.aide.person.name!;
  await press(page, button(page, `Remove ${aide}`));
  const remove = page.getByRole("dialog", { name: "Remove this person from the school?" });
  await checkScreen(page, testInfo, "remove-member");
  await press(page, remove.getByRole("button", { name: "Remove" }));
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(heading(page, people.school.name)).toBeFocused();
});

test("the app's owner invites a teacher to a space of their own", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "owner");
  await press(page, link(page, "Invitations"));
  await expect(heading(page, "Invitations")).toBeFocused();
  await type(page, page.getByLabel("Email address"), "another.teacher@example.test");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("list", { name: "Waiting invitations" })).toContainText("another.teacher@example.test");
  await checkScreen(page, testInfo, "owner-invitations");
});
