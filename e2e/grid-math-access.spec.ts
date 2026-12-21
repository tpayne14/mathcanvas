import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, fakeRecognition, focusBoard, lastAnnouncement, openApp, say } from "./helpers";
import type { Equation, GridMath } from "../src/doc/types";

/**
 * Grid math (Track P, roadmap 2.27) with only one kind of input: only the keyboard, only voice, only two switches, only
 * dwell. P4 does the moving of terms; P5 and P6 add the rest as they land.
 */

const blocks = async (page: Page) => (await boardObjects(page)).filter((o): o is GridMath => o.type === "gridMath");
const rows = (b: GridMath) => b.gridRows.map((r) => r.cells.map((c) => c.content));
const allRows = async (page: Page) => (await blocks(page)).map(rows);
const equations = async (page: Page) => (await boardObjects(page)).filter((o): o is Equation => o.type === "equation");
const curves = (page: Page) => page.locator('[data-math="graph"] [data-function^="equation:"]');

/** Counts pointer presses from now on (the page is already open). */
async function countPointerPresses(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __presses: number };
    w.__presses = 0;
    for (const type of ["pointerdown", "mousedown", "touchstart", "click"])
      window.addEventListener(
        type,
        (e) => {
          if (type === "click" && (e as MouseEvent).detail === 0) return;
          w.__presses++;
        },
        true,
      );
  });
}
const presses = (page: Page) => page.evaluate(() => (window as unknown as { __presses: number }).__presses);

/**
 * Writes `2x+3=7` in a block (with the keyboard, before any other input is turned on), then reopens the page with these
 * settings on and the block as it was left (the board is kept on the device).
 */
async function withSum(
  page: Page,
  settings: Record<string, unknown>,
  text = "2x+3=7",
  /** More on the board, added with the keyboard before the settings change. */
  extra?: (page: Page) => Promise<void>,
) {
  await openApp(page);
  if (extra) await extra(page);
  await page.getByRole("button", { name: "Grid math", exact: true }).click();
  await page.mouse.click(300, 250);
  await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await blocks(page)).length).toBe(1);
  // The board is kept on the device a moment after a change.
  await page.waitForTimeout(1500);
  await page.evaluate((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, settings);
  await page.reload();
  await expect.poll(async () => (await blocks(page)).length).toBe(1);
}

/** Two switches: Space moves the ring on, Enter chooses. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 90) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}
async function scanWithin(page: Page, name: RegExp | string) {
  const first = await labelText(page);
  for (let i = 0; i < 90; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return true;
    if (text === "Back" || (i > 0 && text === first)) return false;
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  return false;
}
async function chooseInParts(page: Page, item: RegExp | string) {
  for (let part = 1; part <= 12; part++) {
    if (!(await scanWithin(page, new RegExp(`, part ${part}$`)))) break;
    await page.keyboard.press("Enter");
    if (await scanWithin(page, item)) {
      await page.keyboard.press("Enter");
      return;
    }
    await scanTo(page, "Back");
    await page.keyboard.press("Enter");
  }
  throw new Error(`No part held ${String(item)}; the ring is on ${await labelText(page)}`);
}

test.describe("only the keyboard", () => {
  test("a block is made, a term moved and the box writing goes on; no pointer press", async ({ page }) => {
    await openApp(page);
    await countPointerPresses(page);
    await focusBoard(page);
    await page.keyboard.press("x");
    await page.keyboard.press("Enter");
    await expect(page.locator(".mc-grid-editor math-field")).toBeFocused();
    await page.keyboard.type("2x+3=7");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    // "Move term" in the bar under the block, by Tab and Enter, picks up the term in the box being written in.
    await page.keyboard.press("Alt+m");
    await expect(page.getByTestId("grid-place")).toBeFocused();
    // The places are listed in reading order and it starts on the last, the = box; Left goes back one place, to the gap
    // between 3 and =, and Enter puts the 7 down there.
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "7", "="]]]);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only voice", () => {
  test("“pick up 3”, “next spot”, “place it”, “swap 2x and 7”; no pointer press", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await countPointerPresses(page);
    await focusBoard(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("write two x plus three equals seven in grid boxes");
    await expect.poll(() => allRows(page)).toEqual([[["2x", "+", "3", "=", "7"]]]);
    await talk("pick up 3");
    await expect(page.getByTestId("grid-place")).toBeFocused();
    await talk("next spot");
    await talk("place it");
    await expect(page.getByTestId("grid-place")).toHaveCount(0);
    await expect.poll(async () => (await allRows(page))[0]![0]).not.toEqual(["2x", "+", "3", "=", "7"]);
    await talk("swap 2x and 7");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Swapped/);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only two switches", () => {
  test("Move a term from the block's bar, Pick up, Next spot, Place here; no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await withSum(page, { scanning: "two" });
    await countPointerPresses(page);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Board", "Grid math 1");
    // The bar is placed a moment after the block is chosen.
    await expect.poll(() => labelText(page)).toMatch(/, part 1$/);
    await chooseInParts(page, "Move a term");
    await expect(page.getByTestId("grid-pick-up")).toBeVisible();
    // The ring is back at the top after each press, and the bar is read again a moment later.
    await expect.poll(() => labelText(page)).toBe("Grid math box tools");
    await choose(page, "Grid math box tools", "Next term");
    await expect.poll(() => labelText(page)).toBe("Grid math box tools");
    await choose(page, "Grid math box tools", "Pick up");
    await expect(page.getByTestId("grid-place")).toBeVisible();
    await expect.poll(() => labelText(page)).toBe("Grid math box tools");
    await choose(page, "Grid math box tools", "Next spot");
    await expect.poll(() => labelText(page)).toBe("Grid math box tools");
    await choose(page, "Grid math box tools", "Place here");
    await expect(page.getByTestId("grid-place")).toHaveCount(0);
    await expect.poll(async () => (await allRows(page))[0]![0]).not.toEqual(["2x", "+", "3", "=", "7"]);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only dwell", () => {
  test("resting on the block, Move a term, Pick up and Place here moves a term; no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await withSum(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    const slow = { timeout: 15_000 };
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      // After a press there is a pause before the next one can start.
      await page.waitForTimeout(900);
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    // Dwell on the block selects it (the Select tool); its bar has Move a term.
    await page.getByRole("button", { name: "Select", exact: true }).focus();
    await page.mouse.move(2, 898);
    await page.mouse.move(310, 270);
    const bar = page.getByRole("toolbar", { name: "Grid math tools" });
    await rest(bar.getByRole("button", { name: "Move a term", exact: true }));
    await expect(page.getByTestId("grid-pick-up")).toBeVisible(slow);
    await rest(page.getByTestId("grid-pick-up"));
    await expect(page.getByTestId("grid-place")).toBeVisible(slow);
    await rest(page.getByTestId("grid-next-spot"));
    await rest(page.getByTestId("grid-place"));
    await expect(page.getByTestId("grid-place")).toHaveCount(0, slow);
    await expect.poll(async () => (await allRows(page))[0]![0], slow).not.toEqual(["2x", "+", "3", "=", "7"]);
    expect(await presses(page)).toBe(0);
  });
});

// ---------------------------------------------------------------- step P5's actions, step P6's checks

/** A graph, clear of where the block is written, added with the keyboard (before any other input is turned on). */
const addGraph = (page: Page) => addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 430 });

test.describe("only the keyboard: the links", () => {
  test("Put in grid boxes, Connect to… and Make an equation from the menus; no pointer press", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 520, y: 60 });
    await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 30, y: 300 });
    await countPointerPresses(page);
    const pick = async (tools: string, item: string) => {
      await page.getByRole("toolbar", { name: tools }).getByRole("button", { name: "More", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("menuitem", { name: item }).focus();
      await page.keyboard.press("Enter");
    };
    await pick("Equation tools", "Grid boxes");
    await expect.poll(() => allRows(page)).toEqual([[["y", "=", "2x", "+", "1"]]]);
    await pick("Grid math tools", "Connect to…");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Graph/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(curves(page)).toHaveCount(1);
    await pick("Grid math tools", "An equation");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toEqual(["y=2x+1", "y=2x+1"]);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only voice: the links", () => {
  test("“put in grid boxes”, “connect grid math 1 row 1 to graph 1”, “make an equation from the grid”; no pointer press", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 520, y: 60 });
    await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 30, y: 300 });
    await countPointerPresses(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("put in grid boxes");
    await expect.poll(() => allRows(page)).toEqual([[["y", "=", "2x", "+", "1"]]]);
    await talk("connect grid math 1 row 1 to graph 1");
    await expect(curves(page)).toHaveCount(1);
    await talk("select grid math 1");
    await talk("make an equation from the grid");
    await expect.poll(async () => (await equations(page)).length).toBe(2);
    // The refusal is said, with its reason.
    await talk("put in grid boxes");
    await talk("undo");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only two switches: the links", () => {
  test("Make an equation, then Connect to… the graph, from the block's menu; no pointer press", async ({ page }) => {
    test.setTimeout(300_000);
    await withSum(page, { scanning: "two" }, "y=2x+1", addGraph);
    await countPointerPresses(page);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Board", "Grid math 1");
    await expect.poll(() => labelText(page)).toMatch(/, part 1$/);
    await chooseInParts(page, "More");
    await expect.poll(() => labelText(page)).toBe("Menu");
    await choose(page, "Menu", /^Links/, "Connect to…");
    await expect(page.getByRole("dialog", { name: "Connect to…" })).toBeVisible();
    await choose(page, /Connect to…/, /^Graph/);
    await expect(curves(page)).toHaveCount(1);
    // The block is still chosen: the ring is back at the top, over its bar.
    await expect.poll(() => labelText(page)).toBe("Grid math tools");
    await choose(page, "Grid math tools");
    await chooseInParts(page, "More");
    await expect.poll(() => labelText(page)).toBe("Menu");
    await choose(page, "Menu", /^Show as/, "An equation");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toEqual(["y=2x+1"]);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only dwell: the links", () => {
  test("resting on the block, More and Make an equation, then Connect to… and the graph; no pointer press", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await withSum(page, { dwell: true, dwellMs: 500, scanning: "off" }, "y=2x+1", addGraph);
    await countPointerPresses(page);
    const slow = { timeout: 15_000 };
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible(slow);
      await page.waitForTimeout(900);
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await page.getByRole("button", { name: "Select", exact: true }).focus();
    await page.mouse.move(2, 898);
    await page.mouse.move(310, 270);
    const bar = page.getByRole("toolbar", { name: "Grid math tools" });
    await rest(bar.getByRole("button", { name: "More", exact: true }));
    await rest(page.getByRole("menuitem", { name: "Connect to…" }));
    await rest(
      page
        .getByRole("dialog")
        .getByRole("button", { name: /^Graph/ })
        .first(),
    );
    await expect(curves(page)).toHaveCount(1, slow);
    await rest(bar.getByRole("button", { name: "More", exact: true }));
    await rest(page.getByRole("menuitem", { name: "An equation" }));
    await expect.poll(async () => (await equations(page)).map((e) => e.latex), slow).toEqual(["y=2x+1"]);
    expect(await presses(page)).toBe(0);
  });
});
