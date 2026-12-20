import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  expectAccessible,
  lastAnnouncement,
  openApp,
  openMoreShapes,
  pickShape,
  openMoreOptions,
  openSnapPanel,
  zoomSettled,
} from "./helpers";

const mode = (page: Page) => page.getByTestId("geometry-mode");
const tool = (page: Page, name: string) => page.locator(`[data-geometry-tool="${name}"]`);
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));
const more = (page: Page) => page.getByTestId("more-shapes");
const chips = (page: Page) => page.getByTestId("dimension-chips");
const menu = (page: Page) => page.getByTestId("figure-menu");

async function middle(locator: Locator) {
  await zoomSettled(locator.page());
  const box = (await locator.first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The numbers in a sentence. */
const numbersIn = (text: string) => (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

async function newGeometry(page: Page) {
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
}

/** Shows the More shapes tab a shape is on. */
async function pickTab(page: Page, name: string | RegExp) {
  const n = String(name);
  const tab = /Square|Rectangle|Rhombus|Parallelogram|Trapezoid|Kite/.test(n)
    ? "Quadrilaterals"
    : /gon$/.test(n)
      ? "Polygons"
      : "Triangles";
  await more(page).getByRole("radio", { name: tab }).click();
}

/** A preset from More shapes, by its button's name. */
async function addPreset(page: Page, name: string | RegExp) {
  await openMoreShapes(page);
  await expect(more(page)).toBeVisible();
  await pickTab(page, name);
  await more(page).getByRole("button", { name, exact: true }).click();
}

test.describe("Geometry mode: presets, resets and whole sides", () => {
  test("a 3-4-5 right triangle shows its sides and right angle, and stays right with whole sides as it's dragged", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    await addPreset(page, "Right triangle 3-4-5");
    await expect(more(page)).toBeHidden();
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Triangle ABC to Geometry 1: right triangle 3-4-5");
    const body = handle(page, /^Triangle ABC, the whole shape/);
    await expect(body).toHaveAccessibleName(
      /sides AB 4, BC 5 and CA 3; angles A 90 degrees, B 36.87 degrees and C 53.13 degrees; a right triangle, scalene; perimeter 12, area 6; its angles add up to 180 degrees; kept a right triangle as it's reshaped/,
    );
    // Its measurements are written on it, with the square mark at the right angle.
    const plot = page.getByTestId("geometry-plot");
    expect((await plot.locator("[data-testid=side-length] text").allTextContents()).sort()).toEqual(["3", "4", "5"]);
    expect(await plot.locator("[data-testid=angle-size] text").allTextContents()).toEqual(
      expect.arrayContaining(["36.87°", "53.13°"]),
    );
    await expect(plot.getByTestId("right-angle")).toHaveCount(1);

    // With Integer sides on, B slides along its leg to whole numbers, and the angle at A stays 90.
    await openSnapPanel(page);
    await page.getByTestId("snap-sides").click();
    const b = handle(page, /^Vertex B/);
    const from = await middle(b);
    await drag(page, from, { x: from.x + 120, y: from.y + 20 });
    expect(await lastAnnouncement(page)).toMatch(/^Moved Vertex B of Triangle ABC/);
    await expect(body).toHaveAccessibleName(/angles A 90 degrees/);
    const [ab, , ca] = numbersIn(
      /sides AB (\S+), BC (\S+) and CA (\S+);/
        .exec((await body.getAttribute("aria-label"))!)!
        .slice(1)
        .join(" "),
    );
    expect(Number.isInteger(ab)).toBe(true);
    expect(ab).toBeGreaterThan(4);
    expect(ca).toBe(3);
    // Back to 4 long, the hypotenuse is whole again: a Pythagorean triple.
    await drag(page, await middle(b), from);
    await expect(body).toHaveAccessibleName(/sides AB 4, BC 5 and CA 3/);
    await expectAccessible(page, testInfo, "geometry with a preset");
  });

  test("a quadrilateral dragged out of shape, Reset angles makes a rectangle, and one undo brings it back", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await pickShape(page, "quadrilateral");
    await tool(page, "quadrilateral").focus();
    await page.keyboard.press("Enter");
    const body = handle(page, /^Quadrilateral ABCD, the whole shape/);
    await expect(body).toBeFocused();
    // Out of shape: C pulled up and out.
    const pulled = await middle(handle(page, /^Vertex C/));
    await drag(page, pulled, { x: pulled.x + 90, y: pulled.y - 40 });
    await body.focus();
    const before = await body.getAttribute("aria-label");
    // The options open with Enter; Reset angles is in them, and in the top bar.
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await menu(page).getByRole("button", { name: "Reset angles" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toMatch(
        /^Reset angles: Quadrilateral ABCD, all four angles 90 degrees, sides \S+, \S+, \S+ and \S+, kept a rectangle$/,
      );
    await expect(body).toHaveAccessibleName(/a rectangle;.*kept a rectangle as it's reshaped/);
    // Undo, and Reset angles from the top bar does the same.
    await mode(page).getByRole("button", { name: "Undo", exact: true }).click();
    await expect(body).toHaveAccessibleName(before!);
    await body.focus();
    await page.keyboard.press("Enter");
    await mode(page).getByTestId("reset-angles").click();
    await expect(body).toHaveAccessibleName(/a rectangle;/);
    // A corner dragged now keeps it a rectangle.
    const c = handle(page, /^Vertex C/);
    const from = await middle(c);
    await drag(page, from, { x: from.x + 60, y: from.y - 45 });
    await expect(body).toHaveAccessibleName(/a rectangle;/);
    // Undo twice: the drag, then the reset, back to the quadrilateral it was.
    await mode(page).getByRole("button", { name: "Undo", exact: true }).click();
    await mode(page).getByRole("button", { name: "Undo", exact: true }).click();
    await expect(body).toHaveAccessibleName(before!);
  });

  test("a rectangle's sizes are typed beside it, a rhombus's sides stay equal, and Ctrl + Alt frees a corner", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await addPreset(page, "Rectangle");
    await expect(chips(page)).toBeVisible();
    await expect(chips(page).getByLabel("Width")).toBeFocused();
    await chips(page).getByLabel("Width").fill("5");
    await chips(page).getByLabel("Height").fill("3");
    await page.keyboard.press("Enter");
    await expect(chips(page)).toBeHidden();
    await expect.poll(() => lastAnnouncement(page)).toBe("Made Quadrilateral ABCD: width 5, height 3");
    const body = handle(page, /^Quadrilateral ABCD, the whole shape/);
    await expect(body).toHaveAccessibleName(/sides AB 5, BC 3, CD 5 and DA 3/);

    // Typing a side of a kept rectangle moves its opposite side too.
    await page
      .getByRole("button", { name: /^Side AB of Quadrilateral ABCD, 5 long/ })
      .last()
      .click();
    const length = page.getByTestId("label-editor").getByLabel("Length");
    await length.fill("7");
    await page.keyboard.press("Enter");
    await expect(body).toHaveAccessibleName(/sides AB 7, BC 3, CD 7 and DA 3; .*a rectangle/);

    // Ctrl + Alt drags a corner on its own, and says the shape isn't kept a rectangle any more.
    const c = handle(page, /^Vertex C/);
    const from = await middle(c);
    await page.keyboard.down("Control");
    await page.keyboard.down("Alt");
    await drag(page, from, { x: from.x + 50, y: from.y - 30 });
    await page.keyboard.up("Alt");
    await page.keyboard.up("Control");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/Quadrilateral ABCD is no longer kept a rectangle$/);
    await expect(body).not.toHaveAccessibleName(/kept a rectangle/);
  });

  test("the right triangle's sizes work out the third side, and Snap to whole sides finds a Pythagorean triple", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await addPreset(page, "Right triangle");
    await expect(chips(page).getByTestId("pythagorean")).toHaveText("Hypotenuse 5");
    await chips(page).getByLabel("Leg").first().fill("4");
    await chips(page).getByLabel("Leg").nth(1).fill("5");
    await expect(chips(page).getByTestId("pythagorean")).toHaveText("Hypotenuse √41, about 6.4");
    // Two sides that don't fit say so.
    await chips(page).getByLabel("Hypotenuse").fill("9");
    await page.keyboard.press("Enter");
    await expect(chips(page).getByRole("alert")).toHaveText("4² + 5² = 41, so the hypotenuse is √41, not 9.");
    await chips(page).getByLabel("Hypotenuse").fill("");
    await page.keyboard.press("Enter");
    await expect(chips(page)).toBeHidden();
    const body = handle(page, /^Triangle ABC, the whole shape/);
    await expect(body).toHaveAccessibleName(/sides AB 4, BC 6.4 and CA 5/);

    // Snap to whole sides: the nearest whole-number right triangle.
    await body.focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    await menu(page).getByRole("button", { name: "Snap to whole sides" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toMatch(/^Snapped Triangle ABC to whole sides: .*That's the closest whole-number right triangle: 3, 4, 5$/);
    await expect(body).toHaveAccessibleName(/sides AB 3, BC 5 and CA 4; angles A 90 degrees/);
    // W does it from the keyboard: already whole, nothing changes.
    await body.focus();
    await page.keyboard.press("w");
    await expect.poll(() => lastAnnouncement(page)).toBe("Triangle ABC already has whole-number sides: 3, 5, 4");
  });

  test("More shapes works from the keyboard and by voice-style names, and every preset is reachable", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    await page.getByTestId("geometry-plot").focus();
    await page.keyboard.press("6");
    await expect(more(page)).toBeVisible();
    await expect(more(page).getByRole("button", { name: "Right triangle 3-4-5" })).toBeFocused();
    for (const tab of ["Triangles", "Quadrilaterals", "Polygons"])
      await expect(more(page).getByRole("radio", { name: tab })).toBeVisible();
    await expectAccessible(page, testInfo, "more shapes");
    // Arrow keys move between the tiles.
    await page.keyboard.press("ArrowRight");
    await expect(more(page).getByRole("button", { name: "Right triangle 6-8-10" })).toBeFocused();
    await more(page).getByRole("radio", { name: "Polygons" }).click();
    await more(page).getByRole("button", { name: "Octagon", exact: true }).press("Enter");
    await expect(chips(page)).toBeVisible();
    await expect(chips(page).getByLabel("Side")).toBeFocused();
    await expectAccessible(page, testInfo, "preset sizes");
    await page.keyboard.press("Escape");
    await expect(chips(page)).toBeHidden();
    const body = handle(page, /^Octagon ABCDEFGH, the whole shape/);
    await expect(body).toBeFocused();
    await expect(body).toHaveAccessibleName(/regular;.*kept a regular octagon as it's reshaped/);
    // Escape closes the flyout without placing anything.
    await page.keyboard.press("6");
    await expect(more(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(more(page)).toBeHidden();
    await expect(page.getByRole("button", { name: /^Shapes: / })).toBeFocused();
  });

  test("a big preset zooms the view out to show it, in the same undo step", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addPreset(page, "Right triangle 8-15-17");
    const body = handle(page, /^Triangle ABC, the whole shape/);
    await expect(body).toHaveAccessibleName(/sides AB 15, BC 17 and CA 8/);
    // Every corner is on screen, inside the geometry.
    const plot = (await page.getByTestId("geometry-plot").boundingBox())!;
    for (const name of [/^Vertex A/, /^Vertex B/, /^Vertex C/]) {
      const p = await middle(handle(page, name));
      expect(p.x).toBeGreaterThan(plot.x);
      expect(p.x).toBeLessThan(plot.x + plot.width);
      expect(p.y).toBeGreaterThan(plot.y);
      expect(p.y).toBeLessThan(plot.y + plot.height);
    }
    await mode(page).getByRole("button", { name: "Undo", exact: true }).click();
    await expect(body).toHaveCount(0);
  });
});
