// The free app and a board that holds question boxes (handoff step Q2a): it downloads none of src/class, sends
// nothing to /api, offers no questions, shows each box as a plain class question, keeps it as it is, and drops
// anything a file slips in beside the frame and the question's id.
import { readFile } from "node:fs/promises";
import { addSearch, boardObjects, chooseFromMenu, openAddMenu, openApp, openList, outlineItems } from "./helpers";
import { expect, test } from "./test";

test("a question box opens, moves, deletes and saves like any object, with nothing from the class area", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api") || pathname.startsWith("/assets/class-")) asked.push(pathname);
  });
  await openApp(page);
  const box = {
    id: "box-1",
    type: "question",
    position: { x: 100, y: 120 },
    size: { width: 440, height: 300 },
    questionId: "question-0001",
    label: "Question 1",
    prompt: "planted-words",
    key: { answer: "planted-key" },
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "questions.mathcanvas.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "mathcanvas",
        schemaVersion: 1,
        document: { schemaVersion: 1, objects: { "box-1": box }, order: ["box-1"] },
      }),
    ),
  });
  const drawn = page.locator('.mc-objects > [data-object-id="box-1"]').first();
  await expect(drawn).toContainText("A question from a");
  await expect(drawn).toContainText("class assignment");
  await expect(page.getByText("planted-words")).toHaveCount(0);

  await openList(page);
  await expect(outlineItems(page).filter({ hasText: "Question 1" })).toHaveCount(1);

  await drawn.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await boardObjects(page))[0]!.position.x).toBe(110);
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await boardObjects(page)).length).toBe(0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await boardObjects(page)).length).toBe(1);

  const download = page.waitForEvent("download");
  await chooseFromMenu(page, "Save file");
  const saved = await readFile((await (await download).path())!, "utf8");
  expect(saved).toContain("question-0001");
  expect(saved).not.toContain("planted");

  await openAddMenu(page);
  await addSearch(page).fill("question");
  const offered = page.locator(`#${await addSearch(page).getAttribute("aria-controls")}`);
  await expect(offered).toBeVisible();
  await expect(offered.getByRole("option", { name: /question/i })).toHaveCount(0);
  expect(asked).toEqual([]);
});
