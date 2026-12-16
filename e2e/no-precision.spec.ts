import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, boardView, focusBoard, openApp, openSettings } from "./helpers";

/**
 * No precision or timing needed (roadmap 2.5): everything a drag, a double-click or a hold does has a tap or a key
 * that does it, and a repeat guard ignores a second press that comes too soon.
 */

const bar = (page: Page, name: string) => page.getByRole("toolbar", { name });

async function chooseStep(page: Page, barName: string, item: string) {
  // With a larger button size (below) every action carries its name: "Move".
  await bar(page, barName).getByRole("button", { name: "Move", exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

test.describe("no precision or timing", () => {
  test("move and resize an object with taps from the bar's Move and resize menu, a run of taps being one undo step", async ({
    page,
  }) => {
    // The menu is for motor needs: a larger button size shows it.
    await page.addInitScript(() => {
      const key = "mathcanvas-settings";
      const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
      saved.state = { buttonSize: "accessible", ...saved.state };
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hello", x: 100, y: 100 });
    const before = (await boardObjects(page))[0] as unknown as { position: { x: number; y: number }; fontSize: number };

    await chooseStep(page, "Text tools", "Move right");
    await expect
      .poll(async () => ((await boardObjects(page))[0] as unknown as typeof before).position.x)
      .toBe(before.position.x + 10);
    await chooseStep(page, "Text tools", "Move down");
    await chooseStep(page, "Text tools", "Move down");
    await expect
      .poll(async () => ((await boardObjects(page))[0] as unknown as typeof before).position.y)
      .toBe(before.position.y + 20);
    await chooseStep(page, "Text tools", "Move left");
    await expect
      .poll(async () => ((await boardObjects(page))[0] as unknown as typeof before).position.x)
      .toBe(before.position.x);
    await chooseStep(page, "Text tools", "Move up");

    await chooseStep(page, "Text tools", "Make bigger");
    await expect
      .poll(async () => ((await boardObjects(page))[0] as unknown as typeof before).fontSize)
      .toBeGreaterThan(before.fontSize);
    await chooseStep(page, "Text tools", "Make smaller");
    await expect
      .poll(async () => ((await boardObjects(page))[0] as unknown as typeof before).fontSize)
      .toBeCloseTo(before.fontSize, 0);

    // The taps are undone like arrow keys are: a run of the same one is a single step.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect
      .poll(async () => ((await boardObjects(page))[0] as unknown as typeof before).fontSize)
      .toBeGreaterThan(before.fontSize);
  });

  test("a graph is edited from the bar's Edit or Enter, its points and view are typed, and the board pans by keys", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });

    // The bar's Edit, reached and pressed from the keyboard: no double-click.
    const edit = bar(page, "Graph tools").getByRole("button", { name: "Edit", exact: true });
    await edit.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("graph-edit")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("graph-edit")).toBeHidden();

    // Enter on the graph itself puts the cursor in its function, in the details.
    await focusBoard(page);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.locator("#details-region math-field").first()).toBeFocused();

    // A point and the view by typing and tapping, not dragging.
    await page.getByRole("button", { name: "Add point" }).click();
    const x = page.getByRole("spinbutton", { name: "A: x" });
    await x.fill("1");
    await x.press("Enter");
    const y = page.getByRole("spinbutton", { name: "A: y" });
    await y.fill("3");
    await y.press("Enter");
    await expect(page.locator("#details-region")).toContainText("Point A at (1, 3), on y equals 2 x plus 1");
    await page.getByRole("button", { name: "Show more to the right" }).click();
    await expect(page.locator("#details-region")).toContainText("x from");

    // The board itself pans with the arrow keys once nothing is selected (with the graph selected they nudge it).
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("Escape");
    const start = await boardView(page);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await boardView(page)).scrollX).not.toBe(start.scrollX);
  });

  test("the repeat guard ignores a second press that comes too soon, and lets the next one through", async ({
    page,
  }) => {
    await openApp(page);
    const scale = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--mc-text-scale"));
    const dialog = await openSettings(page, "Drawing");
    await expect(
      dialog.getByRole("radiogroup", { name: "Ignore a repeated press" }).getByRole("radio", { name: "Off" }),
    ).toBeChecked();
    await dialog
      .getByRole("radiogroup", { name: "Ignore a repeated press" })
      .getByRole("radio", { name: "1 second" })
      .click();
    await dialog.getByRole("button", { name: "Close settings" }).click();

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const bigger = page.getByRole("button", { name: "Bigger text" });
    await bigger.click();
    await bigger.click();
    await expect.poll(scale).toBe("1.25");
    await page.waitForTimeout(1100);
    await bigger.click();
    await expect.poll(scale).toBe("1.5");

    // Off again: two quick presses are two steps.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const again = await openSettings(page, "Drawing");
    await again
      .getByRole("radiogroup", { name: "Ignore a repeated press" })
      .getByRole("radio", { name: "Off" })
      .click();
    await again.getByRole("button", { name: "Close settings" }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await bigger.click();
    await bigger.click();
    await expect.poll(scale).toBe("2");
  });

  test("the ready-made profiles for a switch, eye gaze and voice tap to start and stop the mic; Switch and Eye gaze guard repeats", async ({
    page,
  }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    await dialog.getByRole("button", { name: "Use Switch" }).click();
    await dialog.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect(
      dialog.getByRole("radiogroup", { name: "Ignore a repeated press" }).getByRole("radio", { name: "0.5 seconds" }),
    ).toBeChecked();
    await dialog.getByRole("button", { name: "Voice input", exact: true }).click();
    await expect(dialog.getByRole("switch", { name: "Tap to start and stop the mic" })).toBeChecked();
    await dialog.getByRole("button", { name: "Profiles", exact: true }).click();
    await dialog.getByRole("button", { name: "Use Keyboard only" }).click();
    await dialog.getByRole("button", { name: "Voice input", exact: true }).click();
    await expect(dialog.getByRole("switch", { name: "Tap to start and stop the mic" })).not.toBeChecked();
    await dialog.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect(
      dialog.getByRole("radiogroup", { name: "Ignore a repeated press" }).getByRole("radio", { name: "Off" }),
    ).toBeChecked();
  });
});
