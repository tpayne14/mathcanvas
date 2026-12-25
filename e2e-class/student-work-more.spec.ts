// A student's work, the rest (handoff step Q3): work sent back, and a test's calculator and hints. By role and name.
import type { Page } from "@playwright/test";
import { api, button, expect, link, schoolClass, setSupports, signedIn, signedInStudent, test } from "./helpers";
import { giveWithBoxes } from "./workHelpers";

const card = (page: Page, n: number) => page.getByRole("region", { name: `Question ${n}`, exact: true });
const where = (page: Page) => page.getByRole("group", { name: "Your work" });
const commandBox = (page: Page) => page.getByRole("combobox", { name: "What would you like to do?" });
const objectCount = (page: Page) => page.locator("#canvas-region .mc-objects > [data-object-id]").count();

async function openWork(student: Page, title: string) {
  await link(student, new RegExp(`^(Open|Keep working on|Fix and hand in) ${title}`)).click();
  await expect(button(student, "Add object")).toBeEnabled({ timeout: 30_000 });
  await expect(card(student, 1)).toBeVisible();
}

async function draw(page: Page) {
  await button(page, "Shapes").click();
  const box = (await page.locator("#canvas-region").boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 200, { steps: 5 });
  await page.mouse.up();
}

/** Types into the command box and presses Enter. */
async function say(page: Page, text: string) {
  await commandBox(page).fill(text);
  await page.keyboard.press("Enter");
}

async function goHome(page: Page) {
  await button(page, "Menu").click();
  await button(page, "My work").click();
}

test("work sent back can be changed again, and Hand in again asks first", async ({ page, people, browser }) => {
  test.setTimeout(240_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const given = await giveWithBoxes(page, made.id, {
    title: "Sums",
    questions: [{ prompt: "What is two and three?", answer: "5" }],
    settings: { changeAfterHandIn: false },
  });
  const { student } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);
  await openWork(student, "Sums");
  await button(student, "Hand in").click();
  await student.getByRole("dialog", { name: "Hand in now?" }).getByRole("button", { name: "Yes, hand in" }).click();
  await expect(where(student)).toContainText("Handed in. You can look but not change it.", { timeout: 20_000 });
  const locked = await objectCount(student);
  await draw(student);
  expect(await objectCount(student)).toBe(locked);

  // The teacher sends it back.
  const workId = new URL(student.url()).pathname.split("/").pop()!;
  await api(page, "POST", `work/${workId}/return`);
  const detail = await api<{ students: { status: string }[] }>(page, "GET", `given/${given.givenId}`);
  expect(detail.students).toEqual([expect.objectContaining({ status: "returned" })]);

  await student.reload();
  await expect(card(student, 1)).toBeVisible({ timeout: 30_000 });
  await expect(where(student)).toContainText("Sent back to fix", { timeout: 20_000 });
  await expect(button(student, "Hand in again")).toBeVisible();
  const before = await objectCount(student);
  await draw(student);
  expect(await objectCount(student)).toBe(before + 1);

  await button(student, "Hand in again").click();
  const dialog = student.getByRole("dialog", { name: "Hand in now?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Not yet" }).click();
  await expect(where(student)).toContainText("Sent back to fix");
  await button(student, "Hand in again").click();
  await student.getByRole("dialog", { name: "Hand in now?" }).getByRole("button", { name: "Yes, hand in" }).click();
  await expect(where(student)).toContainText("Handed in", { timeout: 20_000 });
  await expect(where(student)).not.toContainText("Sent back");

  await goHome(student);
  await expect(student.getByRole("listitem").filter({ hasText: "Sums" })).toContainText("Handed in");
  const after = await api<{ students: { status: string }[] }>(page, "GET", `given/${given.givenId}`);
  expect(after.students).toEqual([expect.objectContaining({ status: "handed_in" })]);
});

test("a test without the calculator or hints refuses them; the profile gives them; practice always has them", async ({
  page,
  people,
  browser,
}) => {
  test.setTimeout(300_000);
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const maya = made.students[0]!;
  await setSupports(page, maya.id, 1);
  const questions = [{ prompt: "What is two and three?", answer: "5" }];
  await giveWithBoxes(page, made.id, {
    title: "Unit test",
    questions,
    settings: { check: "later", test: { shuffle: false, numbers: false, minutes: null } },
  });
  await giveWithBoxes(page, made.id, { title: "Practice sums", questions });
  const { student } = await signedInStudent(browser, page, people, made.id, maya.id);

  // A test with neither: not in the + menu, and said or typed it is refused, kindly.
  await openWork(student, "Unit test");
  await button(student, "Add object").click();
  await expect(student.getByRole("option", { name: "Calculator" })).toHaveCount(0);
  await student.keyboard.press("Escape");
  const none = await objectCount(student);
  await say(student, "add a calculator");
  await expect(student.getByText("Your teacher turned the calculator off for this test.").first()).toBeVisible();
  await say(student, "calculate 3 times 4");
  await expect(student.getByText("Your teacher turned the calculator off for this test.").first()).toBeVisible();
  expect(await objectCount(student)).toBe(none);
  // Hints: an X-box can be made, but its hint is not given.
  await say(student, "make an x box for x squared plus 5x plus 6");
  await expect.poll(() => objectCount(student)).toBe(none + 1);
  await say(student, "x box hint");
  await expect(student.getByText("Your teacher turned hints off for this test.").first()).toBeVisible();

  // The profile gives both: the calculator is offered and the hint given.
  await setSupports(page, maya.id, 1, { calculator: true, hints: true });
  await student.reload();
  await expect(card(student, 1)).toBeVisible({ timeout: 30_000 });
  await button(student, "Add object").click();
  await expect(student.getByRole("option", { name: "Calculator" })).toBeVisible();
  await student.keyboard.press("Escape");
  await say(student, "x box hint");
  await expect(student.getByText(/Multiply the number in front of x²/).first()).toBeVisible();
  const some = await objectCount(student);
  await say(student, "add a calculator");
  await expect.poll(() => objectCount(student)).toBe(some + 1);

  // Practice is not a test: the calculator is there whatever the profile says.
  await setSupports(page, maya.id, 1);
  await goHome(student);
  await openWork(student, "Practice sums");
  await button(student, "Add object").click();
  await expect(student.getByRole("option", { name: "Calculator" })).toBeVisible();
  await student.keyboard.press("Escape");
  const practice = await objectCount(student);
  await say(student, "add a calculator");
  await expect.poll(() => objectCount(student)).toBe(practice + 1);
});
