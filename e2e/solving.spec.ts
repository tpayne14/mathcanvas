import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardKind,
  equationsOnBoard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  mathOnBoard,
  openApp,
  outlineItems,
  say,
  typeMath,
} from "./helpers";

const screen = (page: Page) => page.getByTestId("solve-steps");
const stepField = (page: Page) => screen(page).locator("math-field");
const feedback = (page: Page) => page.getByTestId("solve-feedback");
const steps = (page: Page) => page.getByTestId("solve-step-list").getByRole("listitem");
const details = (page: Page) => page.locator("#details-region");

/** Types a step into the step box and checks it with Enter. */
async function tryStep(page: Page, keys: string) {
  await typeMath(page, stepField(page), keys);
  await page.keyboard.press("Enter");
}

/** Says something with Shift + Space held, to the fake recognizer, and waits for it to be carried out. */
async function talk(page: Page, ...words: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...words);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("solving step by step", () => {
  test("each step is checked, a mistake is explained, hints lead on, and the steps stay on the board", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "2x+3=7" });
    await details(page).getByRole("button", { name: "Solve step by step" }).click();

    await expect(screen(page)).toBeVisible();
    await expect(screen(page).getByRole("heading")).toHaveText(/Solve step by step: 2 x plus 3 equals 7/);
    // The last step (so far, the equation) is in the box, ready to be changed into the next.
    await expect(stepField(page)).toBeFocused();
    await expect(stepField(page)).toHaveJSProperty("value", "2x+3=7");

    // A wrong step isn't kept: what went wrong is said, and it can be kept anyway.
    await tryStep(page, "2x=10");
    await expect(feedback(page)).toHaveAttribute("data-tone", "wrong");
    await expect(feedback(page)).toContainText("On the left you subtracted");
    expect(await lastAnnouncement(page, "assertive")).toBe(
      "Not quite: that changes the answer. On the left you subtracted 3, but on the right you added 3. Do the same to both sides. Try again, or ask for a hint.",
    );
    await expect(page.locator("[data-solve-keep]")).toBeVisible();
    await expect(steps(page)).toHaveCount(1);
    await testInfo.attach("mistake", { body: await page.screenshot(), contentType: "image/png" });

    // A right one is kept, with what it did.
    await tryStep(page, "2x=4");
    await expect(feedback(page)).toHaveAttribute("data-tone", "right");
    expect(await lastAnnouncement(page)).toBe("Yes, that keeps the same answer. You subtracted 3 from both sides.");
    await expect(steps(page)).toHaveCount(2);
    await expect(steps(page).nth(1)).toContainText("Step 1");
    await expect(steps(page).nth(1)).toContainText("Subtract");
    await expect(page.locator("[data-solve-keep]")).toHaveCount(0);

    // Hints go further each time: where to look, the move, then the step itself, to check.
    const hint = page.locator("[data-solve-hint]");
    await hint.click();
    await expect(page.getByTestId("solve-hints")).toContainText("is being multiplied by");
    await expect(hint).toHaveText("Another hint");
    await hint.click();
    await expect(page.getByTestId("solve-hints")).toContainText("Divide both sides by");
    await hint.click();
    await expect(stepField(page)).toHaveJSProperty("value", "x=2");
    await expect(stepField(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    await expect(page.getByTestId("solve-solved")).toContainText("so they match");
    expect(await lastAnnouncement(page)).toMatch(
      /^Yes, that keeps the same answer\. You divided both sides by 2\. Solved: x equals 2\./,
    );
    await testInfo.attach("solved", { body: await page.screenshot(), contentType: "image/png" });
    await expectAccessible(page, testInfo, "solving");

    // The board and sidebar are out of reach while it's open; Escape leaves.
    await expect(page.locator("#canvas-region").locator("..")).toHaveAttribute("inert", "");
    await page.keyboard.press("Escape");
    await expect(screen(page)).toHaveCount(0);

    // The steps are kept on the equation: on the board, lined up, and in its description.
    const embed = equationsOnBoard(page);
    const worked = /2 x plus 3 equals 7.*2 x equals 4.*x equals 2/;
    // Excalidraw's live math is named with its steps; the new board's equation is named as in the outline
    // and described with its steps, as the outline describes it.
    if ((await boardKind(page)) === "svg") await expect(embed).toHaveAccessibleDescription(worked);
    else await expect(embed).toHaveAccessibleName(worked);
    await expect(mathOnBoard(page)).toContainText("subtract 3 from both sides");
    await expect(outlineItems(page).first()).toHaveAccessibleDescription(
      /Solving for x in 2 steps\. Step 1: 2 x equals 4, subtract 3 from both sides\. Step 2: x equals 2, divide both sides by 2\. Solved: x equals 2/,
    );
    await testInfo.attach("board", { body: await page.screenshot(), contentType: "image/png" });

    // Each step is its own undo step.
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(embed).not.toContainText("divide both sides");
    expect(await lastAnnouncement(page)).toBe("Undid: Added step 2, x equals 2, to 2 x plus 3 equals 7");

    // Enter on an equation with steps goes on solving it.
    await page.keyboard.press("Enter");
    await expect(screen(page)).toBeVisible();
    await expect(steps(page)).toHaveCount(2);
    await expect(stepField(page)).toHaveJSProperty("value", "2x=4");
    await page.locator("[data-solve-take-back]").click();
    await expect(steps(page)).toHaveCount(1);
    await expect(stepField(page)).toHaveJSProperty("value", "2x+3=7");
    await page.locator("[data-solve-done]").click();
    await expect(screen(page)).toHaveCount(0);
    await expect(details(page).getByRole("button", { name: "Solve step by step" })).toBeVisible();
  });

  test("inequalities flip their sign for a negative number, and solving for another letter", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "-2x<6" });
    await details(page).getByRole("button", { name: "Solve step by step" }).click();
    await tryStep(page, "x<-3");
    await expect(feedback(page)).toContainText("flip the inequality sign");
    await tryStep(page, "x>-3");
    await expect(feedback(page)).toHaveAttribute("data-tone", "right");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    await page.keyboard.press("Escape");

    await addWithKeyboard(page, { kind: "Equation", latex: "2x+y=5", y: 300 });
    await details(page).getByRole("button", { name: "Solve step by step" }).click();
    await screen(page).getByRole("combobox", { name: "Solve for" }).selectOption("y");
    await tryStep(page, "y=5-2x");
    await expect(feedback(page)).toHaveAttribute("data-tone", "right");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
  });

  test("by voice: “solve this”, the step said aloud, “hint” and “done”", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "x+5=9" });
    await focusBoard(page);

    await talk(page, "solve this");
    await expect(screen(page)).toBeVisible();
    await expect(stepField(page)).toBeFocused();
    // In the step box, "hint" asks for one; anything else is math.
    await talk(page, "hint");
    await expect(page.getByTestId("solve-hints")).toBeVisible();
    // A whole step said aloud takes the place of the one in the box.
    await talk(page, "x equals 4");
    await expect(stepField(page)).toHaveJSProperty("value", "x=4");
    await talk(page, "done");
    await expect(feedback(page)).toHaveAttribute("data-tone", "right");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");

    // Away from the box, "done" closes it.
    await page.locator("[data-solve-hint]").focus();
    await talk(page, "done");
    await expect(screen(page)).toHaveCount(0);
  });

  test("an expression without an equals sign can't be solved, and says why", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "2x+3" });
    const button = details(page).getByRole("button", { name: "Solve step by step" });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(/needs an equation or inequality/);
  });
});
