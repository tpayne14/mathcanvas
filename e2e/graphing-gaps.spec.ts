import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  mathOnBoard,
  outlineName,
  openApp,
  outlineItems,
  say,
  typeMath,
  openDetails,
  openDetailsSection,
} from "./helpers";

/** Track C (roadmap 2.11, the graphing gaps): absolute value and ≠ (C1), compound inequalities (C2). */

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
    await expect(panel).not.toContainText("V-shape opening upward");
    await page.keyboard.press("Escape");
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText(
      "V-shape opening upward, vertex (2, 0), slope -1 to the left and 1 to the right, y-intercept 2, touches the x-axis at x = 2",
    );

    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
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
  test("y ≠ x is a plain fill on both sides of a dashed boundary and told in words", async ({ page }, testInfo) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y\\ne x" });
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText(
      "y is not equal to x: Shaded above and below the boundary. The boundary itself is dashed: not included. Boundary: Line, slope 1",
    );

    // The ordinary fill, not stripes, on each side: every cell painted far from the line y = x.
    await expect.poll(() => painted(page, 0.2, 0, 0.6)).toBeGreaterThan(0.99);
    expect(await painted(page, 0.9, 0.3, 1)).toBeGreaterThan(0.99);

    // The sound follows the boundary and says it's left out.
    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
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
    await expect(panel.getByTestId("graph-function").first()).toBeFocused();
    // The empty row at the end of the list adds a function when typed into.
    await rows.nth(1).click();
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.type("x\\ne 3");
    await expect(panel).not.toContainText("Shaded to the left and right of the boundary");
    await expect(panel).not.toContainText("can't be graphed");
  });
});

test.describe("compound inequalities", () => {
  test("an and is a plain fill between its boundaries, an or a plain fill beyond them", async ({ page }, testInfo) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y>-4\\land y<4" });
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText(
      "Shaded between the boundaries. First part: Shaded above the boundary, which is dashed: not included. Boundary: Horizontal line at y = -4. Second part: Shaded below the boundary, which is dashed: not included. Boundary: Horizontal line at y = 4",
    );
    // Between y = -4 and y = 4 (rows 0.3 to 0.7 of the graph): a plain fill, and nothing outside it.
    await expect.poll(() => painted(page, 0.5, 0, 1)).toBeGreaterThan(0.99);
    expect(await painted(page, 0.1, 0, 1)).toBe(0);
    expect(await painted(page, 0.9, 0, 1)).toBe(0);

    // Two tones where the sound is: a boundary above and a boundary below.
    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await explore.focus();
    await expect(explore).toHaveAttribute("aria-valuetext", "x is 0, y is -4 or 4");
    await expectAccessible(page, testInfo, "compound-and");

    // An or: a plain fill beyond the strip, and nothing inside it.
    const graph = (await mathOnBoard(page).boundingBox())!;
    await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
    const panel = page.getByTestId("graph-edit");
    await typeMath(page, panel.getByTestId("graph-function").first(), "y<-4\\lor y>4");
    await expect(panel).not.toContainText("Shaded beyond the boundaries, on the far side of each");
    await expect.poll(() => painted(page, 0.5, 0, 1)).toBe(0);
    await expect.poll(() => painted(page, 0.05, 0, 1)).toBeGreaterThan(0.99);
    expect(await painted(page, 0.95, 0, 1)).toBeGreaterThan(0.99);
    await expectAccessible(page, testInfo, "compound-or");
  });

  test("a chain and a pair of vertical bounds are graphed on the plane, and said by voice and in the command box", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);

    await talk(page, "graph y is between 1 and 3");
    const field = page.getByTestId("inline-math");
    await expect(field).toHaveJSProperty("value", "1<y<3");
    await talk(page, "done");
    await expect(page.locator("#outline-region")).toContainText("Shaded between the boundaries");

    // Selected, so these are added to the graph.
    await talk(page, "plot x is less than negative 5 or x is greater than 5");
    const panel = page.getByRole("group", { name: "Edit Graph 1" });
    const rows = panel.getByTestId("graph-function");
    await expect(rows.nth(1)).toHaveJSProperty("value", "x<-5\\lor x>5");
    await expect(panel).not.toContainText("Shaded beyond the boundaries");
    await talk(page, "graph y is greater than negative 8 and y is less than negative 6");
    await expect(rows.nth(2)).toHaveJSProperty("value", "y>-8\\land y<-6");

    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("plot y > 7 and y < 9");
    await page.keyboard.press("Enter");
    await expect(rows.nth(3)).toHaveJSProperty("value", "y > 7 \\land y < 9");
  });
});

test.describe("piecewise functions", () => {
  test("a single place the pieces skip is marked with a hollow ring and told", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "graph y equals x for x is less than 1.3 and x for x is greater than 1.3");
    await talk(page, "done");
    await outlineItems(page).first().click();
    const marks = page.getByTestId("piecewise-marks");
    await expect(marks.locator('[data-mark="open"]')).toHaveCount(1);
    await expect(details(page)).toContainText("Open circle (not included) at (1.3, 1.3)");
  });

  test("entered as cases, drawn with a hollow ring and a filled dot at a jump, told and explored", async ({
    page,
  }, testInfo) => {
    await fakeSpeech(page);
    await openApp(page);
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    const layer = (await page.getByTestId("placement-layer").boundingBox())!;
    await page.mouse.move(layer.x + 200, layer.y + 200);
    await page.mouse.down();
    await page.mouse.move(layer.x + 400, layer.y + 350, { steps: 4 });
    await page.mouse.move(layer.x + 560, layer.y + 450, { steps: 4 });
    await page.mouse.up();
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await page.keyboard.type("y=");
    await page.getByRole("toolbar", { name: "Formula" }).getByRole("button", { name: "Piecewise" }).click();
    // Each row is an expression, then where it holds: Tab goes to the next box.
    await page.keyboard.type("x");
    await page.keyboard.press("Tab");
    await page.keyboard.type("x<0");
    await page.keyboard.press("Tab");
    await page.keyboard.type("x^2+1");
    await page.keyboard.press("Tab");
    await page.keyboard.type("x>=0");
    // Enter in the cases would start a third row: Done finishes.
    await page.getByRole("toolbar", { name: "Formula" }).getByRole("button", { name: "Done" }).click();
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Graph 1, Graph"));
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText(
      "Piecewise function in 2 pieces. Piece 1: y is x, when x is less than 0. Piece 2: y is x squared plus 1, when 0 is less than or equal to x. Open circle (not included) at (0, 0). Closed circle (included) at (0, 1).",
    );

    // A hollow ring and a filled dot: told apart by shape, in the same color.
    const marks = page.getByTestId("piecewise-marks");
    await expect(marks.locator('[data-mark="open"]')).toHaveCount(1);
    await expect(marks.locator('[data-mark="closed"]')).toHaveCount(1);
    await expect(marks.locator('[data-mark="open"]')).toHaveAttribute("fill", "var(--mc-bg)");
    expect(await marks.locator('[data-mark="closed"]').getAttribute("fill")).not.toBe("var(--mc-bg)");

    // The sound says which end is which at the jump.
    const explore = listen(page).getByRole("slider", { name: "Explore function 1" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await explore.focus();
    await expect(explore).toHaveAttribute(
      "aria-valuetext",
      "x is 0, y is 1, open circle where y is 0 (not included), closed circle",
    );
    await expectAccessible(page, testInfo, "piecewise");
  });

  test("said, and typed in the command box, as 'for' pieces", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "graph y equals x for x is less than 0 and 2 for x is at least 0");
    const field = page.getByTestId("inline-math");
    await expect(field).toHaveJSProperty("value", "y=\\begin{cases}x&x<0\\\\2&x\\ge 0\\end{cases}");
    await talk(page, "done");
    await expect(page.locator("#outline-region")).toContainText("Piecewise function in 2 pieces");

    // Selected by name first, so the typed pieces are added to this graph.
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("select graph 1");
    await page.keyboard.press("Enter");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("plot y = -x if x < 0 and 3 otherwise");
    await page.keyboard.press("Enter");
    const rows = page.getByRole("group", { name: "Edit Graph 1" }).getByTestId("graph-function");
    // Two functions and the empty row after them.
    await expect(rows).toHaveCount(3);
    await expect(page.getByRole("group", { name: "Edit Graph 1" })).not.toContainText("everywhere else");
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
    // Two functions and the empty row after them.
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toHaveJSProperty("value", "y\\ne 2x+1");
    await expect(panel).not.toContainText("Shaded above and below the boundary");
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
