import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, fakeRecognition, lastAnnouncement, openApp, say } from "./helpers";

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
}

/** A 3-4-5 right triangle ABC from More shapes: A (4, 3), B (8, 3), C (4, 6), the right angle at A. */
async function addTriangle(page: Page) {
  await page.getByTestId("more-shapes-button").click();
  await page.getByTestId("more-shapes").getByRole("button", { name: "Right triangle 3-4-5" }).click();
  await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveCount(1);
}

/** Where a point (in the geometry's units) is on screen, for a new geometry's view: 12 by 9 units from (0, 0). */
async function at(page: Page, x: number, y: number) {
  const box = (await plot(page).boundingBox())!;
  return { x: box.x + (x / 12) * box.width, y: box.y + ((9 - y) / 9) * box.height };
}

async function middle(locator: Locator) {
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
    await expect(onBoard(page).getByTestId("side-length")).toHaveCount(3);

    // Emptied in Geometry mode and left, it's removed, as an undo step of its own.
    await page.getByRole("button", { name: "Geometry mode" }).click();
    await expect(mode(page)).toBeVisible();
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
    // Through B, parallel to CA: the line x = 8, going up and down through B (a corner of the triangle).
    await talk(page, "draw a line through B parallel to CA");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added a line through B parallel to CA/);
    for (const y of [7.5, 1]) {
      const p = await at(page, 8, y);
      // A little to one side of it: within a finger's width counts.
      await page.mouse.click(p.x + 6, p.y);
      await expect(menu(page)).toBeVisible();
      await expect(menu(page).locator("p").first()).toHaveText("Parallel to CA through B");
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
    const section = menu(page).getByTestId("hand-marks-section");
    await section.locator("summary").click();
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
    await menu(page).getByLabel("Scale by").fill("1/100");
    await menu(page).getByRole("button", { name: "Scale", exact: true }).click();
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

  test("the text size is chosen in Geometry mode, in the details and by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await newGeometry(page);
    await addTriangle(page);
    const letter = plot(page).locator("text", { hasText: /^A$/ });
    const length = plot(page).getByTestId("side-length").locator("text").first();
    await expect(letter).toHaveAttribute("font-size", "18");
    await expect(length).toHaveAttribute("font-size", "16");

    await page.getByTestId("geometry-text-size").selectOption({ label: "Largest" });
    await expect.poll(() => lastAnnouncement(page)).toBe("Set the text size of Geometry 1 to Largest");
    await expect(letter).toHaveAttribute("font-size", "32");
    expect(Number(await length.getAttribute("font-size"))).toBeCloseTo((16 * 32) / 18);

    await talk(page, "smaller text");
    await expect(page.getByTestId("geometry-text-size")).toHaveValue("24");
    await expect(letter).toHaveAttribute("font-size", "24");

    // On the board, and in its details.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(onBoard(page).locator("text", { hasText: /^A$/ })).toHaveAttribute("font-size", "24");
    const details = page.getByRole("combobox", { name: "Text size" });
    await expect(details).toHaveValue("24");
    await details.selectOption({ label: "Small" });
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
