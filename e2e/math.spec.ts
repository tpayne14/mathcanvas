import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  lastAnnouncement,
  openApp,
  outlineItems,
  outlineName,
  sceneElements,
  typeMath,
} from "./helpers";

function details(page: Page) {
  return page.getByTestId("details-description");
}

test.describe("equations", () => {
  test("type an equation, see it typeset on the canvas, edit it and undo", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "x^2+3x=10" });

    await expect(outlineItems(page).first()).toHaveAccessibleName(
      outlineName("x squared plus 3 x equals 10, Equation"),
    );
    expect(await lastAnnouncement(page)).toBe("Added equation x squared plus 3 x equals 10");

    // On the canvas it is live DOM math with its spoken form as the name.
    const embed = page.locator(".excalidraw__embeddable-container").getByRole("img");
    await expect(embed).toHaveAccessibleName("x squared plus 3 x equals 10");
    await expect(embed.locator(".ML__latex")).toBeVisible();

    // LaTeX and MathJSON are shown on request.
    await page.getByText("Show LaTeX and MathJSON").click();
    await expect(page.getByTestId("latex-source")).toHaveText("x^2+3x=10");
    await expect(page.getByTestId("mathjson-source")).toContainText('"Power","x",2');

    // Edit in the details panel; Enter applies it as one undoable step.
    await typeMath(page, page.locator("#details-region math-field"), "x=2");
    await page.keyboard.press("Enter");
    await expect(embed).toHaveAccessibleName("x equals 2");
    await expect(details(page)).toContainText("Equation at");
    await page.keyboard.press("Escape");
    await page.locator("#outline-region").getByRole("option").first().focus();
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(embed).toHaveAccessibleName("x squared plus 3 x equals 10");
  });

  test("resizing an equation's text size changes its box on the canvas", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "a+b" });
    await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
    const before = (await sceneElements(page))[0]!.height;
    await page.getByRole("combobox", { name: "Equation size" }).selectOption("64");
    await expect.poll(async () => (await sceneElements(page))[0]!.height).toBeGreaterThan(before * 1.5);
  });
});

test.describe("graphs", () => {
  test("describes a typed line the way SPEC.md does", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Graph 1, Graph"));
    await expect(details(page)).toContainText(
      "y equals 2 x plus 1: Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)",
    );
    // The canvas draws it with JSXGraph, hidden from screen readers (the outline describes it).
    await expect(page.locator(".excalidraw__embeddable-container .mc-graph svg").first()).toBeVisible();
    await expect(page.locator(".excalidraw__embeddable-container .mc-graph")).toHaveAttribute("aria-hidden", "true");
  });

  test("letters become sliders that work from the keyboard, and a burst of moves undoes in one step", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b" });
    const slider = page.getByRole("slider", { name: /^m =/ });
    await expect(slider).toHaveAttribute("aria-valuetext", "m equals 1");
    await expect(page.getByRole("slider", { name: /^b =/ })).toBeVisible();

    await slider.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuetext", "m equals 2");
    await expect(details(page)).toContainText("Line, slope 2, y-intercept 1");
    expect(await lastAnnouncement(page)).toBe("Set m to 2 on Graph 1");

    await outlineItems(page).first().focus();
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(details(page)).toContainText("Line, slope 1, y-intercept 1");
  });

  test("functions, points and the view are all typed, not dragged", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });

    await page.getByRole("button", { name: "Add function" }).click();
    await typeMath(page, page.locator("#details-region math-field").nth(1), "y=x^2-4");
    await page.keyboard.press("Enter");
    await expect(details(page)).toContainText(
      "Parabola opening upward, vertex (0, -4), y-intercept -4, crosses the x-axis at x = -2 and x = 2",
    );

    await page.getByRole("button", { name: "Add point" }).click();
    const x = page.getByRole("spinbutton", { name: "A: x" });
    await x.fill("1");
    await x.press("Enter");
    const y = page.getByRole("spinbutton", { name: "A: y" });
    await y.fill("3");
    await y.press("Enter");
    await expect(details(page)).toContainText("Point A at (1, 3), on y equals 2 x plus 1");

    await page.getByRole("button", { name: "Zoom in", exact: true }).last().click();
    await expect(details(page)).toContainText("Graph showing x from -5 to 5 and y from -5 to 5");
    await page.getByRole("button", { name: "Show more to the right" }).click();
    await expect(details(page)).toContainText("x from -2.5 to 7.5");

    // Saved in the document and survives a reload.
    await page.reload();
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText("Point A at (1, 3)");
  });

  test("a point can be dragged on the canvas graph once the graph is active", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    await page.getByRole("button", { name: "Add point" }).click();
    await expect(details(page)).toContainText("Point A at (0, 0)");

    const graphBox = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
    // Excalidraw embeds take pointer input only once activated, by a click in their middle.
    await page.mouse.click(graphBox.x + graphBox.width * 0.4, graphBox.y + graphBox.height * 0.6);
    await expect(page.locator(".mc-embed").first()).not.toHaveClass(/mc-embed-inert/);
    // Students' points are drawn white with a dark outline (axis anchors are hidden ellipses).
    // Held as an element: its fill changes to the highlight colour while it's dragged.
    const point = (await page.locator('.mc-graph ellipse[fill="#ffffff"]').elementHandle())!;
    const centre = async () => {
      const box = (await point.boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const board = (await page.locator(".mc-graph svg").first().boundingBox())!;
    const step = board.width / 20; // one unit when the view spans x from -10 to 10
    const start = await centre();
    const target = { x: start.x + step * 2, y: start.y - step * 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + step, start.y - step, { steps: 5 });
    await page.mouse.move(target.x, target.y, { steps: 5 });
    // On a slow machine the board can lag the pointer: let go only once the point has caught up.
    await expect
      .poll(async () => {
        const now = await centre();
        return Math.hypot(now.x - target.x, now.y - target.y);
      })
      .toBeLessThan(step / 4);
    await page.mouse.up();
    await expect(details(page)).toContainText("Point A at (2, 2), on y equals x");
  });

  test("a function that can't be graphed explains why", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "x=3" });
    await expect(page.locator("#details-region")).toContainText("Vertical lines like x = 3 can't be graphed yet.");
  });
});

test.describe("canvas keyboard", () => {
  test("arrow keys pan the view when nothing is selected", async ({ page }) => {
    await openApp(page);
    const scrollX = () =>
      page.evaluate(
        () =>
          (
            window as unknown as { __excalidrawAPI: { getAppState(): { scrollX: number } } }
          ).__excalidrawAPI.getAppState().scrollX,
      );
    const before = await scrollX();
    await page.locator("#canvas-region .excalidraw").focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(scrollX).toBeLessThan(before);
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(scrollX).toBeGreaterThan(before);
  });
});

test.describe("formula and graph tools", () => {
  const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

  test("the Formula tool types math right where you click, and a double-click edits it", async ({ page }) => {
    await openApp(page);
    await tool(page, "Formula").click();
    await expect(tool(page, "Formula")).toHaveAttribute("aria-pressed", "true");
    const layer = (await page.getByTestId("placement-layer").boundingBox())!;
    await page.mouse.click(layer.x + 300, layer.y + 300);
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await page.keyboard.type("x^2+1");
    await page.keyboard.press("Enter");
    await expect(field).toHaveCount(0);
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("x squared plus 1, Equation"));
    expect(await lastAnnouncement(page)).toBe("Added equation x squared plus 1");
    // Like Excalidraw's tools, it goes back to Select once used.
    await expect(tool(page, "Select")).toHaveAttribute("aria-pressed", "true");
    // It lands where it was clicked.
    const [eq] = await sceneElements(page);
    const onScreen = (await page.locator(".excalidraw__embeddable-container").first().boundingBox())!;
    expect(Math.abs(onScreen.x - (layer.x + 300))).toBeLessThan(5);
    expect(eq!.type).toBe("embeddable");

    await page.mouse.dblclick(onScreen.x + onScreen.width / 2, onScreen.y + onScreen.height / 2);
    await expect(field).toBeFocused();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("x=2");
    await page.keyboard.press("Escape");
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("x equals 2, Equation"));
    await expect(outlineItems(page)).toHaveCount(1);
  });

  test("the Graph tool draws a box, then takes its function", async ({ page }) => {
    await openApp(page);
    await tool(page, "Graph").click();
    const layer = (await page.getByTestId("placement-layer").boundingBox())!;
    await page.mouse.move(layer.x + 200, layer.y + 200);
    await page.mouse.down();
    await page.mouse.move(layer.x + 350, layer.y + 300, { steps: 4 });
    await page.mouse.move(layer.x + 500, layer.y + 450, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByTestId("inline-math")).toBeFocused();
    await page.keyboard.type("y=2x+1");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Graph 1, Graph"));
    await expect(details(page)).toContainText("Line, slope 2, y-intercept 1");
    const [graph] = await sceneElements(page);
    expect(Math.round(graph!.width)).toBe(300);
    expect(Math.round(graph!.height)).toBe(250);
  });

  test("from the keyboard: F or G, then Enter, types one in the middle of the view", async ({ page }) => {
    await openApp(page);
    const canvas = page.locator("#canvas-region .excalidraw");
    await canvas.focus();
    await page.keyboard.press("g");
    await expect(tool(page, "Graph")).toHaveAttribute("aria-pressed", "true");
    expect(await lastAnnouncement(page)).toBe("Graph tool");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-math")).toBeFocused();
    await page.keyboard.type("y=x");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(canvas).toBeFocused();

    await page.keyboard.press("f");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inline-math")).toBeFocused();
    await page.keyboard.type("a+b");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page)).toHaveCount(2);
    // Escape puts a tool down without placing anything.
    await page.keyboard.press("f");
    await page.keyboard.press("Escape");
    await expect(tool(page, "Select")).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("scrolling the board over math", () => {
  const scrollY = (page: Page) =>
    page.evaluate(
      () =>
        (window as unknown as { __excalidrawAPI: { getAppState(): { scrollY: number } } }).__excalidrawAPI.getAppState()
          .scrollY,
    );

  test("a touchpad or wheel keeps moving the board when a graph passes under the pointer", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x" });
    await page.keyboard.press("Escape");
    const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
    // Right on the graph's axis, where JSXGraph's lines would otherwise catch the wheel.
    const x = graph.x + graph.width / 2;
    const y = graph.y + graph.height / 2;
    await page.mouse.move(x, y);
    const before = await scrollY(page);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 40);
    await expect.poll(() => scrollY(page)).toBeLessThan(before - 100);
  });

  test("it still scrolls while a graph is active for dragging points", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
    await page.mouse.click(graph.x + graph.width / 2, graph.y + graph.height / 2);
    await expect(page.locator(".mc-embed").first()).not.toHaveClass(/mc-embed-inert/);
    const before = await scrollY(page);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => scrollY(page)).toBeLessThan(before - 50);
  });
});
