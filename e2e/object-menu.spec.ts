import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, expectAccessible, openApp } from "./helpers";

/** Q8: one object menu, shown by the bar's More button and by right-click, with a tile row on top. */

const THEMES = ["light", "dark", "high-contrast"] as const;
const SIZES = ["compact", "largest"] as const;

async function setUp(page: Page, theme: (typeof THEMES)[number] = "light", size: (typeof SIZES)[number] = "compact") {
  await page.addInitScript(
    ([t, s]) =>
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t, buttonSize: s }, version: 3 })),
    [theme, size] as const,
  );
  await openApp(page);
}

const menu = (page: Page) => page.getByRole("menu").first();
const actionIds = (page: Page) =>
  menu(page)
    .getByRole("menuitem")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-object-action")));

async function openMore(page: Page, bar: string) {
  await page.getByRole("toolbar", { name: bar }).getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menu", { name: "More" })).toBeVisible();
}

async function rightClickObject(page: Page) {
  const box = (await page.locator(".mc-objects > [data-object-id]").first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
  await expect(page.getByRole("menu", { name: "Board" })).toBeVisible();
}

test.describe("the object menu", () => {
  test("More and right-click show the same items, right-click adding Cut, Copy and Paste first", async ({ page }) => {
    await setUp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello" });
    await openMore(page, "Text tools");
    const fromBar = await actionIds(page);
    expect(fromBar.slice(0, 4)).toEqual(["duplicate", "lock", "png", "arrange"]);
    expect(fromBar.at(-1)).toBe("delete");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "More" })).toHaveCount(0);
    await expect(page.getByRole("toolbar", { name: "Text tools" }).getByRole("button", { name: "More" })).toBeFocused();
    await rightClickObject(page);
    const fromBoard = await actionIds(page);
    expect(fromBoard.filter((id) => !["cut", "copy", "paste"].includes(id!))).toEqual(fromBar);
    expect(fromBoard.slice(4, 7)).toEqual(["cut", "copy", "paste"]);
  });

  test("a graph has no Flip, and an equation has Show as", async ({ page }) => {
    await setUp(page);
    await addWithKeyboard(page, { kind: "Graph" });
    await openMore(page, "Graph tools");
    expect(await actionIds(page)).not.toContain("flipHorizontal");
    await expect(page.getByRole("menuitem", { name: "Connect to…" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6", x: 200, y: 400 });
    await openMore(page, "Equation tools");
    const group = page.getByRole("group", { name: "Show as" });
    await expect(group.getByRole("menuitem")).toHaveText(["Algebra tiles", "An X-box", "Grid boxes"]);
  });

  test("the menu is above or below its bar and never covers it, at 1366 by 820", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 820 });
    await setUp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello" });
    const bar = page.getByRole("toolbar", { name: "Text tools" });
    await openMore(page, "Text tools");
    const b = (await bar.boundingBox())!;
    const m = (await page.getByRole("menu", { name: "More" }).boundingBox())!;
    expect(m.y + m.height <= b.y + 1 || m.y >= b.y + b.height - 1).toBe(true);
    expect(m.y).toBeGreaterThanOrEqual(0);
    expect(m.y + m.height).toBeLessThanOrEqual(820);
    // The tile row sits at the top of the menu, each tile a full target.
    const tiles = await page.getByRole("group", { name: "Common actions" }).getByRole("menuitem").all();
    expect(tiles).toHaveLength(4);
    for (const t of tiles) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  });

  test("arrow keys go along the tiles, down into the list, and Arrange opens a submenu with Right", async ({
    page,
  }) => {
    await setUp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello" });
    await openMore(page, "Text tools");
    const item = (name: string) => page.getByRole("menuitem", { name, exact: true });
    await expect(item("Duplicate")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(item("Lock")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    const first = await page.evaluate(() => document.activeElement?.getAttribute("data-object-action"));
    expect(first).not.toBe("lock");
    await expect(page.getByRole("group", { name: "Common actions" }).getByRole("menuitem")).not.toContainText([
      first ?? "",
    ]);
    await page.keyboard.press("ArrowUp");
    await expect(item("Duplicate")).toBeFocused();
    await page.keyboard.press("End");
    await expect(item("Delete")).toBeFocused();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(item("Arrange")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(item("Bring to front")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item("Bring forward")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(item("Arrange")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(item("Bring to front")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(item("Arrange")).toBeFocused();
    // A letter goes to the next item starting with it.
    await page.keyboard.press("d");
    await expect(item("Details")).toBeFocused();
    await page.keyboard.press("d");
    await expect(item("Delete")).toBeFocused();
  });

  for (const theme of THEMES)
    for (const size of SIZES)
      test(`both menus pass axe (${theme}, ${size} buttons)`, async ({ page }, testInfo) => {
        await setUp(page, theme, size);
        await addWithKeyboard(page, { kind: "Text", text: "hello" });
        await openMore(page, "Text tools");
        await expectAccessible(page, testInfo, `object-menu-bar-${theme}-${size}`);
        await page.keyboard.press("Escape");
        await rightClickObject(page);
        await expectAccessible(page, testInfo, `object-menu-board-${theme}-${size}`);
      });
});
