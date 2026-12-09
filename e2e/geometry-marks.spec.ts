import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  say,
  pickShape,
  openMoreOptions,
  openSnapPanel,
  zoomSettled,
} from "./helpers";

const mode = (page: Page) => page.getByTestId("geometry-mode");
const tool = (page: Page, name: string) => page.locator(`[data-geometry-tool="${name}"]`);
const marksToggle = (page: Page, kind: "lengths" | "angles") => page.locator(`[data-geometry-marks="${kind}"]`);
/** A grab spot, by what it's called: "Vertex B …", "Side AB …". */
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));
/** A measurement written on a shape, by what it's called: "Side AB of Triangle ABC, 5 long". */
const label = (page: Page, name: RegExp) => page.locator("[data-label]").and(page.getByRole("button", { name }));
const editor = (page: Page) => page.getByTestId("label-editor");
/** What's written on the shapes: side lengths or angles, as drawn. */
const written = (page: Page, kind: "side-length" | "angle-size") =>
  page.getByTestId("geometry-plot").locator(`[data-testid=${kind}] text`).allTextContents();

async function middle(locator: Locator) {
  await zoomSettled(locator.page());
  const box = (await locator.first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Where a point (in the geometry's units) is on screen, for a new geometry's view: 12 by 9 units from (0, 0). */
async function at(page: Page, x: number, y: number) {
  await zoomSettled(page);
  const box = (await page.getByTestId("geometry-plot").boundingBox())!;
  return { x: box.x + (x / 12) * box.width, y: box.y + ((9 - y) / 9) * box.height };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

/** The two side lengths a moved corner's announcement ends with: "…; sides AB 7 and BC 5". */
async function sidesSaid(page: Page) {
  const said = await lastAnnouncement(page);
  const sides = /; sides \w+ ([\d.]+) and \w+ ([\d.]+)$/.exec(said);
  return sides ? [Number(sides[1]), Number(sides[2])] : [];
}

async function newGeometry(page: Page) {
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
}

/** A 3-4-5 right triangle, A at (1, 1), drawn corner by corner on gridline crossings. */
async function rightTriangle(page: Page) {
  await tool(page, "polygon").click();
  for (const [x, y] of [
    [1, 1],
    [5, 1],
    [5, 4],
  ] as const) {
    const p = await at(page, x, y);
    await page.mouse.click(p.x, p.y);
  }
  await page.keyboard.press("Enter");
  await expect.poll(() => lastAnnouncement(page)).toBe("Added Triangle ABC to Geometry 1");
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

test.describe("Geometry: whole numbers and marks", () => {
  test("a 3-4-5 triangle shows 3, 4 and 5, a right-angle square, 53.13 and 36.87, and stays whole when dragged", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    await rightTriangle(page);
    // A polygon drawn corner by corner starts with nothing written on it.
    await expect.poll(() => written(page, "side-length")).toEqual([]);

    // The sidebar's Side lengths and Angles (L and A) write them on every shape.
    await openSnapPanel(page);
    await marksToggle(page, "lengths").click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the side lengths of Triangle ABC");
    await page.getByTestId("geometry-plot").focus();
    await page.keyboard.press("a");
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the angles of Triangle ABC");
    await expect(marksToggle(page, "lengths")).toHaveAttribute("aria-checked", "true");
    await expect(marksToggle(page, "angles")).toHaveAttribute("aria-checked", "true");
    await expect.poll(() => written(page, "side-length")).toEqual(["4", "3", "5"]);
    await expect.poll(() => written(page, "angle-size")).toEqual(["36.87°", "90°", "53.13°"]);
    await expect(page.getByTestId("geometry-plot").getByTestId("right-angle")).toHaveCount(1);
    await expect(page.getByTestId("geometry-plot").getByTestId("angle-arc")).toHaveCount(2);
    await expectAccessible(page, testInfo, "geometry with measurements");

    // With Integer sides on, a dragged corner keeps both its sides whole numbers.
    await page.getByTestId("snap-sides").click();
    await expect(page.getByTestId("snap-sides")).toHaveAttribute("aria-checked", "true");
    for (const [x, y] of [
      [5.6, 5.3],
      [3.2, 4.4],
      [6.3, 3.1],
    ] as const) {
      await drag(page, await middle(handle(page, /^Vertex C /)), await at(page, x, y));
      await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex C /);
      for (const side of await sidesSaid(page)) expect(Number.isInteger(side)).toBe(true);
    }
    // The other side didn't move.
    await expect(handle(page, /^Side AB /)).toHaveAccessibleName("Side AB of Triangle ABC, 4 long");
  });

  test("the snapping switches keep sides or angles whole, and holding Ctrl turns snapping off", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await pickShape(page, "quadrilateral");
    await tool(page, "quadrilateral").focus();
    await page.keyboard.press("Enter");
    // A ready-made shape has its measurements written on it.
    await expect.poll(() => written(page, "side-length")).toEqual(["5", "4", "3", "4"]);
    await openSnapPanel(page);
    const grid = page.getByTestId("snap-grid");
    const sides = page.getByTestId("snap-sides");
    const angles = page.getByTestId("snap-angles");
    await expect(grid).toHaveAccessibleName("Snap to grid");
    await expect(grid).toHaveAttribute("aria-checked", "true");
    await expect(sides).toHaveAttribute("aria-checked", "false");
    await expect(angles).toHaveAttribute("aria-checked", "false");

    // With no snapping, the corner goes where it's let go, and its sides come out as they may.
    await grid.click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Corners of Geometry 1 don't snap to the grid");
    const c = await middle(handle(page, /^Vertex C /));
    await drag(page, c, { x: c.x + 37, y: c.y - 29 });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex C /);
    expect((await sidesSaid(page)).some((side) => !Number.isInteger(side))).toBe(true);

    // Integer sides: whole numbers.
    await sides.click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Sides of Geometry 1 snap to whole numbers");
    let from = await middle(handle(page, /^Vertex C /));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y - 40, { steps: 8 });
    // While it's dragged, its sides and angle are written beside it.
    await expect(page.getByTestId("geometry-readout")).toHaveText(/^BC \d+ · CD \d+ · ∠C [\d.]+°/);
    // Ctrl held: snapping is off for the moment, and the switches and the hint say so.
    await page.keyboard.down("Control");
    await expect(page.getByTestId("snap-switches")).toHaveAccessibleName("Snapping, off while Ctrl is held");
    await expect(page.getByTestId("geometry-hint")).toHaveText(/^Snapping is off while Ctrl is held/);
    await page.keyboard.up("Control");
    await expect(page.getByTestId("snap-switches")).toHaveAccessibleName("Snapping");
    await page.mouse.move(from.x + 31, from.y - 41, { steps: 2 });
    await page.mouse.up();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex C /);
    for (const side of await sidesSaid(page)) expect(Number.isInteger(side)).toBe(true);

    // Integer angles (sides off): the angle at the corner is a whole number of degrees.
    await sides.click();
    await angles.click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Angles of Geometry 1 snap to whole degrees");
    from = await middle(handle(page, /^Vertex C /));
    await drag(page, from, { x: from.x - 23, y: from.y + 17 });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Moved Vertex C .*, angle \d+ degrees;/);
    // One undo takes the setting back.
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(angles).toHaveAttribute("aria-checked", "false");
  });

  test("Angles off takes every arc away at once; one measurement hides on its own, and comes back", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    const plot = page.getByTestId("geometry-plot");
    await expect(plot.getByTestId("angle-arc")).toHaveCount(3);

    await openSnapPanel(page);
    await marksToggle(page, "angles").click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the angles of Triangle ABC");
    await expect(plot.getByTestId("angle-arc")).toHaveCount(0);
    await expect(plot.getByTestId("angle-size")).toHaveCount(0);
    await expect.poll(() => written(page, "side-length")).toEqual(["6", "4", "5"]);

    // A single length: its options, then Hide. It stays in Geometry mode as a faint "+" to bring back.
    await label(page, /^Side AB /).click();
    await expect(editor(page)).toBeVisible();
    await editor(page).getByRole("button", { name: "Hide the length" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid side AB of Triangle ABC");
    await expect.poll(() => written(page, "side-length")).toEqual(["+", "4", "5"]);
    await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveAccessibleName(
      /sides AB hidden, BC 4 and CA 5; .*some measurements are hidden/,
    );
    // On the board, a hidden length isn't written at all.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.locator("[data-object-id] [data-testid=side-length]")).toHaveCount(2);
    await focusBoard(page);
    await page.keyboard.press("i");
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);

    // Back again from the keyboard: Enter on it, then Show.
    await label(page, /^Side AB /).focus();
    await page.keyboard.press("Enter");
    await editor(page).getByRole("button", { name: "Show the length" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed side AB of Triangle ABC");
    await expect(label(page, /^Side AB /)).toBeFocused();
    // Delete hides it too.
    await page.keyboard.press("Delete");
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid side AB of Triangle ABC");
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => written(page, "side-length")).toEqual(["6", "4", "5"]);

    // The shape's options choose which are written: none, all, or only the unknowns.
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    const menu = page.getByTestId("figure-menu");
    await openMoreOptions(menu);
    await menu.getByRole("group", { name: "Lengths" }).getByRole("button", { name: "None" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the side lengths of Triangle ABC");
    await expect.poll(() => written(page, "side-length")).toEqual([]);
    await menu.getByRole("group", { name: "Letters" }).getByRole("button", { name: "Off" }).click();
    await expect(plot.locator("text", { hasText: /^A$/ })).toHaveCount(0);
  });

  test("typing a side's length or an angle reshapes the shape; text can stand in for a measurement", async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");

    // Tab reaches the measurements; Enter opens one with its value ready to type over.
    await label(page, /^Side AB /).focus();
    await page.keyboard.press("Enter");
    const input = editor(page).getByLabel("Length");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("6");
    await expectAccessible(page, testInfo, "a measurement's options");
    await input.fill("banana");
    await input.press("Enter");
    await expect(editor(page).getByRole("alert")).toHaveText("Type a number, like 5, 2.5, 3/2 or sqrt(2).");
    await input.fill("sqrt(2)");
    await input.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Made side AB of Triangle ABC 1.41 long");
    await expect(editor(page)).toHaveCount(0);
    await expect(label(page, /^Side AB /)).toBeFocused();
    await expect.poll(() => written(page, "side-length")).toEqual(["1.41", expect.any(String), "5"]);

    // A whole number, keeping the side's middle still: both ends move.
    const before = (await handle(page, /^Vertex A /).getAttribute("aria-label"))!;
    await page.keyboard.press("Enter");
    await editor(page).getByLabel("Length").fill("8");
    await editor(page).getByLabel("Keep its middle still").check();
    await editor(page).getByLabel("Length").press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Made side AB of Triangle ABC 8 long");
    await expect(handle(page, /^Vertex A /)).not.toHaveAccessibleName(before);
    await expect(handle(page, /^Side AB /)).toHaveAccessibleName("Side AB of Triangle ABC, 8 long");

    // An angle: the next side turns about the corner.
    await label(page, /^Angle B /).click();
    await editor(page).getByLabel("Angle, in degrees").fill("90");
    await editor(page).getByLabel("Angle, in degrees").press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Made angle B of Triangle ABC 90 degrees");
    await expect(page.getByTestId("geometry-plot").getByTestId("right-angle")).toHaveCount(1);
    await expect(handle(page, /^Vertex B /)).toHaveAccessibleName(/angle 90 degrees$/);

    // Text in a measurement's place: it's written (and read) instead, and no longer follows the shape.
    await label(page, /^Side BC /).click();
    await editor(page).getByLabel("Write instead").fill("x");
    await editor(page).getByRole("button", { name: "Write it" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Wrote x for side BC of Triangle ABC");
    await expect.poll(() => written(page, "side-length")).toEqual(["8", "x", expect.any(String)]);
    await expect(handle(page, /^Side BC /)).toHaveAccessibleName("Side BC of Triangle ABC, labeled x");

    // Emptying the text written there shows the length again, as Show does.
    await label(page, /^Side BC /).click();
    await editor(page).getByLabel("Write instead").fill("");
    await editor(page).getByRole("button", { name: "Write it" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed side BC of Triangle ABC");
    await expect(handle(page, /^Side BC /)).toHaveAccessibleName(/^Side BC of Triangle ABC, [\d.]+ long$/);
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(handle(page, /^Side BC /)).toHaveAccessibleName("Side BC of Triangle ABC, labeled x");

    // Each was one undo step.
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect(handle(page, /^Side BC /)).toHaveAccessibleName(/^Side BC of Triangle ABC, [\d.]+ long$/);
  });

  test("measurements and whole sides by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    const strip = mode(page).getByTestId("voice-strip");
    await talk(page, "make side AB 5");
    await expect(strip).toContainText("Made side AB of Triangle ABC 5 long");
    await talk(page, "set angle B to 90 degrees");
    await expect(strip).toContainText("Made angle B of Triangle ABC 90 degrees");
    await talk(page, "hide the angles");
    await expect(page.getByTestId("geometry-plot").getByTestId("angle-arc")).toHaveCount(0);
    await talk(page, "whole number sides on");
    await openSnapPanel(page);
    await expect(page.getByTestId("snap-sides")).toHaveAttribute("aria-checked", "true");
    await talk(page, "integer angles on");
    await expect(page.getByTestId("snap-angles")).toHaveAttribute("aria-checked", "true");
    await talk(page, "turn off grid snapping");
    await expect(page.getByTestId("snap-grid")).toHaveAttribute("aria-checked", "false");
    await talk(page, "make side XY 5");
    await expect(strip).toContainText("There's no side XY");
  });
});
