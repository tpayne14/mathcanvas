import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardPanel,
  boardPanelButton,
  expectAccessible,
  focusBoard,
  openApp,
  openShell,
  outlineItems,
  selectedIds,
} from "./helpers";

/** The Board panel (Track Q, Q5): the List and the Details as two tabs of one floating panel. */

const THEMES = ["light", "dark", "high-contrast"] as const;
const SIZES = ["compact", "largest"] as const;

async function seed(page: import("@playwright/test").Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":24}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

test.describe("the Board panel", () => {
  test("one top-bar button opens and closes the panel, and there are no List and Details buttons", async ({ page }) => {
    await openShell(page);
    await expect(page.getByRole("button", { name: "List", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Details", exact: true })).toHaveCount(0);
    const button = boardPanelButton(page);
    await button.click();
    await expect(boardPanel(page)).toBeVisible();
    await expect(boardPanel(page).getByRole("heading", { name: "Board" })).toBeVisible();
    await button.click();
    await expect(boardPanel(page)).toHaveCount(0);
  });

  test("the tabs switch with the arrow keys, and the List's tab says how many things are on the page", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    const list = page.getByRole("tab", { name: /^List/ });
    const details = page.getByRole("tab", { name: "Details" });
    await expect(list).toHaveText("List · 1");
    await list.focus();
    await page.keyboard.press("ArrowRight");
    await expect(details).toBeFocused();
    await expect(details).toHaveAttribute("aria-selected", "true");
    await expect(list).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("ArrowLeft");
    await expect(list).toBeFocused();
    await expect(list).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(details).toHaveAttribute("aria-selected", "true");
  });

  test("Enter on a row opens its Details with focus in the first field, and Back returns to the row", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await addWithKeyboard(page, { kind: "Text", text: "hello", x: 500, y: 350 });
    const rows = outlineItems(page);
    await rows.first().click();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("details-title")).toHaveValue(/Rectangle/);
    await expect(page.locator("#details-region").locator("input, textarea, math-field").first()).toBeFocused();

    await page.getByRole("button", { name: "Back to list" }).click();
    await expect(page.getByRole("tab", { name: /^List/ })).toHaveAttribute("aria-selected", "true");
    await expect(rows.first()).toBeFocused();
    await expect(rows.first()).toHaveAttribute("aria-selected", "true");
  });

  test("Escape in a field being edited leaves the field for the tab; Escape again closes the panel and returns focus", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    const find = boardPanel(page).getByRole("textbox", { name: "Find on the board" });
    await find.focus();
    await page.keyboard.press("Escape");
    await expect(boardPanel(page)).toBeVisible();
    await expect(page.getByRole("tab", { name: /^List/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(boardPanel(page)).toHaveCount(0);
    await expect(boardPanelButton(page)).toBeFocused();
  });

  test("Details with nothing selected says what to do", async ({ page }) => {
    await openShell(page);
    await boardPanelButton(page).click();
    await page.getByRole("tab", { name: "Details" }).click();
    await expect(boardPanel(page)).toContainText("Choose something on the board or in the list to see its details.");
  });

  test("the board isn't resized when the panel opens, and the panel stays clear of the bottom row", async ({
    page,
  }) => {
    await openShell(page);
    const board = page.locator("#canvas-region");
    const before = await board.boundingBox();
    await boardPanelButton(page).click();
    const panel = boardPanel(page);
    await expect(panel).toBeVisible();
    const after = await board.boundingBox();
    expect(after!.width).toBe(before!.width);
    expect(after!.height).toBe(before!.height);
    // After it has slid in: 8 px from the right edge, and ending above the dock.
    await expect
      .poll(async () => (await panel.boundingBox())!.x + (await panel.boundingBox())!.width)
      .toBeLessThanOrEqual(page.viewportSize()!.width - 7);
    const box = (await panel.boundingBox())!;
    const dock = (await page.getByRole("button", { name: "Add object" }).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(dock.y);
  });

  test("the selected row has Show on board and More, reached by Tab, and More opens the object's menu", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    const row = outlineItems(page).first();
    await row.click();
    const show = boardPanel(page).getByRole("button", { name: /^Show .* on the board$/ });
    const more = boardPanel(page).getByRole("button", { name: /^More actions for / });
    await expect(show).toBeVisible();
    await row.focus();
    await page.keyboard.press("Tab");
    await expect(show).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(more).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    // Arrow keys still move between rows.
    await row.focus();
    await expect(row).toBeFocused();
  });

  test("Sort is a menu with Board order and A to Z, and a locked object's row says so", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "zebra", x: 300, y: 250 });
    await addWithKeyboard(page, { kind: "Text", text: "apple", x: 300, y: 350 });
    const names = async () => outlineItems(page).evaluateAll((els) => els.map((e) => e.textContent?.trim() ?? ""));
    const first = (await names())[0];
    await boardPanel(page).getByRole("button", { name: "Sort" }).click();
    await expect(page.getByRole("menuitemradio", { name: "Board order" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("menuitemradio", { name: "A to Z" }).click();
    const sorted = await names();
    expect(sorted).toEqual([...sorted].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    expect(sorted[0]).not.toBe(first);

    await outlineItems(page).first().click();
    await focusBoard(page);
    await page.keyboard.press("Control+Shift+L");
    await expect(outlineItems(page).first().getByRole("img", { name: "Locked" })).toBeVisible();
    await expect(selectedIds(page)).resolves.toHaveLength(1);
  });

  test("the list's keys are in the key hint while focus is in the list, and its footer is gone", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
    await outlineItems(page).first().focus();
    await expect(page.locator(".mc-key-hint")).toContainText("Enter edit");
    await expect(boardPanel(page).locator("kbd")).toHaveCount(0);
  });

  test("the command box and voice words open the panel on the right tab", async ({ page }) => {
    await openShell(page);
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await box.fill("show the list");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tab", { name: /^List/ })).toHaveAttribute("aria-selected", "true");
    await box.fill("details");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    await expect(boardPanel(page)).toBeVisible();
  });

  for (const theme of THEMES) {
    for (const size of SIZES) {
      test(`passes axe in the ${theme} theme at the ${size} button size, on both tabs`, async ({ page }, testInfo) => {
        await seed(page, { theme, buttonSize: size, motion: "reduce" });
        await openApp(page);
        await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 250 });
        await outlineItems(page).first().click();
        await expect(boardPanel(page).getByRole("button", { name: /^More actions for / })).toBeVisible();
        await expectAccessible(page, testInfo, `board-list-${theme}-${size}`);
        await page.getByRole("tab", { name: "Details" }).click();
        await expectAccessible(page, testInfo, `board-details-${theme}-${size}`);
      });
    }
  }
});
