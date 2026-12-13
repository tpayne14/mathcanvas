import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, fakeSpeech, focusBoard, openApp } from "./helpers";

/**
 * Track I, the check (roadmap 2.18, Step I3): reading a word problem in parts and moving through problems in focus mode with only two switches, and with dwell only,
 * counting the pointer presses (none). The keyboard, voice and axe checks are in read-parts.spec.ts and focus-mode.spec.ts.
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

const PROBLEM = "Maria buys 3 notebooks. She pays with a $20 bill. How much change does she get?";
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? []);

async function problems(page: Page, texts: string[]) {
  for (const [i, text] of texts.entries())
    await addWithKeyboard(page, { kind: "Text", text, x: 100, y: 100 + i * 150 });
  await expect.poll(async () => (await boardObjects(page)).length).toBe(texts.length);
}
async function reopenWith(page: Page, settings: Record<string, unknown>) {
  await page.waitForTimeout(1500);
  await page.evaluate((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(k, JSON.stringify(saved));
  }, settings);
  await page.reload();
}
async function runCommand(page: Page, text: string) {
  await page.keyboard.press("/");
  await page.keyboard.type(text);
  await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
}

test.describe("Track I with two switches only", () => {
  test("a word problem is read part by part, with no pointer press", async ({ page }) => {
    test.setTimeout(300_000);
    await fakeSpeech(page);
    await countPointerPresses(page);
    await openApp(page);
    await problems(page, [PROBLEM, "Problem two"]);
    await reopenWith(page, { scanning: "two" });
    await expect.poll(async () => (await boardObjects(page)).length).toBe(2);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    // The commands are typed before the ring starts; from the first Enter on, only Space and Enter are pressed.
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await runCommand(page, "read it in parts");
    await expect(page.getByTestId("part-count")).toContainText("Part 1 of");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Reading and focus", /^Next part/);
    await expect(page.getByTestId("part-count")).toContainText("Part 2 of");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track I with two switches, focus mode", () => {
  test("focus moves on to the next problem with only Space and Enter", async ({ page }) => {
    test.setTimeout(300_000);
    await countPointerPresses(page);
    await openApp(page);
    await problems(page, ["Problem one", "Problem two"]);
    await reopenWith(page, { scanning: "two" });
    await expect.poll(async () => (await boardObjects(page)).length).toBe(2);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await runCommand(page, "focus on one problem");
    await expect(page.getByTestId("focus-text")).toContainText("problem 1 of 2");
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Reading and focus", /^Next problem/);
    await expect(page.getByTestId("focus-text")).toContainText("problem 2 of 2");
    await choose(page, "Reading and focus", /^Exit focus mode/);
    await expect(page.getByTestId("focus-banner")).toBeHidden();
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track I with dwell only", () => {
  test("a word problem is read part by part by resting on the buttons, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await fakeSpeech(page);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    await problems(page, [PROBLEM]);
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+A");
    await runCommand(page, "read it in parts");
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(page.getByRole("button", { name: "Next part" }));
    await expect(page.getByTestId("part-count")).toContainText("Part 2 of", { timeout: 15_000 });
    expect(await spoken(page)).toHaveLength(2);
    expect(await presses(page)).toBe(0);
  });

  test("focus mode moves to the next problem by resting on its button, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    await problems(page, ["Problem one", "Problem two"]);
    await focusBoard(page);
    await page.keyboard.press("Escape");
    await runCommand(page, "focus on one problem");
    await expect(page.getByTestId("focus-text")).toContainText("problem 1 of 2");
    const next = page.getByRole("button", { name: "Next problem" });
    await page.mouse.move(2, 898);
    const box = (await next.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId("focus-text")).toContainText("problem 2 of 2", { timeout: 15_000 });
    expect(await presses(page)).toBe(0);
  });
});
