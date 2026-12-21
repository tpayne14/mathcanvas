import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardElement,
  chooseFromMenu,
  chooseShape,
  drawnObjects,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  outlineName,
  openSettings,
  openDetails,
  openList,
  openDetailsSection,
} from "./helpers";

test.describe("keyboard-only use", () => {
  test("add, review, edit, move, delete, undo and redo without a mouse", async ({ page }) => {
    await openApp(page);

    await addWithKeyboard(page, { kind: "Text", text: "y = 2x + 1", x: 100, y: 100 });
    // The new object is in the outline, and the change is announced (the last words are for where Details put it).
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("y = 2x + 1, Text"));
    expect(await lastAnnouncement(page)).toMatch(/y = 2x \+ 1.*\(100, 100\)/);
    await outlineItems(page).first().focus();

    await addWithKeyboard(page, { kind: "Rectangle", x: 300, y: 200 });
    await expect(outlineItems(page)).toHaveCount(2);
    await outlineItems(page).nth(1).focus();
    await expect(outlineItems(page).nth(1)).toHaveAccessibleDescription(
      /Rectangle 160 wide by 100 tall at \(300, 200\)/,
    );

    // Arrow keys move through the outline; selection follows focus.
    await page.keyboard.press("ArrowUp");
    await expect(outlineItems(page).first()).toBeFocused();
    await expect(outlineItems(page).first()).toHaveAttribute("aria-selected", "true");

    // Enter jumps to the details to edit the text; Ctrl+Enter applies it.
    await page.keyboard.press("Enter");
    const textBox = page.getByRole("textbox", { name: "Text" });
    await expect(textBox).toBeFocused();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("y = 3x - 2");
    await page.keyboard.press("ControlOrMeta+Enter");
    await openList(page);
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("y = 3x - 2, Text"));
    await expect.poll(async () => (await drawnObjects(page)).find((e) => e.type === "text")?.text).toBe("y = 3x - 2");

    // Typed coordinates are the non-drag way to move things.
    await openDetails(page);
    await openDetailsSection(page, "Position");
    const x = page.getByRole("spinbutton", { name: "X", exact: true });
    await x.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("150");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await drawnObjects(page)).find((e) => e.type === "text")?.x).toBe(150);

    // Alt+arrow nudges from the outline.
    await openList(page);
    await outlineItems(page).nth(1).focus();
    await page.keyboard.press("Space"); // add the rectangle to the selection…
    await page.keyboard.press("Escape"); // …then clear it
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(async () => (await drawnObjects(page)).find((e) => e.type === "rectangle")?.x).toBe(310);
    expect(await lastAnnouncement(page)).toBe("Moved Rectangle 1 to (310, 200)");

    // Delete, then undo and redo with the keyboard.
    await page.keyboard.press("Delete");
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(outlineItems(page).first()).toBeFocused();
    expect(await lastAnnouncement(page)).toBe("Deleted Rectangle 1");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(outlineItems(page)).toHaveCount(2);
    expect(await lastAnnouncement(page)).toBe("Undid: Deleted Rectangle 1");
    await expect.poll(async () => (await drawnObjects(page)).length).toBe(2);
    await page.keyboard.press("ControlOrMeta+Y");
    await expect(outlineItems(page)).toHaveCount(1);
    expect(await lastAnnouncement(page)).toBe("Redid: Deleted Rectangle 1");
  });

  test("F2 renames an object and the new name is used everywhere", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Oval" });
    await page.keyboard.press("F2");
    const name = page.getByRole("textbox", { name: "Name" });
    await expect(name).toBeFocused();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Sun");
    await page.keyboard.press("Enter");
    await openList(page);
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Sun, Oval"));
    await openDetails(page);
    await expect(page.getByRole("heading", { name: "Details: Sun" })).toBeVisible();
  });

  test("F6 moves between the board, tool dock, command box, top bar, list and details; Shift + F6 goes back", async ({
    page,
  }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Diamond" });
    const dock = page.getByRole("navigation", { name: "Tools" });
    await focusBoard(page);
    await page.keyboard.press("F6");
    await expect(dock.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("F6");
    await expect(page.getByRole("combobox", { name: "What would you like to do?" })).toBeFocused();
    await page.keyboard.press("F6");
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeFocused();
    await page.keyboard.press("F6");
    await expect(outlineItems(page).first()).toBeFocused();
    // Only the tab the panel is showing is a region: from the List, F6 goes on to the board.
    await page.keyboard.press("F6");
    await expect(boardElement(page)).toBeFocused();
    await page.keyboard.press("Shift+F6");
    await expect(outlineItems(page).first()).toBeFocused();

    // With the Details tab showing, it is the region after the top bar, in place of the list.
    await openDetails(page);
    await expect(page.locator("#details-region")).toContainText("Diamond 1");
    await focusBoard(page);
    for (let i = 0; i < 4; i++) await page.keyboard.press("F6");
    await expect(page.locator("#details-region :focus")).toHaveCount(1);
    await page.keyboard.press("F6");
    await expect(boardElement(page)).toBeFocused();
    await page.keyboard.press("Shift+F6");
    await expect(page.locator("#details-region :focus")).toHaveCount(1);
  });

  test("skip links are the first things on the page", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to outline" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toBeFocused();
  });

  test("dialogs trap focus, close with Escape and return focus", async ({ page }) => {
    await openApp(page);
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    // The menu opens with focus on its first item; Escape closes it and returns to the button.
    await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toBeFocused();

    await page.keyboard.press("Enter");
    await page.getByTestId("main-menu").getByRole("button", { name: "Settings", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test("clicking outside a dialog closes it", async ({ page }) => {
    await openApp(page);
    await chooseFromMenu(page, "Settings");
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await expect(dialog).toBeVisible();
    // A click inside doesn't close it…
    await dialog.getByRole("heading", { name: "Settings" }).click();
    await expect(dialog).toBeVisible();
    // …one on the dimmed page around it does.
    await page.mouse.click(5, 400);
    await expect(dialog).toBeHidden();
  });

  test("the Add menu says so when nothing fits what was typed, instead of showing an empty list", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await page.getByRole("combobox", { name: "Search what to add" }).fill("zzz");
    await expect(page.getByText(/^Nothing fits that/)).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(0);
  });
});

test.describe("tool shortcuts", () => {
  test("a tool's first letter picks it, on the canvas and the toolbar", async ({ page }) => {
    await openApp(page);
    const tool = (name: string) => page.getByRole("button", { name, exact: true });
    await focusBoard(page);
    await page.keyboard.press("r");
    await expect(tool("Rectangle")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("o");
    await expect(tool("Oval")).toHaveAttribute("aria-pressed", "true");
    expect(await lastAnnouncement(page)).toBe("Oval tool");
    await page.keyboard.press("m");
    await expect(tool("Move")).toHaveAttribute("aria-pressed", "true");
    // H is the Highlighter's (the owner's request); Excalidraw's 9 for pictures does nothing.
    await page.keyboard.press("h");
    await expect(tool("Highlighter")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("9");
    await expect(tool("Highlighter")).toHaveAttribute("aria-pressed", "true");

    await tool("Pen").focus();
    await page.keyboard.press("t");
    await expect(tool("Text")).toHaveAttribute("aria-pressed", "true");
    expect(await lastAnnouncement(page)).toBe("Text tool");
    // The button that had the focus loses it (and its outline) to the board, where the tool is used (the
    // owner's report). A clicked one too.
    await expect(tool("Pen")).not.toBeFocused();
    await expect(boardElement(page)).toBeFocused();
    await chooseShape(page, "Rectangle");
    await page.keyboard.press("o");
    await expect(tool("Oval")).toHaveAttribute("aria-pressed", "true");
    await expect(tool("Rectangle")).not.toBeFocused();
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  });

  test("letter shortcuts can be turned off for speech input", async ({ page }) => {
    await openApp(page);
    await openSettings(page, "Keys and shortcuts");
    await page.getByRole("switch", { name: /Single-letter tool shortcuts/ }).uncheck();
    await page.keyboard.press("Escape");
    await focusBoard(page);
    await page.keyboard.press("r");
    await page.keyboard.press("p");
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
  });
});
