import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardPanelButton,
  dragOnCanvas,
  focusBoard,
  openApp,
  openShell,
  outlineItems,
} from "./helpers";
import type { Page } from "@playwright/test";

/** The owner's third list (17 December 2026), batch T-C: menus, panels and the board. */

async function setSetting(page: Page, patch: Record<string, unknown>) {
  await page.addInitScript((p) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
    saved.state = { ...saved.state, ...p };
    localStorage.setItem(k, JSON.stringify(saved));
  }, patch);
}

async function openGlossary(page: Page) {
  await page.keyboard.press("/");
  await expect(page.getByRole("combobox", { name: "What would you like to do?" })).toBeFocused();
  await page.keyboard.type("glossary");
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Glossary", exact: true })).toBeVisible();
}

test.describe("T-C: menus, panels and the board", () => {
  /** Adds a rectangle at the normal size, then makes the text 200% and the window short: only the menus are tested. */
  async function shortScreenAtLargeText(page: Page, height: number) {
    await setSetting(page, { boardPanel: { open: false, tab: "list" } });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--mc-text-scale", "2");
    });
    await page.setViewportSize({ width: 1000, height });
  }

  test("T4: at a large text size the More menu scrolls and its last item can be reached", async ({ page }) => {
    await shortScreenAtLargeText(page, 420);
    await page
      .getByRole("toolbar", { name: "Rectangle tools" })
      .getByRole("button", { name: "More", exact: true })
      .click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(420);
    // The tile row stays at the top; the list under it is what scrolls.
    const list = menu.locator("[data-object-menu-list]");
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(await list.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
    await expect(menu.getByRole("group", { name: "Common actions" })).toBeInViewport();
    // By keyboard: End goes to the last item and scrolls it into view.
    await page.keyboard.press("End");
    const last = menu.getByRole("menuitem").last();
    await expect(last).toBeFocused();
    const item = (await last.boundingBox())!;
    expect(item.y + item.height).toBeLessThanOrEqual(420 + 1);
    expect(item.y).toBeGreaterThanOrEqual(0);
  });

  test("T4: a right-click menu at a large text size scrolls too", async ({ page }) => {
    await shortScreenAtLargeText(page, 420);
    const shape = (await page.locator(".mc-objects > [data-object-id]").first().boundingBox())!;
    await page.mouse.click(shape.x + shape.width / 2, shape.y + shape.height / 2, { button: "right" });
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(420);
    expect(await menu.locator("[data-object-menu-list]").evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
    await page.keyboard.press("End");
    await expect(menu.getByRole("menuitem").last()).toBeFocused();
  });

  test("T23: dialogs and drawers close with an X named Close, at the top right of the header", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const close = page.getByRole("button", { name: /^Close/ }).first();
    await expect(close).toBeVisible();
    await expect(close).toHaveText("");
    await expect(close.locator("svg")).toHaveCount(1);
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1400, height: 900 },
  ]) {
    test(`T23, T10: the glossary's X is in its top right corner, above everything else, at ${viewport.width} px wide`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openApp(page);
      await openGlossary(page);
      const dialog = page.getByRole("dialog", { name: "Glossary", exact: true });
      await expect(dialog).toBeVisible();
      const close = dialog.getByRole("button", { name: "Close" });
      await expect(close).toBeVisible();
      const d = (await dialog.boundingBox())!;
      const x = (await close.boundingBox())!;
      // In the corner: its right edge is near the dialog's right edge, its top near the dialog's top.
      expect(d.x + d.width - (x.x + x.width)).toBeLessThan(40);
      expect(x.y - d.y).toBeLessThan(40);
      // Its top is at or above the top of every other element in the dialog.
      const tops = await dialog.evaluate((el, closeTop) => {
        const lowerThanClose: string[] = [];
        for (const e of el.querySelectorAll("*")) {
          const r = e.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.top < closeTop - 1 && !e.contains(el.querySelector("[data-close-button]"))) {
            lowerThanClose.push(`${e.tagName}.${(e as HTMLElement).className}`.slice(0, 80));
          }
        }
        return lowerThanClose;
      }, x.y);
      expect(tops).toEqual([]);
    });
  }

  test("T10: on a 390 px screen the glossary keeps its two columns, and the word list scrolls on its own", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await openApp(page);
    await openGlossary(page);
    const dialog = page.getByRole("dialog", { name: "Glossary", exact: true });
    await expect(dialog).toBeVisible();
    const list = dialog.getByTestId("glossary-list");
    const entry = dialog.getByTestId("glossary-entry");
    const l = (await list.boundingBox())!;
    const e = (await entry.boundingBox())!;
    // Side by side: the list on the left, the meaning on the right.
    expect(e.x).toBeGreaterThanOrEqual(l.x + l.width - 1);
    expect(Math.abs(e.y - l.y)).toBeLessThan(4);
    // The list scrolls by itself; the meaning does not move with it.
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(await list.evaluate((el) => ["auto", "scroll"].includes(getComputedStyle(el).overflowY))).toBe(true);
    const before = (await entry.boundingBox())!;
    await list.evaluate((el) => (el.scrollTop = 400));
    const after = (await entry.boundingBox())!;
    expect(Math.abs(after.y - before.y)).toBeLessThan(2);
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test("T24: the List and Details are two tabs of one panel, so only one shows at a time", async ({ page }) => {
    await openShell(page);
    const button = boardPanelButton(page);
    const list = page.getByRole("tab", { name: /^List/ });
    const details = page.getByRole("tab", { name: "Details" });
    await button.click();
    await expect(list).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#outline-region")).toBeVisible();
    await expect(page.locator("#details-region")).toBeHidden();
    await details.click();
    await expect(details).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#outline-region")).toBeHidden();
    await expect(page.locator("#details-region")).toBeVisible();
    await list.click();
    await expect(page.locator("#details-region")).toBeHidden();
  });

  test("T24: selecting an object, the outline and the command box never show both, and a saved state with either drawer open shows the panel", async ({
    page,
  }) => {
    // A state saved before the Board panel (both drawers open) opens the panel on the List.
    await setSetting(page, { listOpen: true, detailsOpen: true });
    await page.addInitScript(() => {
      const saved = JSON.parse(localStorage.getItem("mathcanvas-settings") ?? "{}");
      saved.version = 23;
      localStorage.setItem("mathcanvas-settings", JSON.stringify(saved));
    });
    await openShell(page);
    const list = page.getByRole("tab", { name: /^List/ });
    const details = page.getByRole("tab", { name: "Details" });
    const onlyOne = async (which: "list" | "details") => {
      await expect(list).toHaveAttribute("aria-selected", String(which === "list"));
      await expect(details).toHaveAttribute("aria-selected", String(which === "details"));
    };
    await onlyOne("list");
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 200 });
    await details.click();
    await onlyOne("details");
    await list.click();
    await onlyOne("list");
    await outlineItems(page).first().click(); // choosing in the outline selects it; the List stays
    await onlyOne("list");
    await details.click();
    await onlyOne("details");
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("outline objects");
    await page.keyboard.press("Enter");
    await onlyOne("list");
  });

  test("T35: pages are an ordered list, '1. Page name', in the page menu, and say 'Page 2, Name' aloud", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("combobox", { name: "What would you like to do?" }).fill("add a page");
    await page.keyboard.press("Enter");
    await page.getByRole("combobox", { name: "What would you like to do?" }).fill("rename this page to Warm-up");
    await page.keyboard.press("Enter");
    await page
      .getByTestId("page-bar")
      .getByRole("button", { name: /^Pages, / })
      .click();
    const first = page.getByRole("menuitemradio", { name: "1. Page 1" });
    await expect(first).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "2. Warm-up" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("menu")).not.toContainText("(page");
    await expect(
      page.getByTestId("page-bar").getByRole("button", { name: "Pages, Warm-up, page 2 of 2" }),
    ).toBeVisible();
  });

  test("T8: the zoom buttons float on their own, all one width, with the percentage in 14 px or more", async ({
    page,
  }) => {
    await openShell(page);
    const group = page.getByRole("group", { name: "Zoom" });
    const style = await group.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, border: s.borderTopWidth, shadow: s.boxShadow };
    });
    expect(style.bg).toBe("rgba(0, 0, 0, 0)");
    expect(style.border).toBe("0px");
    expect(style.shadow).toBe("none");
    const buttons = group.getByRole("button");
    const count = await buttons.count();
    const widths = new Set<number>();
    for (let i = 0; i < count; i++) widths.add(Math.round((await buttons.nth(i).boundingBox())!.width));
    expect([...widths]).toHaveLength(1);
    const percent = page.getByTestId("zoom-percent");
    await expect(percent).toContainText("100%");
    // The number has room round it: its text is narrower than the button, with padding to spare (T8).
    for (const zoom of ["100", "25", "400"]) {
      const fits = await percent.evaluate((el, value) => {
        const span = el.querySelector("[aria-hidden]")!;
        span.textContent = value;
        const text = span.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return { left: text.left - box.left, right: box.right - text.right };
      }, zoom);
      expect(fits.left, `${zoom} touches the left edge`).toBeGreaterThanOrEqual(6);
      expect(fits.right, `${zoom} touches the right edge`).toBeGreaterThanOrEqual(6);
    }
    const size = await percent.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThanOrEqual(14);
    await expect(percent).toHaveAccessibleName("Reset zoom, currently 100%");
    // Each button has its own shadow, and the column stands where it did.
    expect(await buttons.first().evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  });

  test("T41: a multi-selection shows one box round all the selected objects", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 300 });
    await addWithKeyboard(page, { kind: "Oval", x: 700, y: 400 });
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    const box = page.getByTestId("selection-group");
    await expect(box).toBeVisible();
    const own = page.locator(".mc-selection-outline");
    await expect(own).toHaveCount(2);
    const g = (await box.boundingBox())!;
    for (const outline of await own.all()) {
      const o = (await outline.boundingBox())!;
      expect(g.x).toBeLessThanOrEqual(o.x);
      expect(g.y).toBeLessThanOrEqual(o.y);
      expect(g.x + g.width).toBeGreaterThanOrEqual(o.x + o.width);
      expect(g.y + g.height).toBeGreaterThanOrEqual(o.y + o.height);
    }
    // One object: no group box.
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
  });

  for (const grid of [false, true]) {
    test(`T39: a graph is ${grid ? "opaque with the grid on" : "see-through with the grid off"}`, async ({ page }) => {
      await setSetting(page, { boardGrid: grid });
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 400, y: 200 });
      const graph = page.locator('.mc-board-math[data-math="graph"]').first();
      await expect(graph).toBeVisible();
      await expect(page.locator(".mc-board[data-grid]")).toHaveCount(grid ? 1 : 0);
      const bg = await graph.evaluate((el) => getComputedStyle(el).backgroundColor);
      if (grid) expect(bg).not.toBe("rgba(0, 0, 0, 0)");
      else expect(bg).toBe("rgba(0, 0, 0, 0)");
    });
  }

  test("T13: pen strokes a little apart are separate entries in the list", async ({ page }) => {
    await openApp(page);
    // Strokes 20 wide, with a gap of about 45 between them: more than half their height (40), so not one word.
    for (const x of [300, 365]) {
      await page.getByRole("button", { name: "Pen", exact: true }).click();
      await dragOnCanvas(page, [x, 300], [x + 20, 340]);
    }
    await expect(outlineItems(page)).toHaveCount(2);
  });

  test("T2: the formula field's read-out button has a speaker icon", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Formula", exact: true }).focus();
    await page.keyboard.press("Space");
    const button = dialog.getByRole("button", { name: /^Read out where the cursor is in / });
    await expect(button).toBeVisible();
    await expect(button.locator("svg")).toHaveClass(/volume/);
    await expect(button.locator("svg")).not.toHaveClass(/map-pin/);
  });
});
