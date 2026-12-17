import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  boardView,
  chooseShape,
  mathOnBoard,
  openApp,
  openSettings,
  selectedIds,
} from "./helpers";

/** Phone screens (the owner's report from an iPhone, 5 December 2026): the editors that open over the board fit, and touch moves the board. */

const PHONE = { width: 390, height: 844 };

type Touch = { x: number; y: number };
async function touches(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (type: "touchStart" | "touchMove" | "touchEnd", points: Touch[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
}

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("Geometry's header and shapes are each one row that scrolls sideways, leaving room for the figure", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Geometry", exact: true }).click();
    await page.mouse.click(195, 500);
    await expect(page.getByRole("heading", { name: /^Geometry:/ })).toBeVisible();
    const sidebar = page.getByTestId("geometry-sidebar");
    const bar = await sidebar.evaluate((el) => ({
      scrolls: el.scrollWidth > el.clientWidth,
      height: el.getBoundingClientRect().height,
    }));
    expect(bar.scrolls).toBe(true);
    expect(bar.height).toBeLessThan(130);
    // The top bar is the heading's own row (the title, what to do next, and Done).
    const header = (await page
      .getByRole("heading", { name: /^Geometry:/ })
      .locator("xpath=ancestor::div[1]")
      .boundingBox())!;
    expect(header.height).toBeLessThan(220); // Done and the tools on one row, the hint under them
    // The figure is as wide as the phone, so what matters is the room between the header and the shapes.
    const shapes = (await sidebar.boundingBox())!;
    expect(shapes.y - (header.y + header.height)).toBeGreaterThan(400);
  });

  test("the box being typed in while solving stays above the math keyboard", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "5x=30", x: 20, y: 20 });
    await page
      .getByRole("toolbar", { name: /tools$/ })
      .getByRole("button", { name: "Step by step", exact: true })
      .click();
    const field = page.getByTestId("solve-left");
    await expect(field).toBeVisible();
    await field.tap();
    await expect(page.locator(".ML__keyboard .MLK__plate").first()).toBeVisible();
    const keyboardTop = (await page.locator(".ML__keyboard .MLK__plate").first().boundingBox())!.y;
    await expect
      .poll(async () => (await field.boundingBox())!.y + (await field.boundingBox())!.height)
      .toBeLessThan(keyboardTop);
  });

  test("Return on the math keyboard closes it for good, though the field stays", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "5x=30", x: 20, y: 20 });
    await page
      .getByRole("toolbar", { name: /tools$/ })
      .getByRole("button", { name: "Step by step", exact: true })
      .click();
    const field = page.getByTestId("solve-left");
    await field.tap();
    const visible = () =>
      page.evaluate(() =>
        Boolean((window as unknown as { mathVirtualKeyboard?: { visible: boolean } }).mathVirtualKeyboard?.visible),
      );
    await expect.poll(visible).toBe(true);
    await page.locator('.ML__keyboard [data-command*="commit"]').first().tap();
    await expect.poll(visible).toBe(false);
    // MathLive shows the keyboard again 300 ms after a focus: it must not.
    await page.waitForTimeout(900);
    expect(await visible()).toBe(false);
  });

  test("the Display panel stays on the screen, and its words fit their buttons, at the largest sizes", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const panel = page.getByRole("group", { name: "Text, buttons and view" });
    await panel.getByRole("switch", { name: "Accessible sizes" }).click();
    await panel.getByRole("checkbox", { name: "Largest (64 px)" }).check();
    const bigger = panel.getByRole("button", { name: "Bigger text" });
    for (let i = 0; i < 8; i++) if (await bigger.isEnabled()) await bigger.click();
    // The panel is placed again a moment after the layout changes.
    const inside = async () => {
      await expect
        .poll(async () => {
          const box = (await panel.boundingBox())!;
          return box.x >= 0 && box.x + box.width <= PHONE.width;
        })
        .toBe(true);
    };
    await inside();
    // Every choice's words stay inside its own button, on one line (a word broken in two was the owner's report).
    const squeezed = await panel.locator('[role="radio"]').evaluateAll((els) =>
      els
        .filter((el) => {
          const lines = new Set<number>();
          for (const node of el.childNodes) {
            if (node.nodeType !== Node.TEXT_NODE) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) lines.add(Math.round(r.top));
          }
          return el.scrollWidth > el.clientWidth || lines.size > 1;
        })
        .map((el) => el.textContent),
    );
    expect(squeezed).toEqual([]);

    // And it can be set back.
    await panel.getByRole("switch", { name: "Accessible sizes" }).click();
    await inside();
  });

  test("two fingers going the same way pan the board, even when one sets off first", async ({ page }) => {
    await openApp(page);
    await chooseShape(page, "Rectangle");
    const before = await boardView(page);
    // Two fingers 100 px apart; the left one gets 40 px ahead before the right one moves.
    const a = { x: 150, y: 400 };
    const b = { x: 250, y: 400 };
    const touch = await touches(page);
    await touch("touchStart", [a, b]);
    await touch("touchMove", [{ x: a.x, y: a.y + 40 }, b]);
    await touch("touchMove", [
      { x: a.x, y: a.y + 80 },
      { x: b.x, y: b.y + 40 },
    ]);
    await touch("touchMove", [
      { x: a.x, y: a.y + 160 },
      { x: b.x, y: b.y + 120 },
    ]);
    await touch("touchEnd", []);
    const after = await boardView(page);
    expect(after.zoom).toBeCloseTo(before.zoom, 5);
    expect(after.scrollY).not.toBeCloseTo(before.scrollY, 0);
  });

  test("a pan that starts with a finger over an object selects nothing, and a tap on it does", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello there", x: 40, y: 200 });
    const box = (await page.locator(".mc-objects > g").first().boundingBox())!;
    const over = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const other = { x: over.x + 80, y: over.y + 150 };
    // What was just added is selected: a tap on empty board lets go of it.
    await page.touchscreen.tap(330, 160);
    await expect.poll(async () => (await selectedIds(page)).length).toBe(0);
    const touch = await touches(page);
    // The first finger lands on the object, and 40 ms later the second: the two pan.
    await touch("touchStart", [over]);
    await page.waitForTimeout(40);
    // A finger down on an object doesn't select it yet (its bar would flash up and away under a pan).
    expect(await selectedIds(page)).toEqual([]);
    await touch("touchStart", [over, other]);
    await page.waitForTimeout(300);
    expect(await selectedIds(page)).toEqual([]);
    for (let i = 1; i <= 5; i++)
      await touch("touchMove", [
        { x: over.x, y: over.y + i * 20 },
        { x: other.x, y: other.y + i * 20 },
      ]);
    await touch("touchEnd", []);
    await page.waitForTimeout(300);
    expect(await selectedIds(page)).toEqual([]);
    // A tap on it still selects it.
    const now = (await page.locator(".mc-objects > g").first().boundingBox())!;
    await page.touchscreen.tap(now.x + now.width / 2, now.y + now.height / 2);
    await expect.poll(async () => (await selectedIds(page)).length).toBe(1);
  });

  test("the command box is at the top, with its whole text field showing", async ({ page }) => {
    await openApp(page);
    // A search icon at the top left; it opens the field across the top.
    await page.getByRole("button", { name: "What would you like to do?" }).tap();
    const field_ = page.getByRole("combobox", { name: "What would you like to do?" });
    await expect(field_).toBeFocused();
    await page.keyboard.type("graph");
    await expect(page.getByRole("listbox", { name: "Things to do" })).toBeVisible();
    const dialog = page.getByTestId("command-field");
    const box = (await dialog.boundingBox())!;
    const field = (await field_.boundingBox())!;
    expect(box.y).toBeLessThan(PHONE.height / 4);
    expect(field.y).toBeGreaterThanOrEqual(box.y);
    expect(field.y + field.height).toBeLessThanOrEqual(box.y + box.height + 1);
  });

  test("a selected shape's colors, width and Fill open in a floater from the bar's Style button", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 40, y: 200 });
    const bar = page.getByTestId("context-bar");
    await expect(bar).toBeVisible();
    // The controls aren't in the row: one Style button is.
    await expect(bar.getByTestId("context-bar-row").getByRole("group", { name: "Color" })).toHaveCount(0);
    const style = bar.getByRole("button", { name: "Style", exact: true });
    await expect(style).toHaveAttribute("aria-expanded", "false");
    await style.click();
    const floater = page.getByTestId("style-floater");
    await expect(floater).toBeVisible();
    const box = (await floater.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
    await floater.getByRole("button", { name: "Red", exact: true }).click();
    await floater.getByRole("button", { name: "Thick", exact: true }).click();
    await floater.getByRole("button", { name: "Fill", exact: true }).click();
    await expect
      .poll(async () => (await boardObjects(page))[0])
      .toMatchObject({
        style: { stroke: "#e03131", strokeWidth: 3 },
      });
    expect(((await boardObjects(page))[0] as unknown as { style: { fill: string | null } }).style.fill).not.toBeNull();
    // Escape closes it and gives the focus back to the button.
    await page.keyboard.press("Escape");
    await expect(floater).toHaveCount(0);
    await expect(style).toBeFocused();
  });

  test("the bar over a selected object is one row that scrolls sideways, and its menus open whole", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello there", x: 40, y: 200 });
    const bar = page.getByTestId("context-bar");
    await expect(bar).toBeVisible();
    const box = (await bar.boundingBox())!;
    expect(box.height).toBeLessThan(110);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
    const row = page.getByTestId("context-bar-row");
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    // More is one of the scrolling options, right before Delete (the owner's request).
    const names = await row
      .getByRole("button")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()));
    expect(names.at(-1)).toBe("Delete");
    expect(names.at(-2)).toBe("More");
    await bar.getByRole("button", { name: "More", exact: true }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const m = (await menu.boundingBox())!;
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.x + m.width).toBeLessThanOrEqual(PHONE.width);
    await expect(menu.getByRole("menuitem", { name: "Details" })).toBeInViewport();
  });
});

/** A phone whose main pointer is a finger, as an iPhone's is (the graph editor leaves its field alone then). */
test.describe("on a phone, with a coarse pointer", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("editing a graph: centered, no field focused until touched, and the keyboard goes when a setting is touched", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 20, y: 120 });
    const graph = mathOnBoard(page);
    let g = (await graph.boundingBox())!;
    // What was just added is selected: its bar's Edit opens the editor, as it does for a finger.
    await page.getByTestId("context-bar").getByRole("button", { name: "Edit", exact: true }).tap();
    const panel = page.getByRole("group", { name: /^Edit Graph/ });
    await expect(panel).toBeVisible();
    await page.waitForTimeout(700);
    g = (await graph.boundingBox())!;
    expect(Math.abs(g.x + g.width / 2 - PHONE.width / 2)).toBeLessThan(12);
    const visible = () =>
      page.evaluate(() =>
        Boolean((window as unknown as { mathVirtualKeyboard?: { visible: boolean } }).mathVirtualKeyboard?.visible),
      );
    expect(await page.evaluate(() => document.activeElement?.tagName.toLowerCase())).not.toBe("math-field");
    expect(await visible()).toBe(false);
    await panel.locator("math-field").first().tap();
    await expect.poll(visible).toBe(true);
    // A setting in the panel (a function's line style) takes the keyboard away.
    await panel.getByRole("button", { name: /^Function 1: solid line/ }).tap();
    await expect.poll(visible, { timeout: 4000 }).toBe(false);
    // And it stays away: it used to come back on its own, and again after every press elsewhere.
    await page.waitForTimeout(1200);
    expect(await visible()).toBe(false);
    await panel.tap({ position: { x: 4, y: 4 } });
    await page.waitForTimeout(1000);
    expect(await visible()).toBe(false);
  });

  test("a number line doesn't move when a tool is chosen in Interactive graphing", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Number line", exact: true }).click();
    await page.mouse.click(195, 300);
    await page.keyboard.type("x>3");
    await page.getByRole("button", { name: "Interactive graphing" }).tap();
    const card = page.getByTestId("graphing-card");
    await expect(card).toBeVisible();
    await page.waitForTimeout(800);
    const before = (await card.boundingBox())!;
    for (const name of ["ray", "pan", "select"]) {
      if (name === "ray") {
        // Ray is in the Lines flyout: a first tap chooses the one shown, a second opens the others.
        const lines = page.getByRole("button", { name: /^Lines: / });
        await lines.tap();
        await lines.tap();
        await page.getByRole("menuitemradio", { name: "Ray" }).tap();
      } else await page.locator(`[data-graphing-tool="${name}"]`).tap();
      for (let i = 0; i < 6; i++) {
        await page.waitForTimeout(100);
        const now = (await card.boundingBox())!;
        expect(Math.abs(now.x - before.x) + Math.abs(now.y - before.y)).toBeLessThan(0.5);
        expect(Math.abs(now.width - before.width)).toBeLessThan(0.5);
      }
    }
  });
});

test.describe("on a phone: tool colors and the graph editor's sections", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("the pen's black and the highlighter's yellow are on the bar, reachable from its start", async ({ page }) => {
    await openApp(page);
    for (const [tool, first] of [
      ["Pen", "Black, chosen"],
      ["Highlighter", "Medium yellow, chosen"],
    ] as const) {
      await page.getByRole("button", { name: tool, exact: true }).click();
      const swatch = page.getByTestId("style-bar").getByRole("button", { name: first, exact: true });
      await expect(swatch).toBeVisible();
      // The highlighter's swatches show their own colors in the dark theme (the board dims the band itself).
      if (tool === "Highlighter") await expect(swatch.locator(".mc-embed-dark")).toHaveCount(0);
      const x = (await swatch.boundingBox())!.x;
      expect(x).toBeGreaterThanOrEqual(0);
    }
  });

  test("Interactive graphing's graph is drawn dark in the dark theme, as on the board", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    await page.mouse.click(195, 300);
    await page.keyboard.type("y=x");
    await page.getByRole("button", { name: "Interactive graphing" }).tap();
    const card = page.getByTestId("graphing-card");
    await expect(card).toBeVisible();
    expect(await card.evaluate((el) => getComputedStyle(el).filter)).toContain("invert");
  });

  test("the context bar never covers the selected object, near the top, bottom and edges (item 61)", async ({
    page,
  }) => {
    await openApp(page);
    // Board positions chosen so the objects land near the top, the bottom and both sides of the phone's board.
    for (const [x, y] of [
      [200, 120],
      [20, 300],
      [260, 300],
      [120, 520],
      [120, 640],
    ] as const) {
      await addWithKeyboard(page, { kind: "Rectangle", x, y });
      const [id] = await selectedIds(page);
      const box = await page.locator(`[data-object-id="${id}"]`).first().boundingBox();
      const bar = page
        .getByRole("toolbar", { name: /tools$/ })
        .filter({ has: page.getByRole("button", { name: "Delete" }) })
        .first();
      await expect(bar).toBeVisible();
      await expect.poll(async () => (await bar.boundingBox())?.y ?? -1).toBeGreaterThan(0);
      const barBox = (await bar.boundingBox())!;
      const apart =
        barBox.x + barBox.width <= box!.x ||
        box!.x + box!.width <= barBox.x ||
        barBox.y + barBox.height <= box!.y ||
        box!.y + box!.height <= barBox.y;
      expect(
        apart,
        `the bar ${JSON.stringify(barBox)} covers the object ${JSON.stringify(box)} added at ${x},${y}`,
      ).toBe(true);
    }
  });

  test("every settings menu and dialog closes with an X named Close, at its top right (item 59, T23)", async ({
    page,
  }) => {
    await openApp(page);
    const settings = await openSettings(page);
    const close = settings.getByRole("button", { name: /^Close/ });
    await expect(close).toHaveText("");
    await expect(close.locator("svg")).toHaveCount(1);
    const dialogBox = (await settings.boundingBox())!;
    const closeBox = (await close.boundingBox())!;
    expect(closeBox.x + closeBox.width).toBeGreaterThan(dialogBox.x + dialogBox.width - 80);
    expect(closeBox.y).toBeLessThan(dialogBox.y + 80);
    await close.click();
    await expect(settings).toHaveCount(0);
  });
});
