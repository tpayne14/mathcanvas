import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addSystem,
  addWithKeyboard,
  equationsOnBoard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  say,
  typeMath,
  openDetails,
  openList,
} from "./helpers";

/** Solving step by step on the board (docs/modes-plan.md, Step 2): no dialog, the equation grows downward. */
const card = (page: Page) => page.getByTestId("solve-steps");
const left = (page: Page) => page.getByTestId("solve-left");
const right = (page: Page) => page.getByTestId("solve-right");
// The written lines: the start and each step, not the "Next line" item (which is itself the new-line test id,
// so `hasNot` on it, which looks only inside an item, would still count it).
const lines = (page: Page) =>
  page.getByTestId("solve-step-list").locator('[role="listitem"]:not([data-testid="solve-new-line"])');
const marks = (page: Page) => card(page).locator("[data-mark]");
const bar = (page: Page) => page.getByRole("toolbar", { name: "Equation tools" });
const details = (page: Page) => page.locator("#details-region");

/** Writes the two sides of the next line (Tab moves from the left to the right) and checks it with Enter. */
async function tryLine(page: Page, l: string, r: string) {
  await typeMath(page, left(page), l);
  await page.keyboard.press("Tab");
  await expect(right(page)).toBeFocused();
  await page.keyboard.type(r);
  await page.keyboard.press("Enter");
  // The line is checked a frame after Enter and the boxes are emptied: wait for that before the next keys.
  await expect(left(page)).toHaveJSProperty("value", "");
}

async function startSolving(page: Page, latex: string, y?: number) {
  await addWithKeyboard(page, { kind: "Formula", latex, ...(y ? { y } : {}) });
  await openDetails(page);
  await details(page).getByRole("button", { name: "Start step by step", exact: true }).click();
  await expect(card(page)).toBeVisible();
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

test.describe("solving step by step, on the board", () => {
  test("the bar has the same math keys as the formula field, and they type into the box in use", async ({ page }) => {
    await openApp(page);
    await startSolving(page, "2x+3=7", 300);
    await expect(left(page)).toBeFocused();
    const keys = page.getByRole("toolbar", { name: "Math keys" });
    for (const name of ["Fraction", "Power", "Square root", "Pi", "Math keyboard"]) {
      await expect(keys.getByRole("button", { name })).toBeVisible();
    }
    // The key goes into the box that was typed in last, and the focus stays in it.
    await keys.getByRole("button", { name: "Square root" }).click();
    await expect(left(page)).toBeFocused();
    await expect(left(page)).toHaveJSProperty("value", "\\sqrt{\\placeholder{}}");
    await page.keyboard.type("4");
    await expect(left(page)).toHaveJSProperty("value", "\\sqrt4");
    await right(page).focus();
    await keys.getByRole("button", { name: "Pi" }).click();
    await expect(right(page)).toHaveJSProperty("value", "\\pi");
    await expect(right(page)).toBeFocused();
  });

  test("two fields, Tab between them, marks, a hint line, and the steps stay when it stops", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    // High enough that the bar's menu has room below it, with the hint count under the lines.
    await startSolving(page, "2x+3=7", 300);

    // On the board, not over it: no dialog, the shell and its key hint are there, the first field has focus, empty.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("key-hint")).toContainText("Write the next line");
    await expect(left(page)).toBeFocused();
    await expect(left(page)).toHaveJSProperty("value", "");
    await expect(right(page)).toHaveJSProperty("value", "");

    // A wrong line stays, marked with an X and no words; the next line opens under it.
    await tryLine(page, "2x", "10");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page)).toHaveCount(1);
    await expect(marks(page).first()).toHaveAttribute("data-mark", "wrong");
    await expect(marks(page).first()).toHaveAccessibleName("Not right yet");
    await expect(card(page)).not.toContainText(/same answer|subtract|you /i);
    await expect(left(page)).toBeFocused();
    await expect(left(page)).toHaveJSProperty("value", "");
    await testInfo.attach("mistake", { body: await page.screenshot(), contentType: "image/png" });

    // The next line is checked against the last line that was not wrong: 2x = 4 is right.
    await tryLine(page, "2x", "4");
    await expect(lines(page)).toHaveCount(3);
    await expect(marks(page).nth(1)).toHaveAttribute("data-mark", "ok");
    await expect(marks(page).nth(1)).toHaveAccessibleName("Correct");

    // Hints go further each time, under the lines, as one quiet line.
    const hint = page.locator("[data-solve-hint]");
    await hint.click();
    await expect(page.getByTestId("solve-hints")).toContainText("Hint:");
    await expect(page.getByTestId("solve-hints")).toContainText("is being multiplied by");
    await hint.click();
    await expect(page.getByTestId("solve-hints")).toContainText("Divide both sides by");
    await expect(page.getByTestId("hints-used")).toHaveText("Hints used: 2");
    await hint.click();
    await expect(page.getByTestId("hints-used")).toHaveText("Hints used: 3");
    await expect(left(page)).toHaveJSProperty("value", "x");
    await expect(right(page)).toHaveJSProperty("value", "2");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    await testInfo.attach("solved", { body: await page.screenshot(), contentType: "image/png" });
    await expectAccessible(page, testInfo, "solving");

    // Escape stops; the lines stay on the equation, on the board and in its description.
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
    await openList(page);
    await expect(outlineItems(page).first()).toHaveAccessibleDescription(/Solving for x in 3 steps/);
    await expect(equationsOnBoard(page)).not.toContainText("subtract");

    // Each line is its own undo step.
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    expect(await lastAnnouncement(page)).toMatch(/^Undid: Added step 3/);

    // Enter on an equation with steps goes on solving it, from the last line.
    await page.keyboard.press("Enter");
    await expect(card(page)).toBeVisible();
    await expect(lines(page)).toHaveCount(3);
    await bar(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Take back" }).click();
    await expect(lines(page)).toHaveCount(2);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await bar(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Stop step by step" }).click();
    await expect(card(page)).toHaveCount(0);
  });

  test("every line is lined up on the equals sign, the one being written too", async ({ page }) => {
    await openApp(page);
    await startSolving(page, "2x+3=7");
    await tryLine(page, "2x", "4");
    await tryLine(page, "x", "2");
    // Wait for both lines to land (a line is checked a frame after Enter) before measuring.
    await expect(lines(page)).toHaveCount(3);
    const xs = await page
      .getByTestId("solve-step-list")
      .locator('[data-side="relation"]')
      .evaluateAll((cells) => cells.map((c) => Math.round(c.getBoundingClientRect().left)));
    expect(xs).toHaveLength(4);
    expect(new Set(xs).size).toBe(1);
    // The left sides end at the same place too: right-aligned.
    const ends = await page
      .getByTestId("solve-step-list")
      .locator('[data-side="left"]')
      .evaluateAll((cells) => cells.map((c) => Math.round(c.getBoundingClientRect().right)));
    expect(new Set(ends).size).toBe(1);
  });

  test("with the marks off Check still accepts the line and shows none; with hints off there is no Hint", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "2x+3=7" });
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByTestId("main-menu").getByRole("button", { name: "Settings", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("button", { name: "Step by step" }).click();
    await expect(dialog).toContainText("For teachers. These will move to class settings.");
    await dialog.getByRole("switch", { name: "Show right or wrong marks" }).click();
    await dialog.getByRole("switch", { name: "Allow hints" }).click();
    await page.keyboard.press("Escape");

    await focusBoard(page);
    await page.keyboard.press("Enter");
    await openDetails(page);
    await details(page).getByRole("button", { name: "Start step by step", exact: true }).click();
    await expect(card(page)).toBeVisible();
    await expect(page.locator("[data-solve-hint]")).toHaveCount(0);
    await tryLine(page, "2x", "10");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page)).toHaveCount(0);
  });

  test("an inequality keeps its sign, and solving for another letter is in More", async ({ page }) => {
    await openApp(page);
    await startSolving(page, "-2x<6");
    await expect(page.getByRole("button", { name: /Relation: less than$/ })).toBeVisible();
    await tryLine(page, "x", "-3");
    await expect(marks(page).first()).toHaveAttribute("data-mark", "wrong");
    await page.getByRole("button", { name: /Relation:/ }).click();
    await page.getByRole("menuitem", { name: /greater than$/ }).click();
    await tryLine(page, "x", "-3");
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    await page.keyboard.press("Escape");

    await startSolving(page, "2x+y=5", 300);
    await bar(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Solve for y" }).click();
    await tryLine(page, "y", "5-2x");
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
  });

  test("a press away from the lines stops it, and the lines stay", async ({ page }) => {
    await openApp(page);
    await startSolving(page, "2x+3=7");
    await tryLine(page, "2x", "4");
    await expect(marks(page)).toHaveCount(1);
    // Empty board, left of the lines.
    await page.mouse.click(250, 250);
    await expect(card(page)).toHaveCount(0);
    await openList(page);
    await expect(outlineItems(page).first()).toHaveAccessibleDescription(/Solving for x in 1 step/);
  });

  test("by voice: “solve this”, the line said aloud, “hint” and “done”", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x+5=9" });
    await focusBoard(page);

    await talk(page, "solve this");
    await expect(card(page)).toBeVisible();
    await expect(left(page)).toBeFocused();
    await talk(page, "hint");
    await expect(page.getByTestId("solve-hints")).toBeVisible();
    // A whole line said aloud goes into the two fields.
    await talk(page, "x equals 4");
    await expect(left(page)).toHaveJSProperty("value", "x");
    await expect(right(page)).toHaveJSProperty("value", "4");
    // In a field “done” presses Enter, which checks the line.
    await talk(page, "done");
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    // Away from the fields, “done” stops.
    await page.locator("[data-solve-hint]").focus();
    await talk(page, "done");
    await expect(card(page)).toHaveCount(0);
  });

  test("a quadratic: factor, split into branches with “or”, and solve each", async ({ page }, testInfo) => {
    await openApp(page);
    await startSolving(page, "x^2+5x+6=0");

    await tryLine(page, "(x+2)(x+3)", "0");
    await expect(marks(page).first()).toHaveAttribute("data-mark", "ok");

    // Typing "or" in a field makes the math "or": the branches are one line, lined up on the first sign.
    await tryLine(page, "x+2", "0 or x+3=0");
    await expect(marks(page).nth(1)).toHaveAttribute("data-mark", "ok");
    await expect(page.getByTestId("solve-solved")).toHaveCount(0);
    await tryLine(page, "x", "-2 or x=-3");
    await expect(lines(page)).toHaveCount(4);
    await expect(marks(page).nth(2)).toHaveAttribute("data-mark", "ok");
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    const xs = await page
      .getByTestId("solve-step-list")
      .locator('[data-side="relation"]')
      .evaluateAll((cells) => cells.map((c) => Math.round(c.getBoundingClientRect().left)));
    expect(new Set(xs).size).toBe(1);
    await testInfo.attach("quadratic", { body: await page.screenshot(), contentType: "image/png" });
    await expectAccessible(page, testInfo, "solving a quadratic");

    // The moves are in the equation's description, for read-aloud.
    await page.keyboard.press("Escape");
    await openList(page);
    await expect(outlineItems(page).first()).toHaveAccessibleDescription(/factor the left side/);
    await expect(outlineItems(page).first()).toHaveAccessibleDescription(/set each factor equal to 0/);
    await expect(outlineItems(page).first()).toHaveAccessibleDescription(
      /Solved: x equals minus 2 or x equals minus 3/,
    );
  });

  test("x² + 5x + 6 = 0 solved by factoring: “factor” by voice, then the hints split it and solve each", async ({
    page,
  }, testInfo) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6=0" });
    await focusBoard(page);
    await talk(page, "solve this");
    await expect(card(page)).toBeVisible();
    await page.locator("[data-solve-hint]").focus();

    // Away from the fields, “factor” writes the factored line into the boxes; Enter checks it.
    await talk(page, "factor");
    await expect(right(page)).toHaveJSProperty("value", "0");
    await expect(left(page)).not.toHaveJSProperty("value", "");
    await right(page).focus();
    await page.keyboard.press("Enter");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).first()).toHaveAttribute("data-mark", "ok");

    // The hints take it from there: split into branches, then solve each branch.
    const hint = page.locator("[data-solve-hint]");
    for (const done of [3, 4]) {
      await hint.click();
      await expect(page.getByTestId("solve-hints")).toContainText("Hint:");
      await hint.click();
      await hint.click();
      await page.keyboard.press("Enter");
      await expect(lines(page)).toHaveCount(done);
      await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    }
    await expect(page.getByTestId("solve-solved")).toContainText("Solved");
    await testInfo.attach("factored", { body: await page.screenshot(), contentType: "image/png" });
  });

  test("the system y = 2x + 1, x + y = 7 solved by substitution: “substitute” by voice, then the hints", async ({
    page,
  }, testInfo) => {
    await fakeRecognition(page);
    await openApp(page);
    // The Add menu has a System of equations item, with a box for each equation.
    await addSystem(page, "y=2x+1", "x+y=7");
    await openDetails(page);
    await details(page).getByRole("button", { name: "Start step by step", exact: true }).click();
    await expect(card(page)).toBeVisible();
    // The start line holds both equations; read aloud it is the first and the second equation.
    await expect(lines(page).first()).toHaveAccessibleName(/First equation: y equals 2 x plus 1.*Second equation/);
    await page.locator("[data-solve-hint]").focus();

    // “Substitute” writes the next line (both equations, y put into the second) in the four boxes; Enter checks it.
    await talk(page, "substitute");
    await expect(page.getByTestId("solve-right-2")).not.toHaveJSProperty("value", "");
    await page.getByTestId("solve-right-2").focus();
    await page.keyboard.press("Enter");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).first()).toHaveAttribute("data-mark", "ok");

    // The hints solve the rest, a line at a time, until x and y are both known.
    const hint = page.locator("[data-solve-hint]");
    for (
      let i = 0;
      i < 8 && !(await page.getByTestId("solve-solved").filter({ hasText: "Solved:" }).isVisible());
      i++
    ) {
      // The card grows downward under the dock, so the button is pressed from the keyboard.
      await hint.focus();
      for (let press = 0; press < 3; press++) await page.keyboard.press("Space");
      await page.getByTestId("solve-right-2").focus();
      await page.keyboard.press("Enter");
      await expect(lines(page)).toHaveCount(3 + i);
      await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    }
    await expect(page.getByTestId("solve-solved")).toContainText("Solved: x=2, y=5");
    await expect(page.getByTestId("solve-solved")).toContainText("Check it in both equations");
    await testInfo.attach("system", { body: await page.screenshot(), contentType: "image/png" });
  });

  test("the system x + y = 7, 2x − y = 2 solved by elimination: “multiply” and “add the equations” by voice, then the hints", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addSystem(page, "x+y=7", "2x-y=2");
    await openDetails(page);
    await details(page).getByRole("button", { name: "Start step by step", exact: true }).click();
    await expect(card(page)).toBeVisible();
    await page.locator("[data-solve-hint]").focus();

    // “Multiply the first equation by 2”, said, writes that line; Enter checks it (the move is right, just not needed).
    await talk(page, "multiply the first equation by 2");
    await expect(page.getByTestId("solve-right")).toHaveJSProperty("value", "14");
    await page.getByTestId("solve-right-2").focus();
    await page.keyboard.press("Enter");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).first()).toHaveAttribute("data-mark", "ok");
    await page.locator("[data-solve-hint]").focus();
    await talk(page, "take it back");
    await expect(lines(page)).toHaveCount(1);
    // Taking a line back puts the focus in the first field, and MathLive moves it on into the field's own input a
    // moment later, on a timer. Wait for that before moving the focus to the hint button, or the late move would take
    // it back, and what is said next would be read as math in the field.
    await expect
      .poll(() =>
        page
          .getByTestId("solve-left")
          .evaluate((el) => Boolean(el.shadowRoot?.activeElement?.classList.contains("ML__keyboard-sink"))),
      )
      .toBe(true);

    await page.locator("[data-solve-hint]").focus();
    // “Add the equations”: y has opposite numbers, so it goes. Then the hints solve the rest.
    await talk(page, "add the equations");
    await expect(page.getByTestId("solve-right-2")).toHaveJSProperty("value", "9");
    await page.getByTestId("solve-right-2").focus();
    await page.keyboard.press("Enter");
    await expect(lines(page)).toHaveCount(2);
    await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");

    const hint = page.locator("[data-solve-hint]");
    for (
      let i = 0;
      i < 8 && !(await page.getByTestId("solve-solved").filter({ hasText: "Solved:" }).isVisible());
      i++
    ) {
      await hint.focus();
      for (let press = 0; press < 3; press++) await page.keyboard.press("Space");
      await page.getByTestId("solve-right-2").focus();
      await page.keyboard.press("Enter");
      await expect(lines(page)).toHaveCount(3 + i);
      await expect(marks(page).last()).toHaveAttribute("data-mark", "ok");
    }
    await expect(page.getByTestId("solve-solved")).toContainText("Solved: x=3, y=4");
  });

  test("an equation with no letter can't be taken step by step, and says why (an expression can: T9)", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "3=5" });
    await openDetails(page);
    const button = details(page).getByRole("button", { name: "Start step by step", exact: true });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(/no letter to solve for/);
  });
});
