import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addSystem,
  addWithKeyboard,
  boardObjects,
  fakeRecognition,
  focusBoard,
  openApp,
  openDetails,
  openDetailsSection,
  say,
  typeMath,
} from "./helpers";

/** An equation linked to a graph (the owner's request, 1 December 2026; Phase 2, step G4). */

async function equationAndGraph(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 0 });
  await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 30, y: 300 });
  const objects = await boardObjects(page);
  return {
    graph: objects.find((o) => o.type === "graph")!.id,
    equation: objects.find((o) => o.type === "equation")!.id,
  };
}

/** The curves the linked equations add to a graph on the board (its own functions are `data-function` too). */
const linkedCurves = (page: Page) => page.locator('[data-math="graph"] [data-function^="equation:"]');

async function linkThem(page: Page) {
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+A");
  await expect(page.getByRole("toolbar", { name: "2 objects tools" })).toBeVisible();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Link function to graph" }).click();
}

test.describe("Link function to graph", () => {
  test("a system linked to a graph draws both lines and marks where they cross", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 0 });
    await addSystem(page, "y=2x+1", "x+y=7", { x: 30, y: 300 });
    await linkThem(page);
    await expect(linkedCurves(page)).toHaveCount(2);
    await expect(page.locator('[data-math="graph"] [data-point^="system:"]')).toHaveCount(1);
    await expect(page.locator('[data-math="graph"]').first()).toContainText("(2, 5)");
  });

  test("with an equation and a graph selected, the menu links them; the graph draws the equation, never stores it", async ({
    page,
  }) => {
    const { graph, equation } = await equationAndGraph(page);
    await expect(linkedCurves(page)).toHaveCount(0);
    await linkThem(page);
    await expect(linkedCurves(page)).toHaveCount(1);
    const objects = await boardObjects(page);
    expect(objects.find((o) => o.id === equation)).toMatchObject({ graphLink: graph });
    expect(objects.find((o) => o.id === graph)).toMatchObject({
      functions: [expect.objectContaining({ latex: "y=x" })],
    });
  });

  test("Undo takes the link away and Redo brings it back; the graph's More menu unlinks what follows it", async ({
    page,
  }) => {
    const { graph, equation } = await equationAndGraph(page);
    await linkThem(page);
    await expect(linkedCurves(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(linkedCurves(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(linkedCurves(page)).toHaveCount(1);

    // Select just the graph: its More menu offers Unlink for what follows it.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.click(5, 5);
    await page
      .locator(`[data-object-id="${graph}"]`)
      .first()
      .click({ position: { x: 20, y: 20 } });
    const graphBar = page.getByRole("toolbar", { name: /^Graph.* tools/ });
    await graphBar.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Unlink / }).click();
    await expect(linkedCurves(page)).toHaveCount(0);
    expect((await boardObjects(page)).find((o) => o.id === equation)).not.toHaveProperty("graphLink");
  });

  test("the command box's “link to graph” links the selected equation and graph", async ({ page }) => {
    const { graph, equation } = await equationAndGraph(page);
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await page.getByRole("combobox", { name: "What would you like to do?" }).fill("link to graph");
    await page.keyboard.press("Enter");
    await expect(linkedCurves(page)).toHaveCount(1);
    expect((await boardObjects(page)).find((o) => o.id === equation)).toMatchObject({ graphLink: graph });
  });

  test("by voice, “link to graph 2” picks one of several graphs", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 0 });
    await addWithKeyboard(page, { kind: "Graph", latex: "y=-x", x: 500, y: 400 });
    await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 30, y: 300 });
    const objects = await boardObjects(page);
    const graphs = objects.filter((o) => o.type === "graph");
    const equation = objects.find((o) => o.type === "equation")!.id;
    // The equation is selected (the last thing added); two graphs make plain "link to graph" ambiguous.
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await say(page, "link to graph 2");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    await expect
      .poll(async () => (await boardObjects(page)).find((o) => o.id === equation))
      .toMatchObject({ graphLink: graphs[1]!.id });
  });

  test("the graph's edit panel says what is linked to it", async ({ page }) => {
    const { graph } = await equationAndGraph(page);
    await linkThem(page);
    await expect(linkedCurves(page)).toHaveCount(1);
    await page.mouse.click(5, 5);
    await page.locator(`[data-object-id="${graph}"]`).first().click();
    // What is linked is in Details' Links section, which starts closed.
    await openDetails(page);
    await openDetailsSection(page, "Links");
    await expect(page.getByTestId("graph-linked")).toContainText(/Shows .*2/);
  });

  test("the graph follows the equation as it is typed, before it is saved", async ({ page }) => {
    const { equation } = await equationAndGraph(page);
    await linkThem(page);
    const curve = linkedCurves(page);
    await expect(curve).toHaveCount(1);
    const before = await curve.getAttribute("d");

    await page.mouse.click(5, 5);
    await page.locator(`[data-object-id="${equation}"]`).first().click();
    await page.getByTestId("context-bar").getByRole("button", { name: "Edit", exact: true }).click();
    // Typing y = 3x in the equation's field: the graph's line changes with it, with the equation still open.
    await typeMath(page, page.locator("math-field").first(), "y=3x");
    await expect.poll(() => curve.getAttribute("d")).not.toBe(before);
    expect((await boardObjects(page)).find((o) => o.id === equation)).toMatchObject({ latex: "y=2x+1" });
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => (await boardObjects(page)).find((o) => o.id === equation))
      .toMatchObject({
        latex: "y=3x",
      });
    await expect(linkedCurves(page)).toHaveCount(1);
  });

  test("a linked equation's letters get sliders on the graph, and moving one moves the line", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 0 });
    await addWithKeyboard(page, { kind: "Formula", latex: "y=mx+b", x: 30, y: 300 });
    await linkThem(page);
    const curve = linkedCurves(page);
    await expect(curve).toHaveCount(1);
    const slider = page.locator('[data-math="graph"] [data-parameter="m"]');
    await expect(slider).toBeVisible();
    const before = await curve.getAttribute("d");
    await slider.fill("3");
    await expect.poll(() => curve.getAttribute("d")).not.toBe(before);
    const graph = (await boardObjects(page)).find((o) => o.type === "graph") as unknown as {
      parameters: { name: string; value: number }[];
    };
    expect(graph.parameters.find((p) => p.name === "m")?.value).toBe(3);
  });
});
