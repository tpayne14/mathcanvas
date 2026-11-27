import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardElement,
  boardView,
  canvasSelection,
  chooseFromMenu,
  dragOnCanvas,
  focusBoard,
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
  // Reads the equation drawn on the board: step 5.
  test(
    "type an equation, see it typeset on the canvas, edit it and undo",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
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
    },
  );

  // Reads Excalidraw's measured box; equations are measured on the board in step 5.
  test(
    "resizing an equation's text size changes its box on the canvas",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Equation", latex: "a+b" });
      await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
      const before = (await sceneElements(page))[0]!.height;
      await page.getByRole("combobox", { name: "Equation size" }).selectOption("64");
      await expect.poll(async () => (await sceneElements(page))[0]!.height).toBeGreaterThan(before * 1.5);
    },
  );
});

test.describe("graphs", () => {
  // Reads the graph drawn on the board: step 5.
  test("describes a typed line the way SPEC.md does", { tag: ["@excalidraw", "@needs-step-5"] }, async ({ page }) => {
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

  // Edits a graph in place on the board: step 14.
  test(
    "a point can be dragged on the canvas graph while the graph is being edited",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
      await page.getByRole("button", { name: "Add point" }).click();
      await expect(details(page)).toContainText("Point A at (0, 0)");

      const graphBox = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      // A graph takes the pointer (beyond its sliders) only while it's being edited.
      await page.mouse.dblclick(graphBox.x + graphBox.width * 0.25, graphBox.y + graphBox.height * 0.25);
      await expect(page.getByTestId("graph-edit")).toBeVisible();
      await expect(page.locator(".mc-embed").first()).toHaveClass(/mc-embed-live/);
      // Students' points are drawn over the plot, with the lines and shading placed on it.
      const point = (await page.locator("[data-testid=graph-pieces] [data-point]").elementHandle())!;
      const centre = async () => {
        const box = (await point.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const board = (await page.getByTestId("graph-pieces").boundingBox())!;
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

      // Holding Ctrl turns snapping off: it goes just where it's let go.
      const from = await centre();
      const free = { x: from.x + step * 1.37, y: from.y - step * 0.75 };
      await page.keyboard.down("Control");
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(free.x, free.y, { steps: 6 });
      await expect
        .poll(async () => {
          const now = await centre();
          return Math.hypot(now.x - free.x, now.y - free.y);
        })
        .toBeLessThan(step / 4);
      await page.mouse.up();
      await page.keyboard.up("Control");
      await expect(details(page)).toContainText(/Point A at \(3\.\d+, 2\.\d+\)/);
      const [x, y] = /Point A at \((3\.\d+), (2\.\d+)\)/
        .exec(await details(page).innerText())!
        .slice(1)
        .map(Number) as [number, number];
      expect(Math.abs(x - 3.37)).toBeLessThan(0.15);
      expect(Math.abs(y - 2.75)).toBeLessThan(0.15);
    },
  );

  test("an equation that can't be graphed explains why", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "0<y<x" });
    await expect(page.locator("#details-region")).toContainText("Graph one inequality at a time");
  });

  // Reads the graph drawn on the board: step 5.
  test(
    "a graph's lines and numbers are thick and big, and the editor makes them thicker or bigger",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 60, y: 120 });
      const label = page.locator(".mc-embed [data-axis-number]").first();
      await expect(label).toHaveCSS("font-size", "22px");
      const box = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.mouse.dblclick(box.x + box.width * 0.25, box.y + box.height * 0.25);
      const panel = page.getByTestId("graph-edit");
      await panel.getByRole("button", { name: "Lines and numbers" }).click();
      const numbers = panel.getByRole("group", { name: "Numbers" });
      await expect(numbers.getByRole("button", { name: "Large", exact: true })).toHaveAttribute("aria-pressed", "true");
      await numbers.getByRole("button", { name: "Largest" }).click();
      await expect.poll(() => lastAnnouncement(page)).toBe("Set the numbers on Graph 1 to Largest");
      await expect(page.locator(".mc-embed [data-axis-number]").first()).toHaveCSS("font-size", "30px");
      await panel.getByRole("group", { name: "Lines" }).getByRole("button", { name: "Thickest" }).click();
      await expect(page.locator('.mc-graph path[stroke="#1971c2"]').first()).toHaveAttribute("stroke-width", "8px");
    },
  );

  // Reads the number line drawn on the board: step 5.
  test(
    "an inequality in one variable makes a number line, with closed dots and open circles",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "-2<=x<5" });
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Number line 1, Number line"));
      await outlineItems(page).first().click();
      await expect(details(page)).toContainText(
        "x is between -2 and 5, including -2 but not 5. Closed dot at -2 and open circle at 5, shaded between -2 and 5",
      );
      const line = page.getByTestId("number-line");
      await expect(line.locator('circle[data-end="closed"]')).toHaveAttribute("data-at", "-2");
      await expect(line.locator('circle[data-end="open"]')).toHaveAttribute("data-at", "5");
      await expect(line.locator("[data-arrow]")).toHaveCount(0);
      // Wide and short, a row for its one line.
      const [box] = await sceneElements(page);
      expect(Math.round(box!.width)).toBeGreaterThan(Math.round(box!.height) * 4);
    },
  );

  // Reads the number line drawn on the board: step 5.
  test(
    "a number line takes compound and absolute value inequalities, a row each, and moves sideways",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "x>3", x: 60, y: 200 });
      const container = page.locator(".excalidraw__embeddable-container");
      const before = (await container.boundingBox())!;
      let box = before;
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
      // Found by its test id: its name follows the graph's ("Edit Number line 1", "Edit Graph 1").
      const panel = page.getByTestId("graph-edit");
      await expect(panel).toHaveAccessibleName("Edit Number line 1");
      const rows = panel.getByTestId("graph-function");
      await panel.getByRole("button", { name: "Add function" }).click();
      await expect(rows.nth(1)).toBeFocused();
      await page.keyboard.type("x<-1 or x>3");
      await expect(panel).toContainText("x is less than -1, or greater than 3");
      await panel.getByRole("button", { name: "Add function" }).click();
      await expect(rows.nth(2)).toBeFocused();
      // (The bars as typed text: a synthetic "|" key press reaches the math field as a backslash.)
      await page.keyboard.insertText("|");
      await page.keyboard.type("x-2");
      await page.keyboard.insertText("|");
      await page.keyboard.type("<=1");
      await expect(panel).toContainText("x is between 1 and 3, including both");
      await panel.getByRole("button", { name: "Done" }).click();
      await expect(panel).toBeHidden();
      // Three rows now; "or" runs off both ends, so it has an arrow at each.
      await expect.poll(async () => (await container.boundingBox())!.height).toBeGreaterThan(before.height * 2.5);
      const line = page.getByTestId("number-line");
      await expect(line.locator('[data-row="1"] [data-arrow]')).toHaveCount(2);
      await expect(line.locator('[data-row="2"] circle[data-end="closed"]')).toHaveCount(2);

      // Dragging it while it's edited moves its numbers left and right.
      box = (await container.boundingBox())!;
      await page.mouse.dblclick(box.x + box.width / 2, box.y + 10);
      await expect(panel).toBeVisible();
      box = (await container.boundingBox())!;
      const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - box.width / 4, cy + 30, { steps: 5 });
      await page.mouse.up();
      await panel.getByRole("button", { name: "View", exact: true }).click();
      await expect(panel.getByRole("textbox", { name: "from", exact: true })).not.toHaveValue("-6");
      await expect(panel.getByRole("textbox", { name: "y from" })).toHaveCount(0);

      // Show as: the coordinate plane instead, and back.
      await panel.getByRole("button", { name: "Coordinate plane" }).click();
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Graph 1, Graph"));
      await expect(page.locator(".mc-graph")).toBeVisible();
      await panel.getByRole("button", { name: "Number line" }).click();
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Number line 1, Number line"));
    },
  );

  // Reads the graph drawn on the board: step 5.
  test(
    "an inequality is shaded on its side of a dashed or solid boundary",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y<x" });
      await outlineItems(page).first().click();
      await expect(details(page)).toContainText(
        "y is less than x: Shaded below the boundary, which is dashed: not included. Boundary: Line, slope 1",
      );
      // Shaded in the bottom right, below y = x, and not in the top left.
      const alphaAt = (fx: number, fy: number) =>
        page
          .getByTestId("graph-shading")
          .evaluate(
            (canvas: HTMLCanvasElement, [x, y]) =>
              canvas.getContext("2d")!.getImageData(Math.floor(canvas.width * x!), Math.floor(canvas.height * y!), 1, 1)
                .data[3],
            [fx, fy],
          );
      await expect.poll(() => alphaAt(0.9, 0.9)).toBeGreaterThan(0);
      expect(await alphaAt(0.1, 0.1)).toBe(0);
    },
  );

  // Reads the graph drawn on the board: step 5.
  test(
    "a curve that carries on past the edge of its graph gets arrows there",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2" });
      // Two filled arrowheads, in the curve's color, as one path.
      const arrows = page.locator('.mc-graph path[fill="#1971c2"]');
      await expect(arrows).toHaveCount(1);
      expect((await arrows.getAttribute("d"))!.match(/M/g)).toHaveLength(2);
    },
  );

  // Reads the graph's sliders on the board: step 5.
  test(
    "any letter works as a slider, even after being typed before a bracket, and dx is d times x",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
      const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      const field = panel.getByTestId("graph-function").first();
      const sliders = page.getByTestId("graph-sliders");

      // Typed key by key, this passes through "a(" and "a()", which once made a a function for good.
      await typeMath(page, field, "y=a(x-d)^2+k");
      await expect(panel).toContainText("Parabola opening upward, vertex (1, 1)");
      for (const name of ["a", "d", "k"])
        await expect(sliders.locator(`input[data-parameter="${name}"]`)).toBeVisible();

      await typeMath(page, field, "y=ax+d");
      await expect(panel).toContainText("Line, slope 1, y-intercept 1");
      // "dx" stays d times x (a math field would make it a calculus differential).
      await typeMath(page, field, "y=dx");
      await expect(field).toHaveJSProperty("value", "y=dx");
      await expect(panel).toContainText("Line, slope 1, y-intercept 0");
      await expect(sliders.locator('input[data-parameter="d"]')).toBeVisible();
    },
  );
});

test.describe("canvas keyboard", () => {
  test("arrow keys pan the view when nothing is selected", async ({ page }) => {
    await openApp(page);
    const scrollX = async () => (await boardView(page)).scrollX;
    const before = await scrollX();
    await focusBoard(page);
    await page.keyboard.press("ArrowRight");
    await expect.poll(scrollX).toBeLessThan(before);
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(scrollX).toBeGreaterThan(before);
  });
});

test.describe("formula and graph tools", () => {
  const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

  // The Formula tool and its editor on the board: step 14.
  test(
    "the Formula tool types math right where you click, and a double-click edits it",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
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
    },
  );

  // The Graph tool and its editor on the board: step 14.
  test(
    "the Graph tool draws a box, then takes its function",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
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
    },
  );

  test("from the keyboard: F or G, then Enter, types one in the middle of the view", async ({ page }) => {
    await openApp(page);
    const canvas = boardElement(page);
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

  // Needs a graph drawn on the board: step 5.
  test(
    "a touchpad or wheel keeps moving the board when a graph passes under the pointer",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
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
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "while a graph is being edited, the wheel zooms its plane instead of the board",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
      const container = page.locator(".excalidraw__embeddable-container");
      let graph = (await container.boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      await expect(page.locator(".mc-embed").first()).toHaveClass(/mc-embed-live/);
      graph = (await container.boundingBox())!;
      await page.mouse.move(graph.x + graph.width / 2, graph.y + graph.height / 2);
      const before = await scrollY(page);
      // Forward zooms in, around the pointer.
      await page.mouse.wheel(0, -200);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await panel.getByRole("button", { name: "View", exact: true }).click();
      const xFrom = panel.getByRole("textbox", { name: "x from" });
      await expect.poll(async () => Number(await xFrom.inputValue())).toBeGreaterThan(-9);
      expect(await scrollY(page)).toBe(before);
      expect(await lastAnnouncement(page)).toBe("Changed the view of Graph 1");
    },
  );
});

test.describe("editing math on the board", () => {
  // Reads the graph's sliders on the board: step 5.
  test(
    "a graph's letters get sliders right under it, usable without clicking into it",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 100, y: 100 });
      const strip = page.getByTestId("graph-sliders");
      await expect(strip.locator('input[data-parameter-value="m"]')).toHaveValue("1");
      await expect(strip.locator('input[data-parameter-value="b"]')).toHaveValue("1");
      // A pointer shortcut only: screen readers and Tab use the sliders in the details panel.
      await expect(strip).toHaveAttribute("aria-hidden", "true");

      const m = strip.locator('input[data-parameter="m"]');
      const box = (await m.boundingBox())!;
      // The thumb sits at 55% for 1 on a slider from -10 to 10. Drag it all the way right.
      await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 4 });
      await page.mouse.move(box.x + box.width + 30, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      await expect(strip.locator('input[data-parameter-value="m"]')).toHaveValue("10");
      expect(await lastAnnouncement(page)).toBe("Set m to 10 on Graph 1");
      await outlineItems(page).first().click();
      await expect(details(page)).toContainText("Line, slope 10, y-intercept 1");

      // The whole drag is one undo step.
      await page.keyboard.press("ControlOrMeta+Z");
      await expect(strip.locator('input[data-parameter-value="m"]')).toHaveValue("1");
    },
  );

  // Reads the graph's sliders on the board: step 5.
  test(
    "graph sliders keep a fixed length set by the graph's width, and their values can be typed",
    { tag: ["@excalidraw", "@needs-step-5"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 100, y: 100 });
      const strip = page.getByTestId("graph-sliders");
      const track = (name: string) => strip.locator(`input[data-parameter="${name}"]`);
      const width = async (name: string) => (await track(name).boundingBox())!.width;
      const before = await width("m");
      expect(await width("b")).toBeCloseTo(before, 0);

      // Click the value beside a slider and type an exact one.
      const value = strip.locator('input[data-parameter-value="m"]');
      await value.click();
      await expect(value).toBeFocused();
      await page.keyboard.type("-7.25");
      await page.keyboard.press("Enter");
      await expect(value).toHaveValue("-7.25");
      await expect(boardElement(page)).toBeFocused();
      expect(await lastAnnouncement(page)).toBe("Set m to -7.25 on Graph 1");
      // A longer value doesn't change the track's length.
      expect(await width("m")).toBeCloseTo(before, 0);

      // A value past the end widens the slider; a fraction works; Escape cancels.
      await value.click();
      await page.keyboard.type("25");
      await page.keyboard.press("Enter");
      expect(await lastAnnouncement(page)).toBe("Set m to 25 on Graph 1; its slider now goes up to 25");
      await expect(track("m")).toHaveAttribute("max", "25");
      await strip.locator('input[data-parameter-value="b"]').click();
      await page.keyboard.type("1/2");
      await page.keyboard.press("Enter");
      await expect(strip.locator('input[data-parameter-value="b"]')).toHaveValue("0.5");
      await value.click();
      await page.keyboard.type("3");
      await page.keyboard.press("Escape");
      await expect(value).toHaveValue("25");

      // Tracks grow with the graph: twice as wide, each track gains the extra width.
      await outlineItems(page).first().click();
      const graphWidth = page.getByRole("spinbutton", { name: "Width" });
      await graphWidth.fill("720");
      await graphWidth.press("Enter");
      await expect.poll(() => width("m")).toBeGreaterThan(before + 350);
      expect(await width("b")).toBeCloseTo(await width("m"), 0);
    },
  );

  // Resizes with the board's handles: step 10.
  test(
    "resizing an equation on the board scales its math to fit inside the box",
    { tag: ["@excalidraw", "@needs-step-10"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Equation", latex: "x+1=2", x: 300, y: 200 });
      const container = page.locator(".excalidraw__embeddable-container").first();
      const start = (await container.boundingBox())!;
      await page.mouse.click(start.x + start.width * 0.15, start.y + start.height * 0.2);
      // Drag the bottom-right handle much further down than across.
      const handle = { x: start.x + start.width + 4, y: start.y + start.height + 4 };
      await page.mouse.move(handle.x, handle.y);
      await page.mouse.down();
      await page.mouse.move(handle.x + 20, handle.y + 100, { steps: 5 });
      await page.mouse.move(handle.x + 40, handle.y + 220, { steps: 5 });
      // While dragging, the math fits inside the stretched box.
      const during = (await container.boundingBox())!;
      const mathDuring = (await container.locator(".mc-equation").boundingBox())!;
      expect(mathDuring.width).toBeLessThanOrEqual(during.width + 1);
      expect(mathDuring.height).toBeLessThanOrEqual(during.height + 1);
      await page.mouse.up();

      // Then the box snaps to the math, keeping the math's proportions.
      await expect.poll(async () => (await container.boundingBox())!.height).toBeLessThan(during.height - 50);
      const after = (await container.boundingBox())!;
      const math = (await container.locator(".mc-equation").boundingBox())!;
      expect(after.width).toBeGreaterThan(start.width * 1.2);
      expect(after.width / after.height).toBeCloseTo(start.width / start.height, 0);
      expect(math.width).toBeLessThanOrEqual(after.width + 1);
      expect(math.height).toBeLessThanOrEqual(after.height + 1);
      // Scaled by the smaller stretch (across), not the larger (down).
      expect(after.width).toBeLessThan(during.width + 2);
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "double-clicking a graph edits its functions right there, plotted as they're typed",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
      const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await expect(panel).toBeVisible();
      await expect(panel.getByTestId("graph-function").first()).toBeFocused();

      await typeMath(page, panel.getByTestId("graph-function").first(), "y=ax^2");
      // The new letter's slider shows on the graph before anything is saved.
      await expect(page.getByTestId("graph-sliders").locator('input[data-parameter-value="a"]')).toHaveValue("1");
      await expect(panel).toContainText("Parabola opening upward");

      await panel.getByRole("button", { name: "Add function" }).click();
      await expect(panel.getByTestId("graph-function").nth(1)).toBeFocused();
      await page.keyboard.type("y=-x");
      await page.keyboard.press("Enter");
      await expect(panel).toBeHidden();
      await expect(boardElement(page)).toBeFocused();
      expect(await lastAnnouncement(page)).toBe("Changed the functions on Graph 1");

      await outlineItems(page).first().click();
      await expect(details(page)).toContainText("Parabola opening upward");
      await expect(details(page)).toContainText("Line, slope -1");
      // All of it is one undo step.
      await page.keyboard.press("ControlOrMeta+Z");
      await expect(details(page)).toContainText("y equals x: Line, slope 1");
      await expect(details(page)).not.toContainText("Parabola");
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "a graph being edited has a border, the editor never covers it, and dragging moves its plane",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      // Tall enough that the editor can't go above or below it without the board moving.
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 60, y: 120 });
      const height = page.getByRole("spinbutton", { name: "Height" });
      await height.fill("520");
      await height.press("Enter");
      const container = page.locator(".excalidraw__embeddable-container");
      await expect.poll(async () => Math.round((await container.boundingBox())!.height)).toBe(520);
      let graph = (await container.boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await expect(panel).toBeVisible();
      const embed = page.locator(".mc-embed").first();
      await expect(embed).toHaveAttribute("data-editing", "");
      expect(await embed.evaluate((el) => getComputedStyle(el, "::after").borderTopWidth)).toBe("3px");

      // Once the board has settled, the editor and the graph don't overlap.
      const apart = async () => {
        const [a, b] = [(await panel.boundingBox())!, (await container.boundingBox())!];
        return a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
      };
      await expect.poll(apart).toBe(true);
      await page.waitForTimeout(200);
      expect(await apart()).toBe(true);

      // Dragging the plane moves its view; the editor stays open.
      graph = (await container.boundingBox())!;
      const [cx, cy] = [graph.x + graph.width / 2, graph.y + graph.height / 2];
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - graph.width / 4, cy, { steps: 5 });
      await page.mouse.up();
      await expect(panel).toBeVisible();
      await panel.getByRole("button", { name: "View", exact: true }).click();
      await expect(panel.getByRole("textbox", { name: "x from" })).toHaveValue("-5");
      await expect(panel.getByRole("textbox", { name: "x to" })).toHaveValue("15");
      expect(await lastAnnouncement(page)).toBe("Changed the view of Graph 1");
      // Moving the view is its own undo step.
      await panel.getByRole("button", { name: "Done" }).click();
      await page.keyboard.press("ControlOrMeta+Z");
      await expect(details(page)).toContainText("Graph showing x from -10 to 10");
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "graphs take any equation: circles, x = …, and other curves",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "x^2+y^2=25", x: 100, y: 100 });
      await outlineItems(page).first().click();
      await expect(details(page)).toContainText("x squared plus y squared equals 25: Circle, center (0, 0), radius 5");

      const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await panel.getByRole("button", { name: "Add function" }).click();
      await expect(panel.getByTestId("graph-function").nth(1)).toBeFocused();
      await page.keyboard.type("x=3");
      await expect(panel).toContainText("Vertical line at x = 3");
      await panel.getByRole("button", { name: "Add function" }).click();
      await expect(panel.getByTestId("graph-function").nth(2)).toBeFocused();
      await page.keyboard.type("xy=4");
      await expect(panel).toContainText("Hyperbola, center (0, 0), in the top right and bottom left around its center");
      await page.keyboard.press("Enter");
      await expect(panel).toBeHidden();
      await outlineItems(page).first().click();
      await expect(details(page)).toContainText("x equals 3: Vertical line at x = 3");
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "Make square squares a stretched graph, on the board or from the details panel",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "x^2+y^2=25", x: 100, y: 200 });
      const width = page.getByRole("spinbutton", { name: "Width" });
      const height = page.getByRole("spinbutton", { name: "Height" });
      await width.fill("500");
      await width.press("Enter");
      await height.fill("245");
      await height.press("Enter");
      const container = page.locator(".excalidraw__embeddable-container");
      await expect.poll(async () => Math.round((await container.boundingBox())!.height)).toBe(245);

      const graph = (await container.boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await panel.getByRole("button", { name: "Make square" }).click();
      expect(await lastAnnouncement(page)).toBe("Made Graph 1 square");
      await expect(width).toHaveValue("350");
      await expect(height).toHaveValue("350");
      // The plot on the board is square too.
      const plot = page.locator(".mc-graph").first();
      await expect
        .poll(async () => {
          const box = (await plot.boundingBox())!;
          return Math.abs(box.width - box.height) <= 1;
        })
        .toBe(true);
      await panel.getByRole("button", { name: "Done" }).click();

      // Again from the details panel: it says it already is.
      await page.locator("#details-region").getByRole("button", { name: "Make square" }).click();
      expect(await lastAnnouncement(page)).toBe("Graph 1 is already square");
      // One undo step puts it back.
      await page.keyboard.press("ControlOrMeta+Z");
      await expect(width).toHaveValue("500");
      await expect(height).toHaveValue("245");
    },
  );

  // Clicks, drags and edits math on the board: steps 8, 9 and 14.
  test(
    "a click selects an equation or graph and drags it; Enter edits it, like a double-click",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 200, y: 150 });
      await addWithKeyboard(page, { kind: "Equation", latex: "x+1=2", x: 700, y: 200 });
      const containers = page.locator(".excalidraw__embeddable-container");
      const graph = (await containers.first().boundingBox())!;
      const middle = { x: graph.x + graph.width / 2, y: graph.y + graph.height / 2 };

      // Excalidraw's "Click to interact" is gone: a click in the middle just selects.
      await page.mouse.click(middle.x, middle.y);
      await page.waitForTimeout(300);
      const active = await page.evaluate(
        () =>
          (
            window as unknown as { __excalidrawAPI: { getAppState(): { activeEmbeddable: unknown } } }
          ).__excalidrawAPI.getAppState().activeEmbeddable,
      );
      expect(active).toBeNull();
      await expect(page.locator(".mc-embed").first()).not.toHaveClass(/mc-embed-live/);

      // …and dragging from the middle moves it.
      const before = (await sceneElements(page))[0]!;
      await page.mouse.move(middle.x, middle.y);
      await page.mouse.down();
      await page.mouse.move(middle.x + 40, middle.y + 20, { steps: 4 });
      await page.mouse.move(middle.x + 80, middle.y + 40, { steps: 4 });
      await page.mouse.up();
      await expect.poll(async () => (await sceneElements(page))[0]!.x).toBeGreaterThan(before.x + 50);

      // Enter edits the selected graph; Escape finishes.
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("graph-edit")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("graph-edit")).toBeHidden();

      // The same for an equation, which hides under its field while it's edited.
      const eq = (await containers.nth(1).boundingBox())!;
      await page.mouse.click(eq.x + eq.width / 2, eq.y + eq.height / 2);
      await page.keyboard.press("Enter");
      const field = page.getByTestId("inline-math");
      await expect(field).toBeFocused();
      await expect(page.locator(".mc-embed").nth(1)).toHaveClass(/invisible/);
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("x=1");
      await page.keyboard.press("Escape");
      await expect(field).toHaveCount(0);
      await expect(page.locator(".mc-embed").nth(1)).not.toHaveClass(/invisible/);
      await expect(outlineItems(page).nth(1)).toHaveAccessibleName(outlineName("x equals 1, Equation"));
    },
  );

  test("a double-click with the Graph or Formula tool still types into the new field", async ({ page }) => {
    await openApp(page);
    const field = page.getByTestId("inline-math");
    // The second click lands where the tool has just handed over to the field;
    // it mustn't reach the board (which would open a text box there and take the typing).
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    await page.mouse.dblclick(500, 450);
    await page.waitForTimeout(300);
    await expect(field).toBeFocused();
    await expect(page.locator(".excalidraw-wysiwyg")).toHaveCount(0);
    await page.keyboard.type("y=x");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Graph 1, Graph"));

    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.dblclick(900, 300);
    await page.waitForTimeout(300);
    await expect(field).toBeFocused();
    await page.keyboard.type("x+1=2");
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toContainText("x plus 1 equals 2");
    expect(await page.locator(".excalidraw-wysiwyg").count()).toBe(0);
  });

  // Edits a graph in place on the board: step 14.
  test(
    "pressing Add function or a remove button leaves focus in the math field until the click",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 300, y: 300 });
      const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      const fields = panel.getByTestId("graph-function");
      await expect(fields.first()).toBeFocused();
      // A real click holds the button down for a moment: focus mustn't flick away meanwhile.
      const press = async (name: string) => {
        const box = (await panel.getByRole("button", { name }).boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(150);
      };
      await press("Add function");
      await expect(fields.first()).toBeFocused();
      await page.mouse.up();
      await expect(fields.nth(1)).toBeFocused();
      await page.keyboard.type("y=2x");
      await press("Remove function 2");
      await expect(fields.nth(1)).toBeFocused();
      await page.mouse.up();
      await expect(fields).toHaveCount(1);
      await expect(fields.first()).toBeFocused();
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "the graph editor keeps its side of the graph while it still fits there",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      // Room above it for the editor with one function, and below it for a few.
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 300, y: 260 });
      const height = page.getByRole("spinbutton", { name: "Height" });
      await height.fill("250");
      await height.press("Enter");
      const container = page.locator(".excalidraw__embeddable-container");
      await expect.poll(async () => Math.round((await container.boundingBox())!.height)).toBe(250);
      const graph = (await container.boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await expect(panel).toBeVisible();
      const box = async () => (await panel.boundingBox())!;
      const above = async () => (await box()).y + (await box()).height <= graph.y;
      const below = async () => (await box()).y >= graph.y + graph.height - 1;
      await expect.poll(above).toBe(true);

      // Rows are added until the panel no longer fits above: then it goes below.
      for (let i = 0; i < 8 && !(await below()); i++) {
        await panel.getByRole("button", { name: "Add function" }).click();
        await expect(panel.getByTestId("graph-function").last()).toBeFocused();
        await page.keyboard.type("y=x+1");
        await page.waitForTimeout(50);
      }
      expect(await below()).toBe(true);
      // Removing one would let it fit above again, but it stays where it is.
      const rows = await panel.getByTestId("graph-function").count();
      await panel.getByRole("button", { name: `Remove function ${rows}` }).click();
      await page.waitForTimeout(100);
      expect(await below()).toBe(true);
    },
  );

  // Edits a graph in place on the board: step 14.
  test(
    "the graph editor's folded View section sets the range and resets it",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
      const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      const view = panel.getByRole("button", { name: "View", exact: true });
      await expect(view).toHaveAttribute("aria-expanded", "false");
      await expect(panel.getByRole("textbox", { name: "x from" })).toBeHidden();
      await view.click();
      await expect(view).toHaveAttribute("aria-expanded", "true");

      const xFrom = panel.getByRole("textbox", { name: "x from" });
      await xFrom.click();
      await page.keyboard.type("-5");
      await page.keyboard.press("Enter");
      expect(await lastAnnouncement(page)).toBe("Graph now shows x from -5 to 10 and y from -10 to 10");
      await expect(xFrom).toHaveValue("-5");
      const yTo = panel.getByRole("textbox", { name: "y to" });
      await yTo.click();
      await page.keyboard.type("1/2");
      await page.keyboard.press("Enter");
      await expect(yTo).toHaveValue("0.5");

      // "from" must stay below "to".
      await xFrom.click();
      await page.keyboard.type("20");
      await page.keyboard.press("Enter");
      await expect(panel.getByText('"x from" has to be less than "x to".')).toHaveAttribute("role", "status");
      await expect(xFrom).toHaveValue("-5");

      await panel.getByRole("button", { name: "Reset view" }).click();
      await expect(xFrom).toHaveValue("-10");
      await expect(yTo).toHaveValue("10");
      // The editor is still open, and the section stays open the next time.
      await panel.getByRole("button", { name: "Done" }).click();
      await expect(panel).toBeHidden();
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      await expect(panel.getByRole("textbox", { name: "x from" })).toBeVisible();
    },
  );
});

test.describe("copying math", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  // Excalidraw's own copy and paste on the board: 1.8.
  test(
    "a formula copied from the board pastes into a graph's function field as its math",
    { tag: ["@excalidraw", "@needs-1.8"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Equation", latex: "y=2x+1", x: 100, y: 200 });
      await addWithKeyboard(page, { kind: "Equation", latex: "y=x^2", x: 100, y: 350 });
      await addWithKeyboard(page, { kind: "Graph", x: 500, y: 150 });
      /** Where the two formulas and the graph are on screen now (editing the graph can move the board). */
      const measure = () =>
        page.locator(".excalidraw__embeddable-container").evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.x, top: r.y, width: r.width };
          }),
        );
      const [first, , graph] = await measure();

      // Copied on the board, the formula is Excalidraw's JSON: pasted, it's the math.
      await page.mouse.click(first!.x, first!.y);
      await page.keyboard.press("ControlOrMeta+C");
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("excalidraw/clipboard");
      await page.mouse.dblclick(graph!.left + graph!.width * 0.3, graph!.top + 40);
      const panel = page.getByTestId("graph-edit");
      const fields = panel.locator("math-field");
      await expect(fields.first()).toBeFocused();
      await page.keyboard.press("ControlOrMeta+V");
      await expect.poll(() => fields.first().evaluate((m) => (m as HTMLInputElement).value)).toBe("y=2x+1");
      await page.keyboard.press("Escape");
      await expect(page.locator("#outline-region")).toContainText("Line, slope 2, y-intercept 1");

      // Two copied at once: the second becomes a function of its own. Selecting and copying are retried until both
      // formulas are on the clipboard: the board can still be moving after the graph editor closes, and the copy is
      // written to the clipboard after the key press.
      let chart = graph!;
      await expect(async () => {
        const [one, two, g] = await measure();
        chart = g!;
        await page.mouse.click(one!.x, one!.y);
        await page.keyboard.down("Shift");
        await page.mouse.click(two!.x, two!.y);
        await page.keyboard.up("Shift");
        expect(await canvasSelection(page)).toHaveLength(2);
        await page.keyboard.press("ControlOrMeta+C");
        await expect
          .poll(
            () =>
              page.evaluate(async () => (await navigator.clipboard.readText()).split('"type":"embeddable"').length - 1),
            { timeout: 2000 },
          )
          .toBe(2);
      }).toPass({ timeout: 20_000 });
      await page.mouse.dblclick(chart!.left + chart!.width * 0.3, chart!.top + 40);
      await panel.getByRole("button", { name: /Add function/ }).click();
      await expect(fields.nth(1)).toBeFocused();
      await page.keyboard.press("ControlOrMeta+V");
      await expect
        .poll(() => fields.evaluateAll((all) => all.map((m) => (m as HTMLInputElement).value)))
        .toEqual(["y=2x+1", "y=2x+1", "y=x^2"]);
      expect(await lastAnnouncement(page)).toBe("Pasted 2 functions, each on its own row");

      // Text copied from anywhere else pastes as it always did.
      await page.keyboard.press("Escape");
      await page.evaluate(() => navigator.clipboard.writeText("x^2+1"));
      await page.mouse.dblclick(chart!.left + chart!.width * 0.3, chart!.top + 40);
      await panel.getByRole("button", { name: /Add function/ }).click();
      await page.keyboard.press("ControlOrMeta+V");
      await expect.poll(() => fields.last().evaluate((m) => (m as HTMLInputElement).value)).toBe("x^2+1");
    },
  );
});

test.describe("style toolbar", () => {
  // Draws with the pen: step 12.
  test(
    "the Pen gets colors and line widths under the tools, and draws with them",
    { tag: ["@excalidraw", "@needs-step-12"] },
    async ({ page }) => {
      await openApp(page);
      await expect(page.getByTestId("style-bar")).toHaveCount(0);
      await page.getByRole("button", { name: "Pen", exact: true }).click();
      const bar = page.getByRole("group", { name: "Pen style" });
      await expect(bar).toBeVisible();
      await expect(bar.getByRole("button", { name: "Black", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(bar.getByRole("button", { name: "Medium", exact: true })).toHaveAttribute("aria-pressed", "true");
      // A pen stroke has no fill.
      await expect(bar.getByRole("button", { name: "No fill" })).toHaveCount(0);

      await bar.getByRole("button", { name: "Red", exact: true }).click();
      await bar.getByRole("button", { name: "Thick", exact: true }).click();
      await expect(bar.getByRole("button", { name: "Red", exact: true })).toHaveAttribute("aria-pressed", "true");
      await dragOnCanvas(page, [300, 200], [450, 260]);
      await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
      const [stroke] = await sceneElements(page);
      expect(stroke).toMatchObject({
        type: "freedraw",
        strokeColor: "#e03131",
        strokeWidth: 4,
        backgroundColor: "transparent",
      });
    },
  );

  // Selects on the board and reads Excalidraw's colors: step 8.
  test(
    "with something selected it restyles that, and More colors has the full palette",
    { tag: ["@excalidraw", "@needs-step-8"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Rectangle" });
      const bar = page.getByRole("group", { name: "Style of Rectangle 1" });
      await expect(bar).toBeVisible();
      await expect(bar.getByRole("button", { name: "No fill" })).toHaveAttribute("aria-pressed", "true");

      await bar.getByRole("button", { name: "Light blue", exact: true }).click();
      expect(await lastAnnouncement(page)).toBe("Filled Rectangle 1 light blue");

      // The palette: black and white, then a row per shade with the twelve hues across.
      const more = bar.getByRole("button", { name: "More colors", exact: true });
      await more.click();
      const palette = page.getByRole("group", { name: "Colors", exact: true });
      await expect(palette.getByRole("button")).toHaveCount(62);
      await expect(palette.getByRole("button", { name: "Black" })).toBeFocused();
      for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
      for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
      await expect(palette.getByRole("button", { name: "Teal", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(palette).toBeHidden();
      expect(await lastAnnouncement(page)).toBe("Colored Rectangle 1 teal");
      await expect(bar.getByRole("button", { name: "More colors, teal chosen" })).toBeFocused();
      const [rect] = await sceneElements(page);
      expect(rect).toMatchObject({ strokeColor: "#099268", backgroundColor: "#a5d8ff" });

      // Escape closes it without choosing.
      await page.keyboard.press("Enter");
      await expect(palette).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(palette).toBeHidden();

      // Each change is its own undo step.
      await outlineItems(page).first().focus();
      await page.keyboard.press("ControlOrMeta+Z");
      expect(await lastAnnouncement(page)).toBe("Undid: Colored Rectangle 1 teal");
      await page.keyboard.press("ControlOrMeta+Z");
      expect(await lastAnnouncement(page)).toBe("Undid: Filled Rectangle 1 light blue");
    },
  );

  // Draws shapes and reads the drawn widths: step 11.
  test(
    "lines and shapes are drawn as thick as the pen at the same line width",
    { tag: ["@excalidraw", "@needs-step-11"] },
    async ({ page }) => {
      await openApp(page);
      const drawn = [
        { tool: "Pen", from: [100, 40], to: [300, 60] },
        { tool: "Line", from: [100, 140], to: [300, 140] },
        { tool: "Rectangle", from: [100, 220], to: [300, 300] },
      ] as const;
      for (const { tool, from, to } of drawn) {
        await page.getByRole("button", { name: tool, exact: true }).click();
        await page.getByTestId("style-bar").getByRole("button", { name: "Thick", exact: true }).click();
        await dragOnCanvas(page, [...from], [...to]);
        await page.keyboard.press("Escape");
      }
      await expect.poll(async () => (await sceneElements(page)).length).toBe(3);
      // Excalidraw inks a pen stroke several times its width across; a line or a shape's edge just its width.
      expect((await sceneElements(page)).map((e) => [e.type, e.strokeWidth])).toEqual([
        ["freedraw", 4],
        ["line", 24],
        ["rectangle", 24],
      ]);
      // Still "thick" to the board, the style bar and the details.
      await outlineItems(page).last().click();
      const bar = page.getByRole("group", { name: "Style of Rectangle 1" });
      await expect(bar.getByRole("button", { name: "Thick", exact: true })).toHaveAttribute("aria-pressed", "true");
      await bar.getByRole("button", { name: "Thin", exact: true }).click();
      expect(await lastAnnouncement(page)).toBe("Made the lines of Rectangle 1 thin");
      await expect.poll(async () => (await sceneElements(page))[2]!.strokeWidth).toBe(2.5);
    },
  );
});

test.describe("drawing over graphs", () => {
  // Draws with the pen over a graph: step 12.
  test(
    "pen strokes over a graph show on top of it, and can be selected with it",
    { tag: ["@excalidraw", "@needs-step-12"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2", x: 100, y: 100 });
      const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
      await page.keyboard.press("Escape");
      const canvas = boardElement(page);
      await canvas.focus();
      await page.keyboard.press("p");
      await page.mouse.move(graph.x - 30, graph.y + 60);
      await page.mouse.down();
      for (let i = 1; i <= 20; i++) await page.mouse.move(graph.x - 30 + i * 18, graph.y + 60 + i * 8);
      await page.mouse.up();
      expect((await sceneElements(page)).map((e) => e.type)).toEqual(["embeddable", "freedraw"]);

      // Excalidraw always puts a graph above the canvas, so nothing between its plot
      // and the canvas may be opaque, or it would hide what's drawn over it.
      const opaque = await page.evaluate(() => {
        const found: string[] = [];
        let el: Element | null = document.querySelector(".excalidraw__embeddable-container svg");
        while (el && !el.classList.contains("excalidraw__embeddable-container")) {
          const cs = getComputedStyle(el);
          if (cs.backgroundColor !== "rgba(0, 0, 0, 0)" || cs.backgroundImage !== "none")
            found.push(el.className.toString());
          el = el.parentElement;
        }
        return found;
      });
      expect(opaque).toEqual([]);

      // Both are their own objects, and a selection box takes them together.
      await canvas.focus();
      await page.keyboard.press("s");
      await page.mouse.move(graph.x - 60, graph.y - 30);
      await page.mouse.down();
      await page.mouse.move(graph.x + graph.width / 2, graph.y + graph.height / 2, { steps: 5 });
      await page.mouse.move(graph.x + graph.width + 40, graph.y + graph.height + 40, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => (await canvasSelection(page)).length).toBe(2);
    },
  );
});

test.describe("touch screens", () => {
  test.use({ hasTouch: true });

  // The pen and "Only a stylus draws": step 12.
  test(
    "fingers keep drawing after a stylus was used, unless only a stylus should draw",
    { tag: ["@excalidraw", "@needs-step-12"] },
    async ({ page }) => {
      await openApp(page);
      const canvas = boardElement(page);
      await canvas.focus();
      await page.keyboard.press("p");
      const cdp = await page.context().newCDPSession(page);
      const strokes = async () => (await sceneElements(page)).filter((e) => e.type === "freedraw").length;

      // A stylus stroke: Excalidraw would now stop fingers drawing ("pen mode").
      const pen = async (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
        cdp.send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          pointerType: "pen",
          clickCount: 1,
        });
      await pen("mousePressed", 300, 300);
      for (let i = 1; i <= 10; i++) await pen("mouseMoved", 300 + i * 10, 300 + i * 4);
      await pen("mouseReleased", 400, 340);
      await expect.poll(strokes).toBe(1);

      const finger = async (x: number, y: number) => {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        for (let i = 1; i <= 10; i++) {
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: x + i * 10, y: y + i * 5 }],
          });
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      };
      await finger(300, 450);
      await expect.poll(strokes).toBe(2);

      // With "Only a stylus draws" on, a finger no longer draws.
      await chooseFromMenu(page, "Settings");
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("checkbox", { name: "Only a stylus draws" }).check();
      await settings.getByRole("button", { name: "Done" }).click();
      await canvas.focus();
      await page.keyboard.press("p");
      await finger(300, 600);
      await page.waitForTimeout(300);
      expect(await strokes()).toBe(2);
    },
  );

  test("a tap with the Graph tool opens a field that takes typing straight away", async ({ page }) => {
    await openApp(page);
    const cdp = await page.context().newCDPSession(page);
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    // After a tap the browser sends mouse events too; they mustn't take the new field's focus.
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 400, y: 400 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await page.waitForTimeout(300);
    await expect(field).toBeFocused();
    await page.keyboard.type("y=2x");
    await page.keyboard.press("Enter");
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Graph 1, Graph"));
    await expect(page.locator("#outline-region")).toContainText("y equals 2 x");
  });

  // Edits math in place on the board: step 14.
  test(
    "a double-tap on a graph or formula edits it, and typing goes into its field, on an iPad too",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      // Excalidraw cancels the browser's own events on an iPad's screen, so no double-click arrives.
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "platform", { get: () => "iPad" }));
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 300, y: 200 });
      await addWithKeyboard(page, { kind: "Equation", latex: "a+b", x: 800, y: 200 });
      await focusBoard(page);
      await page.keyboard.press("Escape");
      const cdp = await page.context().newCDPSession(page);
      const doubleTap = async (x: number, y: number) => {
        for (let i = 0; i < 2; i++) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      };

      const graph = (await page.locator(".excalidraw__embeddable-container").first().boundingBox())!;
      await doubleTap(graph.x + graph.width * 0.3, graph.y + graph.height * 0.3);
      const panel = page.getByTestId("graph-edit");
      const fn = panel.locator("math-field").first();
      await expect(panel).toBeVisible();
      await expect(fn).toBeFocused();
      await page.waitForTimeout(300);
      await page.keyboard.type("+1");
      await expect.poll(() => fn.evaluate((m) => (m as HTMLInputElement).value)).toBe("y=x+1");
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(page.locator("#outline-region")).toContainText("y equals x plus 1");

      const formula = (await page.locator(".excalidraw__embeddable-container").last().boundingBox())!;
      await doubleTap(formula.x + formula.width / 2, formula.y + formula.height / 2);
      const field = page.getByTestId("inline-math");
      await expect(field).toBeFocused();
      await page.waitForTimeout(300);
      await page.keyboard.type("+c");
      await page.keyboard.press("Enter");
      await expect(page.locator("#outline-region")).toContainText("a plus b plus c");
      // Nothing typed reached the board.
      expect((await sceneElements(page)).map((e) => e.type)).toEqual(["embeddable", "embeddable"]);
    },
  );

  test("a pinch keeps the board under a finger that's held still", async ({ page }) => {
    await openApp(page);
    const cdp = await page.context().newCDPSession(page);
    const view = () => boardView(page);
    const still = { x: 300, y: 400 };
    const sceneUnder = async (x: number, y: number) => {
      const s = await view();
      return { x: (x - s.left) / s.zoom - s.scrollX, y: (y - s.top) / s.zoom - s.scrollY };
    };
    const before = await sceneUnder(still.x, still.y);
    const moving = { x: 400, y: 450 };
    const touch = (type: "touchStart" | "touchMove", other: { x: number; y: number }) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: [
          { ...still, id: 1 },
          { ...other, id: 2 },
        ],
      });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...still, id: 1 }] });
    await touch("touchStart", moving);
    for (let i = 1; i <= 20; i++) await touch("touchMove", { x: moving.x + i * 15, y: moving.y + i * 7.5 });
    await page.waitForTimeout(100);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    // The fingers ended 4 times as far apart. Zooming started once they'd moved
    // 32 px apart (at 1.3 times the start, the second move), so it's 4 / 1.3 times
    // the zoom. Until then the board only followed the point between the fingers,
    // half the moving finger's (30, 15): so the board slid (15, 7.5) under the
    // still finger, and from there it stayed under it as it zoomed.
    await expect.poll(async () => (await view()).zoom).toBeCloseTo(4 / 1.3, 2);
    const after = await sceneUnder(still.x, still.y);
    expect(before.x - after.x).toBeCloseTo(15, 0);
    expect(before.y - after.y).toBeCloseTo(7.5, 0);
  });

  // Edits a graph in place on the board: step 14.
  test(
    "on a graph being edited, two fingers move and pinch its plane, not the board",
    { tag: ["@excalidraw", "@needs-step-14"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
      const container = page.locator(".excalidraw__embeddable-container");
      let graph = (await container.boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      const panel = page.getByRole("group", { name: "Edit Graph 1" });
      await expect(panel).toBeVisible();
      await page.waitForTimeout(200);
      graph = (await container.boundingBox())!;
      const zoom = () =>
        page.evaluate(
          () =>
            (
              window as unknown as { __excalidrawAPI: { getAppState(): { zoom: { value: number } } } }
            ).__excalidrawAPI.getAppState().zoom.value,
        );
      const boardZoom = await zoom();
      const cdp = await page.context().newCDPSession(page);
      const [cx, cy] = [graph.x + graph.width / 2, graph.y + graph.height / 2];
      const spread = (type: "touchStart" | "touchMove", half: number) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [
            { x: cx - half, y: cy, id: 1 },
            { x: cx + half, y: cy, id: 2 },
          ],
        });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx - 40, y: cy, id: 1 }] });
      await spread("touchStart", 40);
      for (let half = 45; half <= 120; half += 5) await spread("touchMove", half);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

      await panel.getByRole("button", { name: "View", exact: true }).click();
      const xFrom = panel.getByRole("textbox", { name: "x from" });
      await expect.poll(async () => Number(await xFrom.inputValue())).toBeGreaterThan(-6);
      expect(await zoom()).toBe(boardZoom);
    },
  );

  test("two fingers moved together move the board without zooming, though their spacing wobbles", async ({ page }) => {
    await openApp(page);
    const cdp = await page.context().newCDPSession(page);
    const state = () => boardView(page);
    const before = await state();
    const fingers = (type: "touchStart" | "touchMove", i: number) => {
      // 120 px apart, give or take 20.
      const wobble = i === 0 ? 0 : i % 2 ? 10 : -10;
      return cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: [
          { x: 300 + i * 8 - wobble, y: 400, id: 1 },
          { x: 420 + i * 8 + wobble, y: 400, id: 2 },
        ],
      });
    };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 300, y: 400, id: 1 }] });
    await fingers("touchStart", 0);
    const zooms = new Set<number>();
    for (let i = 1; i <= 15; i++) {
      await fingers("touchMove", i);
      zooms.add((await state()).zoom);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect([...zooms]).toEqual([before.zoom]);
    await expect.poll(async () => (await state()).scrollX).toBeGreaterThan(before.scrollX + 100);
  });
});
