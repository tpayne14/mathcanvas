import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, mathOnBoard, openApp, openDetails, openDetailsSection } from "./helpers";

/**
 * The gaps between neighboring vertical gridlines in a graph, in pixels on
 * screen, and the numbers along its axes. Read from the two paths the grid is
 * drawn with (numbered lines, and the light ones between them).
 */
async function grid(plot: Locator) {
  return plot.evaluate((root) => {
    const svg = root.querySelector<SVGSVGElement>(".mc-graph svg")!;
    const scale = svg.getBoundingClientRect().width / svg.clientWidth;
    const xs = new Set<number>();
    for (const path of root.querySelectorAll("[data-gridlines]")) {
      // "M x y L x y M …": each line from a move to a line-to. A vertical one has both ends at the same x.
      const tokens = (path.getAttribute("d") ?? "").match(/[ML]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
      let from: number | null = null;
      for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === "M") from = Number(tokens[i + 1]);
        else if (tokens[i] === "L" && from !== null && Math.abs(Number(tokens[i + 1]) - from) < 0.01) {
          xs.add(Math.round(from * scale * 10) / 10);
        }
      }
    }
    const sorted = [...xs].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((x, i) => x - sorted[i]!);
    return {
      lines: sorted.length,
      closest: Math.min(...gaps),
      widest: Math.max(...gaps),
      numbers: [...root.querySelectorAll("[data-axis-number]")].map((t) => t.textContent?.trim()).filter(Boolean),
    };
  });
}

async function newGraph(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
  return mathOnBoard(page).first();
}

test.describe("graph gridlines", () => {
  test("a new graph has a gridline at every whole number, numbered every 5", async ({ page }) => {
    const graph = await newGraph(page);
    await expect.poll(async () => (await grid(graph)).lines).toBeGreaterThan(15);
    const g = await grid(graph);
    // −10 to 10 across 360 pixels.
    expect(g.closest).toBeCloseTo(18, 0);
    expect(g.widest).toBeCloseTo(18, 0);
    expect(g.numbers).toEqual(expect.arrayContaining(["5", "−5"]));
    expect(g.numbers).not.toContain("1");
  });

  test("zooming in a little at a time, gridlines stay apart and fill in halfway before they spread far", async ({
    page,
  }) => {
    const graph = await newGraph(page);
    const container = mathOnBoard(page);
    let box = (await container.boundingBox())!;
    await page.mouse.dblclick(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await expect(page.locator(".mc-embed").first()).toHaveClass(/mc-embed-live/);
    box = (await container.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const seen = new Set<string>();
    // About 8% closer each step, 24 steps: from −10 to 10 down to about −1.5 to 1.5.
    for (let step = 0; step < 24; step++) {
      await page.mouse.wheel(0, -40);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const g = await grid(graph);
      // Never so close they blur together, never far apart: a line halfway between numbers at least (the
      // owner's request), or at every whole number.
      expect(g.closest, `step ${step}`).toBeGreaterThanOrEqual(13.5);
      expect(g.widest, `step ${step}`).toBeLessThan(70);
      seen.add(g.numbers.join(" "));
    }
    // The numbers changed step on the way in (5s, then 2s, then 1s...).
    expect(seen.size).toBeGreaterThan(3);
  });

  test("zooming the board doesn't change a graph's gridlines, only how big they're shown (the owner's request)", async ({
    page,
  }) => {
    const graph = await newGraph(page);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await grid(graph)).widest).toBeCloseTo(18, 0);
    const before = await grid(graph);
    const zoomOut = page.getByRole("button", { name: "Zoom out", exact: true }).last();
    for (let i = 0; i < 3; i++) await zoomOut.click();
    // Smaller on screen, the same lines: still one at every whole number.
    await expect.poll(async () => (await grid(graph)).widest).toBeLessThan(14);
    expect(await grid(graph)).toMatchObject({ lines: before.lines, numbers: before.numbers });
    await page
      .getByRole("button", { name: /Reset zoom/ })
      .last()
      .click();
    const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true }).last();
    for (let i = 0; i < 2; i++) await zoomIn.click();
    // Bigger on screen, still the same lines: none added between the whole numbers.
    await expect.poll(async () => (await grid(graph)).closest).toBeGreaterThan(25);
    expect(await grid(graph)).toMatchObject({ lines: before.lines, numbers: before.numbers });
  });

  test("in Interactive graphing, the enlarged graph has the board's gridlines, and they stay apart as it zooms", async ({
    page,
  }) => {
    const graph = await newGraph(page);
    await expect.poll(async () => (await grid(graph)).lines).toBeGreaterThan(15);
    const onBoard = await grid(graph);
    await openDetails(page);
    await page.locator("#details-region").getByRole("button", { name: "Move points" }).click();
    const plot = page.getByTestId("graphing-plot");
    await expect(plot).toBeVisible();
    // Enlarged to fill the screen: the same gridlines, at every whole number.
    await expect.poll(async () => (await grid(plot)).lines).toBe(onBoard.lines);
    await page.locator('[data-graphing-tool="pan"]').click();
    const box = (await plot.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let step = 0; step < 16; step++) {
      await page.mouse.wheel(0, -40);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const g = await grid(plot);
      expect(g.closest, `step ${step}`).toBeGreaterThanOrEqual(13.5);
    }
  });

  test("each axis has an arrow at both ends: it carries on both ways", async ({ page }) => {
    const graph = await newGraph(page);
    await expect(graph.locator(".mc-graph svg line[marker-start][marker-end]")).toHaveCount(2);
  });

  test("a graph made small on the board keeps its numbers, numbered more often to fit", async ({ page }) => {
    const graph = await newGraph(page);
    await expect.poll(async () => (await grid(graph)).numbers).toEqual(["−5", "5", "−5", "5"]);
    const details = page.locator("#details-region");
    for (const side of ["180", "120"]) {
      for (const name of ["Width", "Height"]) {
        const field = details.getByRole("spinbutton", { name, exact: true });
        await openDetails(page);
        await openDetailsSection(page, "Position");
        await field.fill(side);
        await field.press("Enter");
      }
      // Before, only ±10 were left, right at the edges, where there was no room: no numbers at all.
      await expect.poll(async () => (await grid(graph)).numbers, `${side} wide`).toEqual(["−5", "5", "−5", "5"]);
      const box = (await graph.boundingBox())!;
      for (const number of await graph.locator("[data-axis-number]").all()) {
        const at = (await number.boundingBox())!;
        expect(at.x).toBeGreaterThanOrEqual(box.x);
        expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width);
      }
    }
  });

  test("panned away from an axis, its numbers stay along the graph's edge, lighter", async ({ page }) => {
    const graph = await newGraph(page);
    const details = page.locator("#details-region");
    const view = async (name: string, value: string) => {
      const field = details.getByRole("spinbutton", { name, exact: true });
      await openDetails(page);
      await field.fill(value);
      await field.press("Enter");
    };
    const numbers = (axis: "x" | "y") => graph.locator(`[data-axis-number="${axis}"]`);
    await expect(numbers("x").first()).toBeVisible();
    await expect(graph.locator("[data-axis-number][data-pinned]")).toHaveCount(0);

    // The x-axis below the view: its numbers along the bottom edge, in grey.
    await view("y to", "23");
    await view("y from", "3");
    await expect(numbers("x")).toHaveText(["−5", "5"]);
    const box = (await graph.boundingBox())!;
    for (const number of await numbers("x").all()) {
      await expect(number).toHaveAttribute("data-pinned", "");
      await expect(number).toHaveAttribute("fill", "#6c757d");
      const at = (await number.boundingBox())!;
      expect(box.y + box.height - (at.y + at.height)).toBeLessThan(12);
    }
    // The y-axis is still in view: its numbers as usual.
    await expect(numbers("y").first()).not.toHaveAttribute("data-pinned", "");

    // Both axes off to the bottom left: the y-axis's numbers down the left edge too.
    await view("x to", "24");
    await view("x from", "4");
    await expect(numbers("y").first()).toHaveAttribute("data-pinned", "");
    for (const number of await numbers("y").all()) {
      expect((await number.boundingBox())!.x - box.x).toBeLessThan(12);
    }
    await expect(numbers("x").first()).toHaveAttribute("data-pinned", "");
  });
});
