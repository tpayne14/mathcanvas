import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, focusBoard, selectedIds, openApp } from "./helpers";

/**
 * Track H, the check (roadmap 2.17, Step H3): asking for Nemeth braille with only two switches, and with dwell only,
 * counting the pointer presses (none). The keyboard, voice and axe checks are in braille.spec.ts.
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

const cells = (page: Page) => page.getByTestId("braille-cells");

test.describe("Track H with two switches only", () => {
  test("braille is shown for x + 1 with only Space and Enter, and no pointer press", async ({ page }) => {
    test.setTimeout(300_000);
    await countPointerPresses(page);
    await openApp(page);
    // The formula is put on the board with the keyboard, then the page is opened again with the ring on.
    await addWithKeyboard(page, { kind: "Formula", latex: "x+1", x: 100, y: 100 });
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      const k = "mathcanvas-settings";
      const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
      saved.state = {
        ...saved.state,
        scanning: "two",
        boardPanel: { open: true, tab: "details" },
        detailsSections: { listen: true },
      };
      localStorage.setItem(k, JSON.stringify(saved));
    });
    await page.reload();
    await expect.poll(async () => (await boardObjects(page)).length).toBe(1);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await expect.poll(async () => (await selectedIds(page)).length).toBe(1);
    await page.keyboard.press("Enter");
    if (!/^Board panel/.test(await labelText(page))) await choose(page, "Board panel");
    // Details is read in parts; Show braille is in one of them, so each is tried, going Back out of the wrong ones.
    for (const part of [1, 2, 3, 4, 5, 6]) {
      await choose(page, new RegExp(`, part ${part}$`));
      try {
        await scanTo(page, /^Show braille/, 14);
        await page.keyboard.press("Enter");
        break;
      } catch {
        await choose(page, "Back");
      }
    }
    await expect(cells(page)).toHaveText("⠭⠬⠂");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track H with dwell only", () => {
  test("braille is shown by resting on Show braille, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, {
      dwell: true,
      dwellMs: 500,
      scanning: "off",
      boardPanel: { open: true, tab: "details" },
      detailsSections: { listen: true },
    });
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2", x: 100, y: 100 });
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(page.getByRole("button", { name: "Show braille" }));
    await expect(cells(page)).toHaveText("⠭⠘⠆", { timeout: 15_000 });
    expect(await presses(page)).toBe(0);
  });
});
