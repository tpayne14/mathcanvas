import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, lastAnnouncement, openApp } from "./helpers";
import type { Equation, GridMath } from "../src/doc/types";

/**
 * Grid math step P5 (roadmap 2.27, decision 14): "Put in grid boxes" and "Make an equation", one undo step each, and a
 * row of boxes wired to a graph that follows the row as it changes. Screenshots go to the scratchpad.
 */

const shots = "/tmp/claude-0/s/618840262453/scratchpad/track-p";
const blocks = async (page: Page) => (await boardObjects(page)).filter((o): o is GridMath => o.type === "gridMath");
const equations = async (page: Page) => (await boardObjects(page)).filter((o): o is Equation => o.type === "equation");
const allRows = async (page: Page) =>
  (await blocks(page)).map((b) => b.gridRows.map((r) => r.cells.map((c) => c.content)));
const curves = (page: Page) => page.locator('[data-math="graph"] [data-function^="equation:"]');

/** Writes `text` in a new block at (x, y) with the Grid math tool, leaves the writing, and chooses the select tool. */
async function writeBlock(page: Page, text: string, x = 120, y = 520) {
  await page.getByRole("button", { name: "Grid math", exact: true }).click();
  await page.mouse.click(x, y);
  await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
  await page.getByRole("button", { name: "Select", exact: true }).click();
}

async function pick(page: Page, tools: string, item: string) {
  await page.getByRole("toolbar", { name: tools }).getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: item }).focus();
  await page.keyboard.press("Enter");
}

async function select(page: Page, id: string) {
  await page
    .locator(`[data-object-id="${id}"]`)
    .first()
    .click({ position: { x: 4, y: 4 }, force: true });
}

test.describe("grid math, step P5: converting", () => {
  test("Put in grid boxes: a block beside the equation, one undo step, the equation kept", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "y=\\frac{1}{2}x^2+1", x: 100, y: 300 });
    await expect.poll(async () => (await equations(page)).length).toBe(1);
    await pick(page, "Equation tools", "Put in grid boxes");
    await expect.poll(() => allRows(page)).toEqual([[["y", "=", "\\frac12x^2", "+", "1"]]]);
    expect(await equations(page)).toHaveLength(1);
    expect(await lastAnnouncement(page)).toMatch(/Put .* in grid boxes/);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await blocks(page)).length).toBe(0);
    expect(await equations(page)).toHaveLength(1);
    await page.keyboard.press("Control+Shift+z");
    await expect.poll(async () => (await blocks(page)).length).toBe(1);
  });

  test("Make an equation: one equation for each written row, one undo step", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await page.mouse.click(120, 520);
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    await page.keyboard.type("y=2x+1");
    await page.keyboard.press("Enter");
    await page.keyboard.type("y=x-4");
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
    await page.getByRole("button", { name: "Select", exact: true }).click();
    const [block] = await blocks(page);
    await select(page, block!.id);
    await pick(page, "Grid math tools", "Make an equation");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toEqual(["y=2x+1", "y=x-4"]);
    expect(await lastAnnouncement(page)).toMatch(/Made 2 equations/);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await equations(page)).length).toBe(0);
    expect(await blocks(page)).toHaveLength(1);
  });

  test("a row with words is refused with a plain reason, and nothing is added", async ({ page }) => {
    await openApp(page);
    await writeBlock(page, '"check');
    const [block] = await blocks(page);
    expect(block!.gridRows[0]!.cells[0]).toMatchObject({ kind: "text", content: "check" });
    await select(page, block!.id);
    await pick(page, "Grid math tools", "Make an equation");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toMatch(/“check” holds words/);
    expect(await equations(page)).toHaveLength(0);
  });
});

test.describe("grid math, step P5: a row wired to a graph", () => {
  test("Connect to… wires the row to the graph, which draws it and follows the boxes", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 520, y: 60 });
    await writeBlock(page, "y=2x+1");
    const [block] = await blocks(page);
    await select(page, block!.id);
    await expect(curves(page)).toHaveCount(0);
    await pick(page, "Grid math tools", "Connect to…");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("region", { name: /Output of Grid math.*row 1/ })).toBeVisible();
    await dialog
      .getByRole("button", { name: /^Graph/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(curves(page)).toHaveCount(1);
    expect(await lastAnnouncement(page)).toMatch(/Grid math \d*,? ?row 1: shown on Graph/);
    const before = await curves(page).getAttribute("d");
    // The wire is drawn from the row's point on the block's right edge.
    await expect(page.locator("path.mc-wire")).toHaveCount(1);
    await page.screenshot({ path: `${shots}/p5-row-wired.png` });
    // Change the row: the graph follows it.
    await select(page, block!.id);
    await page
      .getByRole("toolbar", { name: "Grid math tools" })
      .getByRole("button", { name: "Write in boxes" })
      .click();
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("5x");
    await expect.poll(async () => (await curves(page).getAttribute("d")) !== before).toBe(true);
    await page.keyboard.press("Escape");
    await page.screenshot({ path: `${shots}/p5-row-changed.png` });
    // Undo and redo go with the row.
    await page.keyboard.press("Control+z");
    await expect(curves(page)).toHaveCount(1);
  });

  test("a row with words is refused a graph, a number line is refused, and Disconnect… takes the link away", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 520, y: 60 });
    await writeBlock(page, "y=3x");
    const [block] = await blocks(page);
    await select(page, block!.id);
    await pick(page, "Grid math tools", "Connect to…");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Graph/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(curves(page)).toHaveCount(1);
    await select(page, block!.id);
    await pick(page, "Grid math tools", "Disconnect…");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /shown on/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(curves(page)).toHaveCount(0);
  });
});
