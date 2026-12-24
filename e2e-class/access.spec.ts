// Switch scanning and dwell on the student's pages (handoff step F2), with the board's own code: a student who can't
// use their hands for a mouse or keyboard can still type their code and sign out.
import type { Page } from "@playwright/test";
import {
  button,
  confirmNotice,
  expect,
  heading,
  newCode,
  schoolClass,
  signedIn,
  studentBrowser,
  test,
} from "./helpers";
import type { BenchSet } from "../server/test/bench/types";

async function student(page: Page, people: BenchSet, browser: import("@playwright/test").Browser, settings: object) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", ["Maya R."]);
  const code = await newCode(page, made.id, made.students[0]!.id);
  const device = await studentBrowser(browser, page, people);
  await device.context.addInitScript((values) => {
    if (!localStorage.getItem("mathcanvas-settings")) {
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: values, version: 25 }));
    }
  }, settings);
  await device.student.goto("/join");
  await expect(heading(device.student, "Join your class")).toBeFocused();
  return { ...device, code };
}

test("two switches reach every control, type into a box and sign in", async ({ page, people, browser }) => {
  const {
    student: s,
    context,
    code,
  } = await student(page, people, browser, {
    scanning: "two",
    scanKeyNext: " ",
    scanKeySelect: "Enter",
    typingKeys: "scan",
  });
  const label = s.getByTestId("scan-label");
  /** Moves the ring on until it is on `name`, then chooses it. */
  const choose = async (name: string) => {
    for (let i = 0; i < 40 && (await label.innerText()) !== name; i++) await s.keyboard.press(" ");
    await expect(label).toHaveText(name);
    await s.keyboard.press("Enter");
  };
  await s.keyboard.press("Enter");
  await choose("Page");
  await choose("Page, part 2");
  await choose("Your personal code");
  const box = s.getByLabel("Your personal code");
  await expect(box).toBeFocused();
  await choose("Keyboard");
  await expect(s.getByTestId("big-keyboard")).toBeVisible();
  await choose("On-screen keyboard");
  await choose("Letters, first row, part 2");
  await choose("q");
  await expect(box).toHaveValue("q");

  // The rest typed by the device, then the button chosen by switch.
  await box.fill(code);
  await s.evaluate(() => (document.activeElement as HTMLElement).blur());
  await choose("Page");
  await choose("Page, part 2");
  await choose("Join with my code");
  await expect(heading(s, "Before you start")).toBeVisible();
  await context.close();
});

test("dwell presses the controls, puts the cursor in a box and types", async ({ page, people, browser }) => {
  const { student: s, context, code } = await student(page, people, browser, { dwell: true, dwellMs: 500 });
  const rest = async (target: import("@playwright/test").Locator) => {
    await s.mouse.move(1, 1);
    await target.scrollIntoViewIfNeeded();
    await target.hover();
  };
  await rest(s.getByRole("radio", { name: "My own device" }));
  await expect(s.getByRole("radio", { name: "My own device" })).toBeChecked();
  const box = s.getByLabel("Your personal code");
  await rest(box);
  await expect(box).toBeFocused();
  await rest(s.getByTestId("dwell-typing-panel").getByRole("button", { name: "Keyboard" }));
  const keyboard = s.getByTestId("big-keyboard");
  await expect(keyboard).toBeVisible();
  await rest(keyboard.getByRole("button", { name: "q", exact: true }));
  await expect(box).toHaveValue("q");
  await box.fill(code);
  await s.keyboard.press("Enter");
  await confirmNotice(s);
  // The notice has a Sign out of its own: wait for the student's page.
  await expect(heading(s, "Hello, Maya R.")).toBeVisible();
  await rest(button(s, "Sign out"));
  await expect(heading(s, "Join your class")).toBeFocused();
  await context.close();
});
