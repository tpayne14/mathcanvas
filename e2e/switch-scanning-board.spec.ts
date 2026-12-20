import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, focusBoard, openApp, openSettings, selectedIds } from "./helpers";

/** Switch scanning, part 2 (roadmap 2.2, Step M5): the board's objects, the contextual bar, and typing in a box. */

const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";

/** Moves the ring on with Space until it is on something whose name matches, then leaves it there. */
async function scanTo(page: Page, name: RegExp | string, max = 60) {
  const matches = (text: string) => (typeof name === "string" ? text === name : name.test(text));
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (matches(text)) return text;
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it is on ${await labelText(page)}`);
}

async function turnScanningOn(page: Page, mode: "One switch" | "Two switches", keepScanning = false) {
  const dialog = await openSettings(page, "Switch scanning");
  await dialog.getByRole("radio", { name: mode }).click();
  if (keepScanning) await dialog.getByRole("radio", { name: "Keep scanning" }).click();
  await dialog.getByRole("button", { name: "Close settings" }).click();
  await expect(dialog).toBeHidden();
}

/** From the top of the scan: the text box on the board, its bar, and Edit: only the two switches. */
async function editTextWithSwitches(page: Page) {
  await page.keyboard.press("Enter");
  await scanTo(page, "Board");
  await page.keyboard.press("Enter");
  await expect(label(page)).toHaveText(/Hello|Hi|Text/);
  await page.keyboard.press("Enter");
  // Chosen: the text is selected and the ring goes into its bar, first to Color. Edit is the first item of the bar's
  // "Text tools" group.
  await expect.poll(() => selectedIds(page)).toHaveLength(1);
  await expect(label(page)).toHaveText(/^Style of/);
  await scanTo(page, /^Text tools/);
  await page.keyboard.press("Enter");
  await expect(label(page)).toHaveText("Edit");
  await page.keyboard.press("Enter");
}

type Shape = { id: string; style: { stroke: string } };

test.describe("switch scanning, the board and the contextual bar", () => {
  test("selects a shape and recolors it with two switches only", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
    const [before] = (await boardObjects(page)) as unknown as Shape[];
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await expect.poll(() => selectedIds(page)).toHaveLength(0);
    await turnScanningOn(page, "Two switches");
    await focusBoard(page);

    // From here on, only the two switches: Space moves, Enter chooses.
    await page.keyboard.press("Enter");
    await scanTo(page, "Board");
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText(/Rectangle/);
    await page.keyboard.press("Enter");
    // Chosen: the object is selected, and its bar is scanned next.
    await expect.poll(() => selectedIds(page)).toEqual([before!.id]);
    await expect(label(page)).toContainText(/Style|Color|Edit|Delete|More|Move/);
    // On the bar's colors: a group, then a color that isn't the one it has.
    await scanTo(page, /^Style of/);
    await page.keyboard.press("Enter");
    // The one Color button: chosen, it opens the flyout of colors, and only that is scanned.
    await scanTo(page, /^Color: /);
    await page.keyboard.press("Enter");
    await scanTo(page, "Color choices");
    await page.keyboard.press("Enter");
    await scanTo(page, "Red");
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => ((await boardObjects(page)) as unknown as Shape[])[0]!.style.stroke)
      .not.toBe(before!.style.stroke);
    const after = ((await boardObjects(page)) as unknown as Shape[])[0]!;
    expect(after.style.stroke.toLowerCase()).toMatch(/#/);
    // It starts again from the top.
    await expect(label(page)).not.toHaveText("Red");
  });

  test("the Board panel, with its List and Details tabs, is scanned when it is open", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
    await turnScanningOn(page, "Two switches");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await scanTo(page, "Board panel");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
    // Its tabs and its rows are in the panel's region: choosing the Details tab shows the Details.
    await scanTo(page, "Details");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
  });

  test("types in a text box, and leaves it with the switch", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hello", x: 100, y: 100 });
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await turnScanningOn(page, "Two switches");
    await focusBoard(page);
    // Open the text for editing with Edit on its bar; every press is a switch.
    await editTextWithSwitches(page);
    const editor = page.locator(".mc-text-editor");
    await expect(editor).toBeVisible();
    await expect(
      page.locator(".mc-text-editor[contenteditable], .mc-text-editor [contenteditable]").first(),
    ).toBeFocused();

    // The panel beside the box, with the ring on it; the plain switch keys type.
    const panel = page.getByTestId("typing-panel");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Hold Alt and press Space to move, Enter to choose.");
    await expect(label(page)).toHaveText("Done typing");
    await page.keyboard.type(" a b");
    await expect(editor).toContainText("a b");
    await page.keyboard.press("Enter");
    await page.keyboard.type("x");
    await expect(editor).toContainText("x");

    // Alt + Space moves the ring on, Alt + Enter chooses: Keyboard, then back to Done typing.
    await page.keyboard.press("Alt+Space");
    await expect(label(page)).toHaveText("Keyboard");
    await page.keyboard.press("Alt+Space");
    await expect(label(page)).toHaveText("Exit scanning");
    await page.keyboard.press("Alt+Space");
    await expect(label(page)).toHaveText("Done typing");
    await page.keyboard.press("Alt+Enter");
    await expect(editor).toBeHidden();
    await expect(panel).toBeHidden();
    // Back at the top, scanning goes on.
    await expect(label(page)).toHaveText(/./);
    await expect(page.locator(".mc-scan-ring")).toBeVisible();
  });

  test("Escape and Alt + K are typed keys for Done typing and Keyboard", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hi", x: 100, y: 100 });
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await turnScanningOn(page, "One switch");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    // Select the text and press Edit on its bar (with the pointer: this test is about the keys in the box).
    const text = (await boardObjects(page))[0] as unknown as { id: string };
    await page.locator(`[data-object-id="${text.id}"]`).first().click();
    await page.getByRole("toolbar", { name: "Text tools" }).getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.locator(".mc-text-editor");
    await expect(page.getByTestId("typing-panel")).toBeVisible();
    // Alt + K in a text box (not a math box) says what the keyboard is for, and stays in the box.
    await page.keyboard.press("Alt+K");
    await expect(page.getByTestId("typing-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    await expect(page.getByTestId("typing-panel")).toBeHidden();
  });

  test("with 'keep scanning', the switch keys still scan in a text box, no Alt needed", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hello", x: 100, y: 100 });
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await turnScanningOn(page, "Two switches", true);
    await focusBoard(page);
    await editTextWithSwitches(page);
    const editor = page.locator(".mc-text-editor");
    await expect(editor).toBeVisible();
    const panel = page.getByTestId("typing-panel");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Press Space to move, Enter to choose.");
    await expect(panel).not.toContainText("Hold Alt");
    await expect(label(page)).toHaveText("Done typing");

    // Plain Space and Enter move and choose; they type nothing. Other keys still type.
    await page.keyboard.press("Space");
    await expect(label(page)).toHaveText("Keyboard");
    await page.keyboard.press("Space");
    await expect(label(page)).toHaveText("Exit scanning");
    await page.keyboard.press("Space");
    await expect(label(page)).toHaveText("Done typing");
    await page.keyboard.type("!");
    await expect(editor).toContainText("Hello!");
    await page.keyboard.press("Enter");
    await expect(editor).toBeHidden();
    await expect(panel).toBeHidden();
    // Neither switch key typed: the text is what was typed and nothing else.
    const after = (await boardObjects(page))[0] as unknown as { text: string };
    expect(after.text).toBe("Hello!");
    await expect(page.locator(".mc-scan-ring")).toBeVisible();
  });
});
