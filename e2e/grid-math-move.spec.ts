import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardObjects, boardToPage, fakeRecognition, focusBoard, lastAnnouncement, openApp, say } from "./helpers";
import type { GridMath } from "../src/doc/types";

/**
 * Grid math step P4 (roadmap 2.27): moving terms (drag, and pick up and place with the keyboard, switches, dwell and
 * voice) and speaking to the boxes. Screenshots go to the scratchpad.
 */

const shots = "/tmp/claude-0/s/618840262453/scratchpad/track-p";
const blocks = async (page: Page) => (await boardObjects(page)).filter((o): o is GridMath => o.type === "gridMath");
const rows = (b: GridMath) => b.gridRows.map((r) => r.cells.map((c) => c.content));
const allRows = async (page: Page) => (await blocks(page)).map(rows);

async function writeAt(page: Page, x: number, y: number) {
  await page.mouse.click(x, y);
  await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
}

/** Writes 2x+3=7 and leaves the writing, with the Grid math tool still chosen. */
async function sum(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Grid math", exact: true }).click();
  await writeAt(page, 300, 250);
  await page.keyboard.type("2x+3=7");
  await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
  await page.keyboard.press("Escape");
  await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
}

/** The middle of the box at this index of the first row of the first block, on the page. */
async function boxCenter(page: Page, index: number, fraction = 0.5) {
  const [b] = await blocks(page);
  const x = b!.position.x + (index + fraction) * b!.box.width;
  const y = b!.position.y + b!.box.height / 2;
  return boardToPage(page, x, y);
}

test.describe("grid math, step P4: dragging a term", () => {
  test("a term dragged between two boxes is inserted, and one dropped on a box swaps, each one undo step", async ({
    page,
  }) => {
    await sum(page);
    const from = await boxCenter(page, 2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Between the last two boxes' edge: the drop spot is shown while still dragging, and nothing is stored yet.
    const gap = await boxCenter(page, 4, 1);
    await page.mouse.move(from.x + 20, from.y, { steps: 3 });
    await page.mouse.move(gap.x - 4, gap.y, { steps: 6 });
    await expect(page.getByTestId("grid-drop-spot")).toHaveAttribute("data-spot", "insert");
    await expect(page.getByTestId("grid-drag-ghost")).toBeVisible();
    await expect(page.getByTestId("grid-source-box")).toBeVisible();
    expect(await allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    await page.screenshot({ path: `${shots}/p4-drag-insert.png` });
    await page.mouse.up();
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "=", "7", "3"]]]);
    await expect(page.getByTestId("grid-drop-spot")).toHaveCount(0);
    // One undo step puts it back.
    await page.keyboard.press("Control+z");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    // Dropped on a box's middle: they swap.
    const a = await boxCenter(page, 0);
    const b = await boxCenter(page, 4);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 20, a.y, { steps: 3 });
    await page.mouse.move(b.x, b.y, { steps: 8 });
    await expect(page.getByTestId("grid-drop-spot")).toHaveAttribute("data-spot", "swap");
    await page.screenshot({ path: `${shots}/p4-drag-swap.png` });
    await page.mouse.up();
    await expect.poll(() => allRows(page)).toEqual([[["7", "+", "3", "=", "2x"]]]);
    await page.keyboard.press("Control+z");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
  });

  test("dropped back where it was, or off the block, nothing changes", async ({ page }) => {
    await sum(page);
    const from = await boxCenter(page, 2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + 2, { steps: 4 });
    await page.mouse.move(from.x, from.y, { steps: 4 });
    await page.mouse.up();
    expect(await allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
  });
});

test.describe("grid math, step P4: pick up and place", () => {
  test("with only the keyboard: Alt+M picks up the term, arrows choose, Enter places, Escape puts it back", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __presses: number };
      w.__presses = 0;
    });
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("x");
    await page.keyboard.press("Enter");
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    await page.keyboard.type("2x+3=7");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Alt+m");
    await expect(page.getByTestId("grid-place")).toBeFocused();
    await expect(page.getByTestId("grid-source-box")).toBeVisible();
    await expect(page.getByTestId("grid-drop-spot")).toBeVisible();
    await page.screenshot({ path: `${shots}/p4-picked-up.png` });
    // Escape puts it back: nothing moved, and the writing carries on in the same box.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("grid-place")).toHaveCount(0);
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    expect(await allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    await page.keyboard.press("Alt+m");
    // The first place is on the next box ("swap with plus"); Right goes on to between plus and 3, the 3's box, and the gap after it.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect.poll(() => allRows(page)).toEqual([[["+", "3", "2x", "=", "7"]]]);
    expect(await lastAnnouncement(page)).toMatch(/^(Moved|Swapped)/);
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
  });
});

test.describe("grid math, step P4: voice", () => {
  const talk = async (page: Page, words: string) => {
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, words);
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
  };

  test("a dictated sum opens a block, fills its boxes, and the phrases move and edit", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "write two x plus three equals seven in grid boxes");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    // The block is open for writing, so what is said next is its own.
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    await talk(page, "new line");
    await talk(page, "two x equals four");
    await expect
      .poll(() => allRows(page))
      .toEqual([
        [
          ["2x", "+", "3", "=", "7"],
          ["2x", "=", "4"],
        ],
      ]);
    await talk(page, "move 3 to the end");
    await expect.poll(async () => (await allRows(page))[0]![0]).toEqual(["2x", "+", "=", "7", "3"]);
    await talk(page, "swap 2x and 7");
    await expect.poll(async () => (await allRows(page))[0]![0]).toEqual(["7", "+", "=", "2x", "3"]);
    await talk(page, "go back");
    await talk(page, "delete this box");
    // Back from the 4 to the = of row 2, which is taken away, the row closing the gap.
    await expect.poll(async () => (await allRows(page))[0]![1]).toEqual(["2x", "4"]);
    await talk(page, "next box");
    await page.screenshot({ path: `${shots}/p4-voice.png` });
  });

  test("with only the tool chosen, a sum fills a new block; with a block selected, a new row of it", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await page.getByRole("button", { name: "Grid math", exact: true }).click();
    await focusBoard(page);
    await talk(page, "x squared plus one");
    await expect.poll(() => allRows(page)).toEqual([[["x^2", "+", "1"]]]);
    // One Escape leaves the writing with the block still selected: it takes the next sum as a new row.
    // Slow frames, as on a busy CI machine: leaving the writing takes effect a frame after the key.
    await page.evaluate(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => window.setTimeout(() => frame(callback), 400);
    });
    await page.keyboard.press("Escape");
    // Speaking while the box is still open would type into it: wait until the writing has closed and the block has
    // the focus, as a person does who speaks after the key.
    await expect(page.locator(".mc-grid-editor")).toHaveCount(0);
    await expect(page.locator(".mc-objects > [data-object-type=gridMath]")).toBeFocused();
    await talk(page, "x equals two");
    await expect.poll(async () => (await allRows(page))[0]!.length).toBe(2);
  });
});
