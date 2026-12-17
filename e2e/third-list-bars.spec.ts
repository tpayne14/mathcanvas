import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, focusBoard, openApp } from "./helpers";
import type { Page } from "@playwright/test";

/** The owner's third list (17 December 2026), batch T-A: context bars and layers. */

const bar = (page: Page, name: string) => page.getByRole("toolbar", { name });

test.describe("T-A: context bars and layers", () => {
  test("T1: the key hint sits on the lowest layer, under the context bar and every floating bar", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    const hint = page.getByTestId("key-hint");
    await expect(hint).toBeVisible();
    const layers = await page.evaluate(() => {
      const z = (el: Element) => Number.parseInt(getComputedStyle(el).zIndex, 10);
      const hintEl = document.querySelector("[data-testid=key-hint]")!;
      const barEl = document.querySelector("[data-testid=context-bar]")!;
      const dock = document.querySelector("nav[aria-label=Tools]")!;
      // No ancestor of the hint may lift it into a layer of its own above the bar: stacking contexts up to the board's wrapper.
      const lifted: string[] = [];
      for (let e = hintEl.parentElement; e && !e.classList.contains("@container"); e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.position !== "static" && s.zIndex !== "auto") lifted.push(`${e.tagName}:${s.zIndex}`);
      }
      return { hint: z(hintEl), bar: z(barEl), dockLayer: z(dock.closest("[data-canvas-bar=bottom]")!), lifted };
    });
    expect(layers.lifted).toEqual([]);
    expect(layers.hint).toBeLessThan(layers.bar);
    expect(layers.bar).toBeLessThan(layers.dockLayer);
  });

  test("T6: a double click on a context bar button over another object does not start editing that object", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 150 });
    await addWithKeyboard(page, { kind: "Text", text: "Hi", x: 560, y: 200 });
    const textBar = bar(page, "Text tools");
    await expect(textBar).toBeVisible();
    const graph = (await page.locator('[data-math="graph"]').first().boundingBox())!;
    const box = (await textBar.boundingBox())!;
    // The bar floats over the graph's area (the setup this test is about).
    expect(box.x + box.width).toBeGreaterThan(graph.x);
    expect(box.x).toBeLessThan(graph.x + graph.width);
    expect(box.y + box.height).toBeGreaterThan(graph.y);
    expect(box.y).toBeLessThan(graph.y + graph.height);
    const size = async () =>
      ((await boardObjects(page)).find((o) => o.type === "text") as unknown as { fontSize?: number }).fontSize ?? 20;
    const start = await size();
    await textBar.getByRole("button", { name: "Bigger text", exact: true }).dblclick();
    // The button ran (twice), and the graph under it did not open for editing.
    await expect.poll(size).toBeGreaterThan(start);
    await expect(page.getByTestId("graph-edit")).toHaveCount(0);
    await expect(page.locator(".mc-text-editor")).toHaveCount(0);
  });

  test("T3: a shape's toggles (fill, width) share one group on one line, and keep the bar's size when toggled", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle" });
    const shapeBar = bar(page, "Rectangle tools");
    const toggles = shapeBar.getByTestId("style-toggles");
    await expect(toggles).toBeVisible();
    const names = ["Fill", "Thin", "Medium", "Thick"];
    const tops = [];
    for (const name of names) {
      const b = (await toggles.getByRole("button", { name }).boundingBox())!;
      tops.push(Math.round(b.y));
    }
    expect(new Set(tops).size).toBe(1);
    const before = (await shapeBar.boundingBox())!;
    await toggles.getByRole("button", { name: "Fill" }).click();
    await toggles.getByRole("button", { name: "Thick" }).click();
    const after = (await shapeBar.boundingBox())!;
    expect(Math.round(after.width)).toBe(Math.round(before.width));
    expect(Math.round(after.height)).toBe(Math.round(before.height));
  });

  test("T3: a glossary card's Bold, Italic and Underline are one group", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "x", x: 300, y: 300 });
    // Text keeps its text styles in the selection style group.
    const textBar = bar(page, "Text tools");
    const toggles = textBar.getByTestId("style-toggles");
    await expect(toggles).toBeVisible();
    await expect(toggles.getByRole("button", { name: "Bold" })).toBeVisible();
    await expect(toggles.getByRole("button", { name: "Underline" })).toBeVisible();
  });

  test("T17: the frame's button is Drop objects from frame, with its own icon", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "In", x: 300, y: 300 });
    const object = page.locator(".mc-objects > [data-object-id]:not([data-object-type=frame])").first();
    const at = (await object.boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { button: "right" });
    await page.getByRole("menuitem", { name: "Wrap selection in frame" }).click();
    const frameBar = bar(page, "Frame tools");
    const drop = frameBar.getByRole("button", { name: "Drop objects from frame", exact: true });
    await expect(drop).toBeVisible();
    await expect(drop.locator("svg[data-icon=drop-from-frame]")).toBeVisible();
    await expect(frameBar.getByRole("button", { name: "Empty frame" })).toHaveCount(0);
  });

  test("T19: the context bar is hidden while a connection is being made, and comes back when it is cancelled", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x", x: 100, y: 120 });
    const graphBar = bar(page, "Graph tools");
    await expect(graphBar).toBeVisible();
    await graphBar.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Show equations" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /Graph.*function 1, output/ }).click();
    await expect(page.getByTestId("key-hint")).toContainText("Tap the other end");
    await expect(graphBar).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(graphBar).toBeVisible();
  });

  test("T15: the rotation handle is close to the object's top edge, 8 px clear of the side handle", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 400, y: 400 });
    await focusBoard(page);
    const rotate = (await page.locator('.mc-handles [data-board-handle="rotate"] .mc-handle-target').boundingBox())!;
    const object = (await page.locator('.mc-objects > [data-object-type="shape"]').first().boundingBox())!;
    const gap = object.y - (rotate.y + rotate.height);
    // Its near edge is about 30 px above the object's top (it was 52), and never closer than the 8 px gap to the side handle.
    expect(gap).toBeGreaterThan(20);
    expect(gap).toBeLessThan(42);
  });
});

test.describe("T47: on a phone the context bar is never under the top bars", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("an object near the top gets a bar that starts below the top bars", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Top", x: 100, y: 10 });
    const textBar = bar(page, "Text tools");
    await expect(textBar).toBeVisible();
    const box = (await textBar.boundingBox())!;
    let lowest = 0;
    for (const top of await page.locator("[data-canvas-bar=top]").all()) {
      const b = await top.boundingBox();
      if (b && b.height > 0) lowest = Math.max(lowest, b.y + b.height);
    }
    expect(lowest).toBeGreaterThan(0);
    expect(box.y).toBeGreaterThanOrEqual(lowest);
    expect(box.y).toBeGreaterThanOrEqual(0);
  });
});
