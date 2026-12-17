import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, openApp } from "./helpers";

/** Wires, shown equations and connection points while something is dragged (T5, T7, T18, T20, T21, T22, T38). */

async function showEquations(page: Page) {
  // By keyboard: the bar's own layout (its wrapping at other font sizes) is not what these tests are about.
  await page.getByRole("toolbar", { name: "Graph tools" }).getByRole("button", { name: "More", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Show equations" }).focus();
  await page.keyboard.press("Enter");
}

async function graphWithEquations(page: Page, x = 300, y = 260) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x, y });
  const graph = (await boardObjects(page)).find((o) => o.type === "graph")!.id;
  await showEquations(page);
  return graph;
}

async function tableAndGraph(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.mouse.click(760, 400);
  const editor = page.locator(".mc-table-editor");
  await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
  await page.keyboard.type("2");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x: 100, y: 120 });
  const objects = await boardObjects(page);
  await showEquations(page);
  return { graph: objects.find((o) => o.type === "graph")!.id, table: objects.find((o) => o.type === "table")!.id };
}

const centre = async (el: Locator) => {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const wires = (page: Page) => page.locator("path.mc-wire:not([data-testid])");
const label = (page: Page) => page.locator("[data-function-label]").first();

test.describe("real-time drags", () => {
  test("T7: dragging a wire draws it from the start point to the pointer, before it is dropped", async ({ page }) => {
    await graphWithEquations(page, 100, 160);
    const output = page.getByRole("button", { name: /Graph.*function 1, output/ });
    const start = await centre(output);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 60, start.y + 60, { steps: 4 });
    const live = page.getByTestId("live-wire");
    for (const to of [
      { x: 900, y: 600 },
      { x: 1000, y: 300 },
    ]) {
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await expect(live).toHaveCount(1);
      await expect(async () => {
        const box = (await live.boundingBox())!;
        // The wire's far end is at the pointer (its box runs from the start point to there).
        expect(Math.abs(box.x + box.width - to.x)).toBeLessThanOrEqual(8);
        expect(Math.abs(box.x - start.x)).toBeLessThanOrEqual(40);
      }).toPass();
    }
    // Nothing is in the document yet.
    await expect(wires(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(live).toHaveCount(0);
  });

  test("T20: moving a graph moves its shown equations with it, as it goes", async ({ page }) => {
    const id = await graphWithEquations(page);
    const body = label(page).locator("button");
    const before = (await body.boundingBox())!;
    const graph = page.locator(`[data-object-id="${id}"]`).first();
    const g = (await graph.boundingBox())!;
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2 + 40, g.y + g.height / 2 + 30, { steps: 5 });
    await page.mouse.move(g.x + g.width / 2 + 120, g.y + g.height / 2 + 90, { steps: 5 });
    // Still held: the label has already moved by the same amount.
    await expect(async () => {
      const now = (await body.boundingBox())!;
      expect(Math.abs(now.x - before.x - 120)).toBeLessThanOrEqual(6);
      expect(Math.abs(now.y - before.y - 90)).toBeLessThanOrEqual(6);
    }).toPass();
    await page.mouse.up();
    // Dropped: one undo step puts the graph and the label back.
    await page.keyboard.press("Control+z");
    await expect(async () => {
      const back = (await body.boundingBox())!;
      expect(Math.abs(back.x - before.x)).toBeLessThanOrEqual(2);
    }).toPass();
  });

  test("T38: moving an object with a wire, the wire follows as it goes", async ({ page }) => {
    const { table } = await tableAndGraph(page);
    await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
    await page.getByRole("button", { name: /Table.*column y, connect here/ }).click();
    await expect(wires(page)).toHaveCount(1);
    const wire = wires(page).first();
    const before = (await wire.boundingBox())!;
    const t = page.locator(`[data-object-id="${table}"]`).first();
    const tb = (await t.boundingBox())!;
    await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await page.mouse.down();
    await page.mouse.move(tb.x + tb.width / 2 + 80, tb.y + tb.height / 2 + 120, { steps: 8 });
    // Held, not dropped: the wire's far end has moved with the table.
    await expect(async () => {
      const now = (await wire.boundingBox())!;
      expect(now.x + now.width).toBeGreaterThan(before.x + before.width + 40);
    }).toPass();
    await page.mouse.up();
  });

  test("T21: dragging a shown equation snaps it to the side it would land on, while dragging", async ({ page }) => {
    const id = await graphWithEquations(page);
    await expect(label(page)).toHaveAttribute("data-side", "right");
    const body = label(page).locator("button");
    const g = (await page.locator(`[data-object-id="${id}"]`).first().boundingBox())!;
    const from = await centre(body);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, g.y - 30, { steps: 8 });
    // Not let go yet: it is already at the top.
    await expect(label(page)).toHaveAttribute("data-side", "top");
    await expect(label(page)).toHaveAttribute("data-dragging", "");
    await page.mouse.up();
    await expect(label(page)).toHaveAttribute("data-side", "top");
  });

  test("T18: a shown equation sits against the graph, and its connection point is on the outer side", async ({
    page,
  }) => {
    const id = await graphWithEquations(page);
    const g = (await page.locator(`[data-object-id="${id}"]`).first().boundingBox())!;
    const body = (await label(page).locator("button").boundingBox())!;
    const point = await centre(page.getByRole("button", { name: /Graph.*function 1, output/ }));
    expect(body.x - (g.x + g.width)).toBeLessThanOrEqual(16);
    expect(body.x - (g.x + g.width)).toBeGreaterThanOrEqual(0);
    expect(point.x).toBeGreaterThan(body.x + body.width);
  });
});

test.describe("small connection points", () => {
  const dot = (page: Page, name: RegExp) =>
    page.getByRole("button", { name }).evaluate((el) => {
      const before = getComputedStyle(el, "::before");
      const box = el.getBoundingClientRect();
      return { dot: parseFloat(before.width), hit: Math.min(box.width, box.height) };
    });

  test("T5/T22: by default a connection point is a dot about 10 px across, with a hit area of the target size", async ({
    page,
  }) => {
    await graphWithEquations(page);
    const small = await dot(page, /Graph.*function 1, output/);
    expect(small.dot).toBeGreaterThanOrEqual(9);
    expect(small.dot).toBeLessThanOrEqual(12);
    expect(small.hit).toBeGreaterThanOrEqual(40);
  });

  test("T5: a selected function's point sits at the object's edge, off its text", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 300, y: 260 });
    const id = (await boardObjects(page)).find((o) => o.type === "equation")!.id;
    const eq = (await page.locator(`[data-object-id="${id}"]`).first().boundingBox())!;
    const output = page.getByRole("button", { name: /Output of/ });
    await expect(output).toBeVisible();
    const hit = (await output.boundingBox())!;
    // The hit area starts no more than a dot's width inside the equation's right edge.
    expect(hit.x).toBeGreaterThanOrEqual(eq.x + eq.width - 8);
  });

  test("T22: with Largest buttons the points keep their big size", async ({ page }) => {
    await graphWithEquations(page);
    await page.evaluate(() => (document.documentElement.dataset.targets = "largest"));
    const big = await dot(page, /Graph.*function 1, output/);
    expect(big.dot).toBe(14);
    expect(big.hit).toBeGreaterThanOrEqual(64);
  });
});
