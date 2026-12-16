import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, expectAccessible, openApp } from "./helpers";

/**
 * Track N, connection points and wires (roadmap 2.22), the whole track: all three links (an equation to a graph,
 * a graph's function to a table column, a table column to a graph) on one board, with only the keyboard and with
 * only the command box (the voice's words), and axe in every theme at the largest buttons. Dwell and two switches
 * are in connect-points.spec.ts (a point chosen by resting on it; "Connect to…" with Space and Enter).
 */

const wires = (page: Page) => page.locator("path.mc-wire");
const box = (page: Page) => page.getByRole("combobox", { name: "What would you like to do?" });

async function board(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x: 100, y: 120 });
  await addWithKeyboard(page, { kind: "Table", x: 700, y: 300 });
  await addWithKeyboard(page, { kind: "Formula", latex: "y=3x", x: 0, y: 450 });
}

async function countPointerPresses(page: Page) {
  await page.addInitScript(() => {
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

test.describe("Track N with only the keyboard", () => {
  test("all three links are made by Tab and Enter, and no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await countPointerPresses(page);
    await board(page);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    const press = async (name: RegExp | string) => {
      const point = page.getByRole("button", { name });
      await point.focus();
      await page.keyboard.press("Enter");
    };
    // The equation, selected last: its output, then the graph's input.
    await press(/^Output of y equals 3 x/);
    await press(/^Graph.*input, connect here/);
    await expect(wires(page)).toHaveCount(1);
    // The graph's functions are listed (the command box: Show equations), then one is joined to the table's column.
    await box(page).fill("show the equations");
    await page.keyboard.press("Enter");
    await press(/function 1, output/);
    await press(/^Table.*column y, connect here/);
    await expect(wires(page)).toHaveCount(2);
    // The column's rows are plotted on the graph: select the table, then its column's point and the graph's.
    await box(page).fill("select table 1");
    await page.keyboard.press("Enter");
    await press(/^Table.*column y/);
    await press(/^Graph.*input, connect here/);
    await expect(wires(page)).toHaveCount(3);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track N by the command box and voice", () => {
  test("all three links are said, and one is taken away", async ({ page }) => {
    test.setTimeout(120_000);
    await board(page);
    const say = async (words: string) => {
      await box(page).fill(words);
      await page.keyboard.press("Enter");
    };
    await say("connect equation 1 to graph 1");
    await expect(wires(page)).toHaveCount(1);
    await say("connect graph 1 function 1 to table 1 column y");
    await expect(wires(page)).toHaveCount(2);
    await say("plot table 1 column y on graph 1");
    await expect(wires(page)).toHaveCount(3);
    await say("disconnect equation 1");
    await expect(wires(page)).toHaveCount(2);
  });
});

test.describe("Track N accessibility", () => {
  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with wires, points and a connection begun, at the largest buttons, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await page.addInitScript(
        (values) => {
          const k = "mathcanvas-settings";
          const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
          saved.state = { ...saved.state, ...values };
          localStorage.setItem(k, JSON.stringify(saved));
        },
        { theme, buttonSize: "largest", motion: "reduce" },
      );
      await board(page);
      await box(page).fill("connect graph 1 function 1 to table 1 column y");
      await page.keyboard.press("Enter");
      await expect(wires(page)).toHaveCount(1);
      await box(page).fill("show the equations");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: /function 1, output/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: /connect here/ }).first()).toBeVisible();
      await expectAccessible(page, testInfo, `track-n-${theme}`);
    });
  }
});
