import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { expectAccessible, lastAnnouncement, openApp, openMoreShapes, openMoreOptions, openSnapPanel } from "./helpers";

const mode = (page: Page) => page.getByTestId("geometry-mode");
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));
const menu = (page: Page) => page.getByTestId("figure-menu");

async function newGeometry(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
}

/** A 3-4-5 right triangle ABC from More shapes: A (4, 3), B (8, 3), C (4, 6). */
async function addTriangle(page: Page) {
  await openMoreShapes(page);
  await page.getByTestId("more-shapes").getByRole("button", { name: "Right triangle 3-4-5" }).click();
  await expect(handle(page, /^Triangle ABC, the whole shape/)).toHaveCount(1);
}

test.describe("Geometry mode: circles, triangle centers, dilations and comparing", () => {
  test("a circle is placed, its radius dragged, nudged and typed, and its arcs measured", async ({
    page,
  }, testInfo) => {
    await newGeometry(page);
    await page.locator('[data-geometry-tool="circle"]').click();
    await page.getByTestId("geometry-plot").click({ position: { x: 300, y: 300 } });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added Circle A to Geometry 1: radius 3$/);
    const body = handle(page, /^Circle A, the whole shape/);
    await expect(body).toHaveAccessibleName(/radius 3; circumference 18\.85, area 28\.27/);

    // From the keyboard: Tab to its edge, then the arrow keys.
    const edge = handle(page, /^Radius of Circle A/);
    await edge.focus();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Made the radius of Circle A 4: circumference 25.13, area 50.27");

    // Dragged with Integer sides on, the radius lands on a whole number.
    await openSnapPanel(page);
    await page.getByTestId("snap-sides").click();
    const box = (await edge.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 47, box.y + box.height / 2 + 5, { steps: 6 });
    await page.mouse.up();
    await expect(body).toHaveAccessibleName(/radius \d+; /);

    // Typed in its options, with an arc measured.
    await body.focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    const measures = menu(page).getByTestId("measures-section");
    await measures.locator("summary").click();
    await measures.getByLabel("Radius").fill("2");
    await measures.getByLabel("Radius").press("Enter");
    await expect(body).toHaveAccessibleName(/radius 2; circumference 12\.57, area 12\.57/);
    await measures.getByLabel(/An arc of/).fill("90");
    await expect(measures.getByTestId("arc-measures")).toHaveText("Arc length 3.14 · Sector area 3.14");
    await expectAccessible(page, testInfo, "circle measures");
  });

  test("a circle's edge drags its radius and its center moves it, snapping to the grid", async ({ page }) => {
    await newGeometry(page);
    await page.locator('[data-geometry-tool="circle"]').click();
    await page.getByTestId("geometry-plot").click({ position: { x: 300, y: 300 } });
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Added Circle A to Geometry 1: radius 3$/);
    await page.locator('[data-geometry-tool="select"]').click();
    const body = handle(page, /^Circle A, the whole shape/);
    const center = handle(page, /^Vertex A of Circle A/);
    const where = async () => (await center.getAttribute("aria-label")) ?? "";
    const before = await where();
    // Where it is on screen: its center's grab spot, and the radius's at its right edge.
    const ring = async () => {
      const at = async (name: RegExp) => {
        const b = (await handle(page, name).boundingBox())!;
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      const mid = await at(/^Vertex A of Circle A/);
      const edge = await at(/^Radius of Circle A/);
      return { x: mid.x, y: mid.y, r: edge.x - mid.x };
    };

    // Its edge dragged out at the lower left (not the radius's grab spot): longer, and it stays where it was.
    let c = await ring();
    const k = Math.SQRT1_2;
    await page.mouse.move(c.x - c.r * k, c.y + c.r * k);
    await page.mouse.down();
    await page.mouse.move(c.x - c.r * k * 1.25, c.y + c.r * k * 1.25, { steps: 6 });
    await page.mouse.up();
    await expect(body).toHaveAccessibleName(/radius (3\.[5-9]|4[;.])/);
    expect(await where()).toBe(before);

    // With Integer sides, the edge drags to whole numbers.
    await openSnapPanel(page);
    await page.getByTestId("snap-sides").click();
    c = await ring();
    await page.mouse.move(c.x + c.r, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + c.r * 0.77, c.y + 3, { steps: 6 });
    await page.mouse.up();
    await expect(body).toHaveAccessibleName(/radius \d+; /);
    await page.getByTestId("snap-sides").click();

    // Dragged from inside (not its center), it doesn't move; a tap there selects it.
    c = await ring();
    await page.mouse.move(c.x + c.r / 2, c.y + c.r / 3);
    await page.mouse.down();
    await page.mouse.move(c.x + c.r / 2 + 60, c.y + c.r / 3 + 40, { steps: 6 });
    await page.mouse.up();
    expect(await where()).toBe(before);
    await page.mouse.click(c.x + c.r / 2, c.y + c.r / 3);
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Escape");

    // Its center moves it, onto a gridline crossing (Snap to grid is on).
    c = await ring();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    // One unit right and one down, a little off: it lands on the crossing one right and one down.
    const radius = Number(/radius (\d+)/.exec((await body.getAttribute("aria-label")) ?? "")?.[1] ?? 3);
    const unit = c.r / radius;
    await page.mouse.move(c.x + unit + 4, c.y + unit - 3, { steps: 8 });
    await page.mouse.up();
    await expect.poll(where).not.toBe(before);
    const [cx, cy] = /at \((-?\d+), (-?\d+)\)/.exec(before)!.slice(1).map(Number);
    expect(await where()).toBe(`Vertex A of Circle A at (${cx! + 1}, ${cy! - 1})`);
  });

  test("a circle shows its radius, diameter, circumference or area, or none, and can hide its center and letter", async ({
    page,
  }, testInfo) => {
    await newGeometry(page);
    await page.locator('[data-geometry-tool="circle"]').click();
    await page.getByTestId("geometry-plot").click({ position: { x: 300, y: 300 } });
    const body = handle(page, /^Circle A, the whole shape/);
    await body.focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    const options = menu(page);
    const show = options.getByRole("group", { name: "Show" });
    await expect(show.getByRole("button", { name: "None" })).toHaveAttribute("aria-pressed", "true");

    await show.getByRole("button", { name: "Radius" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the radius of Circle A");
    await show.getByRole("button", { name: "Circumference" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the circumference of Circle A");
    const plotted = page.getByTestId("geometry-plot");
    await expect(plotted.getByTestId("circle-radius")).toHaveCount(1);
    await expect(plotted.getByTestId("circle-radius-label")).toHaveText("3");
    await expect(plotted.getByTestId("circle-circumference")).toHaveText("Circumference = 18.85");
    await expect(plotted.getByTestId("circle-diameter")).toHaveCount(0);
    await expect(show.getByRole("button", { name: "Radius" })).toHaveAttribute("aria-pressed", "true");
    await expect(body).toHaveAccessibleName(/its radius and its circumference written on it$/);

    await show.getByRole("button", { name: "Diameter" }).click();
    await show.getByRole("button", { name: "Area" }).click();
    await expect(plotted.getByTestId("circle-diameter-label")).toHaveText("6");
    await expect(plotted.getByTestId("circle-area")).toHaveText("Area = 28.27");
    await show.getByRole("button", { name: "Radius" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the radius of Circle A");
    await expect(plotted.getByTestId("circle-radius")).toHaveCount(0);

    // Its center: a hollow dot here, to grab it by; its letter, gone.
    const letterA = plotted.locator("text", { hasText: /^A$/ });
    await expect(letterA).toHaveCount(1);
    await options.getByRole("group", { name: "Center" }).getByRole("button", { name: "Hidden" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the center of Circle A");
    await expect(plotted.locator("[data-hollow]")).toHaveCount(1);
    await options.getByRole("group", { name: "Letter" }).getByRole("button", { name: "Off" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the letter of Circle A");
    await expect(letterA).toHaveCount(0);
    await expectAccessible(page, testInfo, "circle display options");

    // None takes every measure off at once.
    await show.getByRole("button", { name: "None" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Took the measures off Circle A");
    await expect(plotted.getByTestId("circle-area")).toHaveCount(0);
    await expect(plotted.getByTestId("circle-diameter")).toHaveCount(0);
  });

  test("a triangle's centers, medians and squares on its sides are toggled on and off", async ({ page }, testInfo) => {
    await newGeometry(page);
    await addTriangle(page);
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    const section = menu(page).getByTestId("triangle-section");
    await section.locator("summary").click();
    await section.getByRole("button", { name: "Circumcenter" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe(
        "Added the circumcenter of Triangle ABC: point D at (0, 0.5), where the sides' perpendicular bisectors meet",
      );
    await expect(section.getByRole("button", { name: "Circumcenter" })).toHaveAttribute("aria-pressed", "true");
    await section.getByRole("button", { name: "Medians" }).click();
    await expect(handle(page, /^Median from A, the whole line/)).toHaveCount(1);
    await section.getByRole("button", { name: "Squares on the sides" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe(
        "Added squares on the sides of Triangle ABC: 9 + 16 = 25. The squares on the two shorter sides make the square on the longest: it's a right triangle",
      );
    await expect(page.getByTestId("geometry-plot").getByTestId("area-label")).toHaveText(["16", "25", "9"]);
    await expectAccessible(page, testInfo, "triangle extras");
    // Pressed again: taken off.
    await section.getByRole("button", { name: "Medians" }).click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Took the medians off Triangle ABC");
    await expect(handle(page, /^Median from A/)).toHaveCount(0);
    // The circumcenter follows the triangle.
    await handle(page, /^Vertex B/).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(handle(page, /^Point D, the circumcenter of triangle ABC/)).toHaveAccessibleName(/at \(1, 0\.5\)/);
  });

  test("a dilated copy is similar, and comparing two shapes says so", async ({ page }) => {
    await newGeometry(page);
    await addTriangle(page);
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Enter");
    await openMoreOptions(menu(page));
    const transform = menu(page).getByTestId("transform-section");
    await transform.locator("summary").click();
    await transform.getByLabel("Dilate by").fill("1/2");
    await transform.getByLabel("from").selectOption({ label: "Point A" });
    await transform.getByRole("button", { name: "Dilate" }).click();
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Made Triangle A′B′C′: Triangle ABC dilated by a scale factor of 0.5 from point A");
    // Both selected: Ctrl + A, then compare.
    await page.getByTestId("geometry-plot").focus();
    await page.keyboard.press("Control+a");
    await handle(page, /^Triangle ABC, the whole shape/).focus();
    await page.keyboard.press("Control+a");
    await expect(menu(page)).toBeVisible();
    const compare = menu(page).getByTestId("compare-section");
    await compare.locator("summary").click();
    await expect(compare.getByTestId("comparison")).toHaveText(
      /^Triangle ABC and Triangle A′B′C′ are similar, ratio 1:2: each side of Triangle A′B′C′ is 0\.5 times as long/,
    );
  });
});
