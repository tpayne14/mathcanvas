import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  fakeRecognition,
  fakeSpeech,
  lastAnnouncement,
  openApp,
  say,
  openDetails,
  openDetailsSection,
} from "./helpers";

/** The sound explorer's jumps to intercepts and turning points (roadmap 2.21, Track L step L2). */

const listen = (page: Page) => page.getByTestId("graph-sound");
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? []);
const slider = (page: Page) => listen(page).getByRole("slider", { name: "Explore function 1" });

async function runCommand(page: Page, text: string) {
  await page.getByRole("combobox", { name: "What would you like to do?" }).click();
  await page.keyboard.type(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
}

async function talk(page: Page, words: string) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, words);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("special points in the sound explorer", () => {
  test("] and [ jump along a parabola's intercepts and vertex, hearing, seeing and saying each, and the arrows go on from there", async ({
    page,
  }) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await slider(page).focus();
    for (const words of [
      "y-intercept at (0, 3)",
      "x-intercept at (1, 0)",
      "minimum at (2, -1)",
      "x-intercept at (3, 0)",
    ]) {
      await page.keyboard.press("]");
      await expect(slider(page)).toHaveAttribute("aria-valuetext", words);
      await expect(listen(page).getByTestId("graph-explore-point")).toHaveText(words);
    }
    await expect.poll(async () => (await spoken(page)).at(-1)).toBe("x-intercept at (3, 0)");
    await expect(page.getByTestId("graph-cursor-point")).toBeVisible();

    // No more to the right: said, and nowhere moves.
    await page.keyboard.press("]");
    await expect.poll(() => lastAnnouncement(page)).toBe("No more special points to the right.");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x-intercept at (3, 0)");

    // Back to the vertex, then a step with the arrow keys goes on from the vertex.
    await page.keyboard.press("[");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "minimum at (2, -1)");
    await page.keyboard.press("ArrowRight");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x is 3, y is 0, on the x-axis");
  });

  test("a jump to a place between the slider's steps keeps the place, and the next arrow steps to the next whole step", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await slider(page).focus();
    // It starts at 0, which is the y-intercept: "next" says it, "previous" goes left of it.
    await page.keyboard.press("[");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x-intercept at (-0.5, 0)");
    await page.keyboard.press("ArrowRight");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x is 0, y is 1");
    await page.keyboard.press("]");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "y-intercept at (0, 1)");
    await page.keyboard.press("[");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x-intercept at (-0.5, 0)");
  });

  test("the Previous and Next buttons do the same, and say what is there", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await listen(page).getByRole("button", { name: "Next special point" }).click();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "y-intercept at (0, 3)");
    await listen(page).getByRole("button", { name: "Next special point" }).click();
    await listen(page).getByRole("button", { name: "Next special point" }).click();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "minimum at (2, -1)");
    await listen(page).getByRole("button", { name: "Previous special point" }).click();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x-intercept at (1, 0)");
  });

  test("by voice and from the command box", async ({ page }) => {
    await fakeSpeech(page);
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await slider(page).focus();
    await talk(page, "next special point");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "y-intercept at (0, 3)");
    await runCommand(page, "next special point");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "x-intercept at (1, 0)");
    await talk(page, "previous special point");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "y-intercept at (0, 3)");
  });

  test("a curve with none says so, and voice says what to do when no graph is selected", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await talk(page, "next special point");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("Select a graph");
    await addWithKeyboard(page, { kind: "Graph", latex: "y=1/x" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await expect(listen(page).getByText("No intercepts or turning points in view.")).toBeVisible();
  });

  test("by voice, “play the sound” plays a selected number line", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Number line", latex: "x>3" });
    await talk(page, "play the sound");
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await expect(listen(page).getByRole("button", { name: "Stop function 1" })).toBeVisible();
  });
  test("a number line can be stepped along and jumped across by keyboard", async ({ page }) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Number line", latex: "x>3" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    const slider = listen(page).getByTestId("number-line-explore");
    await slider.focus();
    await slider.press("]");
    await expect(listen(page).getByTestId("number-line-explore-point")).toHaveText(/open circle at 3/i);
    await expect(slider).toHaveAttribute("aria-valuetext", /open circle at 3/i);
    await slider.press("ArrowRight");
    await expect(listen(page).getByTestId("number-line-explore-point")).toHaveText(
      /not in the solution|in the solution/,
    );
    await expect(listen(page).getByTestId("number-line-explore-point")).toHaveText(/^x is /);
    await slider.press("[");
    await expect(listen(page).getByTestId("number-line-explore-point")).toHaveText(/open circle at 3/i);
    await slider.press("[");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/No more dots or circles/);
  });
});
