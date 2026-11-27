import { expect, test } from "./test";
import { addWithKeyboard, chooseFromMenu, expectAccessible, focusBoard, openApp, outlineItems } from "./helpers";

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
      await expect(page.getByRole("heading", { name: /^Details: Rectangle 1/ })).toBeVisible();
      await expectAccessible(page, testInfo, `objects-${theme}`);
    });

    test(`equations and graphs with their editors, ${theme} theme`, async ({ page }, testInfo) => {
      await openApp(page);
      await setTheme(page, theme);
      await openApp(page);
      await addWithKeyboard(page, { kind: "Equation", latex: "x^2+3x=10", x: 0, y: 0 });
      await expect(page.locator("#details-region math-field")).toBeVisible();
      await expectAccessible(page, testInfo, `equation-${theme}`);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 300, y: 0 });
      await page.getByRole("button", { name: "Add point" }).click();
      await expect(page.getByRole("slider", { name: /^m =/ })).toBeVisible();
      await expectAccessible(page, testInfo, `graph-${theme}`);
    });

    // Edits a graph in place on the board: step 14.
    test(
      `editing a graph on the board, and the style toolbar, ${theme} theme`,
      { tag: ["@excalidraw", "@needs-step-14"] },
      async ({ page }, testInfo) => {
        await openApp(page);
        await setTheme(page, theme);
        await openApp(page);
        await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 300, y: 0 });
        // Editing the graph on the board, and the style toolbar with its palette open.
        const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
        await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
        await expect(page.getByTestId("graph-edit")).toBeVisible();
        await page.getByTestId("graph-edit").getByRole("button", { name: "View", exact: true }).click();
        await expect(page.getByRole("textbox", { name: "x from" })).toBeVisible();
        await expectAccessible(page, testInfo, `graph-edit-${theme}`);
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "Pen", exact: true }).click();
        await page.getByRole("button", { name: "More colors", exact: true }).click();
        await expect(page.getByTestId("more-colors")).toBeVisible();
        await expectAccessible(page, testInfo, `style-bar-${theme}`);
      },
    );
  }

  test("math keyboard open in the Add dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await page.getByRole("radio", { name: "Equation" }).check();
    await page.getByRole("button", { name: "Math keyboard for Equation" }).click();
    await expect(page.locator("dialog .ML__keyboard .MLK__plate")).toBeVisible();
    await expectAccessible(page, testInfo, "math-keyboard");
  });

  test("Add object dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Add object" }).click();
    await expect(page.getByRole("dialog", { name: "Add object" })).toBeVisible();
    await page.getByRole("radio", { name: "Arrow" }).check();
    await expectAccessible(page, testInfo, "add-dialog");
  });

  test("Settings dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await chooseFromMenu(page, "Settings");
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expectAccessible(page, testInfo, "settings-dialog");
  });

  test("Keyboard shortcuts dialog", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toContainText("Rectangle: Draw a rectangle");
    await expectAccessible(page, testInfo, "shortcuts-dialog");
  });

  test("menu open, outline folded away", async ({ page }, testInfo) => {
    await openApp(page);
    await page.getByRole("button", { name: "Hide outline and details" }).click();
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save file" })).toBeVisible();
    await expectAccessible(page, testInfo, "menu-folded");
  });

  test("phone-sized screen", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Oval" });
    await expectAccessible(page, testInfo, "phone");
    // On a phone the outline starts folded away and covers the screen when opened.
    await page.getByRole("button", { name: "Show outline and details" }).click();
    await expect(outlineItems(page)).toHaveCount(1);
    await expect(page.locator("#sidebar")).toHaveCSS("position", "fixed");
    await expectAccessible(page, testInfo, "phone-outline");
    await page.getByRole("button", { name: "Hide outline and details" }).click();
    await expect(page.getByRole("button", { name: "Show outline and details" })).toBeFocused();
  });
});

test.describe("layout and targets", () => {
  for (const [setting, size] of [
    ["compact", 36],
    ["standard", 44],
    ["large", 56],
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
            .filter((el) => !el.closest(".excalidraw"))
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

  test("Larger buttons, saved before button sizes, becomes the Standard size", async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { largeTargets: true }, version: 2 })),
    );
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-targets", "standard");
    await chooseFromMenu(page, "Settings");
    await expect(page.getByRole("radio", { name: /^Standard/ })).toBeChecked();
    await page.getByRole("radio", { name: /^Largest/ }).check();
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

  test("the canvas fills the screen, with the tools floating over it", async ({ page }) => {
    await openApp(page);
    const canvas = (await page.locator("#canvas-region").boundingBox())!;
    const tools = (await page.getByRole("group", { name: "Tools" }).boundingBox())!;
    expect(canvas.y).toBe(0);
    expect(tools.y).toBeLessThan(canvas.y + 150);
    expect(canvas.height).toBe(page.viewportSize()!.height);
  });

  test("the outline and details fold away sideways, and stay folded", async ({ page }) => {
    await openApp(page);
    const canvasWidth = async () => (await page.locator("#canvas-region").boundingBox())!.width;
    const before = await canvasWidth();
    await page.getByRole("button", { name: "Hide outline and details" }).click();
    await expect(page.locator("#outline-region")).toBeHidden();
    const show = page.getByRole("button", { name: "Show outline and details" });
    await expect(show).toBeFocused();
    await expect(show).toHaveAttribute("aria-expanded", "false");
    expect(await canvasWidth()).toBeGreaterThan(before + 200);

    await page.reload();
    await expect(show).toBeVisible();
    // F6 from the canvas reaches the folded sidebar's button.
    await focusBoard(page);
    await page.keyboard.press("F6");
    await expect(show).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toBeVisible();

    // The skip link opens it too.
    await page.getByRole("button", { name: "Hide outline and details" }).click();
    await page.getByRole("link", { name: "Skip to outline" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toBeFocused();
  });

  test("opening the outline never gives the page scroll bars or scrolls it", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await openApp(page);
    // A long name (shortened in the outline) and a graph, whose details are long.
    await addWithKeyboard(page, { kind: "Text", text: "A sentence much too long to fit on one line of the outline" });
    await addWithKeyboard(page, { kind: "Graph", latex: "y=ax^2+bx+c" });
    await outlineItems(page).last().click();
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
    const sidebar = page.locator("#sidebar-content");
    const scrollsInside = () =>
      sidebar.evaluate((el) => ({
        down: el.scrollHeight > el.clientHeight,
        sideways: el.scrollWidth > el.clientWidth,
      }));

    expect(await shift()).toEqual(still);
    expect(await scrollsInside()).toEqual({ down: true, sideways: false });

    // Folded away and opened again with its button.
    await page.getByRole("button", { name: "Hide outline and details" }).click();
    await page.getByRole("button", { name: "Show outline and details" }).click();
    await expect(page.locator("#outline-region")).toBeVisible();
    expect(await shift()).toEqual(still);

    // With the skip link, which moves focus into it.
    await page.getByRole("button", { name: "Hide outline and details" }).click();
    await page.getByRole("link", { name: "Skip to outline" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toBeFocused();
    expect(await shift()).toEqual(still);

    // Moving through the outline and the details scrolls only the sidebar.
    await outlineItems(page).first().focus();
    await page.keyboard.press("End");
    await page.locator("#details-region math-field").first().focus();
    expect(await shift()).toEqual(still);
    expect(await scrollsInside()).toEqual({ down: true, sideways: false });
  });

  test("tool names can be shown under the icons", async ({ page }) => {
    await openApp(page);
    const rectangle = page.getByRole("button", { name: "Rectangle", exact: true });
    await expect(rectangle.getByText("Rectangle")).not.toBeInViewport();
    await chooseFromMenu(page, "Settings");
    await page.getByRole("checkbox", { name: "Show tool names under the icons" }).check();
    await page.keyboard.press("Escape");
    await expect(rectangle.getByText("Rectangle")).toBeInViewport();
  });

  test("follows the device's dark and reduced-motion preferences", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  });
});
