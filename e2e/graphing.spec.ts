import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  mathOnBoard,
  openApp,
  outlineItems,
  say,
  typeMath,
  boardPanelButton,
  openDetails,
} from "./helpers";

const mode = (page: Page) => page.getByTestId("interactive-graphing");
const details = (page: Page) => page.locator("#details-region");
const tool = (page: Page, name: string) => page.locator(`[data-graphing-tool="${name}"]`);
/**
 * Makes a tool the one its flyout's button stands for (Points and Lines hold several), and gives that button.
 * Pieces are dragged out of it, so it's the one to use.
 */
async function use(page: Page, name: string) {
  const button = tool(page, name);
  if (!(await button.count())) {
    const flyout = name === "closedPoint" || name === "openPoint" ? "Points" : "Lines";
    await page.getByRole("button", { name: new RegExp(`^${flyout}: `) }).focus();
    await page.keyboard.press("ArrowUp");
    await page.getByRole("menu", { name: flyout }).locator(`[data-graphing-tool="${name}"]`).click();
    // Choosing it made it the tool in use; Escape puts the tool back to Select, keeping the button as it is.
    await page.keyboard.press("Escape");
  }
  return button;
}
const handles = (page: Page) => page.locator("[data-handle]");

/** Where (x, y) is on screen in the enlarged graph, for the standard view of -10 to 10 both ways. */
async function at(page: Page, x: number, y: number) {
  const box = (await page.getByTestId("graphing-plot").boundingBox())!;
  return { x: box.x + ((x + 10) / 20) * box.width, y: box.y + ((10 - y) / 20) * box.height };
}

async function centreOf(page: Page, selector: string) {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

/** Says something with Shift + Space held, to the fake recognizer, and waits for it to be carried out. */
async function talk(page: Page, words: string) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, words);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

/** A new graph from the Graph tool, its function typed in the field on the board. */
async function newGraph(page: Page, latex: string, at = { x: 200, y: 260 }, tool = "Graph") {
  await page.getByRole("button", { name: tool, exact: true }).click();
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId("inline-math")).toBeFocused();
  await page.keyboard.type(latex);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inline-math")).toHaveCount(0);
}

/** A new graph from the Graph tool, opened straight into Interactive graphing from its field. */
async function newGraphInMode(page: Page, latex = "") {
  await page.getByRole("button", { name: "Graph", exact: true }).click();
  await page.mouse.click(300, 260);
  const field = page.getByTestId("inline-math");
  await expect(field).toBeFocused();
  if (latex) await page.keyboard.type(latex);
  await page.getByRole("button", { name: "Interactive graphing" }).click();
  await expect(mode(page)).toBeVisible();
}

test.describe("Interactive graphing", () => {
  test("drag points and lines onto an enlarged graph, snapped to whole numbers, and shade between lines", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGraphInMode(page, "y=x");
    await expect(page.getByRole("heading", { name: "Interactive graphing: Graph 1" })).toBeVisible();
    // The graph fills most of the screen.
    const plot = (await page.getByTestId("graphing-plot").boundingBox())!;
    expect(plot.height).toBeGreaterThan(600);

    // Dragged out of the sidebar, a closed point snaps to (3, 4).
    await drag(page, await centreOf(page, '[data-graphing-tool="closedPoint"]'), await at(page, 3.3, 3.8));
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a closed point at (3, 4) to Graph 1");
    // The tool goes back to Select once it's placed.
    await expect(tool(page, "select")).toHaveAttribute("aria-pressed", "true");

    // Tap a tool, then tap the graph: a dashed line, its points 2 apart at slope 1.
    const dashed = await use(page, "dashedLine");
    await dashed.click();
    await expect(dashed).toHaveAttribute("aria-pressed", "true");
    const start = await at(page, -4, -2);
    await page.mouse.click(start.x, start.y);
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a dashed line through (-4, -2) and (-2, 0) to Graph 1");
    // A second tap doesn't add another: the tool is off again.
    await page.mouse.click((await at(page, 5, -5)).x, (await at(page, 5, -5)).y);
    await expect(page.locator("[data-graphing-tool]").first()).toHaveAttribute("aria-pressed", "true");

    // Its second point moves on its own, changing the slope.
    await drag(page, await centreOf(page, '[data-handle][data-part="b"]'), await at(page, 0, 4));
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved Line 1 to (-4, -2) and (0, 4)");

    // Shade above it.
    await tool(page, "shade").click();
    const above = await at(page, -7, 6);
    await page.mouse.click(above.x, above.y);
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Shaded a region around \(-7, 6\)/);

    // Tap the point for its options: make it open.
    const point = await centreOf(page, '[data-handle][data-part="point"]');
    await page.mouse.click(point.x, point.y);
    const menu = page.getByRole("toolbar", { name: "Point A options" });
    await expect(menu).toBeVisible();
    await menu.getByRole("radio", { name: "Open", exact: true }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Made point A an open circle");
    await expectAccessible(page, testInfo, "interactive graphing with a menu");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    // Done: everything is on the board's graph, and described.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toBeHidden();
    await expect(details(page)).toContainText("Point A at (3, 4), open circle");
    // Each new piece takes the next color: red, green, purple after the function's blue.
    await expect(details(page)).toContainText("Line 1, dashed green, through (-4, -2) and (0, 4): slope ");
    await expect(details(page)).toContainText("Shaded region 1, purple: above Line 1, not including the line");
    await expect(page.locator("[data-testid=graph-pieces] [data-line]")).toHaveCount(1);
    await expect(page.locator("[data-testid=graph-pieces] [data-region]")).toHaveCount(1);

    // Saved, so it's there after a reload.
    await page.reload();
    await outlineItems(page).first().click();
    await expect(details(page)).toContainText("Shaded region 1, purple: above Line 1");
  });

  test("shading keeps to its side of the graph's own functions too, not only placed lines", async ({ page }) => {
    await openApp(page);
    await newGraphInMode(page, "y=x^2");
    // Shade inside the parabola, above it at (0, 5).
    await tool(page, "shade").click();
    const inside = await at(page, 0, 5);
    await page.mouse.click(inside.x, inside.y);
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Shaded a region/);
    const region = page.getByTestId("interactive-graphing").locator("[data-region]");
    await expect(region).toHaveCount(1);
    // It's masked by the parabola: shaded at (0, 5), not at (4, 2) below the curve.
    await expect(region).toHaveAttribute("mask", /^url\(#/);
    const shadedAt = (x: number, y: number) =>
      at(page, x, y).then((p) =>
        page.evaluate(
          async ({ px, py }) => {
            const svgs = [...document.querySelectorAll("[data-testid=interactive-graphing] svg")];
            const hit = svgs.flatMap((svg) => [...svg.querySelectorAll("[data-region]")])[0] as SVGPolygonElement;
            if (!hit) return false;
            // The mask's image, sampled where the point is (the image covers the pieces' whole drawing).
            const mask = document.querySelector(hit.getAttribute("mask")!.slice(4, -1)) as SVGMaskElement;
            const href = mask.querySelector("image")!.getAttribute("href")!;
            const box = hit.ownerSVGElement!.getBoundingClientRect();
            const img = new Image();
            img.src = href;
            await img.decode();
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const context = canvas.getContext("2d")!;
            context.drawImage(img, 0, 0);
            const ix = Math.floor(((px - box.left) / box.width) * canvas.width);
            const iy = Math.floor(((py - box.top) / box.height) * canvas.height);
            return context.getImageData(ix, iy, 1, 1).data[3]! > 128;
          },
          { px: p.x, py: p.y },
        ),
      );
    await expect.poll(() => shadedAt(0, 5)).toBe(true);
    expect(await shadedAt(4, 2)).toBe(false);
  });

  test("the coordinates shown while dragging: only the point held, clear of the line, the grid showing through", async ({
    page,
  }) => {
    await openApp(page);
    await newGraphInMode(page);
    await tool(page, "line").click();
    const start = await at(page, -4, -2);
    await page.mouse.click(start.x, start.y);
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a solid line through (-4, -2) and (-2, 0) to Graph 1");

    // Hold its second point and drag it: the readout says just where that point is.
    const end = await centreOf(page, '[data-handle][data-part="b"]');
    await page.mouse.move(end.x, end.y);
    await page.mouse.down();
    const there = await at(page, 0.4, 3.7);
    await page.mouse.move(there.x, there.y, { steps: 8 });
    const readout = page.getByTestId("graphing-bubble");
    await expect(readout).toHaveText("(0, 4)");
    const plot = (await page.getByTestId("graphing-plot").boundingBox())!;
    const box = (await readout.boundingBox())!;
    // On the graph, and clear of the point held and of the whole line through (-4, -2) and (0, 4).
    expect(box.x).toBeGreaterThanOrEqual(plot.x);
    expect(box.y).toBeGreaterThanOrEqual(plot.y);
    expect(box.x + box.width).toBeLessThanOrEqual(plot.x + plot.width);
    expect(box.y + box.height).toBeLessThanOrEqual(plot.y + plot.height);
    const point = await at(page, 0, 4);
    const from = await at(page, -4, -2);
    const gap = (p: { x: number; y: number }) =>
      Math.hypot(
        Math.max(box.x - p.x, 0, p.x - (box.x + box.width)),
        Math.max(box.y - p.y, 0, p.y - (box.y + box.height)),
      );
    expect(gap(point)).toBeGreaterThan(12);
    for (let t = -3; t <= 3; t += 0.01) {
      expect(gap({ x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t })).toBeGreaterThan(5);
    }
    // No box behind it, so the grid shows through; a halo keeps it readable.
    const look = await readout.evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, halo: style.textShadow };
    });
    expect(look.background).toBe("rgba(0, 0, 0, 0)");
    expect(look.halo).not.toBe("none");

    // Holding Ctrl turns snapping off there and then, and letting go turns it back on.
    await page.keyboard.down("Control");
    await expect(readout).not.toHaveText("(0, 4)");
    await expect(readout).toHaveText(/^\(0\.\d+, 3\.\d+\)$/);
    await page.keyboard.up("Control");
    await expect(readout).toHaveText("(0, 4)");
    await page.keyboard.down("Control");
    await page.mouse.up();
    await page.keyboard.up("Control");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Line 1 to \(-4, -2\) and \(0\.\d+, 3\.\d+\)$/);
    const [x, y] = /\((0\.\d+), (3\.\d+)\)$/
      .exec(await lastAnnouncement(page))!
      .slice(1)
      .map(Number) as [number, number];
    expect(Math.abs(x - 0.4)).toBeLessThan(0.06);
    expect(Math.abs(y - 3.7)).toBeLessThan(0.06);
  });

  test("holding Ctrl places a new piece, or moves a whole line, off the whole numbers", async ({ page }) => {
    await openApp(page);
    await newGraphInMode(page);
    await page.keyboard.down("Control");
    await drag(page, await centreOf(page, '[data-graphing-tool="closedPoint"]'), await at(page, 3.3, -2.6));
    await page.keyboard.up("Control");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added a closed point at \(3\.\d+, -2\.\d+\) to Graph 1$/);
    await expect(tool(page, "select")).toHaveAttribute("aria-pressed", "true");

    // A segment slid by its middle with Ctrl held moves by just as much as it's dragged.
    await drag(
      page,
      (await use(page, "segment"), await centreOf(page, '[data-graphing-tool="segment"]')),
      await at(page, -6, -6),
    );
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Added a solid segment between (-6, -6) and (-4, -4) to Graph 1");
    const middle = await centreOf(page, '[data-handle][data-part="body"]');
    const away = await at(page, -5 + 0.6, -5 + 0.3);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(away.x, away.y, { steps: 8 });
    // The whole segment moves: the readout says both its points.
    await expect(page.getByTestId("graphing-bubble")).toHaveText("(-5, -6) and (-3, -4)");
    await page.keyboard.down("Control");
    await expect(page.getByTestId("graphing-bubble")).toHaveText(/^\(-5\.\d+, -5\.\d+\) and \(-3\.\d+, -3\.\d+\)$/);
    await page.mouse.up();
    await page.keyboard.up("Control");
    await expect
      .poll(() => lastAnnouncement(page))
      .toMatch(/^Moved Segment 1 to \(-5\.\d+, -5\.\d+\) and \(-3\.\d+, -3\.\d+\)$/);
  });

  test("dragging a piece back onto the sidebar removes it, and every change is its own undo step", async ({ page }) => {
    await openApp(page);
    await newGraphInMode(page);
    await drag(
      page,
      (await use(page, "segment"), await centreOf(page, '[data-graphing-tool="segment"]')),
      await at(page, 1, 1),
    );
    await expect(handles(page)).toHaveCount(3);
    await drag(
      page,
      await centreOf(page, '[data-handle][data-part="body"]'),
      await centreOf(page, '[data-graphing-tool="pan"]'),
    );
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed Segment 1");
    await expect(handles(page)).toHaveCount(0);
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(handles(page)).toHaveCount(3);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(handles(page)).toHaveCount(0);
  });

  test("works from the keyboard: a piece goes in the middle, arrow keys move it, Enter opens its options", async ({
    page,
  }) => {
    await openApp(page);
    await newGraph(page, "y=x");
    await openDetails(page);
    await details(page).getByRole("button", { name: "Interactive graphing" }).click();
    await expect(mode(page)).toBeVisible();
    await expect(tool(page, "select")).toBeFocused();

    await tool(page, "closedPoint").focus();
    await page.keyboard.press("Enter");
    const spot = page.getByRole("button", { name: "Point A, closed, at (0, 0)" });
    await expect(spot).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Shift+ArrowUp");
    await expect(page.getByRole("button", { name: "Point A, closed, at (1, 6)" })).toBeFocused();
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved point A to (1, 6)");

    await page.keyboard.press("Enter");
    const menu = page.getByRole("toolbar", { name: "Point A options" });
    await expect(menu).toBeVisible();
    // The bar opens with its first choice focused.
    await expect(menu.locator("button, [role=radio]").first()).toBeFocused();
    await menu.getByRole("button", { name: "green" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Made point A green");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Point A, closed, at (1, 6)" })).toBeFocused();
    await page.keyboard.press("Delete");
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed point A");

    // Number keys choose a piece; Enter on the graph puts it in the middle.
    await page.keyboard.press("3");
    await expect(tool(page, "line")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: /^Line 1, solid line, through \(0, 0\) and \(2, 2\)/ }),
    ).toBeFocused();

    // Escape goes back to Select, then leaves.
    await page.keyboard.press("m");
    await expect(tool(page, "pan")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(tool(page, "select")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(mode(page)).toBeHidden();
    await expect(details(page)).toContainText("Line 1, solid red, through (0, 0) and (2, 2)");
  });

  test("each end of a segment can be open or closed; lines and segments stay what they are", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGraphInMode(page);
    const pieces = mode(page).getByTestId("graph-pieces");

    // A segment from the keyboard, in the middle; Enter opens its options.
    await (await use(page, "segment")).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Segment 1, solid segment, from (0, 0) to (2, 2)" })).toBeFocused();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("toolbar", { name: "Segment 1 options" });
    await expect(menu).toBeVisible();
    // No choice to turn it into a whole line.
    await expect(menu.getByRole("group", { name: "Goes" })).toHaveCount(0);
    await expect(menu.getByRole("button", { name: /Across|Between/ })).toHaveCount(0);

    const first = menu.getByRole("radiogroup", { name: "First point (0, 0)" });
    const second = menu.getByRole("radiogroup", { name: "Second point (2, 2)" });
    await expect(first.getByRole("radio", { name: "Closed" })).toHaveAttribute("aria-checked", "true");
    await first.getByRole("radio", { name: "Open" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Made the first point of Segment 1 open");
    await expect(first.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "true");
    await expect(second.getByRole("radio", { name: "Closed" })).toHaveAttribute("aria-checked", "true");
    await expect(pieces.locator('[data-line-point][data-end="open"]')).toHaveCount(1);
    await expect(pieces.locator('[data-line-point][data-end="closed"]')).toHaveCount(1);
    await expectAccessible(page, testInfo, "segment options");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("button", { name: "First point of Segment 1, open, at (0, 0)" })).toHaveCount(1);

    // A whole line's options have neither ends nor a choice to make it a segment.
    await (await use(page, "line")).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    const lineMenu = page.getByRole("toolbar", { name: "Line 1 options" });
    await expect(lineMenu).toBeVisible();
    await expect(lineMenu.getByRole("radiogroup")).toHaveCount(1);
    await expect(lineMenu.getByRole("radiogroup", { name: "Line" })).toBeVisible();
    await expect(lineMenu.getByRole("group", { name: "Color" })).toBeVisible();
    await page.keyboard.press("Escape");

    // A line's points are drawn as big as a placed point.
    await tool(page, "closedPoint").focus();
    await page.keyboard.press("Enter");
    const point = pieces.locator("[data-point]");
    const linePoint = pieces.locator("[data-line-point]").first();
    for (const attribute of ["r", "stroke-width"])
      expect(await linePoint.getAttribute(attribute)).toBe(await point.getAttribute(attribute));

    // On the board and in the details panel, where the other end can be typed open, and undone.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(details(page)).toContainText("Segment 1, solid blue, from (0, 0), open, to (2, 2), closed, length");
    await expect(page.locator('[data-testid=graph-pieces] [data-line-point][data-end="open"]')).toHaveCount(1);
    await expect(details(page).getByRole("combobox", { name: "Line 1: first point" })).toHaveCount(0);
    await openDetails(page);
    await details(page).getByRole("combobox", { name: "Segment 1: second point" }).selectOption("open");
    await expect(details(page)).toContainText("from (0, 0), open, to (2, 2), open, length");
    await expect(page.locator('[data-testid=graph-pieces] [data-line-point][data-end="open"]')).toHaveCount(2);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(details(page)).toContainText("from (0, 0), open, to (2, 2), closed, length");
  });

  test("Move and zoom moves the view only while it's chosen", async ({ page }) => {
    await openApp(page);
    await newGraphInMode(page);
    const from = await at(page, 0, 0);
    // With Select, dragging empty graph does nothing.
    await drag(page, from, { x: from.x - 100, y: from.y });
    await page.getByRole("button", { name: "Done" }).click();
    await expect(details(page)).toContainText("Graph showing x from -10 to 10");
    await openDetails(page);
    await details(page).getByRole("button", { name: "Interactive graphing" }).click();
    await tool(page, "pan").click();
    await drag(page, await at(page, 0, 0), await at(page, -5, 0));
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Graph now shows x from -?\d/);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(details(page)).toContainText("Graph showing x from");
    expect(await details(page).innerText()).not.toContain("x from -10 to 10");
  });

  test("on a number line: dots, segments and rays on a row of their own", async ({ page }) => {
    await openApp(page);
    await newGraph(page, "x>3", undefined, "Number line");
    const before = (await mathOnBoard(page).boundingBox())!.height;
    await openDetails(page);
    await details(page).getByRole("button", { name: "Interactive graphing" }).click();
    await expect(page.getByRole("heading", { name: "Interactive graphing: Number line 1" })).toBeVisible();
    await expect(tool(page, "shade")).toHaveCount(0);

    await (await use(page, "ray")).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    const menu = page.getByRole("toolbar", { name: "Ray 1 options" });
    await menu.getByRole("radio", { name: "Open", exact: true }).click();
    await menu.getByRole("radio", { name: "Left", exact: true }).click();
    await page.keyboard.press("Escape");

    // A ray pressed on the line starts there and points the way it's dragged (the owner's request): pressed
    // at 0 and dragged left, it points left; a tap points right.
    const plot = (await page.getByTestId("graphing-plot").boundingBox())!;
    const zero = { x: plot.x + plot.width / 2, y: plot.y + plot.height / 2 };
    await (await use(page, "ray")).click();
    await page.mouse.move(zero.x, zero.y);
    await page.mouse.down();
    await page.mouse.move(zero.x - 120, zero.y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a ray from 0 to the left to Number line 1");
    await (await use(page, "ray")).click();
    await page.mouse.click(zero.x, zero.y);
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a ray from 0 to the right to Number line 1");
    await page.getByRole("button", { name: "Done" }).click();

    await expect(details(page)).toContainText(
      "Ray 1, red: open circle at -1 and a ray to the left, meaning x is less than",
    );
    await expect(details(page)).toContainText(/Ray 2, [a-z]+: closed dot at 0 and a ray to the left/);
    await expect(details(page)).toContainText(/Ray 3, [a-z]+: closed dot at 0 and a ray to the right/);
    // The board's number line grew a row for it.
    const after = (await mathOnBoard(page).boundingBox())!.height;
    expect(after).toBeGreaterThan(before + 40);
    await expect(page.locator('[data-testid=number-line] [data-row="1"] [data-end="open"]')).toHaveCount(1);
  });

  test("everything can be typed in the details panel instead", async ({ page }) => {
    await openApp(page);
    await newGraph(page, "y=x");
    await openDetails(page);
    await details(page).getByRole("button", { name: "Add line" }).click();
    const x = details(page).getByRole("spinbutton", { name: "Line 1: second point x" });
    await x.fill("4");
    await x.press("Enter");
    await expect(details(page)).toContainText("Line 1, solid red, through (0, 0) and (4, 2): slope ");
    await details(page).getByRole("combobox", { name: "Line 1: drawn" }).selectOption("dashed");
    await expect(details(page)).toContainText("Line 1, dashed red");
    // Lines play like functions.
    await expect(details(page).getByRole("button", { name: "Play line 1" })).toBeVisible();
    await details(page).getByRole("button", { name: "Add shading" }).click();
    await expect(details(page)).toContainText("Shaded region 1, green: above Line 1");
    await details(page).getByRole("button", { name: "Remove Line 1" }).click();
    await expect(details(page)).toContainText("Shaded region 1, green: the whole graph is shaded");
  });

  test("“interactive mode” said aloud opens it, and pieces can be placed by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", x: 100, y: 100 });
    await focusBoard(page);
    await talk(page, "interactive mode");
    await expect(mode(page)).toBeVisible();
    await talk(page, "add a closed point at 2, 3");
    await expect(mode(page).getByTestId("voice-strip")).toContainText("Added a closed point at (2, 3) to Graph 1");
    await talk(page, "add a dashed line through 0, 0 and 2, 4");
    await talk(page, "shade below the line");
    await talk(page, "done");
    await expect(mode(page)).toBeHidden();
    await expect(details(page)).toContainText("Shaded region 1");
    await expect(details(page)).toContainText("below Line 1");
  });

  test("lines said aloud: by slope and y-intercept, through two points, between two points, or by equation", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", x: 100, y: 100 });
    await focusBoard(page);
    await talk(page, "interactive mode");
    await expect(mode(page)).toBeVisible();
    const strip = mode(page).getByTestId("voice-strip");

    // By slope and y-intercept: placed through (0, 4) and a whole-number point 2 across, and its equation said.
    await talk(page, "add a line with y-intercept of 4 and slope of 2");
    const bySlope = "Added a solid line through (0, 4) and (2, 8) to Graph 1. That's y equals 2 x plus 4.";
    await expect(strip).toContainText(bySlope);
    await expect.poll(() => lastAnnouncement(page)).toBe(bySlope);
    await expect(handles(page)).toHaveCount(3);

    // Through (or at) two points: a whole line.
    await talk(page, "add a line at (0, 2) and (2, 4)");
    await expect(strip).toContainText("Added a solid line through (0, 2) and (2, 4) to Graph 1");
    // Between two points: a segment.
    await talk(page, "add a line between negative 3, 1 and 1/2, negative 2");
    await expect(strip).toContainText("Added a solid segment between (-3, 1) and (0.5, -2) to Graph 1");
    // By its equation.
    await talk(page, "add the line y equals negative one half x minus 3");
    await expect(strip).toContainText("Added a solid line through (0, -3) and (2, -4) to Graph 1.");
    await expect(handles(page)).toHaveCount(12);

    // What can't be a line is turned away, saying what to say instead, and nothing is added.
    await talk(page, "add a line through 2, 2 and 2, 2");
    await expect(strip).toContainText("A line needs two different points, and both were (2, 2).");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toMatch(/two different points/);
    await talk(page, "add a line with undefined slope and y-intercept 4");
    await expect(strip).toContainText("so it has no y-intercept");
    await expect(handles(page)).toHaveCount(12);

    // Each one is its own undo step, like a line dragged in.
    await talk(page, "undo");
    await expect(handles(page)).toHaveCount(9);

    await talk(page, "done");
    await expect(mode(page)).toBeHidden();
    await expect(details(page)).toContainText(
      "Line 1, solid blue, through (0, 4) and (2, 8): slope 2, y-intercept 4, y equals 2 x plus 4",
    );
    await expect(details(page)).toContainText("Line 2, solid red, through (0, 2) and (2, 4): slope 1, y-intercept 2");
    await expect(details(page)).toContainText("Segment 1, solid green, from (-3, 1) to (0.5, -2)");
    expect(await details(page).innerText()).not.toContain("Line 3");
  });

  test("I opens the selected graph from the board", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", x: 100, y: 100 });
    await outlineItems(page).first().click();
    await focusBoard(page);
    await page.keyboard.press("i");
    await expect(mode(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mode(page)).toBeHidden();
  });

  test("Select drags a box around several pieces: their shared options change them all, and Backspace removes them", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGraphInMode(page);
    for (const [name, x, y] of [
      ["closedPoint", 2, 3],
      ["openPoint", 4, 1],
      ["segment", -8, -8],
    ] as const) {
      await (await use(page, name)).click();
      const spot = await at(page, x, y);
      await page.mouse.click(spot.x, spot.y);
    }
    await expect(handles(page)).toHaveCount(5);

    // A box around the two points (not the segment): they're picked out as it's dragged.
    const from = await at(page, 0, 5);
    const to = await at(page, 6, -1);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect(page.getByTestId("graphing-box")).toBeVisible();
    await page.mouse.up();
    await expect(page.getByTestId("graphing-box")).toHaveCount(0);
    await expect.poll(() => lastAnnouncement(page)).toBe("Selected point A and point B. Delete removes them.");
    const menu = page.getByRole("toolbar", { name: "2 points options" });
    await expect(menu).toBeVisible();
    // What they share: closed or open (one of each, so neither is pressed), and color.
    await expect(menu.getByRole("radiogroup")).toHaveCount(1);
    await expect(menu.getByRole("group", { name: "Color" })).toBeVisible();
    const look = menu.getByRole("radiogroup", { name: "Point" });
    await expect(look.getByRole("radio", { name: "Closed" })).toHaveAttribute("aria-checked", "false");
    await expect(look.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "false");
    await look.getByRole("radio", { name: "Open" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Made 2 points open circles");
    await expect(look.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "true");
    await menu.getByRole("button", { name: "black" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Made 2 points black");
    await expect(mode(page).locator('[data-look="open"][stroke="#1e1e1e"]')).toHaveCount(2);
    await expectAccessible(page, testInfo, "interactive graphing with several pieces selected");

    // Backspace removes them both, as one step.
    await page.keyboard.press("Backspace");
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed point A and point B");
    await expect(menu).toBeHidden();
    await expect(handles(page)).toHaveCount(3);
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(handles(page)).toHaveCount(5);

    // Shift + tap adds a piece to what's selected.
    const a = await at(page, 4, 1);
    await page.mouse.click(a.x, a.y);
    await expect(page.getByRole("toolbar", { name: "Point B options" })).toBeVisible();
    const segment = await centreOf(page, '[data-handle][data-part="a"]');
    await page.keyboard.down("Shift");
    await page.mouse.click(segment.x, segment.y);
    await page.keyboard.up("Shift");
    await expect.poll(() => lastAnnouncement(page)).toBe("Selected point B and Segment 1. Delete removes them.");
    // A point and a segment share only their color.
    await expect(page.getByRole("toolbar", { name: "2 pieces options" }).getByRole("radiogroup")).toHaveCount(0);

    // Ctrl + A selects everything; Delete removes it all.
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+a");
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Selected Segment 1, point A and point B. Delete removes them.");
    await page.keyboard.press("Delete");
    await expect(handles(page)).toHaveCount(0);
  });

  test("a tapped piece is removed with Delete or Backspace", async ({ page }) => {
    await openApp(page);
    await newGraphInMode(page);
    for (const [x, y] of [
      [2, 3],
      [-4, -4],
    ] as const) {
      await tool(page, "closedPoint").click();
      const spot = await at(page, x, y);
      await page.mouse.click(spot.x, spot.y);
    }
    const first = await at(page, 2, 3);
    await page.mouse.click(first.x, first.y);
    await expect(page.getByRole("toolbar", { name: "Point A options" })).toBeVisible();
    await page.keyboard.press("Delete");
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed point A");
    const second = await at(page, -4, -4);
    await page.mouse.click(second.x, second.y);
    await expect(page.getByRole("toolbar", { name: "Point B options" })).toBeVisible();
    await page.keyboard.press("Backspace");
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed point B");
    await expect(handles(page)).toHaveCount(0);
  });

  test("pieces snap to the gridlines the graph shows: closer together when its view is zoomed in", async ({ page }) => {
    await openApp(page);
    await newGraph(page, "y=x");
    for (const [name, value] of [
      ["x from", "-2"],
      ["x to", "2"],
      ["y from", "-2"],
      ["y to", "2"],
    ] as const) {
      const field = details(page).getByRole("spinbutton", { name, exact: true });
      await openDetails(page);
      await field.fill(value);
      await field.press("Enter");
    }
    await details(page).getByRole("button", { name: "Interactive graphing" }).click();
    await expect(mode(page)).toBeVisible();
    // −2 to 2, numbered every 1: a gridline every 0.5 (halfway between numbers), enlarged or not.
    const box = (await page.getByTestId("graphing-plot").boundingBox())!;
    const spot = (x: number, y: number) => ({
      x: box.x + ((x + 2) / 4) * box.width,
      y: box.y + ((2 - y) / 4) * box.height,
    });
    await drag(page, await centreOf(page, '[data-graphing-tool="closedPoint"]'), spot(0.73, 0.52));
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a closed point at (0.5, 0.5) to Graph 1");
    // An arrow key moves it one gridline.
    await page.locator('[data-handle][data-part="point"]').focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved point A to (1, 0.5)");
    // Shift + an arrow moves five gridlines (2.5), as far as the view's edge.
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved point A to (1, -2)");
  });
});

test.describe("the link icon", () => {
  test("shows only beside a selected equation or graph, while the details are closed, and opens them", async ({
    page,
  }) => {
    await openApp(page);
    await newGraph(page, "y=x");
    // With the Details tab showing, it isn't needed (the owner's request); the panel opens on the List here.
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.click(700, 300);
    await expect(page.getByTestId("inline-math")).toBeFocused();
    await page.keyboard.type("a+b");
    await page.keyboard.press("Enter");
    const icon = page.getByTestId("link-icon");
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAccessibleName("Details of a plus b");

    // Nothing selected: no icon on either.
    await page.mouse.click(700, 650);
    await expect(icon).toHaveCount(0);

    const graph = (await mathOnBoard(page).first().boundingBox())!;
    await page.mouse.click(graph.x + graph.width * 0.3, graph.y + graph.height * 0.3);
    await expect(icon).toHaveAccessibleName("Details of Graph 1");
    const box = (await icon.boundingBox())!;
    // Just past the graph's top-right corner.
    expect(box.x).toBeGreaterThan(graph.x + graph.width);
    expect(box.x).toBeLessThan(graph.x + graph.width + 40);
    // It follows the graph while it's dragged, not only once it's let go (the owner's report).
    await page.mouse.move(graph.x + graph.width * 0.3, graph.y + graph.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(graph.x + graph.width * 0.3 + 120, graph.y + graph.height * 0.3 + 40, { steps: 6 });
    await expect.poll(async () => (await icon.boundingBox())!.x).toBeGreaterThan(box.x + 100);
    await page.mouse.up();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await icon.boundingBox())!.x).toBeLessThan(box.x + 20);

    await icon.click();
    await expect(details(page).locator("math-field").first()).toBeFocused();
    // Now the details are open: no icon.
    await expect(icon).toHaveCount(0);
    await boardPanelButton(page).click();

    // Hidden while the graph is being edited on the board.
    await page.mouse.dblclick(graph.x + graph.width / 2, graph.y + graph.height / 2);
    await expect(page.getByTestId("graph-edit")).toBeVisible();
    await expect(icon).toHaveCount(0);
    await typeMath(page, page.getByTestId("graph-function").first(), "y=2x");
    await page.keyboard.press("Enter");
    await expect(icon).toBeVisible();
  });
});
