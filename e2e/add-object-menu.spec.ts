import type { Page } from "@playwright/test";
import { devices } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithFile,
  boardObjects,
  chooseAdd,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  say,
  selectedIds,
} from "./helpers";

/** The Add menu (Track Q, Q10) and the command box (the owner's list of 16 December 2026, batch S2). */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, state);
}

const THEMES = ["light", "dark", "high-contrast"] as const;
const search = (page: Page) => page.getByRole("combobox", { name: "Search what to add" });
const menu = (page: Page) => page.getByRole("group", { name: "Add", exact: true });
const options = (page: Page) => menu(page).getByRole("option");

test.describe("the Add menu", () => {
  test("offers no stickers: they are a teacher's marks on a student's work, in the class area", async ({ page }) => {
    await seed(page, { mode: "teacher" });
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(menu(page).getByRole("group", { name: "For teachers" })).toBeVisible();
    await expect(menu(page).getByRole("group", { name: "Stickers" })).toHaveCount(0);
    await search(page).fill("good effort");
    await expect(options(page)).toHaveCount(0);
    await search(page).fill("sticker");
    await expect(options(page)).toHaveCount(0);
  });

  test("+ opens a searchable menu above it, named Add, with the search box focused and the rows in three groups", async ({
    page,
  }) => {
    await openApp(page);
    const plus = page.getByRole("button", { name: "Add object" });
    await expect(plus).toHaveAttribute("aria-haspopup", "listbox");
    await expect(plus).toHaveAttribute("aria-expanded", "false");
    await plus.click();
    await expect(plus).toHaveAttribute("aria-expanded", "true");
    await expect(search(page)).toBeFocused();
    for (const group of ["Math", "Writing and shapes", "Pictures and more"])
      await expect(menu(page).getByRole("group", { name: group, exact: true })).toBeVisible();
    await expect(menu(page).getByRole("group", { name: "For teachers" })).toHaveCount(0);
    await expect(options(page)).toHaveText([
      "Equation",
      "System of equations",
      "Graph",
      "Number line",
      "Table",
      "Algebra tiles",
      "Grid math",
      "Calculator",
      "Geometry",
      "Text",
      "Sticky note",
      "Rectangle",
      "Oval",
      "Diamond",
      "Line",
      "Arrow",
      "Picture",
      "Frame",
      "Glossary card",
    ]);
    // It sits above the + button and never covers it.
    const box = (await menu(page).boundingBox())!;
    const at = (await plus.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(at.y);
    // Each row is at least a target tall (40 px at Compact).
    for (const row of await options(page).all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  });

  test("typing narrows it to the best matches, by name and by other words", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    for (const [typed, first] of [
      ["line", "Line"],
      ["formula", "Equation"],
      ["function", "Graph"],
      ["image", "Picture"],
      ["tiles", "Algebra tiles"],
      ["x-box", "Algebra tiles"],
      ["note", "Sticky note"],
      ["glossary", "Glossary card"],
    ] as const) {
      await search(page).fill(typed);
      await expect(options(page).first()).toHaveText(first);
    }
    await search(page).fill("shape");
    await expect(options(page)).toHaveText(["Rectangle", "Oval", "Diamond", "Line", "Arrow", "Geometry"]);
    await search(page).fill("zzz");
    await expect(options(page)).toHaveCount(0);
    await expect(page.getByText(/^Nothing fits that/)).toBeVisible();
    // Clearing the box brings the groups back.
    await search(page).fill("");
    await expect(options(page)).toHaveCount(19);
  });

  test("the arrow keys move the highlight, Enter adds, and Escape closes and returns to +", async ({ page }) => {
    await openApp(page);
    const plus = page.getByRole("button", { name: "Add object" });
    await plus.focus();
    await page.keyboard.press("Enter");
    await expect(search(page)).toBeFocused();
    await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(options(page).nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(search(page)).toHaveAttribute(
      "aria-activedescendant",
      (await options(page).nth(1).getAttribute("id"))!,
    );
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    // Wraps to the last row.
    await expect(options(page).last()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(search(page)).toBeHidden();
    await expect(plus).toBeFocused();
    await expect(plus).toHaveAttribute("aria-expanded", "false");
    // Reopened, it starts fresh.
    await page.keyboard.press("Enter");
    await expect(search(page)).toHaveValue("");
    await search(page).fill("rect");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await expect(search(page)).toHaveValue("");
    await expect(options(page)).toHaveCount(19);
  });

  test("a press outside closes it", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(search(page)).toBeVisible();
    await page.mouse.click(300, 300);
    await expect(search(page)).toBeHidden();
  });

  test("choosing an item adds it in the middle of the board, selected and said aloud", async ({ page }) => {
    await openApp(page);
    await chooseAdd(page, "Rectangle");
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["shape"]);
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    expect(await lastAnnouncement(page)).toMatch(/^Added Rectangle 1/);
    // One undo step takes it away.
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await boardObjects(page)).length).toBe(0);
  });

  test("Equation, Graph, Number line and System open their field on the board; Text, Sticky note and Table open for typing", async ({
    page,
  }) => {
    await openApp(page);
    for (const kind of ["Equation", "Graph", "Number line"]) {
      await chooseAdd(page, kind);
      await expect(page.getByTestId("inline-math")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("inline-math")).toBeHidden();
    }
    await chooseAdd(page, "System of equations");
    await expect(page.getByTestId("inline-system-row").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await chooseAdd(page, "Text");
    await expect(page.locator("#canvas-region [contenteditable=true], #canvas-region textarea").first()).toBeFocused();
    await page.keyboard.type("hello");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toContain("text");
    await chooseAdd(page, "Sticky note");
    await expect(page.locator("#canvas-region [contenteditable=true], #canvas-region textarea").first()).toBeFocused();
    await page.keyboard.press("Escape");
  });

  test("Picture opens the file chooser and adds the picture it gets", async ({ page }) => {
    await openApp(page);
    await addWithFile(page, "Picture", {
      name: "orange.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["image"]);
  });

  test("Glossary card opens the glossary card picker", async ({ page }) => {
    await openApp(page);
    await chooseAdd(page, "Glossary card");
    await expect(page.getByRole("dialog", { name: "Add a glossary card" })).toBeVisible();
  });

  test("a student has no Template or Worksheet, and a teacher has them in their own group", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await search(page).fill("template");
    await expect(options(page)).toHaveCount(0);
    await page.close();
    page = await page.context().newPage();
    await seed(page, { mode: "teacher" });
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(menu(page).getByRole("group", { name: "For teachers" })).toBeVisible();
    await expect(options(page).filter({ hasText: /^Worksheet$/ })).toBeVisible();
    await expect(
      options(page)
        .filter({ hasText: /^Template: / })
        .first(),
    ).toBeVisible();
  });

  for (const size of ["compact", "largest"] as const) {
    for (const theme of THEMES) {
      test(`passes axe, ${theme} theme, ${size} buttons, with every row inside the screen`, async ({
        page,
      }, testInfo) => {
        await seed(page, { theme, buttonSize: size });
        await openApp(page);
        await expect(page.locator("html")).toHaveAttribute("data-targets", size);
        await page.getByRole("button", { name: "Add object" }).click();
        await expect(search(page)).toBeFocused();
        await expectAccessible(page, testInfo, `add-menu-${theme}-${size}`);
        await search(page).fill("e");
        await expectAccessible(page, testInfo, `add-menu-found-${theme}-${size}`);
        const view = page.viewportSize()!;
        const box = (await menu(page).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(view.width);
        expect(box.y + box.height).toBeLessThanOrEqual(view.height);
      });
    }
  }
});

test.describe("the Add menu on an iPhone", () => {
  // The iPhone's screen, touch and user agent (its browser type can't be set inside a describe).
  const { defaultBrowserType: _browser, ...iPhone } = devices["iPhone 13"];
  test.use(iPhone);

  test("fits the width, with targets of at least 40 px and nothing clipped, and a tap adds", async ({ page }) => {
    await openApp(page);
    await page
      .getByRole("button", { name: "Add object" })
      .tap()
      .catch(async () => {
        // Under a phone's layout the button may be in the menu.
        await page.getByRole("button", { name: "Menu", exact: true }).tap();
        await page.getByRole("menuitem", { name: "Add object" }).tap();
      });
    await expect(search(page)).toBeVisible();
    const view = page.viewportSize()!;
    const box = (await menu(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
    const rows = await options(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { h: r.height, clipped: el.scrollWidth > el.clientWidth + 1 };
      }),
    );
    for (const r of rows) {
      expect(r.h).toBeGreaterThanOrEqual(40);
      expect(r.clipped).toBe(false);
    }
    await search(page).fill("calculator");
    await options(page).first().tap();
    await expect.poll(async () => (await boardObjects(page)).map((o) => o.type)).toEqual(["calculator"]);
  });
});

test.describe("the command box", () => {
  test("shows its whole placeholder and the / key at every text size", async ({ page }) => {
    for (const scale of [1, 2]) {
      await page.close();
      page = await page.context().newPage();
      await seed(page, { textScale: scale });
      await openApp(page);
      const box = page.getByRole("combobox", { name: "What would you like to do?" });
      await expect(box).toHaveAttribute("placeholder", "What would you like to do?");
      const room = await box.evaluate((el) => {
        const input = el as HTMLInputElement;
        const probe = document.createElement("span");
        const style = getComputedStyle(input);
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font}`;
        probe.textContent = input.placeholder;
        document.body.append(probe);
        const need = probe.getBoundingClientRect().width;
        probe.remove();
        return input.clientWidth - need;
      });
      expect(room).toBeGreaterThanOrEqual(0);
      const field = (await page.getByTestId("command-field").boundingBox())!;
      const slash = (await page.getByTestId("command-field").locator("kbd").boundingBox())!;
      expect(slash.x + slash.width).toBeLessThanOrEqual(field.x + field.width + 0.5);
    }
  });

  test("a problem shows in its own panel under the box, wrapping inside the box's width", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("press move and resize");
    await page.keyboard.press("Enter");
    const panel = page.getByTestId("voice-strip");
    await expect(panel).toHaveAttribute("data-kind", "error");
    await expect(panel).toContainText("There's no button called");
    const field = (await page.getByTestId("command-field").boundingBox())!;
    // It has finished sliding in from the left when its left edge reaches the box's.
    await expect
      .poll(async () => (await panel.boundingBox())!.x, { timeout: 3000 })
      .toBeGreaterThanOrEqual(field.x - 1);
    const p = (await panel.boundingBox())!;
    expect(p.y).toBeGreaterThanOrEqual(field.y + field.height - 0.5);
    expect(p.x).toBeGreaterThanOrEqual(field.x - 1);
    expect(p.x + p.width).toBeLessThanOrEqual(field.x + field.width + 1);
    // Wraps: taller than one line of text.
    expect(p.height).toBeGreaterThan(50);
  });

  test("with reduced motion the panel does not slide", async ({ page }) => {
    await seed(page, { motion: "reduce" });
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("press move and resize");
    await page.keyboard.press("Enter");
    const panel = page.getByTestId("voice-strip");
    await expect(panel).toHaveAttribute("data-kind", "error");
    await expect(panel).toHaveCSS("animation-name", "none");
  });

  test("words said with focus in the box run as a command, as with the shortcut", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await box.click();
    const mic = (await page.getByTestId("command-field").getByTestId("mic").boundingBox())!;
    await page.mouse.move(mic.x + mic.width / 2, mic.y + mic.height / 2);
    await page.mouse.down();
    await say(page, "rectangle tool");
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Rectangle", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(box).toHaveValue("");
  });
});
