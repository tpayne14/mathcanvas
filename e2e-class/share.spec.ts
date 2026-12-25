// Share links and the ready-made set (handoff step Q4d): a teacher adds a draft assignment, shares a copy by a link,
// another teacher takes it, sharing stops; the token never stays in the address; students can't use it.
import type { Page } from "@playwright/test";
import * as Y from "yjs";
import { decodeUpdates } from "../shared/boards";
import {
  api,
  button,
  checkScreen,
  expect,
  heading,
  link,
  press,
  schoolClass,
  signedIn,
  signedInStudent,
  test,
} from "./helpers";

const SET = "Draft: Two-step equations";

/** Adds one of the ready-made set, and answers its id. */
async function addReady(page: Page, title = SET) {
  await page.goto("/class/assignments");
  await expect(heading(page, "Assignments")).toBeFocused();
  await press(page, button(page, "Start from a ready-made set"));
  const dialog = page.getByRole("dialog", { name: "Start from a ready-made set" });
  await press(page, dialog.getByRole("button", { name: `Add to my assignments for ${title}`, exact: true }));
  await expect(dialog).toBeHidden();
  await press(page, link(page, title));
  await expect(page).toHaveURL(/\/class\/assignment\/[^/]+$/);
  await expect(button(page, "Shapes")).toBeEnabled({ timeout: 30_000 });
  return new URL(page.url()).pathname.split("/").pop()!;
}

interface Read {
  boardId: string;
  title: string;
  questions: { id: string; prompt: string }[];
}

/** What a board holds, as the server has it. */
async function boardOf(page: Page, boardId: string) {
  const bytes = await page.evaluate(async (path) => {
    const reply = await fetch(path);
    return [...new Uint8Array(await reply.arrayBuffer())];
  }, `/api/boards/${boardId}/updates`);
  const doc = new Y.Doc();
  for (const update of decodeUpdates(new Uint8Array(bytes)).updates) Y.applyUpdate(doc, update.data);
  return doc.getMap("objects").toJSON() as Record<string, { type: string; questionId?: string }>;
}

/** Makes the link from the assignment's settings, and answers it. */
async function makeLink(page: Page, assignmentId: string) {
  await page.goto(`/class/assignment/${assignmentId}/settings`);
  await expect(heading(page, /Assignment settings/)).toBeFocused();
  await press(page, button(page, "Share a copy"));
  const dialog = page.getByRole("dialog", { name: "Share a copy" });
  await expect(dialog).toContainText("Nothing about your students goes with it.");
  await press(page, dialog.getByRole("button", { name: "Make a link" }));
  const field = dialog.getByRole("textbox", { name: "Share link" });
  await expect(field).toHaveValue(/\/class\/copy#[A-Za-z0-9_-]{43}$/);
  return { dialog, field, url: await field.inputValue() };
}

test("a ready-made assignment has its questions, each with a box on its board", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "staff");
  const id = await addReady(page);
  const made = await api<Read>(page, "GET", `assignments/${id}`);
  expect(made.title).toBe(SET);
  expect(made.questions).toHaveLength(6);
  await expect
    .poll(async () =>
      Object.values(await boardOf(page, made.boardId))
        .map((o) => o.questionId)
        .sort(),
    )
    .toEqual(made.questions.map((q) => q.id).sort());
  await expect(button(page, "Check the questions")).toBeHidden();

  await page.goto("/class/assignments");
  await press(page, button(page, "Start from a ready-made set"));
  await checkScreen(page, testInfo, "ready-made-set");
});

test("another teacher takes a copy by the link, until sharing stops", async ({
  browser,
  context,
  page,
  people,
}, testInfo) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signedIn(page, people, "staff");
  const id = await addReady(page);
  const mine = await api<Read>(page, "GET", `assignments/${id}`);
  const { dialog, url } = await makeLink(page, id);
  await press(page, dialog.getByRole("button", { name: "Copy link" }));
  await expect(dialog).toContainText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await checkScreen(page, testInfo, "share-dialog");
  const token = url.split("#")[1]!;

  // A second teacher, with a space of their own, in a browser of their own: not signed in yet.
  const other = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-bench-set": String(people.set), "x-bench-address": `10.77.${people.set}.1` },
  });
  const theirs = await other.newPage();
  const asked: string[] = [];
  theirs.on("request", (request) => asked.push(request.url()));
  await theirs.goto(url);
  await expect(heading(theirs, "Sign in to MathCanvas classes")).toBeFocused();
  expect(theirs.url()).not.toContain(token);
  await press(theirs, link(theirs, "Sign in with Google"));
  await press(theirs, link(theirs, `Sign in as ${people.people.teacher.person.name}`));
  await expect(heading(theirs, "Copy a shared assignment")).toBeFocused();
  expect(theirs.url()).not.toContain(token);
  await checkScreen(theirs, testInfo, "copy-page");
  await press(theirs, button(theirs, "Make my copy"));
  await expect(theirs).toHaveURL(/\/class\/assignment\/[^/]+$/);
  await expect(button(theirs, "Shapes")).toBeEnabled({ timeout: 30_000 });
  expect(await theirs.evaluate(() => sessionStorage.getItem("mathcanvas-share-link"))).toBeNull();
  // The token went in a body alone.
  expect(asked.filter((address) => address.includes(token) && !address.startsWith(url))).toEqual([]);

  const copyId = new URL(theirs.url()).pathname.split("/").pop()!;
  const copy = await api<Read>(theirs, "GET", `assignments/${copyId}`);
  expect(copy.title).toBe(`${SET} (copy)`);
  expect(copy.questions).toEqual(mine.questions);
  expect(copy.boardId).not.toBe(mine.boardId);
  expect(await boardOf(theirs, copy.boardId)).toEqual(await boardOf(page, mine.boardId));
  await expect(button(theirs, "Check the questions")).toBeHidden();

  await press(page, dialog.getByRole("button", { name: "Stop sharing" }));
  await expect(dialog).toContainText("The link no longer works.");

  await theirs.goto(url);
  await expect(heading(theirs, "Copy a shared assignment")).toBeFocused();
  expect(theirs.url()).not.toContain(token);
  await press(theirs, button(theirs, "Make my copy"));
  await expect(theirs.getByRole("alert")).toContainText("This link doesn't work.");
  await expect(button(theirs, "Make my copy")).toBeHidden();
  expect(await theirs.evaluate(() => sessionStorage.getItem("mathcanvas-share-link"))).toBeNull();
  await other.close();
});

test("a signed-in student can't use a share link", async ({ browser, page, people }) => {
  await signedIn(page, people, "staff");
  const assignment = await api<{ id: string }>(page, "POST", "assignments", {
    organizationId: people.school.id,
    title: "Shared one",
    questions: [{ id: "question-one-abcd", type: "number", prompt: "?" }],
    keys: { "question-one-abcd": { answer: "1" } },
  });
  const { token } = await api<{ token: string }>(page, "POST", `assignments/${assignment.id}/share`);
  const made = await schoolClass(page, people, "Share class", ["Sam S."]);
  const { student, context } = await signedInStudent(browser, page, people, made.id, made.students[0]!.id);

  await student.goto(`/class/copy#${token}`);
  await expect(heading(student, "Sign in to MathCanvas classes")).toBeFocused();
  expect(student.url()).not.toContain(token);
  await expect(button(student, "Make my copy")).toBeHidden();
  const status = await student.evaluate(
    async (body) =>
      (await fetch("/api/shared/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body }))
        .status,
    JSON.stringify({ token, organizationId: people.school.id }),
  );
  expect(status).toBe(404);
  await context.close();
});
