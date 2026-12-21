import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  chooseShapeColor,
  chooseShapeItem,
  pickShape,
  openSnapPanel,
  zoomSettled,
  openDetails,
  openList,
  chooseOption,
  openDetailsSection,
} from "./helpers";

const mode = (page: Page) => page.getByTestId("geometry-mode");
const tool = (page: Page, name: string) => page.locator(`[data-geometry-tool="${name}"]`);
/** A grab spot, by what it's called: "Vertex B …", "Side AB …", "Triangle ABC, the whole shape…". */
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));
const details = (page: Page) => page.locator("#details-region");

/** The middle of something on screen. */
async function middle(locator: Locator) {
  await zoomSettled(locator.page());
  const box = (await locator.first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The numbers in a sentence, like the coordinates in "Moved Vertex B … at (8, 2)". */
const numbersIn = (text: string) => (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

/** Where a point (in the geometry's units) is on screen, for a new geometry's view: 12 by 9 units around (0, 0), with a point's coordinates here (old ones) 6 left and 4 down of where it's drawn. */
async function at(page: Page, x: number, y: number) {
  await zoomSettled(page);
  const box = (await page.getByTestId("geometry-plot").boundingBox())!;
  return { x: box.x + (x / 12) * box.width, y: box.y + ((8.5 - y) / 9) * box.height };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

/** A new geometry from the Geometry tool, which opens straight into Geometry mode. */
async function newGeometry(page: Page) {
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Geometry: Geometry 1" })).toBeVisible();
}

test.describe("Geometry mode", () => {
  test("opening zooms the one figure into place: it grows from the board's drawing, never two copies", async ({
    page,
  }) => {
    await openApp(page);
    // Record the editable figure's width every frame from the moment it exists.
    await page.evaluate(() => {
      const widths: number[] = [];
      (window as unknown as { __zoom: number[] }).__zoom = widths;
      const tick = () => {
        const el = document.querySelector('[data-testid="geometry-plot"]');
        if (el) widths.push(el.getBoundingClientRect().width);
        if (widths.length < 400) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await newGeometry(page);
    await expect(page.locator(".mc-board .mc-objects > [data-object-id]")).toHaveCSS("visibility", "hidden");
    await page.waitForTimeout(1500);
    const widths = await page.evaluate(() => (window as unknown as { __zoom: number[] }).__zoom);
    const final = widths[widths.length - 1]!;
    // It started smaller than it ends (the board's drawing, zooming), and ended at full size.
    expect(widths[0]!).toBeLessThan(final * 0.9);
    expect(final).toBeGreaterThan(400);
  });

  test("drag shapes onto an enlarged grid, reshape them by a corner, slide a side, move them, and undo", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    // The geometry fills most of the screen, and the board behind it is out of reach.
    const plot = (await page.getByTestId("geometry-plot").boundingBox())!;
    expect(plot.height).toBeGreaterThan(600);
    await expect(page.locator("#canvas-region").locator("xpath=ancestor-or-self::*[@inert]")).toHaveCount(1);

    // Dragged out of the sidebar, a triangle with whole sides lands where it's let go.
    await drag(page, await middle(tool(page, "triangle")), await at(page, 4, 4));
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Triangle ABC to Geometry 1");
    // The item turns off again once it's placed.
    await expect(tool(page, "select")).toHaveAttribute("aria-pressed", "true");
    await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveAccessibleName(
      /sides AB 6, BC 4 and CA 5; angles A 41.41 degrees, B 55.77 degrees and C 82.82 degrees; an acute triangle, scalene; perimeter 15, area 9.92/,
    );
    // Its first corner is on a gridline crossing, so its bottom side lies along a gridline.
    await expect(handle(page, /^Vertex A /)).toHaveAccessibleName(
      "Vertex A of Triangle ABC at (-5, -2), angle 41.41 degrees",
    );

    // Tapped and then tapped on the grid, a quadrilateral goes there too.
    await pickShape(page, "quadrilateral");
    await tool(page, "quadrilateral").click();
    await expect(tool(page, "quadrilateral")).toHaveAttribute("aria-pressed", "true");
    const q = await at(page, 9, 6);
    await page.mouse.click(q.x, q.y);
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Quadrilateral DEFG to Geometry 1");
    await expect(handle(page, /^Quadrilateral DEFG, the whole shape/)).toHaveAccessibleName(
      /sides DE 5, EF 4, FG 3 and GD 4/,
    );

    await expectAccessible(page, testInfo, "geometry mode");

    // Dragging a corner moves only that corner (freely: to wherever it's let go).
    await drag(page, await middle(handle(page, /^Vertex B /)), await at(page, 8, 2));
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex B of Triangle ABC at \(/);
    const [bx, by] = numbersIn(await lastAnnouncement(page));
    expect(bx).toBeCloseTo(2, 1);
    expect(by).toBeCloseTo(-2, 1);
    await expect(handle(page, /^Vertex A /)).toHaveAccessibleName(/at \(-5, -2\)/);
    await expect(handle(page, /^Vertex C /)).toHaveAccessibleName(/at \(-1.25, 1.31\)/);
    const sideAB = (await handle(page, /^Side AB /).getAttribute("aria-label"))!;
    expect(numbersIn(sideAB)[0]).toBeCloseTo(7, 1);

    // Dragging the middle of a side slides it: both its ends move together, so it keeps its length.
    const side = await middle(handle(page, /^Side AB /));
    await drag(page, side, { x: side.x, y: side.y + plot.height / 9 });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved side AB of Triangle ABC: A at \(/);
    const [ax, ay] = numbersIn((await handle(page, /^Vertex A /).getAttribute("aria-label"))!);
    expect(ax).toBeCloseTo(-5, 1);
    expect(ay).toBeCloseTo(-3, 1);
    await expect(handle(page, /^Side AB /)).toHaveAccessibleName(sideAB);
    await expect(handle(page, /^Vertex C /)).toHaveAccessibleName(/at \(-1.25, 1.31\)/);
    const slid = (await handle(page, /^Vertex A /).getAttribute("aria-label"))!;

    // Dragging the shape itself moves all of it, keeping every length.
    const body = await middle(handle(page, /^Triangle ABC, the whole shape/));
    await drag(page, body, { x: body.x + plot.width / 12, y: body.y });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Triangle ABC, A now at \(/);
    await expect(handle(page, /^Side AB /)).toHaveAccessibleName(sideAB);
    await expect(handle(page, /^Vertex C /)).toHaveAccessibleName(/at \(-0.2\d, 1.31\)/);

    // Each change was its own undo step.
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(handle(page, /^Vertex A /)).toHaveAccessibleName(slid);
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(handle(page, /^Vertex A /)).toHaveAccessibleName(/at \(-5, -2\)/);
    await mode(page).getByRole("button", { name: "Redo" }).click();
    await expect(handle(page, /^Vertex A /)).toHaveAccessibleName(slid);

    // Only the editable figure shows: the board's own drawing of it (zooming into place beneath) is hidden.
    await expect(page.locator(".mc-board .mc-objects > [data-object-id]")).toHaveCSS("visibility", "hidden");

    // Done: back on the board, where the outline and details describe it.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toHaveCount(0);
    await expect(page.locator(".mc-board .mc-objects > [data-object-id]")).toHaveCSS("visibility", "visible");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toContainText(
      "Geometry with 2 shapes, on a unit grid. Triangle ABC, blue",
    );
    await expect(page.locator("[data-object-id] [data-testid=geometry-view]")).toBeVisible();
  });

  test("everything works from the keyboard: placing, nudging, options, a polygon corner by corner, deleting", async ({
    page,
  }) => {
    await openApp(page);
    // Y chooses the Geometry tool, and Enter on the canvas puts one in the middle and opens it.
    await focusBoard(page);
    await page.keyboard.press("y");
    await page.keyboard.press("Enter");
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await expect(tool(page, "select")).toBeFocused();

    // Enter on a shape in the sidebar puts one in the middle, focused.
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Triangle ABC to Geometry 1");
    const whole = handle(page, /^Triangle ABC, the whole shape/);
    await expect(whole).toBeFocused();

    // Arrow keys move the shape a gridline; Shift moves it 5.
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved Triangle ABC, A now at (-2, -2)");
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved Triangle ABC, A now at (-2, -7)");
    await page.keyboard.press("Shift+ArrowUp");
    // A burst of nudges on the same spot is one undo step.
    await page.keyboard.press("Control+z");
    await expect(handle(page, /^Vertex A /)).toHaveAccessibleName(/at \(-3, -2\)/);
    await whole.focus();

    // Tab to a corner: arrow keys reshape the shape from there.
    await page.keyboard.press("Tab");
    await expect(handle(page, /^Vertex A /)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Moved Vertex A of Triangle ABC at (-4, -2), angle 34.85 degrees; sides CA 5.79 and AB 7");

    // Enter opens the shape's options beside it; a color applies as one step.
    await page.keyboard.press("Enter");
    const menu = page.getByTestId("figure-menu");
    await expect(menu).toBeVisible();
    await chooseShapeColor(menu, "red");
    await expect.poll(() => lastAnnouncement(page)).toBe("Made Triangle ABC red");
    await chooseShapeItem(menu, "Style", "Filled");
    await expect.poll(() => lastAnnouncement(page)).toBe("Filled Triangle ABC");
    // Escape closes the Style menu (it stays open to change more), and again the options, back to the shape.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(menu.getByTestId("figure-style")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(whole).toBeFocused();

    // Enter on Polygon starts one at a cursor in the middle of the view.
    await tool(page, "polygon").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("geometry-plot")).toBeFocused();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Polygon\. The cursor is at \(0, 0\)\./);
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Corner D at (0, 0). 1 corners.");
    for (const key of ["ArrowRight", "ArrowRight", "ArrowRight"]) await page.keyboard.press(key);
    await page.keyboard.press("Enter");
    for (const key of ["ArrowUp", "ArrowUp"]) await page.keyboard.press(key);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Corner F at (3, 2). 3 corners. Enter on corner D closes the shape.");
    // Backspace takes back the last corner.
    await page.keyboard.press("Backspace");
    await expect.poll(() => lastAnnouncement(page)).toBe("Took back the last corner. 2 corners.");
    await page.keyboard.press("Enter");
    for (const key of ["ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
    await expect.poll(() => lastAnnouncement(page)).toBe("(0, 0), on corner D");
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Triangle DEF to Geometry 1");
    const def = handle(page, /^Triangle DEF, the whole shape/);
    await expect(def).toBeFocused();
    await expect(def).toHaveAccessibleName(
      /sides DE 3, EF 2 and FD 3.61; .*a right triangle, scalene; perimeter 8.61, area 3/,
    );

    // Delete removes the focused shape.
    await page.keyboard.press("Delete");
    await expect.poll(() => lastAnnouncement(page)).toBe("Deleted Triangle DEF");
    await expect(def).toHaveCount(0);

    // Ctrl + A selects every shape; Delete removes them all, as one undo step.
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+a");
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Selected Triangle ABC and Triangle DEF. Delete removes them.");
    await page.keyboard.press("Delete");
    await expect.poll(() => lastAnnouncement(page)).toBe("Deleted 2 triangles");
    await expect(page.locator("[data-handle]")).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(page.locator("[data-handle][data-target^=body]")).toHaveCount(2);

    // Escape goes back to Select, then leaves, with focus back on the board.
    await page.keyboard.press("Escape");
    await expect(mode(page)).toHaveCount(0);
  });

  test("a polygon drawn by tapping its corners, and a shape dropped on the sidebar is deleted", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await tool(page, "polygon").click();
    for (const [x, y] of [
      [1, 1],
      [5, 1],
      [6, 4],
      [3, 6],
      [1, 4],
    ] as const) {
      const p = await at(page, x, y);
      await page.mouse.click(p.x, p.y);
    }
    await expect(page.getByTestId("polygon-draft")).toBeVisible();
    // Tapping the first corner again closes it.
    const first = await at(page, 1.05, 1.05);
    await page.mouse.click(first.x, first.y);
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Pentagon ABCDE to Geometry 1");
    await expect(tool(page, "select")).toHaveAttribute("aria-pressed", "true");
    await expect(handle(page, /^Pentagon ABCDE, the whole shape/)).toHaveAccessibleName(
      /sides AB 4, BC 3.16, CD 3.61, DE 2.83 and EA 3/,
    );

    // Escape stops a polygon being drawn, keeping nothing.
    await tool(page, "polygon").click();
    const p = await at(page, 8, 2);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.press("Escape");
    await expect.poll(() => lastAnnouncement(page)).toBe("Stopped drawing the polygon");
    await expect(page.getByTestId("polygon-draft")).toHaveCount(0);

    // A shape dragged onto the sidebar is deleted.
    const sidebar = (await page.getByTestId("geometry-sidebar").boundingBox())!;
    await drag(page, await middle(handle(page, /^Pentagon ABCDE, the whole shape/)), {
      x: sidebar.x + sidebar.width / 2,
      y: sidebar.y + sidebar.height - 40,
    });
    await expect.poll(() => lastAnnouncement(page)).toBe("Deleted Pentagon ABCDE");
  });

  test("move and zoom the view, each gesture one undo step", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    await tool(page, "pan").click();
    const middle = await at(page, 6, 4.5);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(0, -400);
    await expect.poll(() => lastAnnouncement(page)).toBe("Zoomed the view of Geometry 1");
    // Zoomed in, the triangle is drawn bigger.
    await drag(page, middle, { x: middle.x + 100, y: middle.y });
    await expect.poll(() => lastAnnouncement(page)).toBe("Moved the view of Geometry 1");
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Undid: Moved the view of Geometry 1");
    // The keyboard moves and zooms the view too.
    await page.getByTestId("geometry-plot").focus();
    await page.keyboard.press("-");
    await expect.poll(() => lastAnnouncement(page)).toBe("Zoomed the view of Geometry 1");
    // A shape still can't be moved with Move and zoom: the view moves instead.
    await expect(page.locator("[data-handle]").first()).toHaveCSS("pointer-events", "none");
  });

  test("the details panel types corners exactly, opens Geometry mode, and the I key does too", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toHaveCount(0);

    // The details panel lists each shape with its corners to type.
    await openDetails(page);
    const figure = details(page).getByTestId("geometry-figure");
    await expect(figure).toHaveCount(1);
    await expect(figure).toContainText("Triangle ABC");
    const bx = figure.getByLabel("B: x");
    await bx.fill("7");
    await bx.press("Enter");
    await expect
      .poll(() => lastAnnouncement(page))
      .toMatch(/^Moved Vertex B of Triangle ABC at \(7, -2\), angle [\d.]+ degrees$/);
    const by = figure.getByLabel("B: y");
    await by.fill("2.5");
    await by.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex B of Triangle ABC at \(7, 2.5\)/);

    // The background can be dots, a grid or blank: in Geometry mode (on the board, the shapes stand on their own).
    await openDetailsSection(page, "Look");
    await chooseOption(details(page), "Background", "Dots");
    await expect.poll(() => lastAnnouncement(page)).toBe("Made the background of Geometry 1 dots");
    await expect(page.locator("[data-object-id] [data-testid=geometry-dots]")).toHaveCount(0);

    // "Geometry mode" opens it again.
    await details(page).getByRole("button", { name: "Open geometry" }).click();
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await expect(mode(page).getByTestId("geometry-dots")).toHaveCount(1);
    await page.getByRole("button", { name: "Done" }).click();

    // With it selected on the board, I opens it too.
    await focusBoard(page);
    await page.keyboard.press("i");
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(mode(page)).toHaveCount(0);

    // It's saved: after a reload it's still there.
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    await page.reload();
    await openList(page);
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toContainText("Triangle ABC");
  });

  test("the text size chosen for one geometry is where the next new geometry starts, and no other kind's", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await openSnapPanel(page);
    await expect(
      page.getByTestId("geometry-text-size").getByRole("radio", { name: "Medium", exact: true }),
    ).toBeChecked();
    await page.getByTestId("geometry-text-size").getByRole("radio", { name: "Large", exact: true }).click();
    await expect(
      page.getByTestId("geometry-text-size").getByRole("radio", { name: "Large", exact: true }),
    ).toBeChecked();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toHaveCount(0);

    // A new geometry starts at Large (the first, in the way, is taken off the board); its own size is still
    // adjustable, and the one after that starts at what was chosen last.
    const startAnother = async (n: number) => {
      await page.keyboard.press("Delete");
      await page.getByRole("button", { name: "Geometry", exact: true }).click();
      await page.mouse.click(420, 420);
      await expect(page.getByRole("heading", { name: `Geometry: Geometry ${n}` })).toBeVisible();
    };
    await startAnother(1);
    await openSnapPanel(page);
    await expect(
      page.getByTestId("geometry-text-size").getByRole("radio", { name: "Large", exact: true }),
    ).toBeChecked();
    await page.getByTestId("geometry-text-size").getByRole("radio", { name: "Small", exact: true }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toHaveCount(0);
    await startAnother(1);
    await openSnapPanel(page);
    await expect(
      page.getByTestId("geometry-text-size").getByRole("radio", { name: "Small", exact: true }),
    ).toBeChecked();
  });

  test("on a phone the shapes are along the bottom, and it passes axe in the dark theme", async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(195, 500);
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await pickShape(page, "hexagon");
    await tool(page, "hexagon").click();
    const p = await at(page, 6, 4.5);
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Hexagon ABCDEF to Geometry 1");
    const sidebar = (await page.getByTestId("geometry-sidebar").boundingBox())!;
    const plot = (await page.getByTestId("geometry-plot").boundingBox())!;
    expect(sidebar.y).toBeGreaterThan(plot.y + plot.height - 1);
    await expectAccessible(page, testInfo, "geometry mode on a phone, dark");
  });
});
