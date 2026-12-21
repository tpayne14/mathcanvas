import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  expectAccessible,
  fakeRecognition,
  lastAnnouncement,
  openApp,
  say,
  openMoreShapes,
  openFlyout,
  chooseShapeColor,
  chooseShapeItem,
  openExact,
  openShapeMenu,
  openSnapPanel,
  zoomSettled,
  chooseBarColor,
  openDetails,
} from "./helpers";

const mode = (page: Page) => page.getByTestId("geometry-mode");
const plot = (page: Page) => page.getByTestId("geometry-plot");
const menu = (page: Page) => page.getByTestId("figure-menu");
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));
const label = (page: Page, name: RegExp) => page.locator("[data-label]").and(page.getByRole("button", { name }));
/** The geometry drawn on the board (behind Geometry mode). */
const onBoard = (page: Page) => page.locator("[data-object-id] [data-testid=geometry-view]");

/** What the document holds, read through the e2e build's hook. */
async function geometries(page: Page) {
  return page.evaluate(() => {
    type Geo = { type: string; unit: number; center: { x: number; y: number }; textSize?: number; figures: unknown[] };
    const w = window as unknown as {
      __mathcanvas: {
        workspace: { store: { getState(): { doc: { objects: Record<string, Geo> }; past: unknown[] } } };
      };
    };
    const state = w.__mathcanvas.workspace.store.getState();
    return {
      geometries: Object.values(state.doc.objects).filter((o) => o.type === "geometry"),
      history: state.past.length,
    };
  });
}

async function newGeometry(page: Page) {
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
}

/** A 3-4-5 right triangle ABC from More shapes: A (4, 3), B (8, 3), C (4, 6), the right angle at A. */
async function addTriangle(page: Page) {
  await openMoreShapes(page);
  await page.getByTestId("more-shapes").getByRole("button", { name: "Right triangle 3-4-5" }).click();
  await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveCount(1);
}

/** Where a point (in the geometry's units) is on screen, for a new geometry's view: 12 by 9 units around (0, 0). */
async function at(page: Page, x: number, y: number) {
  await zoomSettled(page);
  const box = (await plot(page).boundingBox())!;
  return { x: box.x + ((x + 6) / 12) * box.width, y: box.y + ((4.5 - y) / 9) * box.height };
}

async function middle(locator: Locator) {
  await zoomSettled(locator.page());
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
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

test.describe("Geometry: on the board, sizes, lines, marks and text", () => {
  test("a geometry left with no shapes isn't kept; on the board, shapes have no grid, box or corner dots", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await page.keyboard.press("Escape");
    await expect(mode(page)).toBeHidden();
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed Geometry 1: it had no shapes");
    // As if it was never added: nothing to undo.
    expect(await geometries(page)).toEqual({ geometries: [], history: 0 });
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

    await newGeometry(page);
    await addTriangle(page);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toBeHidden();
    await expect(onBoard(page)).toHaveCount(1);
    await expect(onBoard(page).getByTestId("geometry-grid")).toHaveCount(0);
    await expect(onBoard(page).getByTestId("geometry-dots")).toHaveCount(0);
    await expect(onBoard(page).getByTestId("geometry-box-outline")).toHaveCount(0);
    // Plain corners: no dot on any of them, but still their letters and measurements.
    await expect(onBoard(page).locator("circle")).toHaveCount(0);
    await expect(onBoard(page).locator("text", { hasText: /^[ABC]$/ })).toHaveCount(3);
    await openDetails(page);
    await expect(onBoard(page).getByTestId("side-length")).toHaveCount(3);

    // Emptied in Geometry mode and left, it's removed, as an undo step of its own.
    await page.getByRole("button", { name: "Open geometry" }).click();
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Delete");
    await page.getByRole("button", { name: "Done" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Removed Geometry 1: it had no shapes");
    await expect(onBoard(page)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(onBoard(page)).toHaveCount(1);
  });

  test("a constructed line is selected by pressing anywhere along it, not only at its point", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    // Through B, parallel to CA: the line x = 2, going up and down through B (a corner of the triangle).
    await talk(page, "draw a line through B parallel to CA");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added a line through B parallel to CA/);
    for (const y of [3.5, -3]) {
      const p = await at(page, 2, y);
      // A little to one side of it: within a finger's width counts.
      await page.mouse.click(p.x + 6, p.y);
      await expect(menu(page)).toBeVisible();
      await expect(menu(page)).toHaveAccessibleName("Parallel to CA through B options");
      await page.keyboard.press("Escape");
      await expect(menu(page)).toBeHidden();
    }
  });

  test("arcs and tick marks are chosen angle by angle and side by side", async ({ page }, testInfo) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    const arcs = plot(page).getByTestId("angle-arc");
    const squares = plot(page).getByTestId("right-angle");
    const ticks = plot(page).getByTestId("tick");
    // Automatically: a square at A's right angle, an arc at B and at C, and no equal sides to tick.
    await expect(arcs).toHaveCount(2);
    await expect(squares).toHaveCount(1);
    await expect(ticks).toHaveCount(0);

    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    const section = (await openExact(menu(page))).getByTestId("hand-marks-section");
    await section.getByLabel("Angle B", { exact: true }).selectOption({ label: "None" });
    await expect.poll(() => lastAnnouncement(page)).toBe("Took the arcs off angle B of Triangle ABC");
    await expect(arcs).toHaveCount(1);
    await section.getByLabel("Angle A", { exact: true }).selectOption({ label: "2 arcs" });
    await expect.poll(() => lastAnnouncement(page)).toBe("Marked angle A of Triangle ABC with 2 arcs");
    await expect(squares).toHaveCount(0);
    await expect(arcs).toHaveCount(3);
    await section.getByLabel("Side AB", { exact: true }).selectOption({ label: "1 tick mark" });
    await section.getByLabel("Side CA", { exact: true }).selectOption({ label: "1 tick mark" });
    await expect(ticks).toHaveCount(2);
    await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveAccessibleName(
      /sides AB and CA marked with 1 tick mark; angle A marked with 2 arcs/,
    );
    await expectAccessible(page, testInfo, "arcs and ticks");
    await page.keyboard.press("Escape");

    // With the angles taken off, the arcs chosen stay; the automatic one goes.
    await openSnapPanel(page);
    await page.locator('[data-geometry-marks="angles"]').click();
    await expect(arcs).toHaveCount(2);
    await page.locator('[data-geometry-marks="angles"]').click();

    // From a measurement's own options too.
    await label(page, /^Angle C of Triangle ABC/).click();
    await page.getByTestId("label-editor").getByRole("button", { name: "3 arcs" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Marked angle C of Triangle ABC with 3 arcs");
    await expect(arcs).toHaveCount(5);
    await page.getByTestId("label-editor").getByRole("button", { name: "Auto", exact: true }).click();
    await expect(arcs).toHaveCount(3);
  });

  test("typing a much longer side, or scaling, zooms the view so the shape takes up as much of it", async ({
    page,
  }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    const a = handle(page, /^Vertex A /);
    const b = handle(page, /^Vertex B /);
    const across = async () => (await middle(b)).x - (await middle(a)).x;
    const before = await across();
    const {
      geometries: [was],
    } = await geometries(page);

    await label(page, /^Side AB of Triangle ABC/).click();
    await page.getByTestId("label-editor").getByLabel("Length").fill("40");
    await page.getByTestId("label-editor").getByRole("button", { name: "Set length" }).click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Made side AB of Triangle ABC 40 long/);
    // Ten times as long, and drawn the same size: the view zoomed out ten times, in the same undo step.
    await expect.poll(across).toBeCloseTo(before, -1);
    const {
      geometries: [now],
    } = await geometries(page);
    expect(now!.unit).toBeCloseTo(was!.unit / 10);
    const box = (await plot(page).boundingBox())!;
    for (const corner of [a, b, handle(page, /^Vertex C /)]) {
      const p = await middle(corner);
      expect(p.x).toBeGreaterThan(box.x);
      expect(p.x).toBeLessThan(box.x + box.width);
      expect(p.y).toBeGreaterThan(box.y);
      expect(p.y).toBeLessThan(box.y + box.height);
    }

    // Scaled down by a hundred, it's zoomed in by as much.
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    const exact = await openExact(menu(page));
    await exact.getByLabel("Scale by").fill("1/100");
    await exact.getByRole("button", { name: "Scale", exact: true }).click();
    await expect.poll(async () => (await geometries(page)).geometries[0]!.unit).toBeCloseTo(was!.unit * 10);
    await page.keyboard.press("Escape");
    await expect.poll(across).toBeCloseTo(before, -1);

    // Undo puts back the shape and the view together.
    await mode(page).getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await geometries(page)).geometries[0]!.unit).toBeCloseTo(was!.unit / 10);
  });

  test("a tiny ready-made shape said on an empty geometry is zoomed in on, not left a speck", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await talk(page, "add a square with side 0.2");
    await expect(handle(page, /^Quadrilateral ABCD, the whole shape/)).toHaveCount(1);
    const a = await middle(handle(page, /^Vertex A /));
    const b = await middle(handle(page, /^Vertex B /));
    const box = (await plot(page).boundingBox())!;
    // About half the view across, as a shape from the sidebar would be.
    expect(b.x - a.x).toBeGreaterThan(box.width * 0.3);
    expect(b.x - a.x).toBeLessThan(box.width * 0.6);
  });

  test("the text size is chosen in Geometry mode, in the details and by voice", async ({ page }, testInfo) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    const letter = plot(page).locator("text", { hasText: /^A$/ });
    const length = plot(page).getByTestId("side-length").locator("text").first();
    await expect(letter).toHaveAttribute("font-size", "18");
    await expect(length).toHaveAttribute("font-size", "16");

    await openSnapPanel(page);
    await expect(page.getByTestId("snap-panel").locator("select")).toHaveCount(0);
    await expectAccessible(page, testInfo, "snap and labels panel");
    await page.getByTestId("geometry-text-size").getByRole("radio", { name: "Largest", exact: true }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Set the text size of Geometry 1 to Largest");
    await expect(letter).toHaveAttribute("font-size", "32");
    expect(Number(await length.getAttribute("font-size"))).toBeCloseTo((16 * 32) / 18);

    await talk(page, "smaller text");
    await expect(
      page.getByTestId("geometry-text-size").getByRole("radio", { name: "Large", exact: true }),
    ).toBeChecked();
    await expect(letter).toHaveAttribute("font-size", "24");

    // On the board, and in its details.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(onBoard(page).locator("text", { hasText: /^A$/ })).toHaveAttribute("font-size", "24");
    await openDetails(page);
    await expect(page.getByTestId("text-size-value")).toHaveText("Large");
    await page.getByRole("button", { name: "Smaller text size" }).click();
    await page.getByRole("button", { name: "Smaller text size" }).click();
    await expect(page.getByTestId("text-size-value")).toHaveText("Small");
    await expect(onBoard(page).locator("text", { hasText: /^A$/ })).toHaveAttribute("font-size", "14");
  });

  test("what the mic heard and did fades away by itself, and stays while it's pointed at", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await talk(page, "add a triangle");
    const pill = mode(page).getByTestId("voice-strip");
    await expect(pill).toContainText("Added Triangle ABC");
    await expect(pill).toHaveAttribute("data-fading", "", { timeout: 6000 });
    await expect(pill).toBeHidden({ timeout: 3000 });

    await talk(page, "add a hexagon");
    await expect(pill).toContainText("Added Hexagon");
    await pill.hover();
    await page.waitForTimeout(6000);
    await expect(pill).toBeVisible();
    await expect(pill).not.toHaveAttribute("data-fading");
    await page.mouse.move(5, 5);
    await expect(pill).toBeHidden({ timeout: 4000 });
  });
});

test.describe("Geometry: shortcuts, locks, menus, Measure, bisectors and lines through any spot", () => {
  test("S and M work straight after tapping a shape, while its options have the focus", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    // Inside the triangle, clear of its measurements.
    const p = await at(page, 0.2, -0.2);
    await page.mouse.click(p.x, p.y);
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator(":focus")).toHaveCount(1);
    await page.keyboard.press("m");
    await expect(page.locator('[data-geometry-tool="pan"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("s");
    await expect(page.locator('[data-geometry-tool="select"]')).toHaveAttribute("aria-pressed", "true");
    // With a list of choices focused, a letter is still a tool's shortcut, not a jump to a choice.
    await openSnapPanel(page);
    await page.getByTestId("geometry-text-size").getByRole("radio", { name: "Medium", exact: true }).focus();
    await page.keyboard.press("m");
    await expect(page.locator('[data-geometry-tool="pan"]')).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByTestId("geometry-text-size").getByRole("radio", { name: "Medium", exact: true }),
    ).toBeChecked();
    // The enlarged geometry itself has no focus ring.
    await expect(plot(page)).not.toHaveClass(/focus-visible:ring/);
  });

  test("a shape kept as something shows a faint lock saying what, and loses it when it's freed", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    const badge = plot(page).getByTestId("kept-badge");
    await expect(badge).toHaveCount(1);
    await expect(badge).toHaveText("right triangle");
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    await chooseShapeItem(menu(page), "Reset", /^Free this shape/);
    await expect(badge).toHaveCount(0);
    // Not on the board.
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(badge).toHaveCount(1);
    // Its options (open beside it) can cover the top bar's right end: close them first.
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(onBoard(page).getByTestId("kept-badge")).toHaveCount(0);
  });

  test("text written for a measurement has no underline", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    await label(page, /^Side AB of Triangle ABC/).click();
    await page.getByTestId("label-editor").getByLabel("Write instead").fill("x");
    await page.getByTestId("label-editor").getByRole("button", { name: "Write it" }).click();
    const written = plot(page).locator("[data-testid=side-length][data-label-kind=custom]");
    await expect(written.locator("text")).toHaveText("x");
    await expect(written.locator("line")).toHaveCount(0);
  });

  test("lines and points have only the options that suit them", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    await talk(page, "find the midpoint of AB");
    await talk(page, "draw a line through C parallel to AB");
    await page.locator('[data-geometry-tool="select"]').click();

    // A line: its color and solid or dashed, but no fill or snapping.
    await handle(page, /^Parallel to AB through C, the whole line/).focus();
    await page.keyboard.press("Enter");
    const style = await openShapeMenu(menu(page), "Style");
    await expect(style.getByRole("menuitemradio", { name: "Dashed line" })).toBeVisible();
    await expect(style.getByRole("menuitemradio", { name: "Filled" })).toHaveCount(0);
    await expect(menu(page).getByTestId("figure-reset")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    // A point: its color, but no fill, line, snapping, or turning and flipping.
    await handle(page, /^Point D, the midpoint of AB/)
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await expect(menu(page).getByTestId("figure-color")).toBeVisible();
    for (const which of ["style", "reset", "show"])
      await expect(menu(page).getByTestId(`figure-${which}`)).toHaveCount(0);
    await expect((await openExact(menu(page))).getByTestId("transform-section")).toHaveCount(0);
  });

  test("an angle bisector shows the two angles it makes, and its options hide them", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    await (await openFlyout(page, "Constructions")).getByRole("menuitemradio", { name: /^Angle bisector/ }).click();
    await handle(page, /^Vertex B/).click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added the bisector of angle ABC/);
    // B is 36.87 degrees: two halves of 18.43 (to 2 places).
    const halves = plot(page).getByTestId("half-angle");
    await expect(halves).toHaveText(["18.43°", "18.43°"]);
    await handle(page, /^Bisector of angle ABC, the whole line/).focus();
    await page.keyboard.press("Enter");
    const list = await openShapeMenu(menu(page), "Show");
    const toggle = list.getByRole("menuitemcheckbox", { name: "The two angles" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(halves).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  test("a parallel line can go through any spot: a new point is made there", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    await (await openFlyout(page, "Constructions")).getByRole("menuitemradio", { name: /^Parallel line/ }).click();
    await handle(page, /^Side AB/).click();
    // Somewhere with nothing there: (-4, 3), a gridline crossing.
    const spot = await at(page, -4, 3);
    await page.mouse.click(spot.x + 3, spot.y - 2);
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Added point D at (-4, 3), and a line through D parallel to AB");
    await expect(handle(page, /^Parallel to AB through D, the whole line/)).toHaveCount(1);
    await expect(handle(page, /^Vertex D /)).toHaveCount(1);

    // The other way round: the spot first, then the side.
    await (await openFlyout(page, "Constructions")).getByRole("menuitemradio", { name: /^Perpendicular line/ }).click();
    const other = await at(page, 4, -3);
    await page.mouse.click(other.x, other.y);
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^A new point at \(4, -3\) picked/);
    await handle(page, /^Side AB/).click();
    // (The parallel line's direction takes a letter too, though it isn't shown: this one's F.)
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Added point F at (4, -3), and a line through F perpendicular to AB");
  });

  test("a geometry on the board has color options in its context bar, and they color every shape", async ({ page }) => {
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(mode(page)).toBeHidden();
    await onBoard(page).click({ force: true });
    const bar = page.getByRole("group", { name: "Style of Geometry 1" });
    await expect(bar).toBeVisible();
    await chooseBarColor(bar, "Red");
    await expect.poll(() => lastAnnouncement(page)).toBe("Colored Geometry 1 red");
    const colors = () =>
      page.evaluate(() => {
        const w = window as unknown as {
          __mathcanvas: {
            workspace: {
              store: {
                getState(): {
                  doc: { objects: Record<string, { type: string; figures?: { style: { color: string } }[] }> };
                };
              };
            };
          };
        };
        const geo = Object.values(w.__mathcanvas.workspace.store.getState().doc.objects).find(
          (o) => o.type === "geometry",
        );
        return geo?.figures?.map((f) => f.style.color) ?? [];
      });
    expect((await colors()).every((c) => c.toLowerCase() === "#e03131")).toBe(true);
    // The letters are still written: color is never the only cue.
    await expect(onBoard(page).locator("text", { hasText: /^[ABC]$/ })).toHaveCount(3);
    await page.keyboard.press("Control+z");
    expect((await colors()).some((c) => c.toLowerCase() === "#e03131")).toBe(false);
  });
});

test.describe("Geometry: color one shape at a time, and by voice (owner follow-up, 17 December 2026)", () => {
  const figureColors = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as {
        __mathcanvas: {
          workspace: {
            store: {
              getState(): {
                doc: { objects: Record<string, { type: string; figures?: { style: { color: string } }[] }> };
              };
            };
          };
        };
      };
      const geo = Object.values(w.__mathcanvas.workspace.store.getState().doc.objects).find(
        (o) => o.type === "geometry",
      );
      return geo?.figures?.map((f) => f.style.color.toLowerCase()) ?? [];
    });

  test("the options of one selected shape color only that shape, by keyboard, with one undo; voice does the same", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    await talk(page, "add a square");
    const wholes = page.locator("[data-handle]").and(page.getByRole("button", { name: /, the whole shape/ }));
    await expect(wholes).toHaveCount(2);
    const before = await figureColors(page);
    expect(before).toHaveLength(2);

    // The keyboard: focus the triangle, Enter opens its options, a color applies to it alone.
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await chooseShapeColor(menu(page), "red");
    await expect.poll(() => lastAnnouncement(page)).toBe("Made Triangle ABC red");
    const after = await figureColors(page);
    expect(after[0]).toBe("#e03131");
    expect(after[1]).toBe(before[1]);
    // Color is never the only cue: the shape still has its letters.
    await expect(plot(page).locator("text", { hasText: /^[ABC]$/ })).toHaveCount(3);
    await page.keyboard.press("Control+z");
    expect(await figureColors(page)).toEqual(before);

    // Voice: with the square selected, "make it green" colors only the square.
    await wholes.nth(1).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await talk(page, "make it green");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Made .* green$/);
    const voiced = await figureColors(page);
    expect(voiced[1]).toBe("#2f9e44");
    expect(voiced[0]).toBe(before[0]);
    await talk(page, "color it banana");
    await expect(page.getByTestId("voice-strip").last()).toContainText("I don't know the color");
  });
});
