// Making, renaming, ending and deleting a class, and the school-approval step (handoff step F1).
import {
  api,
  button,
  checkScreen,
  expect,
  heading,
  link,
  LONG_CLASS,
  onTestSite,
  press,
  schoolClass,
  signedIn,
  test,
  type,
} from "./helpers";

test("a teacher on their own confirms their school's approval, then makes a class", async ({
  page,
  people,
}, testInfo) => {
  await signedIn(page, people, "teacher");
  await checkScreen(page, testInfo, "no-classes");
  await press(page, link(page, "New class"));
  await expect(heading(page, "New class")).toBeFocused();
  await press(page, button(page, "Make the class"));
  await expect(page.getByText("Type a name for the class.")).toBeVisible();
  await type(page, page.getByLabel("Class name"), LONG_CLASS);
  await checkScreen(page, testInfo, "new-class");
  await press(page, button(page, "Make the class"));

  await expect(heading(page, "Before students use a class")).toBeFocused();
  // Not a test site: no test-site words.
  await expect(page.getByText(/test site|made-up students/i)).toHaveCount(0);
  await press(page, button(page, "Confirm and go on"));
  await expect(page.getByRole("alert")).toContainText("Tick the box first.");
  await checkScreen(page, testInfo, "approval");
  await press(page, link(page, "Show a document to give your administrator"));
  await expect(heading(page, "A document for your administrator")).toBeFocused();
  await checkScreen(page, testInfo, "approval-document");
  await press(page, link(page, "Read or print the document"));
  await expect(heading(page, "MathCanvas: information for school review")).toBeFocused();
  // Only the document prints: not the header, the buttons or nothing at all.
  await page.emulateMedia({ media: "print" });
  await expect(heading(page, "MathCanvas: information for school review")).toBeVisible();
  await expect(button(page, "Print or save as PDF")).toBeHidden();
  await expect(link(page, "Back to the board")).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await page.goBack();
  await press(page, button(page, "Back"));
  await press(page, page.getByRole("checkbox", { name: /has approved MathCanvas/ }), "Space");
  await press(page, button(page, "Confirm and go on"));
  await expect(heading(page, new RegExp("^Integrated Mathematics One"))).toBeFocused();
  await expect(page.getByRole("note")).toContainText("Your class is made.");
  await expect(page).toHaveTitle(`Students: ${LONG_CLASS} · MathCanvas`);
  await checkScreen(page, testInfo, "empty-class");
});

test("the preview says it is a test site, and asks only for made-up students", async ({ page, people }, testInfo) => {
  await onTestSite(page);
  await signedIn(page, people, "teacher");
  await expect(page.getByText("Test site: made-up students only")).toBeVisible();
  await press(page, link(page, "New class"));
  await type(page, page.getByLabel("Class name"), "Algebra 1");
  await press(page, button(page, "Make the class"));
  await expect(heading(page, "Before students use a class")).toBeFocused();
  await expect(page.getByText("This is a test site, for made-up students only.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /has approved MathCanvas/ })).toHaveCount(0);
  await checkScreen(page, testInfo, "approval-test-site");
  await press(page, page.getByRole("checkbox", { name: "I will use only made-up students here" }), "Space");
  await press(page, button(page, "Confirm and go on"));
  await expect(heading(page, "Algebra 1: Students")).toBeFocused();
  await page.goto("/join");
  await expect(page.getByText("Test site: made-up students only")).toBeVisible();
});

test("back, forward and reload keep their place", async ({ page, people }) => {
  await signedIn(page, people, "staff");
  await schoolClass(page, people, "Algebra 1");
  await page.reload();
  await press(page, link(page, "Algebra 1"));
  await expect(heading(page, "Algebra 1: Students")).toBeFocused();
  await press(page, page.getByRole("navigation", { name: "Class" }).getByRole("link", { name: "People" }));
  await expect(heading(page, "Algebra 1: Teachers and helpers")).toBeFocused();
  await page.goBack();
  await expect(heading(page, "Algebra 1: Students")).toBeFocused();
  await page.goBack();
  await expect(heading(page, "Your classes")).toBeFocused();
  await page.goForward();
  await expect(heading(page, "Algebra 1: Students")).toBeFocused();
  await page.reload();
  await expect(heading(page, "Algebra 1: Students")).toBeFocused();
  await page.goto("/class/nothing-here-at-all");
  await expect(page.getByRole("alert")).toContainText("isn't here");
});

test("rename, end and delete a class, without overwriting someone else's change", async ({
  page,
  people,
}, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, LONG_CLASS, ["Maya R."]);
  await page.goto(`/class/${made.id}/settings`);
  await expect(heading(page, /Class settings$/)).toBeFocused();
  await checkScreen(page, testInfo, "settings");

  // Someone else (a co-teacher, another tab) renames it first.
  await api(page, "PATCH", `classes/${made.id}`, { name: "Theirs", startsOn: null, endsOn: null, version: 1 });
  await type(page, page.getByLabel("Class name"), "Mine");
  await press(page, button(page, "Save"));
  await expect(page.getByRole("status").filter({ hasText: "Someone else changed this class." })).toBeVisible();
  await expect(page.getByLabel("Class name")).toHaveValue("Theirs");
  await expect(heading(page, /^Theirs/)).toBeVisible();
  await type(page, page.getByLabel("Class name"), "Mine");
  await press(page, button(page, "Save"));
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(heading(page, /^Mine/)).toBeVisible();

  const download = page.waitForEvent("download");
  await press(page, button(page, "Download the class list"));
  expect((await download).suggestedFilename()).toBe("class-list.csv");

  await press(page, button(page, "End the class"));
  const ending = page.getByRole("dialog", { name: "End this class?" });
  await expect(ending.getByRole("button", { name: "Keep it" })).toBeFocused();
  await checkScreen(page, testInfo, "end-class");
  await press(page, ending.getByRole("button", { name: "End the class" }));
  await expect(page.getByText("This class has ended, so it can only be read.")).toBeVisible();
  await expect(link(page, "Add students")).toHaveCount(0);
  await checkScreen(page, testInfo, "ended-class");

  await press(page, link(page, "Class settings"));
  await expect(page.getByLabel("Class name")).toHaveCount(0);
  await press(page, button(page, "Delete the class"));
  const deleting = page.getByRole("dialog", { name: "Delete this class?" });
  await expect(deleting).toContainText("class work, supports, goals and reports");
  await checkScreen(page, testInfo, "delete-class");
  await press(page, deleting.getByRole("button", { name: "Delete the class" }));
  await expect(heading(page, "Your classes")).toBeFocused();
  await expect(page.getByRole("note")).toContainText("Class deleted.");
  await expect(page.getByText("No classes yet.")).toBeVisible();
});
