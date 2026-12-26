// Keeping, deleting and licenses (handoff step K1c): the owner switching a license on and off, a read-only class and
// its download, the year-end warnings, the access log, reopening a class and deleting one's account. Made-up people
// and students only.
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import type { BenchSet } from "../server/test/bench/types";
import {
  api,
  button,
  checkScreen,
  expect,
  heading,
  link,
  otherBrowser,
  press,
  schoolClass,
  signedIn,
  test,
  type,
} from "./helpers";
import { giveWithBoxes } from "./workHelpers";

const STUDENTS = ["Wrenna Okafor", "Tobiah Marsh"];

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), press(page, button(page, "Download the class"))]);
  const files = unzipSync(new Uint8Array(await readFile((await file.path())!)));
  return { name: file.suggestedFilename(), files };
}

/** The owner, in a browser of their own, ends every license of this set's school. */
async function endSchoolLicense(page: Page, owner: Page, set: BenchSet) {
  await owner.goto("/class/licenses");
  await expect(heading(owner, "Licenses")).toBeFocused();
  await type(owner, owner.getByLabel("Find a school"), set.school.name);
  await press(owner, button(owner, /^End it for the license/));
  await press(owner, owner.getByRole("dialog").getByRole("button", { name: "End it" }));
  await expect(owner.getByRole("status")).toContainText("Ended the license");
}

test("a license ended by the owner leaves the class read-only, with words, and downloadable", async ({
  page,
  browser,
  people,
}, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra One", STUDENTS);
  await giveWithBoxes(page, made.id, {
    title: "Linear equations",
    questions: [{ prompt: "What is x if 2x = 8?", answer: "4" }],
  });
  const { other: owner, close } = await otherBrowser(browser, page, people, "owner");
  await endSchoolLicense(page, owner, people);
  await checkScreen(owner, testInfo, "licenses");

  await page.goto(`/class/${made.id}`);
  await expect(heading(page, "Algebra One")).toBeFocused();
  await expect(page.getByText(/so this class is read-only: nothing in it can be changed/)).toBeVisible();
  const add = button(page, "Add students");
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).toHaveAccessibleDescription(/read-only/);
  await checkScreen(page, testInfo, "read-only-students");

  const { name, files } = await download(page);
  expect(name).toBe("Algebra One - MathCanvas.zip");
  const names = Object.keys(files);
  expect(names).toContain("class-list.csv");
  expect(names).toContain("marks.csv");
  for (const student of STUDENTS) {
    expect(strFromU8(files["class-list.csv"]!)).toContain(student);
    expect(strFromU8(files["marks.csv"]!)).toContain(student);
    expect(names).toContain(`work/${student}/Linear equations - answers.txt`);
  }
  expect(strFromU8(files["work/Tobiah Marsh/Linear equations - answers.txt"]!)).toContain("What is x if 2x = 8?");
  // Their board, as a picture (a PNG, with the question box on it).
  for (const student of STUDENTS) {
    const picture = files[`work/${student}/Linear equations.png`];
    expect(picture, names.join()).toBeTruthy();
    expect([...picture!.slice(1, 4)]).toEqual([...Buffer.from("PNG")]);
  }
  expect(names).not.toContain("not-included.txt");
  await expect(page.getByRole("dialog")).toContainText("Downloaded Algebra One - MathCanvas.zip.");
  await checkScreen(page, testInfo, "download-done");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Close" }).last());

  // The download is in the class's log.
  await press(page, link(page, "Access log"));
  await expect(page.getByRole("list", { name: "Access log" })).toContainText("downloaded Algebra One");
  await checkScreen(page, testInfo, "access-log");

  // Changes are off elsewhere too; deleting is still on.
  await press(page, link(page, "Class settings"));
  await expect(button(page, "Save")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "End the class")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Delete the class")).not.toHaveAttribute("aria-disabled", "true");
  await checkScreen(page, testInfo, "read-only-settings");

  // The owner switches a license on again, with keys only; the teacher can make a class.
  await press(owner, button(owner, /^Switch a license on for/));
  const dialog = owner.getByRole("form", { name: /^Switch a license on/ });
  await dialog.getByLabel("First day").fill("2020-01-01");
  await dialog.getByLabel("Last day").fill("2999-12-31");
  await checkScreen(owner, testInfo, "license-form");
  await press(owner, dialog.getByRole("button", { name: "Save" }));
  await expect(owner.getByRole("status")).toContainText("Saved the license");
  await close();

  await page.goto("/class/new");
  await type(page, page.getByLabel("Class name"), "Geometry");
  await press(page, button(page, "Make the class"));
  await expect(heading(page, "Geometry")).toBeFocused();
});

test("a teacher downloads one student's record, and it is in the log", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra One", STUDENTS);
  await giveWithBoxes(page, made.id, {
    title: "Linear equations",
    questions: [{ prompt: "What is x if 2x = 8?", answer: "4" }],
  });
  await page.goto(`/class/${made.id}`);
  await press(page, button(page, "Actions for Tobiah Marsh"));
  await press(page, button(page, "Download their record"));
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("The download is written in the access log.");
  await checkScreen(page, testInfo, "record-ask");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    press(page, dialog.getByRole("button", { name: "Download", exact: true })),
  ]);
  expect(file.suggestedFilename()).toBe("Tobiah Marsh - Algebra One - MathCanvas.zip");
  const files = unzipSync(new Uint8Array(await readFile((await file.path())!)));
  const names = Object.keys(files);
  expect(names).toEqual(
    expect.arrayContaining([
      "supports.txt",
      "marks.csv",
      "work/Linear equations - answers.txt",
      "work/Linear equations.png",
    ]),
  );
  for (const [path, bytes] of Object.entries(files)) {
    expect(path).not.toContain("Wrenna");
    if (!path.endsWith(".png")) expect(strFromU8(bytes), path).not.toContain("Wrenna");
  }
  await expect(dialog).toContainText("Downloaded Tobiah Marsh - Algebra One - MathCanvas.zip.");
  await checkScreen(page, testInfo, "record-done");
  await press(page, dialog.getByRole("button", { name: "Close" }).last());

  await press(page, link(page, "Access log"));
  await expect(page.getByRole("list", { name: "Access log" })).toContainText("downloaded Tobiah Marsh");
});

test("a school admin sees the license and the school's access log", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "admin");
  await press(page, link(page, people.school.name));
  await expect(page.getByText("The license is live until December 31, 2999.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Access log" })).toBeVisible();
  await expect(page.getByText("Nothing in the log yet.")).toBeVisible();
  await checkScreen(page, testInfo, "school-license");
});

for (const [date, heading_] of [
  ["2027-08-02", "Classes are deleted soon"],
  ["2027-08-25", "Last week: classes are deleted within days"],
] as const) {
  test(`the year-end warning on ${date}`, async ({ page, people }, testInfo) => {
    await signedIn(page, people, "staff");
    const made = await schoolClass(page, people, "Algebra One", STUDENTS);
    const at = new Date(`${date}T12:00:00`);
    await page.clock.setFixedTime(at);
    await page.context().setExtraHTTPHeaders({
      "x-bench-set": String(people.set),
      "x-bench-address": `10.77.${people.set}.1`,
      "x-bench-now": String(at.getTime()),
    });
    await page.goto("/class");
    const warning = page.getByRole("region", { name: heading_ });
    await expect(warning).toContainText("deleted on August 31, 2027");
    await expect(warning.getByRole("link", { name: "Download Algebra One" })).toBeVisible();
    await checkScreen(page, testInfo, "warning-list");
    await press(page, warning.getByRole("link", { name: "Download Algebra One" }));
    await expect(heading(page, "Algebra One")).toBeFocused();
    await expect(page.getByRole("region", { name: heading_ })).toContainText("This class is deleted");
    await checkScreen(page, testInfo, "warning-class");
    await press(page, button(page, "Hide for today"));
    await expect(page.getByRole("region", { name: heading_ })).toHaveCount(0);
    // Put away for the day only: the next day it is back.
    await page.clock.setFixedTime(new Date(at.getTime() + 86_400_000));
    await page.goto(`/class/${made.id}`);
    await expect(page.getByRole("region", { name: heading_ })).toBeVisible();
  });
}

test("an ended class can be reopened", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra One", STUDENTS);
  await api(page, "POST", `classes/${made.id}/end`, { version: made.version });
  await page.goto(`/class/${made.id}/settings`);
  await press(page, button(page, "Reopen the class"));
  await checkScreen(page, testInfo, "reopen");
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Reopen it" }));
  await expect(heading(page, "Algebra One")).toBeFocused();
  await expect(page.getByRole("note")).toContainText("The class is open again.");
  await expect(link(page, "Add students")).toBeVisible();
});

test("the only teacher of a class is refused, and can delete their account after", async ({
  page,
  people,
}, testInfo) => {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra One", STUDENTS);
  await press(page, button(page, "Your account"));
  await press(page, link(page, "Delete my account…"));
  await expect(heading(page, "Delete my account")).toBeFocused();
  await checkScreen(page, testInfo, "delete-account");
  const submit = button(page, "Delete my account");
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  await type(page, page.getByLabel("Type DELETE to confirm"), "DELETE");
  await press(page, submit);
  await expect(page.getByRole("alert")).toContainText("you are the only teacher of a class");
  await expect(link(page, "Add a co-teacher to Algebra One")).toBeVisible();
  await checkScreen(page, testInfo, "delete-refused");

  await api(page, "DELETE", `classes/${made.id}`);
  await press(page, submit);
  await expect(page.getByRole("note")).toContainText("Your account is deleted.");
  await expect(link(page, "Sign in with Google")).toBeVisible();
});
