import type { Page } from "@playwright/test";
import { devices } from "@playwright/test";
import { expect, test } from "./test";
import { fakeRecognition, focusBoard, openApp, say } from "./helpers";

/** The Add object menu and the command box (the owner's list of 16 December 2026, batch S2). */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, state);
}

async function openAdd(page: Page) {
  await page.getByRole("button", { name: "Add object" }).click();
  const dialog = page.getByRole("dialog", { name: "Add object" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("the Add object menu", () => {
  test("a tooltip over a button in the menu shows above the menu, not behind it", async ({ page }) => {
    await openApp(page);
    const dialog = await openAdd(page);
    await dialog.getByRole("radio", { name: "Formula", exact: true }).click();
    await dialog.getByRole("button", { name: /^Math keyboard for Formula/ }).hover();
    const tip = page.getByRole("tooltip");
    await expect(tip).toBeVisible();
    // In the top layer (a popover), so over the dialog, which is in the top layer too.
    await expect(tip)
      .toHaveJSProperty("matches", undefined)
      .catch(() => {});
    expect(await tip.evaluate((el) => el.matches(":popover-open"))).toBe(true);
  });

  test("Tab reaches every kind, and the arrow keys move between them", async ({ page }) => {
    await openApp(page);
    const dialog = await openAdd(page);
    const kinds = dialog.getByRole("radio");
    const count = await kinds.count();
    expect(count).toBeGreaterThan(10);
    await kinds.first().focus();
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      seen.add(
        await page.evaluate(
          () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "",
        ),
      );
      await page.keyboard.press("Tab");
    }
    expect(seen.size).toBe(count);
    await kinds.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(kinds.nth(1)).toBeFocused();
    await expect(kinds.nth(1)).toHaveAttribute("aria-checked", "true");
  });

  test("the picture choice is a button with the chosen file's name, and cancelling the picker keeps the menu open", async ({
    page,
  }) => {
    await openApp(page);
    const dialog = await openAdd(page);
    await dialog.getByRole("radio", { name: "Picture", exact: true }).click();
    const choose = dialog.locator("label", { hasText: "Choose a picture file" });
    await expect(choose).toBeVisible();
    expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(dialog.getByTestId("chosen-file")).toHaveText("No file chosen");
    // The system picker's Cancel sends a `cancel` event from the file input, which bubbles.
    await dialog.getByLabel("Choose a picture file").dispatchEvent("cancel", { bubbles: true });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Choose a picture file").setInputFiles({
      name: "orange.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await expect(dialog.getByTestId("chosen-file")).toHaveText("orange.png");
  });
});

test.describe("the Add object menu on an iPhone", () => {
  // The iPhone's screen, touch and user agent (its browser type can't be set inside a describe).
  const { defaultBrowserType: _browser, ...iPhone } = devices["iPhone 13"];
  test.use(iPhone);

  test("fills the width, with targets of 44 px and nothing clipped", async ({ page }) => {
    await openApp(page);
    await page
      .getByRole("button", { name: "Add object" })
      .tap()
      .catch(async () => {
        // Under a phone's layout the button may be in the menu.
        await page.getByRole("button", { name: "Menu", exact: true }).tap();
        await page.getByRole("menuitem", { name: "Add object" }).tap();
      });
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await expect(dialog).toBeVisible();
    const view = page.viewportSize()!;
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(view.width - 1);
    const tiles = await dialog.getByRole("radio").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height, x: r.x, right: r.right, clipped: el.scrollWidth > el.clientWidth + 1 };
      }),
    );
    for (const t of tiles) {
      expect(t.w).toBeGreaterThanOrEqual(44);
      expect(t.h).toBeGreaterThanOrEqual(44);
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.right).toBeLessThanOrEqual(view.width);
      expect(t.clipped).toBe(false);
    }
    for (const name of [/^Cancel$/, /^Add the /]) {
      const b = (await dialog.getByRole("button", { name }).first().boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width).toBeLessThanOrEqual(view.width);
    }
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
