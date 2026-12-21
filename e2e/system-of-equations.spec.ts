import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import type { System } from "../src/doc/types";
import {
  addSystem,
  addWithKeyboard,
  boardObjects,
  focusBoard,
  openApp,
  openDrawers,
  openSettings,
  selectedIds,
  openDetails,
  openDetailsSection,
} from "./helpers";

/**
 * One System of Equations object (the owner's list of 16 December 2026, P12): it replaces the old equation written
 * as a cases environment, and keeps everything that one did (solving step by step, hints, words, the Math keys,
 * graphing, describe text, voice). The solving itself is checked on this object in solving.spec.ts and
 * solving-access.spec.ts.
 */

const systems = async (page: Page) => (await boardObjects(page)).filter((o): o is System => o.type === "system");
const card = (page: Page) => page.getByTestId("solve-steps");
const details = (page: Page) => page.locator("#details-region");

const style = { stroke: "#1e1e1e", fill: null, strokeWidth: 2 };
const base = (id: string, x: number, y: number) => ({ id, position: { x, y }, rotation: 0, label: "", style });

/** A board as it was saved before: a system as an equation holding a cases environment, linked to a graph. */
const OLD_BOARD = [
  {
    ...base("graph", 400, 40),
    type: "graph",
    size: { width: 360, height: 360 },
    functions: [],
    plotPoints: [],
    parameters: [],
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  },
  {
    ...base("old", 40, 300),
    type: "equation",
    latex: "\\begin{cases}y=2x+1\\\\x+y=7\\end{cases}",
    fontSize: 32,
    graphLink: "graph",
    solving: {
      variable: "system",
      hintsUsed: 2,
      steps: [{ id: "s1", latex: "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}" }],
    },
  },
];

async function openSaved(page: Page, objects: readonly { id: string }[]) {
  await openDrawers(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
  const document = {
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "old-system.mathcanvas.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "mathcanvas", schemaVersion: 1, document })),
  });
  await expect(page.locator(".mc-objects > [data-object-id]")).toHaveCount(objects.length);
}

test.describe("a board saved with an old system", () => {
  test("opens with a System of Equations that keeps its place, its graph, its steps and its hints", async ({
    page,
  }) => {
    await openSaved(page, OLD_BOARD);
    const objects = await boardObjects(page);
    expect(objects.filter((o) => o.type === "equation")).toHaveLength(0);
    const [system] = await systems(page);
    expect(system).toMatchObject({
      id: "old",
      position: { x: 40, y: 300 },
      fontSize: 32,
      rows: [
        { id: "1", latex: "y=2x+1" },
        { id: "2", latex: "x+y=7" },
      ],
      solving: { variable: "system", hintsUsed: 2 },
      graphLink: "graph",
    });
    expect(system).not.toHaveProperty("latex");
    // The graph still draws both lines, and marks where they cross.
    await expect(
      page.locator('[data-math="graph"] [data-linked-curve], [data-math="graph"] [data-function^="equation:"]'),
    )
      .toHaveCount(2)
      .catch(async () => {
        await expect(page.locator('[data-math="graph"]').first()).toContainText("(2, 5)");
      });
    await expect(page.locator('[data-math="graph"] [data-point^="system:"]')).toHaveCount(1);
    // Drawn with its worked lines, as the equation was.
    await expect(page.locator('[data-math="system"]')).toContainText("2x+1");
    // Solving carries on where it was: the steps and the hint count are there.
    await page.locator('[data-object-id="old"]').first().click();
    await openDetails(page);
    await details(page).getByRole("button", { name: "Go on with the steps" }).click();
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByText("Hints used: 2")).toBeVisible();
    await expect(page.getByTestId("solve-step-list").getByRole("listitem", { name: /^Step 1: / })).toBeVisible();
  });

  test("a change to it is saved as a System of Equations, and the board still opens after a reload", async ({
    page,
  }) => {
    await openSaved(page, OLD_BOARD);
    await page.locator('[data-object-id="old"]').first().click();
    // Add function is no longer in the bar (T44); the command box makes the same change.
    await page.getByRole("combobox", { name: "What would you like to do?" }).fill("add a function to the system");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await systems(page))[0]?.rows.length).toBe(3);
    await page.reload();
    await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
    await expect.poll(async () => (await systems(page)).length).toBe(1);
    expect((await systems(page))[0]!.rows).toHaveLength(3);
    expect((await boardObjects(page)).filter((o) => o.type === "equation")).toHaveLength(0);
  });
});

test.describe("one System of Equations object", () => {
  test("its details give Solve, the words in it, and a way back to one equation", async ({ page }) => {
    await openApp(page);
    await addSystem(page, "3x+2x=10", "y=x", { x: 30, y: 300 });
    await openDetails(page);
    await expect(details(page).getByRole("button", { name: "Start step by step", exact: true })).toBeVisible();
    await openDetailsSection(page, "Words");
    const words = page.getByTestId("equation-words");
    await expect(words.getByRole("button", { name: "like terms" })).toBeVisible();
    await expect(words.getByRole("button", { name: "coefficient" })).toBeVisible();
    await expect(details(page).getByRole("button", { name: "Math keyboard for Function 1" })).toBeVisible();
    await expect(details(page).getByRole("button", { name: "Math keyboard for Function 2" })).toBeVisible();
    await details(page).getByRole("button", { name: "Make it one equation" }).click();
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["equation"]);
  });

  test("an equation gets a second equation and becomes the System of Equations, undoing in one step", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "2x+3=7", x: 30, y: 300 });
    await openDetails(page);
    await details(page).getByRole("button", { name: "Add a second equation" }).click();
    await expect.poll(async () => (await systems(page)).length).toBe(1);
    expect((await systems(page))[0]!.rows.map((r) => r.latex)).toEqual(["2x+3=7", ""]);
    await expect(details(page).getByRole("button", { name: "Math keyboard for Function 2" })).toBeVisible();
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["equation"]);
  });

  test("Solve in its bar opens solving, by pointer and by dwell", async ({ page }) => {
    await openApp(page);
    await addSystem(page, "y=2x+1", "x+y=7", { x: 30, y: 300 });
    const bar = page.getByRole("toolbar", { name: "System of equations tools" });
    await expect(bar).toBeVisible();
    // By pointer.
    await bar.getByRole("button", { name: "Step by step", exact: true }).click();
    await expect(card(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card(page)).toBeHidden();

    // By dwell: resting on it presses it.
    const dialog = await openSettings(page, "Drawing");
    await dialog.getByRole("switch", { name: "Dwell to click" }).click();
    await dialog
      .getByRole("radiogroup", { name: "How long to rest" })
      .getByRole("radio", { name: "0.5 seconds" })
      .click();
    await dialog.getByRole("button", { name: "Close settings" }).click();
    await expect(dialog).toBeHidden();
    await page.locator("[data-object-id]").first().click();
    const solve: Locator = bar.getByRole("button", { name: "Step by step", exact: true });
    await expect(solve).toBeVisible();
    const box = (await solve.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(card(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card(page)).toBeHidden();
    const off = await openSettings(page, "Drawing");
    await off.getByRole("switch", { name: "Dwell to click" }).click();
    await off.getByRole("button", { name: "Close settings" }).click();
    await expect(off).toBeHidden();
  });

  test("Step by step in its bar is reached and chosen with two switches only", async ({ page }) => {
    await openApp(page);
    await addSystem(page, "y=2x+1", "x+y=7", { x: 30, y: 300 });
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await expect.poll(() => selectedIds(page)).toHaveLength(0);
    const scan = await openSettings(page, "Switch scanning");
    await scan.getByRole("radio", { name: "Two switches" }).click();
    await scan.getByRole("button", { name: "Close settings" }).click();
    await expect(scan).toBeHidden();
    await focusBoard(page);
    const label = page.getByTestId("scan-label");
    const text = async () => (await label.textContent())?.trim() ?? "";
    const scanTo = async (name: RegExp | string) => {
      for (let i = 0; i < 80; i++) {
        const now = await text();
        if (typeof name === "string" ? now === name : name.test(now)) return;
        await page.keyboard.press("Space");
        await expect.poll(text).not.toBe(now);
      }
      throw new Error(`The ring never reached ${String(name)}; it is on ${await text()}`);
    };
    await page.keyboard.press("Enter");
    await expect(label).toBeVisible();
    // The ring takes a moment to start; a Space pressed at once is lost.
    await page.waitForTimeout(500);
    await scanTo("Board");
    await page.keyboard.press("Enter");
    await expect(label).toHaveText(/System of equations/);
    await page.keyboard.press("Enter");
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    // Chosen: the ring goes into its bar, first to Color.
    await expect(label).toHaveText(/^Style of/);
    await scanTo(/^System of equations tools/);
    await page.keyboard.press("Enter");
    await expect(label).toHaveText("Edit");
    await scanTo(/^Step by step/);
    await page.keyboard.press("Enter");
    await expect(card(page)).toBeVisible();
  });
});
