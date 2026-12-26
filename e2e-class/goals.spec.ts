// Students' goals and reports (handoff step R1c): a goal with linked questions, points from marked work and typed, the
// graph, the aide, the report with and without its format switch, its four outputs, keyboard only, and each screen
// checked. Found by role and name, with made-up students.
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import type { BenchSet } from "../server/test/bench/types";
import {
  api,
  button,
  checkScreen,
  expect,
  giveWork,
  heading,
  link,
  LONG_NAME,
  otherBrowser,
  press,
  schoolClass,
  signedIn,
  signedInStudent,
  tabTo,
  test,
  type,
} from "./helpers";

const NAMES = [LONG_NAME, "Ben K."];
const QUESTIONS = [
  { prompt: "What is one and one?", answer: "2" },
  { prompt: "What is two and two?", answer: "4" },
  { prompt: "What is three and three?", answer: "6" },
];

const status = (page: Page) => page.getByRole("status").filter({ hasText: /Copied|Downloaded|Opening/ });

/** A class with two students, work given to them, and a percent goal for the first (made by the server). */
async function setUp(page: Page, people: BenchSet, { goal = true } = {}) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", NAMES);
  const student = made.students[0]!;
  const given = await giveWork(page, people, made.id, { title: "Sums", questions: QUESTIONS });
  const body = {
    text: "Add small numbers correctly",
    measure: { kind: "percent" },
    start: { value: 20, at: "2026-07-02" },
    target: { value: 80, by: "2027-06-30" },
    notes: "",
  };
  const goalId = goal ? (await api<{ id: string }>(page, "POST", `students/${student.id}/goals`, { body })).id : "";
  return { made, student, given, goalId };
}

const goalPath = (classId: string, studentId: string, goalId: string) =>
  `/class/${classId}/goals/${studentId}/${goalId}`;

test("a goal gets points from linked questions that are marked, and from typing; the graph says the numbers", async ({
  page,
  people,
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const { made, student, given } = await setUp(page, people, { goal: false });

  // Make the goal in the screens.
  await page.goto(`/class/${made.id}`);
  await link(page, "Goals").click();
  await expect(heading(page, /Algebra 1/)).toBeVisible();
  await button(page, "Add a goal").click();
  const dialog = page.getByRole("dialog", { name: "Add a goal" });
  await dialog.getByRole("combobox", { name: "Student" }).selectOption({ label: LONG_NAME });
  await dialog.getByRole("textbox", { name: "Goal" }).fill("Add small numbers correctly");
  await dialog.getByRole("textbox", { name: "Starting point" }).fill("20");
  await dialog.getByRole("textbox", { name: "Target" }).fill("80");
  await dialog.getByLabel("Reach it by").fill("2027-06-30");
  await button(page, "Save the goal").click();
  await expect(heading(page, `${LONG_NAME}: Goal`)).toBeVisible();

  // Link two of the given work's questions.
  await button(page, "Link questions").click();
  const linking = page.getByRole("dialog", { name: "Link questions" });
  await linking.getByRole("combobox", { name: "Work" }).selectOption({ index: 1 });
  await linking.getByRole("checkbox", { name: /^Question 1:/ }).check();
  await linking.getByRole("checkbox", { name: /^Question 2:/ }).check();
  await button(page, "Link them").click();
  const linked = page.getByRole("list", { name: "Linked questions" });
  await expect(linked.getByRole("listitem")).toHaveCount(2);
  await expect(linked).toContainText("Sums, question 2: What is two and two?");

  // The student answers one right and one wrong.
  const detail = await api<{ students: { workId: string; studentId: string }[] }>(
    page,
    "GET",
    `given/${given.givenId}`,
  );
  const workId = detail.students.find((s) => s.studentId === student.id)!.workId;
  const signed = await signedInStudent(browser, page, people, made.id, student.id);
  await api(signed.student, "POST", `work/${workId}/open`);
  const now = Date.now();
  await api(signed.student, "POST", `work/${workId}/hand-in`, {
    id: `handin-${workId}`.slice(0, 40),
    round: 1,
    deviceAt: now,
    sentAt: now,
    answers: ["2", "5", "6"].map((text, i) => ({
      id: `entry-${i + 1}-${workId}`.slice(0, 40),
      questionId: `question-${i + 1}-abcd`,
      answer: { text },
      check: false,
      deviceAt: now,
      n: i,
    })),
  });
  await signed.context.close();

  // The teacher marks the wrong one, with a comment.
  await page.goto(`/class/${made.id}/work/${workId}`);
  const second = page.getByRole("region", { name: "Question 2" });
  await second.getByRole("radio", { name: "Not yet" }).check();
  await second.getByRole("textbox", { name: "Comment" }).fill("Count on your fingers.");
  await expect(page.getByRole("status").filter({ hasText: "All marks saved." })).toBeVisible();

  await page.goto(`/class/${made.id}/goals`);
  await page.getByRole("link", { name: /Open .*Add small numbers/ }).click();
  const points = page.getByRole("table", { name: "Data points, newest first" });
  await expect(points.getByRole("row")).toHaveCount(3);
  await expect(points).toContainText("100% correct (1 out of 1)");
  await expect(points).toContainText("0% correct (0 out of 1)");
  await expect(points).toContainText("A question");

  // A point typed in: 4 of 5.
  await page.getByRole("textbox", { name: "Number right" }).fill("4");
  await page.getByRole("textbox", { name: "Out of" }).fill("5");
  await page.getByRole("textbox", { name: "Note" }).fill("Exit ticket");
  await button(page, "Add the point").click();
  await expect(points.getByRole("row")).toHaveCount(4);
  await expect(points).toContainText("80% correct (4 out of 5)");

  const graph = page.getByRole("region", { name: "Graph" });
  await expect(graph.getByRole("img", { name: /Progress: Percent correct/ })).toBeVisible();
  await expect(graph).toContainText("100% correct");
  await expect(graph).toContainText("80% correct");
  await expect(graph).toContainText("The goal line goes from 20% correct on");
  await expect(graph).toContainText("to 80% correct on June 30, 2027.");
  await checkScreen(page, testInfo, "goal");

  // Change and remove a typed point.
  await page.getByRole("button", { name: /^Change the point of .*80% correct/ }).click();
  const changing = page.getByRole("dialog", { name: "Change a data point" });
  await changing.getByRole("textbox", { name: "Number right" }).fill("5");
  await changing.getByRole("button", { name: "Save" }).click();
  await expect(points).toContainText("100% correct (5 out of 5)");
  await page.getByRole("button", { name: /^Remove the point of .*\(5 out of 5\)/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove it" }).click();
  await expect(points.getByRole("row")).toHaveCount(3);

  // The report takes the teacher's comment and the wrong answer from the marked work.
  await link(page, "Make a report").click();
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview).toContainText("Sums: Count on your fingers.");
  await page.getByRole("checkbox", { name: "Common mistakes" }).check();
  await expect(preview).toContainText("“5” to “What is two and two?”: 1 time");
  await link(page, "Back to the goal").click();

  // Unlinking takes that question's point away.
  await page.getByRole("button", { name: /^Unlink Sums, question 2/ }).click();
  await expect(points.getByRole("row")).toHaveCount(2);

  await page.goto(`/class/${made.id}/goals`);
  await expect(page.getByRole("list", { name: `${LONG_NAME}'s goals` })).toContainText("Goal met");
  await checkScreen(page, testInfo, "goals-tab");
});

test("an aide adds a data point but makes no goal", async ({ page, people, browser }) => {
  test.setTimeout(240_000);
  const { made, student, goalId } = await setUp(page, people);
  await api(page, "POST", `classes/${made.id}/staff`, { email: people.people.aide.person.email, role: "aide" });
  const { other: aide, close } = await otherBrowser(browser, page, people, "aide");
  await aide.goto(`/class/${made.id}/goals`);
  await expect(aide.getByRole("list", { name: `${LONG_NAME}'s goals` })).toBeVisible();
  await expect(button(aide, "Add a goal")).toHaveCount(0);
  await aide.goto(goalPath(made.id, student.id, goalId));
  for (const name of ["Change the goal", "End the goal", "Delete the goal", "Link questions"])
    await expect(button(aide, name)).toHaveCount(0);
  await aide.getByRole("textbox", { name: "Number right" }).fill("1");
  await aide.getByRole("textbox", { name: "Out of" }).fill("2");
  await button(aide, "Add the point").click();
  await expect(aide.getByRole("table", { name: "Data points, newest first" })).toContainText("50% correct");

  // The server refuses a goal too.
  const reply = await aide.evaluate(async (path) => {
    const body = {
      text: "No",
      measure: { kind: "percent" },
      start: { value: 0, at: "2027-01-01" },
      target: { value: 1, by: "2027-02-01" },
      notes: "",
    };
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    });
    return response.status;
  }, `/api/students/${student.id}/goals`);
  expect(reply).toBe(404);
  await close();
});

test("a report: the format switch, the preview, print, copy, Word and CSV", async ({
  page,
  people,
  context,
}, testInfo) => {
  test.setTimeout(240_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { made, student, goalId } = await setUp(page, people);
  const at = (day: number) => new Date(2026, 9, day, 12).getTime();
  for (const [day, value] of [
    [1, 2],
    [15, 4],
  ] as const)
    await api(page, "POST", `students/${student.id}/goals/${goalId}/points`, {
      at: at(day),
      body: { value, outOf: 5 },
    });
  await page.goto(goalPath(made.id, student.id, goalId));
  await link(page, "Make a report").click();
  await expect(heading(page, `${LONG_NAME}: Report`)).toBeFocused();
  await button(page, "This year").click();
  const format = page.getByRole("switch", { name: /Format as/ });
  await expect(format).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("heading", { name: "Progress report" })).toBeVisible();
  await expect(button(page, "Copy text")).not.toHaveAttribute("aria-disabled", "true");

  /** Everything on the screen but the switch itself, which is where those letters are offered. */
  const everywhere = () =>
    page.evaluate(() => {
      const copy = document.body.cloneNode(true) as HTMLElement;
      copy.querySelector("[data-report-format]")!.remove();
      return `${document.title}\n${copy.textContent}`;
    });
  expect(await everywhere()).not.toContain("IEP");
  await button(page, "Copy text").click();
  await expect(status(page)).toHaveText("Copied.");
  const plain = await page.evaluate(() => navigator.clipboard.readText());
  expect(plain).toContain("Progress report");
  expect(plain).toContain("80% correct");
  expect(plain).not.toContain("IEP");

  // A sentence of the teacher's own, and the mistakes and samples.
  await page.getByRole("textbox", { name: "Start sentence" }).fill("Ana began the year counting on fingers.");
  await page.getByRole("checkbox", { name: "Samples of work" }).first().check();
  await page.getByRole("checkbox", { name: /^Sums, given/ }).check();
  await expect(page.getByRole("region", { name: "Preview" })).toContainText("Sums, given");
  await expect(page.getByRole("region", { name: "Preview" })).toContainText("counting on fingers");
  await checkScreen(page, testInfo, "report");

  // Print: the report alone, in the print view.
  await page.evaluate(() => {
    window.print = () => {
      (window as unknown as { printed: string }).printed = document.getElementById("print-root")!.textContent!;
    };
  });
  await button(page, "Print or save as PDF").click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { printed?: string }).printed ?? ""))
    .toContain("counting on fingers");
  // On paper there is the report and nothing else of the page.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("print-root").getByRole("heading", { name: "Progress report" })).toBeVisible();
  await expect(button(page, "This year")).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  const word = page.waitForEvent("download");
  await button(page, "Word document").click();
  const docx = await word;
  expect(docx.suggestedFilename()).toBe("progress-report.docx");
  const bytes = await readFile(await docx.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  // The graph went in as a picture.
  expect(bytes.includes("word/media/")).toBe(true);

  const sheet = page.waitForEvent("download");
  await button(page, "CSV of the data").click();
  const csv = await sheet;
  expect(csv.suggestedFilename()).toBe("progress-data.csv");
  const lines = (await readFile(await csv.path(), "utf8")).split("\r\n");
  expect(lines[0]).toBe("\uFEFFDate,Result,Value,Recorded,Out of,Help,Seconds,Note,From");
  expect(lines[1]).toBe("2026-10-01,40% correct (2 out of 5),40,2,5,,,,Typed in");
  expect(lines[2]).toContain("2026-10-15,80% correct (4 out of 5),80,4,5");

  // If it can't be written to the access log, nothing is given out, and it says so.
  await page.route("**/goal-exports*", (route) =>
    route.fulfill({ status: 500, json: { error: { code: "internal" } } }),
  );
  let downloads = 0;
  page.on("download", () => downloads++);
  await button(page, "CSV of the data").click();
  await expect(page.getByRole("alert").filter({ hasText: "Something went wrong on our side" })).toBeVisible();
  expect(downloads).toBe(0);
  await page.unroute("**/goal-exports*");

  // The switch words and lays it out the other way, and only while the screen is open.
  await format.click();
  await expect(page.getByRole("heading", { name: "IEP progress report" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Preview" })).toContainText("Annual goal");
  await button(page, "Copy text").click();
  await expect(status(page)).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("IEP progress report");
  expect(
    await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href])),
  ).not.toMatch(/iep/i);
  await page.reload();
  await expect(format).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("heading", { name: "Progress report" })).toBeVisible();
  expect(await everywhere()).not.toContain("IEP");
});

test("with the keyboard alone: a goal made, a point added, a report copied", async ({ page, people, context }) => {
  test.setTimeout(240_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { made } = await setUp(page, people, { goal: false });
  await page.goto(`/class/${made.id}/goals`);
  await press(page, button(page, "Add a goal"));
  const dialog = page.getByRole("dialog", { name: "Add a goal" });
  // The list is by name: the second is the long one.
  await tabTo(page, dialog.getByRole("combobox", { name: "Student" }));
  await page.keyboard.press("ArrowDown");
  await type(page, dialog.getByRole("textbox", { name: "Goal" }), "Solve by hand");
  await type(page, dialog.getByRole("textbox", { name: "Starting point" }), "10");
  await type(page, dialog.getByRole("textbox", { name: "Target" }), "90");
  await tabTo(page, dialog.getByLabel("Reach it by"));
  await page.keyboard.type("06302027");
  await press(page, button(page, "Save the goal"));
  await expect(heading(page, `${LONG_NAME}: Goal`)).toBeFocused();
  await type(page, page.getByRole("textbox", { name: "Number right" }), "3");
  await type(page, page.getByRole("textbox", { name: "Out of" }), "4");
  await press(page, button(page, "Add the point"));
  await expect(page.getByRole("table", { name: "Data points, newest first" })).toContainText("75% correct");
  await press(page, link(page, "Make a report"));
  await expect(heading(page, `${LONG_NAME}: Report`)).toBeFocused();
  await press(page, button(page, "This quarter"));
  await press(page, button(page, "Copy text"));
  await expect(status(page)).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("75% correct");
});
