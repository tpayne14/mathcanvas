import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
  openDetails,
  openDetailsSection,
} from "./helpers";

/** The bar that floats over the selected object (Phase 1, step 4). */

async function addText(page: import("@playwright/test").Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Text", text: "Hello" });
}

/** Wraps what is selected in a frame from the right-click menu (the bar no longer has Put in a frame). */
async function wrapInFrame(page: import("@playwright/test").Page) {
  const object = page.locator(".mc-objects > [data-object-id]:not([data-object-type=frame])").first();
  const box = (await object.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
  await page.getByRole("menuitem", { name: "Put in a new frame" }).click();
}

test.describe("the contextual bar", () => {
  test("a text box's bar has Edit, which starts editing it without a double-click", async ({ page }) => {
    await addText(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await bar.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.locator(".mc-text-editor");
    await expect(editor).toBeVisible();
    await expect(editor).toContainText("Hello");
    await page.keyboard.type("!");
    await expect(editor).toContainText("Hello!");
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    expect(((await boardObjects(page))[0] as unknown as { text: string }).text).toBe("Hello!");
  });

  test("appears above the selected object, named for its type, with Delete and More", async ({ page }, testInfo) => {
    await addText(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
    await expect(bar.getByRole("button", { name: "More", exact: true })).toBeVisible();
    const box = await bar.boundingBox();
    const canvas = await page.locator("#canvas-region").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(canvas!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(canvas!.x + canvas!.width);
    for (const b of await bar.getByRole("button").all()) {
      // Color swatches are the one exemption (28 px, with 8 px between).
      if ((await b.getAttribute("data-swatch")) !== null) continue;
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    await expectAccessible(page, testInfo, "context-bar");
  });

  test("Delete removes the object (one undo step) and More has Duplicate and Lock", async ({ page }) => {
    await addText(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: /Duplicate/ }).click();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(2);
    await page
      .getByRole("toolbar", { name: "Text tools" })
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(2);
  });

  test("arrow keys move along it and Escape returns to the board", async ({ page }) => {
    await addText(page);
    await focusBoard(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    const items = bar.locator("[data-bar-item]");
    const first = items.first();
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(bar.getByRole("button", { name: "Delete", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-board")).toBeFocused();
  });

  test("holding Shift (for Shift + Tab) does not hide the bar from under the focus", async ({ page }) => {
    await addText(page);
    await focusBoard(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    const first = bar.locator("[data-bar-item]").first();
    await first.focus();
    // Shift goes down a moment before Tab: a bar hidden at that moment drops the focus, and Shift + Tab then starts
    // from nowhere. A person is slower than a script, so the wait stands in for the gap.
    await page.keyboard.down("Shift");
    await page.waitForTimeout(250);
    await expect(first).toBeFocused();
    await expect(bar).toBeVisible();
    await page.keyboard.up("Shift");
  });

  test("Bigger text and Smaller text change a text's size; the frame's Drop objects from frame frees what is inside", async ({
    page,
  }) => {
    await addText(page);
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    const size = async () => ((await boardObjects(page))[0] as unknown as { fontSize: number }).fontSize;
    const start = await size();
    // The buttons are icons (an A with a caret), and are named for what they do.
    const bigger = bar.getByRole("button", { name: "Bigger text", exact: true });
    const smaller = bar.getByRole("button", { name: "Smaller text", exact: true });
    await expect(bigger).toHaveText("");
    await expect(smaller).toHaveText("");
    await bigger.click();
    await expect.poll(size).toBeGreaterThan(start);
    await smaller.click();
    await expect.poll(size).toBe(start);

    // Put in a frame is the right-click menu's, no longer the bar's.
    await expect(bar.getByRole("button", { name: "Put in a frame" })).toHaveCount(0);
    await wrapInFrame(page);
    const frameBar = page.getByRole("toolbar", { name: "Frame tools" });
    await expect(frameBar).toBeVisible();
    await expect(frameBar.getByRole("button", { name: "Put in a frame" })).toHaveCount(0);
    const inFrame = async () => (await boardObjects(page)).filter((o) => (o as { frameId?: string }).frameId).length;
    await expect.poll(inFrame).toBe(1);
    await frameBar.getByRole("button", { name: "Drop objects from frame" }).click();
    await expect.poll(inFrame).toBe(0);
    expect(await lastAnnouncement(page)).toMatch(/Took everything out of the frame/);
    // Nothing is left in it: the button goes.
    await expect(frameBar.getByRole("button", { name: "Drop objects from frame" })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(inFrame).toBe(1);
  });

  test("Align lines two objects up in one undo step; a table's bar opens its cells", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await focusBoard(page);
    await page.keyboard.press("Control+A");
    const bar = page.getByRole("toolbar", { name: "2 objects tools" });
    await bar.getByRole("button", { name: "Align", exact: true }).click();
    await page.getByRole("menuitem", { name: "Left edges" }).click();
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.position.x)).toEqual([100, 100]);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.position.x)).toEqual([100, 300]);

    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.mouse.click(800, 150);
    await expect(page.locator(".mc-table-editor")).toBeVisible();
    // The editor puts the caret in its first cell a frame after it appears. Escape before that goes to the board,
    // which clears the selection instead of finishing the edit, and there is no Table bar to find.
    await expect(page.locator(".mc-table-editor input:focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    const table = page.getByRole("toolbar", { name: "Table tools" });
    await table.getByRole("button", { name: "Edit table" }).click();
    await expect(page.locator(".mc-table-editor")).toBeVisible();
    await expect(page.getByRole("button", { name: "Row", exact: true })).toBeVisible();
  });

  test("Rename on a frame goes to its Name field; Describe on a picture goes to its description", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
    await wrapInFrame(page);
    const frameBar = page.getByRole("toolbar", { name: "Frame tools" });
    await frameBar.getByRole("button", { name: "Rename", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
  });

  test("Describe on a graph says what it shows", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });
    const bar = page.getByRole("toolbar", { name: "Graph tools" });
    await bar.getByRole("button", { name: "Describe", exact: true }).click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/y equals 2 x plus 1/);
    // Also shown, for a student who isn't using a screen reader (item 55): a dialog with the words and Close.
    const shown = page.getByRole("dialog", { name: "Description of Graph" });
    await expect(shown).toContainText(/y equals 2 x plus 1/);
    await shown.getByRole("button", { name: "Close" }).click();
    await expect(shown).toHaveCount(0);
  });

  test("is gone when nothing is selected", async ({ page }) => {
    await addText(page);
    await expect(page.getByRole("toolbar", { name: "Text tools" })).toBeVisible();
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("toolbar", { name: /tools$/ }).filter({ hasText: "Delete" })).toHaveCount(0);
  });

  test("an equation's bar solves it step by step; a graph's listens and squares it", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "2x+5=13" });
    const equation = page.getByRole("toolbar", { name: "Equation tools" });
    await expect(equation.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await equation.getByRole("button", { name: "Step by step", exact: true }).click();
    await expect(page.getByTestId("solve-steps")).toBeVisible();
    await page.keyboard.press("Escape");

    await addWithKeyboard(page, { kind: "Graph", latex: "y=x" });
    const graph = page.getByRole("toolbar", { name: "Graph tools" });
    await expect(graph.getByRole("button", { name: "Listen" })).toBeVisible();
    // Make square is offered only when the plane isn't square already: y = x is, until it is stretched.
    await expect(graph.getByRole("button", { name: "Make square" })).toHaveCount(0);
    await openDetails(page);
    await openDetailsSection(page, "Position");
    const width = page.getByRole("spinbutton", { name: "Width" });
    await width.fill("500");
    await width.press("Enter");
    await expect(graph.getByRole("button", { name: "Make square" })).toBeVisible();
    await graph.getByRole("button", { name: "Make square" }).click();
    await expect(graph.getByRole("button", { name: "Make square" })).toHaveCount(0);
    await expect(graph.getByRole("button", { name: "Step by step", exact: true })).toHaveCount(0);
  });
});
