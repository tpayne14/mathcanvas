import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  chooseBarColor,
  boardObjects,
  focusBoard,
  lastAnnouncement,
  openApp,
  openMoreOptions,
} from "./helpers";

/** The context bars (owner list S4): menus, layout, nudging, text options and panels that appear in place. */

const mode = (page: Page) => page.getByTestId("geometry-mode");
const tool = (page: Page, name: string) => page.locator(`[data-geometry-tool="${name}"]`);

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((value) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { listOpen: true, detailsOpen: true, e2eBothDrawers: true, ...saved.state, ...value };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

const positionOf = async (page: Page) =>
  ((await boardObjects(page))[0] as unknown as { position: { x: number; y: number } }).position;

test.describe("the context bars", () => {
  test("opening More on a geometry shape's bar doesn't move the bar, and it opens beside the bar (item 5)", async ({
    page,
  }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("y");
    await page.keyboard.press("Enter");
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toBe("Added Triangle ABC to Geometry 1");
    await page.keyboard.press("Enter");
    const menu = page.getByTestId("figure-menu");
    await expect(menu).toBeVisible();
    const actions = menu.getByRole("toolbar", { name: "Shape actions" });
    await expect(page.locator("[data-layout-stale]")).toHaveCount(0);
    const before = (await actions.boundingBox())!;
    await openMoreOptions(menu);
    const more = page.getByTestId("figure-more");
    await expect(more).toBeVisible();
    // Let the bar's own placement settle (it is measured again when its size changes), then compare.
    await page.waitForTimeout(400);
    const after = (await actions.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.height).toBeCloseTo(before.height, 0);
    // The panel is next to the bar, not over it.
    const panel = (await more.boundingBox())!;
    expect(panel.y >= after.y + after.height - 1 || panel.y + panel.height <= after.y + 1).toBe(true);
    // A press on the bar's own empty edge, right beside the panel, closes the panel (item 8) and nothing else.
    await page.mouse.click(after.x + 2, after.y + 2);
    await expect(more).toHaveCount(0);
    await expect(actions).toBeVisible();
  });

  test("a toggled button in a shape's bar takes no more room than when it is off (item 7)", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("y");
    await page.keyboard.press("Enter");
    await expect(mode(page)).toBeVisible();
    await expect(mode(page).locator("[data-zooming]")).toHaveCount(0);
    await tool(page, "triangle").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    const actions = page.getByTestId("figure-menu").getByRole("toolbar", { name: "Shape actions" });
    await expect(actions).toBeVisible();
    for (const name of ["Letters", "Lengths", "Angles", "Equal marks"]) {
      const button = actions.getByRole("button", { name, exact: true });
      const was = (await button.getAttribute("aria-pressed")) === "true";
      const first = (await button.boundingBox())!;
      const bar = (await actions.boundingBox())!;
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", String(!was));
      expect((await button.boundingBox())!.width).toBeCloseTo(first.width, 1);
      expect((await actions.boundingBox())!.width).toBeCloseTo(bar.width, 1);
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", String(was));
      expect((await button.boundingBox())!.width).toBeCloseTo(first.width, 1);
    }
  });

  test("a press anywhere outside the More menu closes it, on the selected object right beside it too (item 8)", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    const bar = page.getByRole("toolbar", { name: "Rectangle tools" });
    await bar.getByRole("button", { name: "More", exact: true }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    // On the selected object itself: the board takes this press for its own.
    const object = (await page.locator(".mc-objects > [data-object-id]").first().boundingBox())!;
    await page.mouse.click(object.x + object.width / 2, object.y + object.height / 2);
    await expect(menu).toHaveCount(0);
    // And on the bar's own empty edge, right beside the menu.
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    const edge = (await bar.boundingBox())!;
    await page.mouse.click(edge.x + 2, edge.y + 2);
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("a text bar has Bigger text and Smaller text (Word-style A with a caret, T16), and a shape with words has them too, with Edit text (items 12, 17)", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    let bar = page.getByRole("toolbar", { name: "Rectangle tools" });
    // Colors are always there; text options only once there are words in it.
    await expect(bar.getByRole("button", { name: "Color: black" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Bigger text" })).toHaveCount(0);
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await page.keyboard.type("Hello");
    await page.keyboard.press("Escape");
    bar = page.getByRole("toolbar", { name: "Rectangle tools" });
    await expect(bar.getByRole("button", { name: "Edit text", exact: true })).toBeVisible();
    const size = async () => ((await boardObjects(page))[0] as unknown as { fontSize?: number }).fontSize;
    await bar.getByRole("button", { name: "Bigger text", exact: true }).click();
    await expect.poll(size).toBe(28);
    await bar.getByRole("button", { name: "Smaller text", exact: true }).click();
    await expect.poll(size).toBe(20);
    // The same two on a formula.
    await addWithKeyboard(page, { kind: "Formula", latex: "x+1" });
    const formula = page.getByRole("toolbar", { name: "Equation tools" });
    // Icons, not the letters "A+" and "A−": an A with a caret up, and a smaller A with a caret down.
    const bigger = formula.getByRole("button", { name: "Bigger text", exact: true });
    const smaller = formula.getByRole("button", { name: "Smaller text", exact: true });
    await expect(bigger).toHaveText("");
    await expect(smaller).toHaveText("");
    await expect(bigger.locator("svg[data-icon=bigger-text]")).toBeVisible();
    await expect(smaller.locator("svg[data-icon=smaller-text]")).toBeVisible();
  });

  test("Move and resize shows only with a motor setting, and arrows nudge the selection (item 13)", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 200, y: 200 });
    const bar = page.getByRole("toolbar", { name: "Rectangle tools" });
    await expect(bar.getByRole("button", { name: "Move and resize" })).toHaveCount(0);
    await focusBoard(page);
    const start = await positionOf(page);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await positionOf(page)).x).toBe(start.x + 10);
    expect(await lastAnnouncement(page)).toBe("Moved right");
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(async () => (await positionOf(page)).y).toBe(start.y + 50);
    // The run of presses is one undo step.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(positionOf.bind(null, page)).toEqual(start);
    // Escape lets go of it, and the arrows pan the view again, leaving the object where it is.
    const outline = page.locator(".mc-objects > [data-object-id]").first();
    const screen = (await outline.boundingBox())!;
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await outline.boundingBox())!.x).toBeLessThan(screen.x);
    expect(await positionOf(page)).toEqual(start);
  });

  test("Move and resize shows with a larger button size", async ({ page }) => {
    await seed(page, { buttonSize: "accessible" });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    await expect(
      page.getByRole("toolbar", { name: "Rectangle tools" }).getByRole("button", { name: "Move", exact: true }),
    ).toBeVisible();
  });

  test("the graph's edit panel is never drawn before it has its place, with reduced motion (item 15)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seed(page, { motion: "reduce" });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x" });
    // Watch every frame: any one in which the panel is drawn at the top left of the screen fails.
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __frames: string[] }).__frames = seen;
      const look = () => {
        const el = document.querySelector<HTMLElement>("[data-testid=graph-edit]");
        if (el && getComputedStyle(el).visibility !== "hidden") {
          const r = el.getBoundingClientRect();
          if (r.left < 4 && r.top < 4) seen.push(`${r.left},${r.top}`);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.getByRole("toolbar", { name: "Graph tools" }).getByRole("button", { name: "Edit", exact: true }).click();
    const panel = page.getByTestId("graph-edit");
    await expect(panel).toBeVisible();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __frames: string[] }).__frames)).toEqual([]);
    const box = (await panel.boundingBox())!;
    expect(box.x + box.y).toBeGreaterThan(8);
  });

  test("a selection of a shape and a text shows only what they share, and one color change is one undo step (item 40)", async ({
    page,
  }) => {
    await openApp(page);
    await focusBoard(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 300 });
    await addWithKeyboard(page, { kind: "Text", text: "hello", x: 600, y: 300 });
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    const bar = page.getByTestId("context-bar");
    await expect(bar).toBeVisible();
    // Color is shared; fill and width are not (a text has neither); the text size is not (the rectangle has no words).
    await expect(bar.getByRole("button", { name: /^Color: / })).toBeVisible();
    await expect(bar.getByRole("group", { name: "Fill" })).toHaveCount(0);
    await expect(bar.getByRole("group", { name: "Line width" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Bigger text" })).toHaveCount(0);
    await chooseBarColor(bar, "Red");
    const strokes = async () =>
      (await boardObjects(page)).map((o) => (o as unknown as { style: { stroke: string } }).style.stroke);
    await expect.poll(async () => new Set(await strokes()).size).toBe(1);
    expect((await strokes())[0]).not.toBe("#1e1e1e");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await strokes()).every((s) => s === "#1e1e1e")).toBe(true);
  });
});
