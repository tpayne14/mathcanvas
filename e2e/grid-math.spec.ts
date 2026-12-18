import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, openApp } from "./helpers";
import type { GridMath } from "../src/doc/types";

/** Grid math (Track P): writing math one term to a box of the board's grid. */

const blocks = async (page: Page) => (await boardObjects(page)).filter((o): o is GridMath => o.type === "gridMath");
const rows = (b: GridMath) => b.gridRows.map((r) => r.cells.map((c) => c.content));

/** Clicks a box with the Grid math tool and waits until its field has the focus, so what is typed next goes in it. */
async function writeAt(page: Page, x: number, y: number) {
  await page.mouse.click(x, y);
  await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
}

test.describe("grid math, step P1", () => {
  test("the tool shows a box-sized grid, and a click in a box starts a block there", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await expect(page.getByTestId("box-grid")).toBeVisible();
    await writeAt(page, 500, 300);
    await expect(page.getByTestId("grid-editor")).toBeVisible();
    await page.keyboard.type("2x");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["2x"]]]);
    const [block] = await blocks(page);
    // On the box grid, a whole number of boxes from the board's origin.
    expect(block!.position.x % block!.box.width).toBe(0);
    expect(block!.position.y % block!.box.height).toBe(0);
    await page.screenshot({ path: "/tmp/claude-0/s/618840262453/scratchpad/track-p/p1-box-grid-writing.png" });
  });

  test("Tab moves to the next box, and a second block starts in another box", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await writeAt(page, 300, 250);
    await page.keyboard.type("2x");
    await page.keyboard.press("Tab");
    await page.keyboard.type("3");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["2x", "3"]]]);
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
    await writeAt(page, 300, 500);
    await page.keyboard.type("7");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["2x", "3"]], [["7"]]]);
    const [a, b] = await blocks(page);
    expect(a!.position.y).not.toBe(b!.position.y);
  });

  test("a block moves a box at a time onto the box grid, and never onto another block", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await writeAt(page, 300, 250);
    await page.keyboard.type("1");
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
    await writeAt(page, 300 + 300, 250);
    await page.keyboard.type("2");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await blocks(page)).length).toBe(2);
    // Escape again leaves the tool; the first block is then picked and moved with the arrow keys.
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.mouse.click(300 + 20, 250 + 20);
    const [before] = await blocks(page);
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    const [a, b] = await blocks(page);
    expect(a!.position.y).toBe(before!.position.y);
    expect(a!.position.x).toBeGreaterThan(before!.position.x);
    expect(a!.position.x % a!.box.width).toBe(0);
    // Never over the second block: it stops short of it.
    expect(a!.position.x + a!.box.width).toBeLessThanOrEqual(b!.position.x);
  });
});

test.describe("grid math, step P2", () => {
  const start = async (page: Page) => {
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await writeAt(page, 300, 250);
  };

  test("typing 2x+3=7, Enter, 2x=4 fills a box for each term and sign, and a new row under the first box", async ({
    page,
  }) => {
    await start(page);
    await page.keyboard.type("2x+3=7");
    await page.keyboard.press("Enter");
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    await page.keyboard.type("2x=4");
    await expect
      .poll(async () => (await blocks(page)).map(rows))
      .toEqual([
        [
          ["2x", "+", "3", "=", "7"],
          ["2x", "=", "4"],
        ],
      ]);
    const [b] = await blocks(page);
    expect(b!.gridRows[0]!.cells.map((c) => c.kind)).toEqual(["math", "sign", "math", "sign", "math"]);
    await page.screenshot({ path: "/tmp/claude-0/s/618840262453/scratchpad/track-p/p2-two-rows-writing.png" });
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
    await page.screenshot({ path: "/tmp/claude-0/s/618840262453/scratchpad/track-p/p2-two-rows-rest.png" });
  });

  test("Space moves to the next box and Backspace in an empty box goes back, closing the gap", async ({ page }) => {
    await start(page);
    await page.keyboard.type("5");
    await page.keyboard.press("Space");
    await page.keyboard.type("6");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["5", "6"]]]);
    await page.keyboard.press("Space");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["5"]]]);
  });

  test("a term too wide for a box widens to two", async ({ page }) => {
    await start(page);
    await page.keyboard.type("-125x^2");
    await expect.poll(async () => (await blocks(page))[0]?.gridRows[0]?.cells[0]?.span).toBe(2);
    await page.waitForTimeout(200);
    await page.screenshot({ path: "/tmp/claude-0/s/618840262453/scratchpad/track-p/p2-widened.png" });
  });

  test("typing a term at a time undoes a term at a time", async ({ page }) => {
    await start(page);
    await page.keyboard.type("2x+3");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["2x", "+", "3"]]]);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await blocks(page)).map(rows)).toEqual([[["2x", "+"]]]);
  });

  test("a word in quotes is a text box, and a fraction makes the row taller", async ({ page }) => {
    await start(page);
    await page.keyboard.type('"Step');
    await page.keyboard.press("Space");
    await page.keyboard.type("1");
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await blocks(page))[0]?.gridRows[0]?.cells[0]).toMatchObject({ kind: "text" });
    await page.keyboard.press("Enter");
    await page.keyboard.type("1/2");
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await blocks(page))[0]?.gridRows[1]?.cells[0]?.content).toMatch(/frac/);
    // The row grows to two boxes tall for the stacked fraction.
    await expect
      .poll(async () => (await page.locator('.mc-grid-cell[data-row="1"]').first().boundingBox())?.height)
      .toBeGreaterThan(100);
    await page.screenshot({ path: "/tmp/claude-0/s/618840262453/scratchpad/track-p/p2-fraction.png" });
  });
});
