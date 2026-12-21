import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardPanelButton,
  chooseFromMenu,
  expectAccessible,
  mathOnBoard,
  openApp,
  openDetails,
  outlineItems,
  openSettings,
} from "./helpers";

const THEMES = ["light", "dark", "high-contrast"] as const;

async function setTheme(page: import("@playwright/test").Page, theme: (typeof THEMES)[number]) {
  await page.evaluate((t) => {
    localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t }, version: 1 }));
  }, theme);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

test.describe("axe: no serious or critical violations", () => {
  for (const theme of THEMES) {
    test(`empty board, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await expectAccessible(page, testInfo, `empty-${theme}`);
    });

    test(`board with objects and details, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Text", text: "2x + 3 = 7" });
      await addWithKeyboard(page, { kind: "Rectangle", text: "Area", x: 50, y: 300 });
      await addWithKeyboard(page, { kind: "Arrow" });
      await expect(outlineItems(page)).toHaveCount(3);
      await outlineItems(page).nth(1).click();
      await openDetails(page);
      await expect(page.getByRole("heading", { name: /^Details: Rectangle 1/ })).toBeVisible();
      await expectAccessible(page, testInfo, `objects-${theme}`);
    });

    test(`equations and graphs with their editors, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Formula", latex: "x^2+3x=10", x: 0, y: 0 });
      await openDetails(page);
      await expect(page.locator("#details-region math-field")).toBeVisible();
      await expectAccessible(page, testInfo, `equation-${theme}`);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 300, y: 0 });
      await page.getByRole("button", { name: "Add point" }).click();
      await expect(page.getByRole("slider", { name: /^m =/ })).toBeVisible();
      await expectAccessible(page, testInfo, `graph-${theme}`);
    });

    test(`a linked table and a linked equation on a graph, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 500, y: 100 });
      await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 30, y: 400 });
      await addWithKeyboard(page, { kind: "Table", x: 30, y: 120 });
      // Link both to the graph (as the menus do), with a table row that isn't numbers so its mark shows.
      await page.evaluate(() => {
        type Obj = { id: string; type: string };
        type Hook = {
          workspace: {
            store: { getState(): { doc: { order: string[]; objects: Record<string, Obj> } } };
            actions: {
              update(id: string, patch: unknown): boolean;
              linkGraph(source: string, graph: string, fill?: boolean): boolean;
            };
          };
        };
        const { workspace } = (window as unknown as { __mathcanvas: Hook }).__mathcanvas;
        const { doc } = workspace.store.getState();
        const of = (type: string) => doc.objects[doc.order.find((id) => doc.objects[id]!.type === type)!]!;
        const cells = [
          ["x", "y"],
          ["1", "2"],
          ["three", "4"],
          ["5", ""],
          ["", ""],
        ];
        workspace.actions.update(of("table").id, { cells });
        workspace.actions.linkGraph(of("table").id, of("graph").id);
        workspace.actions.linkGraph(of("equation").id, of("graph").id);
      });
      await expect(page.locator('[data-math="graph"] [data-function^="equation:"]')).toHaveCount(1);
      await expect(page.locator('[data-testid="graph-pieces"] [data-point^="table:"]')).toHaveCount(1);
      await expect(page.locator('[data-part="skipped"]')).toHaveCount(2);
      // The graph selected, then the table: each with its bar and Details saying what it is linked to.
      await outlineItems(page).first().click();
      await expectAccessible(page, testInfo, `linked-graph-${theme}`);
      await outlineItems(page).nth(2).click();
      await expectAccessible(page, testInfo, `linked-table-${theme}`);
    });

    test(`editing a graph on the board, and the style toolbar, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 300, y: 0 });
      // Editing the graph on the board, and the style toolbar with its palette open.
      const graph = (await mathOnBoard(page).boundingBox())!;
      await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
      await expect(page.getByTestId("graph-edit")).toBeVisible();
      await expect(page.getByTestId("graph-edit").getByTestId("graph-sliders")).toBeVisible();
      await expectAccessible(page, testInfo, `graph-edit-${theme}`);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Pen", exact: true }).click();
      await page.getByRole("button", { name: "More colors", exact: true }).click();
      await expect(page.getByTestId("more-colors")).toBeVisible();
      await expectAccessible(page, testInfo, `style-bar-${theme}`);
    });
  }

  test("math keyboard open under a formula's field in Details", async ({ page }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x+1" });
    await openDetails(page);
    await page.getByRole("button", { name: "Math keyboard for Equation" }).click();
    await expect(page.locator(".ML__keyboard .MLK__plate")).toBeVisible();
    await expectAccessible(page, testInfo, "math-keyboard");
  });

  test("Add menu", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(page.getByRole("combobox", { name: "Search what to add" })).toBeFocused();
    await expectAccessible(page, testInfo, "add-menu");
    await page.keyboard.type("arrow");
    await expect(page.getByRole("option")).toHaveCount(1);
    await expectAccessible(page, testInfo, "add-menu-found");
  });

  test("Settings dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await chooseFromMenu(page, "Settings");
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expectAccessible(page, testInfo, "settings-dialog");
  });

  test("Keyboard shortcuts dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await chooseFromMenu(page, "Keyboard shortcuts");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toContainText("Draw a rectangle");
    await expectAccessible(page, testInfo, "shortcuts-dialog");
  });

  test("menu open, Board panel closed", async ({ page }, testInfo) => {
    await openApp(page);
    await boardPanelButton(page).click();
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save file" })).toBeVisible();
    await expectAccessible(page, testInfo, "menu-folded");
  });

  test("phone-sized screen", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Oval" });
    await expectAccessible(page, testInfo, "phone");
    // On a phone the Board panel starts closed and covers the board when opened.
    // On a phone its button is in the Display panel.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const list = page.getByRole("group", { name: "Panels" }).getByRole("button", { name: "Board panel", exact: true });
    // The panel is over the floating zoom buttons: nothing of them is on top of its buttons.
    const topmost = await list.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    expect(topmost, "the Board panel button is covered").toBe(true);
    await list.click();
    await expect(outlineItems(page)).toHaveCount(1);
    await expectAccessible(page, testInfo, "phone-outline");
    await page.locator("#board-panel").getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeFocused();
  });
});

/** The Phase 1 shell (roadmap 1.1 to 1.7) in every theme: the top bar and its panels, the bar over a selection, and editing in place. */
test.describe("axe: the Phase 1 shell", () => {
  for (const theme of THEMES) {
    test(`top bar panels, command box and the bar over a selection, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("radio", { name: "Teacher" }).click();
      await expect(page.getByRole("radio", { name: "Teacher" })).toBeChecked();
      await expectAccessible(page, testInfo, `aa-panel-${theme}`);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("combobox", { name: "Workspace" }).selectOption("algebra");
      await page.keyboard.press("Escape");
      await expectAccessible(page, testInfo, `workspace-${theme}`);
      await page.getByRole("button", { name: "Class", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Classes" })).toBeVisible();
      await expectAccessible(page, testInfo, `class-${theme}`);
      await page.keyboard.press("Escape");
      await page.getByRole("combobox", { name: "What would you like to do?" }).click();
      await page.keyboard.type("graph y = 3x");
      await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
      // The box fades in: its colors are measured once it has (mid-fade, axe sometimes read the muted text as too faint).
      await page.waitForTimeout(400);
      await expectAccessible(page, testInfo, `command-box-${theme}`);
      await page.keyboard.press("Escape");
      await addWithKeyboard(page, { kind: "Rectangle", text: "Area" });
      await expect(page.getByRole("toolbar", { name: "Rectangle tools" })).toBeVisible();
      await expectAccessible(page, testInfo, `bar-${theme}`);
    });

    test(`geometry, graphing and solving in place, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await page.getByRole("button", { name: "Geometry", exact: true }).click();
      await page.mouse.click(420, 420);
      await expect(page.getByRole("heading", { name: "Geometry: Geometry 1" })).toBeVisible();
      await expect(page.getByTestId("geometry-mode").locator("[data-zooming]")).toHaveCount(0);
      await expect(page.getByTestId("focus-frame")).toBeVisible();
      await expectAccessible(page, testInfo, `geometry-in-place-${theme}`);
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await expect(page.getByTestId("focus-frame")).toHaveCount(0);

      await page.getByRole("button", { name: "Graph", exact: true }).click();
      await page.mouse.click(300, 260);
      await expect(page.getByTestId("inline-math")).toBeFocused();
      await page.keyboard.type("y=x");
      await page.getByRole("button", { name: "Interactive graphing" }).click();
      await expect(page.getByRole("heading", { name: /^Interactive graphing/ })).toBeVisible();
      await expectAccessible(page, testInfo, `graphing-in-place-${theme}`);
      await page.getByRole("button", { name: "Done", exact: true }).click();

      await addWithKeyboard(page, { kind: "Formula", latex: "2x+3=7", x: 200, y: 20 });
      await openDetails(page);
      await page.locator("#details-region").getByRole("button", { name: "Start step by step", exact: true }).click();
      await expect(page.getByTestId("solve-steps")).toBeVisible();
      // The board's handles and ports are hidden while the steps are open (they'd cross the step boxes as the view pans).
      await expect(page.locator("#canvas-region")).toHaveAttribute("data-object-mode", "");
      await expect(page.locator("#canvas-region button[data-port]:visible")).toHaveCount(0);
      await expectAccessible(page, testInfo, `solving-in-place-${theme}`);
    });
  }
});

test.describe("layout and targets", () => {
  for (const [setting, size] of [
    ["compact", 40],
    ["accessible", 56],
    ["largest", 64],
  ] as const) {
    test(`every visible button and option is at least ${size} by ${size} pixels (${setting})`, async ({ page }) => {
      await page.addInitScript(
        (buttonSize) =>
          localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { buttonSize }, version: 3 })),
        setting,
      );
      await openApp(page);
      await addWithKeyboard(page, { kind: "Text", text: "hello" });
      const small = await page.evaluate(
        (min) =>
          [
            ...document.querySelectorAll<HTMLElement>(
              "button, [role=option], select, input:not([type=radio]):not([type=file]), textarea, label:has(input[type=radio])",
            ),
          ]
            .filter((el) => !el.closest(".excalidraw") && !el.hasAttribute("data-swatch"))
            .map((el) => ({ el, r: el.getBoundingClientRect() }))
            .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < min - 0.5 || r.height < min - 0.5))
            .map(
              ({ el, r }) =>
                `${el.tagName} "${el.textContent?.trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`,
            ),
        size,
      );
      expect(small).toEqual([]);
    });
  }

  test("Larger buttons, saved before button sizes, becomes Compact, the Standard size's successor", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { largeTargets: true }, version: 2 })),
    );
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-targets", "compact");
    await openSettings(page, "Look and text");
    await expect(page.getByRole("switch", { name: "Accessible sizes" })).not.toBeChecked();
    await page.getByRole("switch", { name: "Accessible sizes" }).click();
    await page.getByRole("switch", { name: "Largest (64 px)" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
  });

  test("the largest buttons fit a phone-sized screen without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.addInitScript(() =>
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { buttonSize: "largest" }, version: 3 })),
    );
    await openApp(page);
    await addWithKeyboard(page, { kind: "Rectangle", text: "A long label to wrap" });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const width of [1280, 375]) {
    test(`text at 200% reflows without sideways scrolling at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openApp(page);
      await page.evaluate(() =>
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { textScale: 2 }, version: 1 })),
      );
      await page.reload();
      await expect(page.locator("html")).toHaveCSS("font-size", "32px");
      await addWithKeyboard(page, { kind: "Rectangle", text: "A long label to wrap" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("the canvas fills the screen below the top bar, with the tools floating over it", async ({ page }) => {
    await openApp(page);
    const canvas = (await page.locator("#canvas-region").boundingBox())!;
    const tools = (await page.getByRole("group", { name: "Tools" }).boundingBox())!;
    const view = page.viewportSize()!;
    // The board fills the screen; the islands float over it, the tools in a dock at the bottom.
    expect(canvas.y).toBe(0);
    expect(canvas.height).toBe(view.height);
    expect(tools.y + tools.height).toBeGreaterThan(view.height - 120);
    expect(tools.y).toBeGreaterThan(canvas.y + view.height / 2);
  });

  test("the Board panel closes, stays closed, and opens from its button and the skip link", async ({ page }) => {
    await openApp(page);
    const list = boardPanelButton(page);
    await expect(list).toHaveAttribute("aria-expanded", "true");
    await page.locator("#board-panel").getByRole("button", { name: "Close" }).click();
    await expect(page.locator("#outline-region")).toHaveCount(0);
    await expect(list).toBeFocused();
    await expect(list).toHaveAttribute("aria-expanded", "false");

    await page.reload();
    await expect(list).toBeVisible();
    await expect(page.locator("#outline-region")).toHaveCount(0);
    // The List button opens it again and moves focus in.
    await list.click();
    await expect(page.locator("#outline-region")).toBeVisible();
    await page.locator("#board-panel").getByRole("button", { name: "Close" }).click();

    // The skip link opens it too.
    await page.getByRole("link", { name: "Skip to outline" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toBeFocused();
    // Escape inside the panel closes it.
    await page.keyboard.press("Escape");
    await expect(page.locator("#outline-region")).toHaveCount(0);
  });

  test("opening the outline never gives the page scroll bars or scrolls it", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await openApp(page);
    // A long name (shortened in the outline) and a graph, whose details are long.
    await addWithKeyboard(page, { kind: "Text", text: "A sentence much too long to fit on one line of the outline" });
    await addWithKeyboard(page, { kind: "Graph", latex: "y=ax^2+bx+c" });
    await outlineItems(page).last().click();
    await page.getByRole("tab", { name: "Details" }).click();
    await expect(page.locator("#details-region")).toContainText("Graph 1");

    /** How far the page reaches past the window, and anything around the canvas scrolled away from 0. */
    const shift = () =>
      page.evaluate(() => {
        const html = document.documentElement;
        const scrolled: string[] = [];
        for (let el: Element | null = document.getElementById("canvas-region"); el; el = el.parentElement) {
          if (el.scrollTop || el.scrollLeft) scrolled.push(`${el.tagName} ${el.scrollLeft},${el.scrollTop}`);
        }
        return { right: html.scrollWidth - html.clientWidth, below: html.scrollHeight - html.clientHeight, scrolled };
      });
    const still = { right: 0, below: 0, scrolled: [] };
    const sidebar = page.locator("#details-region");
    const scrollsInside = () =>
      sidebar.evaluate((el) => ({
        down: el.scrollHeight > el.clientHeight,
        sideways: el.scrollWidth > el.clientWidth,
      }));

    expect(await shift()).toEqual(still);
    expect(await scrollsInside()).toEqual({ down: true, sideways: false });

    // Closed and opened again with its button, on the tab it was on.
    await boardPanelButton(page).click();
    await boardPanelButton(page).click();
    await page.getByRole("tab", { name: /^List/ }).click();
    await expect(page.locator("#outline-region")).toBeVisible();
    expect(await shift()).toEqual(still);

    // With the skip link, which moves focus into it.
    await boardPanelButton(page).click();
    await page.getByRole("link", { name: "Skip to outline" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toBeFocused();
    expect(await shift()).toEqual(still);

    // Moving through the outline and the details scrolls only the sidebar.
    await outlineItems(page).first().focus();
    await page.keyboard.press("End");
    // The List and Details are two tabs: Details hides the List.
    await page.getByRole("tab", { name: "Details" }).click();
    await expect(page.locator("#outline-region")).toBeHidden();
    await page.locator("#details-region math-field").first().focus();
    expect(await shift()).toEqual(still);
    expect(await scrollsInside()).toEqual({ down: true, sideways: false });
  });

  test("tool names are a tooltip in Compact and show under the icons with Accessible sizes", async ({ page }) => {
    await openApp(page);
    const pen = page.getByRole("button", { name: "Pen", exact: true });
    await expect(pen.getByText("Pen")).not.toBeInViewport();
    // The tooltip shows on keyboard focus, with the key, and Escape hides it.
    await pen.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("tooltip")).toContainText("Pen");
    await expect(page.getByRole("tooltip")).toContainText("P");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);

    await page.evaluate(() => (document.documentElement.dataset.targets = "accessible"));
    await expect(pen.getByText("Pen")).toBeInViewport();
  });

  test("follows the device's dark and reduced-motion preferences", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  });
});
