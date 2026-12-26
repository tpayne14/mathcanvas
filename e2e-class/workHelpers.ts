// Work with question boxes on its board, for the student's work specs: made on the teacher's board like a person would,
// its settings set, and given to a class.
import type { Page } from "@playwright/test";
import { openAddMenu } from "../e2e/helpers";
import type { Settings } from "../shared/questions";
import { api, button, expect, heading, press, type, type GivenWork } from "./helpers";

export async function giveWithBoxes(
  page: Page,
  classId: string,
  {
    title,
    questions,
    settings = {},
    studentIds,
    change,
  }: {
    title: string;
    questions: { prompt: string; answer: string }[];
    settings?: Partial<Settings>;
    studentIds?: string[];
    /** Turns a question made on the board (a number one) into another kind, before the work is given. */
    change?: (questions: object[], keys: Record<string, object>) => void;
  },
): Promise<GivenWork> {
  await page.goto("/class/assignments");
  await expect(heading(page, "Assignments")).toBeFocused();
  await press(page, button(page, "New assignment"));
  const dialog = page.getByRole("dialog", { name: "New assignment" });
  await type(page, dialog.getByRole("textbox", { name: "Title" }), title);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/class\/assignment\//);
  const id = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
  for (const q of questions) {
    const search = await openAddMenu(page);
    await search.fill("Number or equation");
    await page.keyboard.press("Enter");
    const form = page.getByRole("dialog", { name: "New question" });
    await type(page, form.getByRole("textbox", { name: "Question" }), q.prompt);
    await type(page, form.getByRole("textbox", { name: "Right answer" }), q.answer);
    await press(page, form.getByRole("button", { name: "Save", exact: true }));
    await expect(form).toBeHidden();
  }
  await expect(page.getByRole("region", { name: /^Question \d$/ })).toHaveCount(questions.length);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByTestId("save-status")).toContainText("Questions saved online. Board: Saved online.", {
    timeout: 20_000,
  });
  await page.keyboard.press("Escape");
  // Out of the board, so nothing of it writes over the settings.
  await page.goto("/class");
  if (Object.keys(settings).length || change) {
    const now = await api<{ title: string; settings: Settings; questions: unknown[]; version: number }>(
      page,
      "GET",
      `assignments/${id}`,
    );
    const { keys } = await api<{ keys: unknown }>(page, "GET", `assignments/${id}/key`);
    change?.(now.questions as object[], keys as Record<string, object>);
    await api(page, "PATCH", `assignments/${id}`, {
      title: now.title,
      settings: { ...now.settings, ...settings },
      questions: now.questions,
      keys,
      version: now.version,
    });
  }
  await api(page, "POST", `assignments/${id}/give`, {
    classId,
    ...(studentIds && { studentIds }),
    leaveOut: {},
    due: null,
  });
  const given = (await api<{ given: { id: string; title: string }[] }>(page, "GET", `classes/${classId}/given`)).given;
  return { assignmentId: id, givenId: given.find((g) => g.title === title)!.id };
}
