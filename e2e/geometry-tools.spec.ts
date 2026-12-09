import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  expectAccessible,
  lastAnnouncement,
  openApp,
  openMoreShapes,
  openFlyout,
  openMoreOptions,
  openSnapPanel,
} from "./helpers";

const mode = (page: Page) => page.getByTestId("geometry-mode");
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));
const menu = (page: Page) => page.getByTestId("figure-menu");

/** A new geometry with a 3-4-5 right triangle ABC: A (4, 3), B (8, 3), C (4, 6) in a new geometry's view. */
async function withTriangle(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
  await openMoreShapes(page);
  await page.getByTestId("more-shapes").getByRole("button", { name: "Right triangle 3-4-5" }).click();
  await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveCount(1);
}

/** Chooses a construction from Construct. */
async function construct(page: Page, name: RegExp) {
  await (await openFlyout(page, "Constructions")).getByRole("menuitemradio", { name }).click();
}

test.describe("Geometry mode: measuring, constructing and moving shapes", () => {
  test("a midpoint and a perpendicular bisector follow the side they're made from", async ({ page }, testInfo) => {
    await withTriangle(page);
    await construct(page, /^Midpoint/);
    await expect(page.getByTestId("construct-button")).toHaveAccessibleName(/Midpoint/i);
    await handle(page, /^Side AB/).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Added the midpoint of AB: point D at (0, -1)");
    await expect(handle(page, /^Point D, the midpoint of AB, at \(0, -1\)/)).toHaveCount(1);

    // From the keyboard: Construct (8), the perpendicular bisector, then Tab to side BC and Enter.
    await page.getByTestId("geometry-plot").focus();
    await page.keyboard.press("8");
    await expect(page.getByTestId("construct-menu")).toBeVisible();
    await page
      .getByTestId("construct-menu")
      .getByRole("menuitemradio", { name: /^Perpendicular bisector/ })
      .press("Enter");
    // Focus goes on to the first point to pick.
    await expect(handle(page, /^Vertex A/)).toBeFocused();
    await handle(page, /^Side BC/).focus();
    await page.keyboard.press("Enter");
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Added the perpendicular bisector of BC, through its midpoint E");
    await expect(handle(page, /^Perpendicular bisector of BC, the whole line/)).toHaveAccessibleName(
      /a line through E at \(0, 0\.5\), square to BC/,
    );

    // B moved: D and E follow.
    await handle(page, /^Vertex B/).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(handle(page, /^Point D, the midpoint of AB/)).toHaveAccessibleName(/at \(1, -1\)/);
    await expect(handle(page, /^Perpendicular bisector of BC/)).toHaveAccessibleName(/through E at \(1, 0\.5\)/);
    await expectAccessible(page, testInfo, "constructions");
  });

  test("an angle bisector, and a line through a point parallel to a side", async ({ page }) => {
    await withTriangle(page);
    await construct(page, /^Angle bisector/);
    await handle(page, /^Vertex A/).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Added the bisector of angle CAB: it halves 90 degrees into two of 45");
    await construct(page, /^Parallel line/);
    await handle(page, /^Side AB/).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Side AB picked. Now tap the point the line goes through, or anywhere for a new point.");
    await handle(page, /^Vertex C/).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Added a line through C parallel to AB");
    await expect(handle(page, /^Parallel to AB through C, the whole line/)).toHaveCount(1);
  });

  test("Line draws a line through two points, and parallel and perpendicular lines are made to it", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(420, 420);
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    const plot = page.getByTestId("geometry-plot");
    const box = (await plot.boundingBox())!;
    // A gridline is a twelfth of the way across, the origin in the middle: two taps on crossings, a little off.
    const unit = box.width / 12;
    const at = (x: number, y: number) => ({
      x: box.x + box.width / 2 + unit * x + 3,
      y: box.y + box.height / 2 - unit * y - 2,
    });

    await page.locator('[data-geometry-tool="line"]').click();
    await page.mouse.click(at(-4, -2).x, at(-4, -2).y);
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^First point at \(-?\d+, -?\d+\)/);
    await page.mouse.click(at(0, 1).x, at(0, 1).y);
    await expect
      .poll(() => lastAnnouncement(page))
      .toMatch(/^Added Line AB to Geometry 1: through A \(.*\) and B \(.*\)$/);
    const line = handle(page, /^Line AB, the whole line/);
    await expect(line).toHaveCount(1);
    await expect(page.locator('[data-geometry-tool="select"]')).toHaveAttribute("aria-pressed", "true");

    // Parallel to it: tap the line anywhere along it, then anywhere for the point it goes through.
    await construct(page, /^Parallel line/);
    const mid = { x: (at(-4, -2).x + at(0, 1).x) / 2, y: (at(-4, -2).y + at(0, 1).y) / 2 };
    await page.mouse.click(mid.x, mid.y);
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Line AB picked. Now tap the point the line goes through, or anywhere for a new point.");
    await page.mouse.click(at(-2, 3).x, at(-2, 3).y);
    await expect
      .poll(() => lastAnnouncement(page))
      .toMatch(/^Added point C at \(-?\d+, -?\d+\), and a line through C parallel to AB$/);

    // Perpendicular, from the keyboard: Enter on the line's grab spot, then on a point.
    await construct(page, /^Perpendicular line/);
    await line.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Line AB picked/);
    await handle(page, /^Vertex C|^Point C/)
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added a line through C perpendicular to AB/);
    await expectAccessible(page, testInfo, "lines");

    // From the keyboard, the Line tool puts a level line across the middle.
    await page.locator('[data-geometry-tool="line"]').focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added Line \w+ to Geometry 1/);
  });

  test("where lines cross, each angle and length cut off has a + to show it, write x, or mark it", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(420, 420);
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    const box = (await page.getByTestId("geometry-plot").boundingBox())!;
    const unit = box.width / 12;
    const tap = (x: number, y: number) => page.mouse.click(box.x + unit * x, box.y + unit * y);
    // Two level lines, and a transversal across them.
    for (const [a, b] of [
      [
        [2, 3],
        [10, 3],
      ],
      [
        [2, 6],
        [10, 6],
      ],
      [
        [4, 1],
        [8, 8],
      ],
    ] as const) {
      await page.locator('[data-geometry-tool="line"]').click();
      await tap(a[0], a[1]);
      await tap(b[0], b[1]);
    }
    const spots = page.getByTestId("crossing-spot");
    // Eight angles, and the length between the two lines.
    await expect(spots).toHaveCount(9);
    await expect(spots.filter({ hasNotText: "x" }).first()).toHaveAccessibleName(/^Angle 1 where .+, not shown$/);

    const first = spots.first();
    const name = ((await first.getAttribute("aria-label")) ?? "").replace(/, not shown$/, "");
    await first.click();
    const editor = page.getByTestId("label-editor");
    await editor.getByRole("button", { name: "Show the angle" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe(`Showed ${name.charAt(0).toLowerCase()}${name.slice(1)}`);
    await expect(first).toHaveAccessibleName(/, \d+(\.\d+)? degrees$/);
    await expect(page.getByTestId("geometry-plot").getByTestId("crossing-arc")).toHaveCount(1);

    // Its neighbor gets x and two arcs; the length between the lines, its value.
    await spots.nth(1).click();
    await editor.getByLabel("Write instead").fill("x");
    await editor.getByRole("button", { name: "Write it" }).click();
    await expect(spots.nth(1)).toHaveAccessibleName(/, labeled x$/);
    await spots.nth(1).click();
    await editor.getByRole("button", { name: "2 arcs" }).click();
    await expect(page.getByTestId("geometry-plot").getByTestId("crossing-arc")).toHaveCount(3);
    await page.keyboard.press("Escape");
    const length = spots.filter({ has: page.locator("xpath=.") }).last();
    await length.click();
    await editor.getByRole("button", { name: "Show the length" }).click();
    await expect(length).toHaveAccessibleName(/^The length along .+, [\d.]+ long$/);
    await expectAccessible(page, testInfo, "crossings");
    await page.screenshot({
      path: "/tmp/claude-0/-home-user-mathcanvas/4f65a294-69ea-4d2e-a246-8820f6e5c0fb/scratchpad/crossings.png",
    });

    // Delete takes one off again, back to its +; and on the board only what's shown is drawn.
    await first.focus();
    await page.keyboard.press("Delete");
    await expect(first).toHaveAccessibleName(/, not shown$/);
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(first).toHaveAccessibleName(/ degrees$/);
    await page.getByRole("button", { name: "Done" }).click();
    const board = page.locator("[data-testid=crossing-marks]").first();
    await expect(board.locator("[data-label-kind=hidden]")).toHaveCount(0);
    await expect(board.locator("[data-label-kind=custom]")).toHaveText("x");
  });

  test("a line across a triangle's side keeps every + clickable, each opening its menu", async ({ page }) => {
    await withTriangle(page);
    const box = (await page.getByTestId("geometry-plot").boundingBox())!;
    const unit = box.width / 12;
    // A line down through the middle of side AB (and across the long side).
    await page.locator('[data-geometry-tool="line"]').click();
    await page.mouse.click(box.x + unit * 6, box.y + unit * 1);
    await page.mouse.click(box.x + unit * 6, box.y + unit * 8);
    await page.locator('[data-geometry-tool="select"]').click();
    const spots = page.getByTestId("crossing-spot");
    const count = await spots.count();
    // (The count follows the board's size: 10 on the redesigned board.)
    expect(count).toBeGreaterThanOrEqual(8);
    // Every + drawn has a button on it, and every button opens its menu.
    await expect(page.getByTestId("geometry-plot").locator("[data-label-kind=hidden]")).toHaveCount(count);
    for (let i = 0; i < count; i++) {
      await spots.nth(i).click();
      await expect(page.getByTestId("label-editor")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("label-editor")).toHaveCount(0);
    }
  });

  test("a line's letters and points are hidden until switched on in its options", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(420, 420);
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await page.locator('[data-geometry-tool="line"]').click();
    const box = (await page.getByTestId("geometry-plot").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.4);
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
    const plotted = page.getByTestId("geometry-plot");
    const letters = plotted.locator("text", { hasText: /^[AB]$/ });
    await expect(letters).toHaveCount(0);
    await handle(page, /^Line AB, the whole line/).focus();
    await page.keyboard.press("Enter");
    const options = menu(page);
    await openMoreOptions(options);
    await expect(options.getByRole("group", { name: "Letters" }).getByRole("button", { name: "Off" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await options.getByRole("group", { name: "Letters" }).getByRole("button", { name: "On" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the letters of Line AB");
    await expect(letters).toHaveCount(2);
    await options.getByRole("group", { name: "Points on the board" }).getByRole("button", { name: "Shown" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the points of Line AB on the board");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Done" }).click();
    // On the board now: its two points are dots, and its letters are written.
    await expect(page.locator('circle[r="5.5"]')).toHaveCount(2);
  });

  test("a new geometry has its origin in the middle, and Axes draws the x and y axes bold", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(420, 420);
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    const plotted = page.getByTestId("geometry-plot");
    // The Snap panel narrows the board, so it's opened before the board is measured.
    await openSnapPanel(page);
    const box = (await plotted.boundingBox())!;
    // Plain gridlines at first; the line through the origin is the one in the middle.
    await expect(plotted.getByTestId("geometry-axes")).toHaveCount(0);
    await mode(page).getByTestId("bold-axes").click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Made the axes of Geometry 1 bold$/);
    const axes = plotted.getByTestId("geometry-axes");
    await expect(axes).toHaveCount(1);
    const x = (await axes.locator('[data-axis="y"]').boundingBox())!;
    const y = (await axes.locator('[data-axis="x"]').boundingBox())!;
    expect(x.x + x.width / 2).toBeCloseTo(box.x + box.width / 2, -1);
    expect(y.y + y.height / 2).toBeCloseTo(box.y + box.height / 2, -1);
    await expect(axes).toHaveAttribute("stroke-width", "2.5");
    await mode(page).getByTestId("bold-axes").click();
    await expect(axes).toHaveCount(0);
  });

  test("a dragged corner snaps onto another shape's edge, unless Snap to edges is off", async ({ page }) => {
    await withTriangle(page);
    // The ready-made triangle is kept a right triangle, which decides where its corners go: free it first.
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    await menu(page).getByRole("button", { name: "Free this shape" }).click();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    // The Snap panel narrows the board, so it's opened before anything is measured.
    await openSnapPanel(page);
    const box = (await page.getByTestId("geometry-plot").boundingBox())!;
    const unit = box.width / 12;
    const px = (x: number, y: number) => ({
      x: box.x + box.width / 2 + unit * x,
      y: box.y + box.height / 2 - unit * y,
    });
    // A slanted line above the triangle, from (-4, 3) to (4, 1): y = 3 - (x + 4) / 4.
    await page.locator('[data-geometry-tool="line"]').click();
    await page.mouse.click(px(-4, 3).x, px(-4, 3).y);
    await page.mouse.click(px(4, 1).x, px(4, 1).y);
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added Line DE to Geometry 1/);
    await expect(page.getByTestId("snap-edges")).toHaveAttribute("aria-checked", "true");

    const dragC = async (to: { x: number; y: number }) => {
      const corner = handle(page, /^Vertex C/);
      const before = await corner.getAttribute("aria-label");
      const from = (await corner.boundingBox())!;
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      await expect(corner).not.toHaveAttribute("aria-label", before!);
      const [x, y] = /at \((-?[\d.]+), (-?[\d.]+)\)/
        .exec((await corner.getAttribute("aria-label"))!)!
        .slice(1)
        .map(Number);
      return { x: x!, y: y! };
    };
    // Dragged up to a tenth of a unit above the line (not near a gridline crossing): it lands on the line.
    const on = await dragC(px(-1.5, 2.45));
    expect(on.y).toBeCloseTo(3 - (on.x + 4) / 4, 1);

    // With the switch off, the same drag leaves it where it's let go.
    await page.getByTestId("snap-edges").click();
    await expect(page.getByTestId("snap-edges")).toHaveAttribute("aria-checked", "false");
    const off = await dragC(px(-1.3, 2.45));
    expect(off.x).toBeCloseTo(-1.3, 1);
    expect(off.y).toBeCloseTo(2.45, 1);
  });

  test("Measure reads a distance between any two points, and the angle at the middle of three", async ({ page }) => {
    await withTriangle(page);
    await page.locator('[data-geometry-tool="measure"]').click();
    await handle(page, /^Vertex B/).click();
    await handle(page, /^Vertex C/).click();
    // The reading is written on the shapes, where a side's length would be, along marching dashes.
    const overlay = page.getByTestId("measure-overlay");
    await expect(overlay.getByTestId("measure-value")).toHaveText("5");
    await expect(overlay.getByTestId("measure-line")).toHaveClass(/mc-ants/);
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("BC is 5 long. Tap a third point for the angle at the second.");
    await handle(page, /^Vertex A/).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Angle BCA is 53.13 degrees.");
    await expect(overlay.locator("circle")).toHaveCount(3);
    await expect(overlay.getByTestId("measure-arc")).toHaveCount(1);
    await expect(overlay.getByTestId("measure-value")).toHaveText("53.13°");

    // Tapping where there's nothing starts again.
    await page.getByTestId("geometry-plot").click({ position: { x: 20, y: 20 } });
    await expect.poll(() => lastAnnouncement(page)).toBe("Started again: nothing picked.");
    await expect(overlay).toHaveCount(0);
    // And choosing another tool takes the reading away.
    await handle(page, /^Vertex A/).click();
    await handle(page, /^Vertex B/).click();
    await expect(overlay.getByTestId("measure-value")).toHaveText("4");
    await page.keyboard.press("s");
    await expect(overlay).toHaveCount(0);
  });

  test("turning, flipping and sliding make a copy named with primes, or move the shape itself", async ({ page }) => {
    await withTriangle(page);
    const body = handle(page, /^Triangle ABC, the whole shape/);
    await body.focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    await menu(page).getByTestId("transform-section").locator("summary").click();
    await menu(page).getByRole("button", { name: "Turn 90° left" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Made Triangle A′B′C′: Triangle ABC turned 90 degrees counterclockwise about its middle");
    await expect(handle(page, /^Triangle A′B′C′, the whole shape/)).toHaveCount(1);
    // The copy is selected now, its options still open there; flip it across the y-axis, this time moving it.
    await expect(menu(page).getByTestId("transform-section")).toHaveAttribute("open", "");
    await menu(page)
      .getByLabel(/Make a copy/)
      .uncheck();
    await menu(page).getByLabel("Flip across").selectOption({ label: "The y-axis" });
    await menu(page).getByRole("button", { name: "Flip" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Triangle A′B′C′ flipped across the y-axis");
    // Slid by typed amounts.
    await menu(page).getByLabel("Slide across").fill("20");
    await menu(page).getByLabel("and up").fill("-1");
    await menu(page).getByRole("button", { name: "Slide" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Triangle A′B′C′ slid by (20, -1)");
    // One undo takes back the slide.
    await mode(page).getByRole("button", { name: "Undo", exact: true }).click();
    await expect(handle(page, /^Vertex A′/)).toHaveAccessibleName(/at \(-\d/);
  });

  test("measures with units, the angle sum on the shape, and coordinates to read and type", async ({
    page,
  }, testInfo) => {
    await withTriangle(page);
    const body = handle(page, /^Triangle ABC, the whole shape/);
    await body.focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    const measures = menu(page).getByTestId("measures-section");
    await measures.locator("summary").click();
    await measures.getByLabel(/Units/).selectOption("cm");
    await expect(measures.getByTestId("measures")).toHaveText("Perimeter 12 cm · Area 6 cm² · Angles add up to 180°");
    await measures.getByRole("button", { name: "Show the angle sum" }).click();
    await expect(page.getByTestId("geometry-plot").getByTestId("angle-sum")).toHaveText("Angle sum 180°");
    await expect(body).toHaveAccessibleName(/perimeter 12 cm, area 6 square cm; its angles add up to 180 degrees/);

    // Coordinates beside each point, and typed in the shape's options.
    // The shape's options may be open over this button now that the plot sits higher: use it by keyboard.
    await openSnapPanel(page);
    await mode(page).getByTestId("show-coordinates").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("geometry-plot").getByTestId("point-coordinates")).toHaveText([
      " (-2, -1)",
      " (2, -1)",
      " (-2, 2)",
    ]);
    await body.focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    const corners = menu(page).getByTestId("corners-section");
    await corners.locator("summary").click();
    await corners.getByLabel("C: y").fill("3");
    await corners.getByLabel("C: y").press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex C of Triangle ABC at \(-2, 3\)/);
    await expect(body).toHaveAccessibleName(/sides AB 4, BC 5\.66 and CA 4/);
    await expectAccessible(page, testInfo, "measures and coordinates");
  });
});
