import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  chooseShapeItem,
  expectAccessible,
  lastAnnouncement,
  openApp,
  openExact,
  openMoreShapes,
  openShapeMenu,
  zoomSettled,
} from "./helpers";

/** The geometry shape bar: Color, Show, Style, Reset, Exact…, Duplicate and Delete, in one short row (Q4). */

const mode = (page: Page) => page.getByTestId("geometry-mode");
const plot = (page: Page) => page.getByTestId("geometry-plot");
const bar = (page: Page) => page.getByTestId("figure-menu");
const handle = (page: Page, label: RegExp) =>
  page.locator("[data-handle]").and(page.getByRole("button", { name: label }));

async function start(page: Page, state: Record<string, unknown> = {}) {
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.addInitScript((value) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":23}');
    saved.state = { ...saved.state, ...value };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
  await openApp(page);
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await page.mouse.click(420, 420);
  await expect(mode(page)).toBeVisible();
  await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
  await zoomSettled(page);
}

/** A 3-4-5 right triangle ABC, selected, with its shape bar open. */
async function selectTriangle(page: Page) {
  await openMoreShapes(page);
  await page.getByTestId("more-shapes").getByRole("button", { name: "Right triangle 3-4-5" }).click();
  await handle(page, /^Triangle ABC, the whole shape/).focus();
  await page.keyboard.press("Enter");
  await expect(bar(page)).toBeVisible();
  await zoomSettled(page);
}

test.describe("the geometry shape bar", () => {
  for (const size of ["compact", "accessible", "largest"] as const) {
    test(`is one row that never wraps, at ${size} button size`, async ({ page }) => {
      await start(page, { buttonSize: size });
      await selectTriangle(page);
      const toolbar = bar(page).getByRole("toolbar", { name: "Shape actions" });
      const target = await page.evaluate(() => {
        const probe = document.createElement("div");
        probe.style.height = "var(--mc-size-target)";
        document.body.append(probe);
        const h = probe.getBoundingClientRect().height;
        probe.remove();
        return h;
      });
      const box = (await toolbar.boundingBox())!;
      expect(box.height).toBeLessThan(target * 1.5 + 16);
      // Every button on the same row.
      const tops = await toolbar
        .locator("> button, > div > button")
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      for (const id of ["figure-show", "figure-style", "figure-reset", "figure-exact"])
        await expect(bar(page).getByTestId(id)).toBeVisible();
      await expect(bar(page).getByTestId("figure-color")).toHaveAccessibleName("Color: blue");
    });
  }

  test("no menu or panel covers the shape", async ({ page }) => {
    await start(page);
    await selectTriangle(page);
    const shapeBox = async () => (await plot(page).locator("[data-figure-shape] path").first().boundingBox())!;
    let shape = await shapeBox();
    const apart = (b: { x: number; y: number; width: number; height: number }) =>
      b.y >= shape.y + shape.height - 1 ||
      b.y + b.height <= shape.y + 1 ||
      b.x >= shape.x + shape.width - 1 ||
      b.x + b.width <= shape.x + 1;
    for (const which of ["Show", "Style", "Reset"] as const) {
      const list = await openShapeMenu(bar(page), which);
      await expect(list).toBeVisible();
      expect(apart((await list.boundingBox())!)).toBe(true);
      await page.keyboard.press("Escape");
      await expect(list).toHaveCount(0);
    }
    const panel = await openExact(bar(page));
    // The figure moves over for it, so measure it again once it has settled.
    await zoomSettled(page);
    shape = await shapeBox();
    expect(apart((await panel.boundingBox())!)).toBe(true);
    // The figure moved over for it: the shape is still wholly inside the board.
    const board = (await plot(page).boundingBox())!;
    const after = (await handle(page, /^Triangle ABC, the whole shape/).boundingBox())!;
    expect(after.x + after.width).toBeLessThanOrEqual(board.x + board.width + 1);
  });

  test("each Show item toggles its mark and says so aloud, and unknown lengths show ?", async ({ page }) => {
    await start(page);
    await selectTriangle(page);
    const show = await openShapeMenu(bar(page), "Show");
    const item = (name: string) => show.getByRole("menuitemcheckbox", { name, exact: true });
    await expect(item("Letters")).toHaveAttribute("aria-checked", "true");
    await item("Letters").click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the letters of Triangle ABC");
    await expect(item("Letters")).toHaveAttribute("aria-checked", "false");
    await item("Letters").click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the letters of Triangle ABC");

    await item("Side lengths").click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Hid the side lengths of Triangle ABC");
    await item("Side lengths").click();
    await expect.poll(() => lastAnnouncement(page)).toBe("Showed the side lengths of Triangle ABC");
    await item("Angles").click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/angles of Triangle ABC/);
    await item("Equal marks").click();
    await expect.poll(() => lastAnnouncement(page)).toMatch(/equal marks/);
    await item("The angle sum").click();
    await expect(plot(page).getByTestId("angle-sum")).toHaveText("Angle sum 180°");

    // Unknown lengths: a ? where the number was; unchecked, the numbers are back.
    await item("Lengths as unknown (?)").click();
    await expect(item("Lengths as unknown (?)")).toHaveAttribute("aria-checked", "true");
    await expect(plot(page).locator("[data-testid=side-length] text").first()).toHaveText("?");
    await item("Lengths as unknown (?)").click();
    await expect(plot(page).locator("[data-testid=side-length] text").first()).not.toHaveText("?");
    // A triangle's extras are in the same menu.
    await expect(item("Centroid")).toBeVisible();
    // The menu stayed open through all of it.
    await expect(show).toBeVisible();
  });

  test("Style sets fill, line and units, and Reset has the usual choices", async ({ page }) => {
    await start(page);
    await selectTriangle(page);
    await chooseShapeItem(bar(page), "Style", "Filled");
    await expect.poll(() => lastAnnouncement(page)).toBe("Filled Triangle ABC");
    await chooseShapeItem(bar(page), "Style", "Dashed line");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/dashed/i);
    const reset = await openShapeMenu(bar(page), "Reset");
    for (const name of ["Reset angles (R)", "Reset sides (E)", "Snap to whole sides (W)"])
      await expect(reset.getByRole("menuitem", { name })).toBeVisible();
    await expect(
      reset.getByRole("menuitem", { name: /^Free this shape \(now kept a right triangle\)$/ }),
    ).toBeVisible();
  });

  test("Exact… holds Scale, Turn and Corners, and Escape returns focus to Exact…", async ({ page }) => {
    await start(page);
    await selectTriangle(page);
    const panel = await openExact(bar(page));
    await expect(panel.getByRole("heading", { name: "Triangle ABC" })).toBeVisible();
    for (const section of ["Measures", "Scale", "Turn, flip and slide", "Corners", "Marks by hand"])
      await expect(panel.getByRole("heading", { name: section })).toBeVisible();
    await expect(panel.getByLabel("Scale by")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Turn 90° left" })).toBeVisible();
    await panel.getByLabel("Scale by").focus();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(bar(page).getByTestId("figure-exact")).toBeFocused();
    // Opening Snap and labels closes Exact…, and the other way round.
    await openExact(bar(page));
    await page.getByTestId("snap-labels-button").click();
    await expect(page.getByTestId("figure-exact-panel")).toHaveCount(0);
    await expect(page.getByTestId("snap-panel")).toBeVisible();
  });

  for (const size of ["compact", "largest"] as const) {
    for (const theme of ["light", "dark", "high-contrast"] as const) {
      test(`passes axe with a menu open and with Exact… open, ${theme} theme, ${size} buttons`, async ({
        page,
      }, testInfo) => {
        await start(page, { theme, buttonSize: size });
        await selectTriangle(page);
        await openShapeMenu(bar(page), "Show");
        await expectAccessible(page, testInfo, `shape-show-${theme}-${size}`);
        await page.keyboard.press("Escape");
        await openExact(bar(page));
        await expectAccessible(page, testInfo, `shape-exact-${theme}-${size}`);
      });
    }
  }
});
