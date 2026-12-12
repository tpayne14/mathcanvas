import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  mathOnBoard,
  openApp,
  outlineItems,
  say,
} from "./helpers";

/** Track C (roadmap 2.11, the graphing gaps): absolute value and ≠ (C1). */

const details = (page: Page) => page.getByTestId("details-description");
const listen = (page: Page) => page.getByTestId("graph-sound");

/** Types y = |x − 2| into a math field: the bars as typed text (a synthetic "|" key press reaches MathLive as a backslash). */
async function typeAbsolute(page: Page, field: Locator) {
  await field.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("y=");
  await page.keyboard.insertText("|");
  await page.keyboard.type("x-2");
  await page.keyboard.insertText("|");
}

/** The share of a row of the graph's shading, between two fractions of its width, that is painted at all. */
async function painted(page: Page, row: number, from: number, to: number): Promise<number> {
  return page.getByTestId("graph-shading").evaluate(
    (canvas: HTMLCanvasElement, [r, a, b]) => {
      const x0 = Math.floor(canvas.width * a!);
      const x1 = Math.floor(canvas.width * b!);
      const data = canvas.getContext("2d")!.getImageData(x0, Math.floor(canvas.height * r!), x1 - x0, 1).data;
      let on = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) on++;
      return on / (x1 - x0);
    },
    [row, from, to],
  );
}

test.describe("absolute value", () => {
  test("is told as a V, and explored point by point down to its corner", async ({ page }) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x" });
    const graph = (await mathOnBoard(page).boundingBox())!;
    await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
    const panel = page.getByRole("group", { name: "Edit Graph 1" });
    await typeAbsolute(page, panel.getByTestId("graph-function").first());
    await expect(panel).toContainText("V-shape opening upward");
    await page.keyboard.press("Escape");
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText(
      "V-shape opening upward, vertex (2, 0), slope -1 to the left and 1 to the right, y-intercept 2, touches the x-axis at x = 2",
    );

    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await explore.focus();
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 0, y is 2");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 2, y is 0, on the x-axis");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 4, y is 2");
    await listen(page).getByRole("button", { name: "Play function 1" }).click();
    await expect(page.getByTestId("graph-cursor")).toBeVisible();
  });
});

test.describe("not equal to", () => {
  test("y ≠ x is hatched on both sides of a dashed boundary and told in words", async ({ page }, testInfo) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y\\ne x" });
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText(
      "y is not equal to x: Shaded above and below the boundary, with hatching. The boundary itself is dashed: not included. Boundary: Line, slope 1",
    );

    // Stripes, not a fill, on each side: some of a row painted and some not, far from the line y = x.
    await expect.poll(() => painted(page, 0.2, 0, 0.6)).toBeGreaterThan(0.2);
    expect(await painted(page, 0.2, 0, 0.6)).toBeLessThan(0.6);
    expect(await painted(page, 0.9, 0.3, 1)).toBeGreaterThan(0.2);
    expect(await painted(page, 0.9, 0.3, 1)).toBeLessThan(0.6);

    // The sound follows the boundary and says it's left out.
    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await explore.focus();
    await expect(explore).toHaveAttribute(
      "aria-valuetext",
      "x is 0, y is 0, on the x-axis, on the boundary, which is not included",
    );
    await expectAccessible(page, testInfo, "not-equal-graph");
  });

  test("x ≠ 3 is drawn on the plane, and a plain inequality stays a solid fill", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y<x" });
    // A fill is painted in every cell of its region.
    await expect.poll(() => painted(page, 0.9, 0.3, 1)).toBeGreaterThan(0.99);

    const graph = (await mathOnBoard(page).boundingBox())!;
    await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
    const panel = page.getByTestId("graph-edit");
    const rows = panel.getByTestId("graph-function");
    await panel.getByRole("button", { name: "Add a function" }).click();
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.type("x\\ne 3");
    await expect(panel).toContainText("Shaded to the left and right of the boundary, with hatching");
    await expect(panel).not.toContainText("can't be graphed");
  });
});

/** Holds Shift + Space, says one thing, and lets go. */
async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic")).toHaveAttribute("aria-pressed", "false");
}

test.describe("saying and typing them", () => {
  test("graph y equals absolute value of x minus 2, and y is not equal to 2 x plus 1, by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);

    await talk(page, "graph y equals absolute value of x minus 2 end absolute value");
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await expect(field).toHaveJSProperty("value", "y=\\left|x-2\\right|");
    await talk(page, "done");
    await expect(page.locator("#outline-region")).toContainText("V-shape");

    // The new graph is selected, so this one is added to it, ready to check.
    await talk(page, "graph y is not equal to 2 x plus 1");
    const panel = page.getByRole("group", { name: "Edit Graph 1" });
    const rows = panel.getByTestId("graph-function");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toHaveJSProperty("value", "y\\ne 2x+1");
    await expect(panel).toContainText("Shaded above and below the boundary, with hatching");
  });

  test("the command box takes the same, typed", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("graph y = |x - 2|");
    await page.keyboard.press("Enter");
    const field = page.getByTestId("inline-math");
    await expect(field).toHaveJSProperty("value", "y=\\left|x-2\\right|");
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toContainText("V-shape");
    await expect(outlineItems(page)).toHaveCount(1);
  });
});
