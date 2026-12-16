import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, focusBoard, openApp } from "./helpers";

/**
 * Track J, the check (roadmap 2.19, Step J3): turning on color-coded terms with only two switches, and with dwell only,
 * counting the pointer presses (none). The keyboard, voice and axe checks are in color-terms.spec.ts.
 */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, state);
}

async function countPointerPresses(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __presses: number };
    w.__presses = 0;
    for (const type of ["pointerdown", "mousedown", "touchstart", "click"])
      window.addEventListener(
        type,
        (e) => {
          if (type === "click" && (e as MouseEvent).detail === 0) return;
          w.__presses++;
        },
        true,
      );
  });
}
const presses = (page: Page) => page.evaluate(() => (window as unknown as { __presses: number }).__presses);

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 160) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.slice(0, 40).join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

const equation = (page: Page) => page.locator('[data-math="equation"] .mc-equation').first();
const colored = (page: Page) => equation(page).locator(".underline-line").count();

async function reopenWith(page: Page, settings: Record<string, unknown>) {
  await page.waitForTimeout(1500);
  await page.evaluate((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, settings);
  await page.reload();
}

test.describe("Track J with two switches only", () => {
  test("color-coded terms are switched on in Settings with only Space and Enter, and no pointer press", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "3x+5=x+2", x: 100, y: 100 });
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    await reopenWith(page, { scanning: "two" });
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    expect(await colored(page)).toBe(0);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    // The ring goes into the top corners to the menu button; once the menu is open it lists the menu's items.
    await choose(page, "Top corners", /^Top corners, part 1/, "Menu");
    await choose(page, "Top corners", /^Top corners, part 1/, "Settings");
    // Settings opens on Look and text; its controls are read in parts, so each is tried, going Back out of the wrong ones.
    await choose(page, "Settings");
    for (let part = 2; part <= 7; part++) {
      await choose(page, `Settings, part ${part}`);
      try {
        await scanTo(page, /^Color-coded terms/, 30);
        await page.keyboard.press("Enter");
        break;
      } catch {
        await choose(page, "Back");
      }
    }
    await expect.poll(() => colored(page)).toBeGreaterThan(0);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track J with dwell only", () => {
  test("color-coded terms are switched on by resting on Settings and its switch, with no pointer press", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "3x+5=x+2", x: 100, y: 100 });
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(page.getByRole("button", { name: "Menu", exact: true }));
    await rest(page.getByTestId("main-menu").getByRole("button", { name: "Settings", exact: true }));
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await rest(dialog.getByRole("button", { name: "Look and text", exact: true }));
    await rest(dialog.getByRole("switch", { name: "Color-coded terms" }));
    await expect.poll(() => colored(page), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await presses(page)).toBe(0);
  });
});
