import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import type { Note } from "../src/doc/types";
import { addWithKeyboard, boardObjects, expectAccessible, fakeRecognition, focusBoard, openApp, say } from "./helpers";

/** Sticky notes (the owner's list of 16 December 2026, item 19; Phase 2, P9). */

const notes = async (page: Page) => (await boardObjects(page)).filter((o): o is Note => o.type === "note");

/** The Note tool is reached from the Text tool's bar, which offers a text box or a sticky note. */
async function chooseNoteTool(page: Page) {
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByTestId("style-bar").getByRole("button", { name: "Sticky note" }).click();
  await expect(page.getByTestId("note-flyout")).toBeVisible();
}

/** Chooses the Note tool, clicks the board (clear of the top left, where the command box floats) and types. */
async function placeNote(page: Page, at: { x: number; y: number }, words: string) {
  await chooseNoteTool(page);
  await page.mouse.click(at.x, at.y);
  const field = page.getByRole("textbox", { name: /^Text of/ });
  await expect(field).toBeFocused();
  await page.keyboard.type(words);
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
}

test.describe("a sticky note", () => {
  test("is placed with the Note tool, typed on at once, and kept", async ({ page }, testInfo) => {
    await openApp(page);
    await chooseNoteTool(page);
    await expect(page.getByText("Click for a sticky note")).toBeVisible();
    // The flyout can go back to a text box, and the key K chooses the Note tool from the board.
    await page.getByTestId("note-flyout").getByRole("button", { name: "Text box" }).click();
    await expect(page.getByTestId("note-flyout")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Text", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await focusBoard(page);
    await page.keyboard.press("k");
    await expect(page.getByTestId("note-flyout")).toBeVisible();
    await expectAccessible(page, testInfo, "note-tool");
    await page.mouse.click(600, 350);
    await expect(page.getByText("Enter new line")).toBeVisible();
    await page.keyboard.type("Check the slope");
    await page.keyboard.press("Enter");
    await page.keyboard.type("then the intercept");
    await page.keyboard.press("Escape");
    await expect
      .poll(async () => (await notes(page)).map((n) => [n.text, n.color]))
      .toEqual([["Check the slope\nthen the intercept", "yellow"]]);
    // It is drawn as a card with its words on it.
    const card = page.locator(`[data-part="card"]`);
    await expect(card).toHaveCount(1);
    await expect(page.locator(".mc-objects .mc-text").filter({ hasText: "Check the slope" })).toBeVisible();
  });

  test("grows downward when more is written than the card holds", async ({ page }) => {
    await openApp(page);
    await placeNote(page, { x: 500, y: 250 }, "word ".repeat(120));
    const card = page.locator(`[data-part="card"]`);
    const box = (await card.boundingBox())!;
    expect(box.height).toBeGreaterThan(box.width * 1.5);
    expect((await notes(page))[0]!.size.height).toBe(200);
  });

  test("changes color from its bar by mouse, each color named, and the same by keyboard", async ({ page }) => {
    await openApp(page);
    await placeNote(page, { x: 600, y: 300 }, "hello");
    const bar = page.getByRole("toolbar", { name: "Sticky note tools" });
    await expect(bar).toBeVisible();
    // Two different buttons (T37): the note's color, and the color of its writing in the text options.
    await expect(bar.getByRole("button", { name: "Text color: black" })).toBeVisible();
    await bar.getByRole("button", { name: "Note color: yellow" }).click();
    const flyout = page.getByTestId("color-flyout");
    await expect(flyout.getByRole("button")).toHaveCount(6);
    await expect(flyout.getByRole("button", { name: "Yellow, chosen" })).toHaveAttribute("aria-pressed", "true");
    await flyout.getByRole("button", { name: "Pink", exact: true }).click();
    await expect(flyout).toHaveCount(0);
    await expect.poll(async () => (await notes(page))[0]!.color).toBe("pink");
    // By keyboard: the button, Enter, a color and Enter.
    await bar.getByRole("button", { name: "Note color: pink" }).focus();
    await page.keyboard.press("Enter");
    await page.getByTestId("color-flyout").getByRole("button", { name: "Blue", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await notes(page))[0]!.color).toBe("blue");
    await expect(bar.getByRole("button", { name: "Note color: blue" })).toBeFocused();
  });

  test("is added from the Add object menu and by the command box, and recolored by the command box", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Note" }).click();
    await dialog.getByRole("textbox", { name: /Text on it/ }).fill("From the menu");
    await dialog.getByRole("button", { name: "Add the sticky note" }).click();
    await expect.poll(async () => (await notes(page)).map((n) => n.text)).toEqual(["From the menu"]);

    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("make the note green");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await notes(page))[0]!.color).toBe("green");
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("add a sticky note");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await notes(page)).length).toBe(2);
  });

  test("is added and recolored by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("add a purple note");
    await expect.poll(async () => (await notes(page)).map((n) => n.color)).toEqual(["purple"]);
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await talk("make the note orange");
    await expect.poll(async () => (await notes(page)).map((n) => n.color)).toEqual(["orange"]);
  });

  test("moves with the arrow keys, and a corner handle resizes it", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Note", text: "size me", x: 300, y: 300 });
    const before = (await notes(page))[0]!;
    await focusBoard(page);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await notes(page))[0]!.position.x).toBeGreaterThan(before.position.x);
    // A corner is dragged out: the size grows, the opposite corner stays.
    const corner = page.locator('.mc-handles [data-board-handle="2"] .mc-handle-target');
    const at = (await corner.boundingBox())!;
    const from = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 100, from.y + 80, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await notes(page))[0]!.size.width).toBeGreaterThan(before.size.width + 30);
    // It never goes under its least size, and the change is one undo step.
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await notes(page))[0]!.size.width).toBe(before.size.width);
  });

  test("resizes together with another object, and snaps to the grid like any object", async ({ page }) => {
    await page.addInitScript(() => {
      const key = "mathcanvas-settings";
      const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
      saved.state = { ...saved.state, boardGrid: true, snapToGrid: true };
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Note", text: "snap", x: 303, y: 307 });
    await addWithKeyboard(page, { kind: "Rectangle", x: 600, y: 300 });
    // Dragging the note lands it on the grid.
    const outline = page.locator('.mc-objects > [data-object-id][data-object-id="' + (await notes(page))[0]!.id + '"]');
    const box = (await outline.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 33, box.y + box.height / 2 + 27, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(async () => {
        const p = (await notes(page))[0]!.position;
        return [p.x % 20, p.y % 20];
      })
      .toEqual([0, 0]);
    // Both selected: one box with four corners, and the note takes part in the resize.
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await expect(page.locator(".mc-handles [data-board-handle]")).toHaveCount(4);
    const before = (await notes(page))[0]!;
    const corner = page.locator('.mc-handles [data-board-handle="2"] .mc-handle-target');
    const at = (await corner.boundingBox())!;
    const from = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 120, from.y + 100, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await notes(page))[0]!.size.width).toBeGreaterThan(before.size.width * 1.1);
  });
});

for (const theme of ["light", "dark", "high-contrast"] as const) {
  test(`axe: a board with a note and its bar, ${theme} theme`, async ({ page }, testInfo) => {
    await openApp(page);
    await page.evaluate((t) => {
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
    }, theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await openApp(page);
    await placeNote(page, { x: 600, y: 300 }, "axe");
    await expect(page.getByRole("toolbar", { name: "Sticky note tools" })).toBeVisible();
    await expectAccessible(page, testInfo, `note-${theme}`);
  });
}
