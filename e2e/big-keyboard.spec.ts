import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  equationsOnBoard,
  expectAccessible,
  focusBoard,
  openApp,
  openSettings,
  openDetails,
} from "./helpers";
import { chooseKeyByName } from "./bigKeyboardKeys";

/**
 * The big-key math keyboard (roadmap 2.4, Step M6): typed with the pointer, then with one switch (the ring moves on
 * by itself and the one key chooses), and in a text box with two. The ring's clock is Playwright's: a long interval,
 * and `tick` moves it exactly one step, so no step depends on timing.
 */

type Seed = Record<string, unknown>;

/** Settings saved before the page loads (merged into what openApp saves): the accommodations a test depends on. */
async function seed(page: Page, state: Seed) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

const keyboard = (page: Page) => page.getByTestId("big-keyboard");
const key = (page: Page, name: string) => keyboard(page).locator(`[data-big-key="${name}"]`);
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";

const TICK_MS = 300_000;

/**
 * One step of the ring, for one switch: the clock goes forward by the scan interval, and the page draws what that did.
 * The label is not required to change: the ring's list is read again on a step, and a new first item (a bar that has
 * just been drawn) can put the ring back on a name it was on.
 */
async function tick(page: Page) {
  await page.clock.fastForward(TICK_MS);
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

/** One switch: lets the ring move on until it is on this, and stops there. */
async function tickTo(page: Page, name: RegExp | string, max = 60) {
  const matches = (text: string) => (typeof name === "string" ? text === name : name.test(text));
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (matches(text)) return;
    seen.push(text);
    await tick(page);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.join(" | ")}`);
}

/** One switch: chooses a key of the on-screen keyboard: its keys, the row it is in, then the key. */
async function chooseInRow(page: Page, group: RegExp, name: string) {
  await tickTo(page, "On-screen keyboard");
  await page.keyboard.press("Enter");
  await tickTo(page, group);
  await page.keyboard.press("Enter");
  await tickTo(page, name);
  await page.keyboard.press("Enter");
}

/** The same by name: first the tab it is on, when that is not the one open. */
const chooseKey = (page: Page, name: string) =>
  chooseKeyByName(page, (group, key) => chooseInRow(page, group, key), name);

/** One switch: chooses something at the top of the typing panel (Done typing, Keyboard). */
async function choosePanel(page: Page, name: string) {
  await tickTo(page, name);
  await page.keyboard.press("Enter");
}

const SWITCH = {
  scanning: "one",
  scanIntervalMs: TICK_MS,
  typingKeys: "scan",
  mathKeyboard: "big",
};

/** A formula placed by pointer where the student clicked: the Formula tool, then a click on the board. */
async function startFormula(page: Page) {
  await page.getByRole("button", { name: "Formula", exact: true }).click();
  await page.mouse.click(420, 420);
  const field = page.locator("math-field").first();
  await expect(field).toBeFocused();
  return field;
}

const value = (field: Locator) => field.evaluate((f) => (f as unknown as { value: string }).value);

test.describe("the big-key math keyboard", () => {
  test("types a fraction and does a solving step, by pointer", async ({ page }, testInfo) => {
    await seed(page, { mathKeyboard: "big" });
    await openApp(page);
    const field = await startFormula(page);

    // Its own keyboard button opens ours, not MathLive's.
    await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
    await expect(keyboard(page)).toBeVisible();
    await expect(page.locator(".ML__keyboard")).toHaveCount(0);

    // Keys are as big as the target size, and are groups with names.
    const box = await key(page, "Fraction").boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await expect(keyboard(page).getByRole("group", { name: "Templates, 1 2 3" })).toBeVisible();

    // \frac{x}{2}=3 with nothing but the keys; the focus never leaves the box.
    for (const name of ["Fraction", "x", "Right", "2", "Right", "Equals", "3"]) {
      await key(page, name).click();
      await expect(field).toBeFocused();
    }
    await expect.poll(() => value(field)).toBe(String.raw`\frac{x}{2}=3`);

    // Done: Enter places it. Then solve it with the keys: 2, Multiply both sides, Check the line.
    await page.keyboard.press("Enter");
    await expect(equationsOnBoard(page)).toHaveCount(1);
    await openDetails(page);
    await page.locator("#details-region").getByRole("button", { name: "Start step by step", exact: true }).click();
    const left = page.getByTestId("solve-left");
    await expect(left).toBeFocused();
    await expect(keyboard(page)).toBeVisible();
    // The step keys are only here, while solving.
    await expect(keyboard(page).getByRole("group", { name: "Step by step keys" })).toBeVisible();
    await expectAccessible(page, testInfo, "big-keyboard-solving");

    // A step with no number says so and writes nothing.
    await key(page, "Multiply both sides").click();
    await expect(left).toHaveJSProperty("value", "");

    await key(page, "2").click();
    await key(page, "Multiply both sides").click();
    await expect(left).toHaveJSProperty("value", String.raw`\frac{x}{2}\cdot 2`);
    await expect(page.getByTestId("solve-right")).toHaveJSProperty("value", String.raw`3\cdot 2`);
    await key(page, "Check the line").click();
    await expect(page.getByTestId("solve-step-list").locator('[data-mark="ok"]')).toHaveCount(1);
    await expect(left).toHaveJSProperty("value", "");

    // Hide puts it away; MathLive's own keyboard never came up.
    await key(page, "Hide keyboard").click();
    await expect(keyboard(page)).toBeHidden();
  });

  test("types a fraction and does a solving step with one switch", async ({ page }) => {
    await page.clock.install();
    await seed(page, SWITCH);
    await openApp(page);
    await focusBoard(page);
    // The one switch starts the ring; from here only Enter is pressed.
    await page.keyboard.press("Enter");
    // (Setup by pointer: the Formula tool and where it goes.)
    const field = await startFormula(page);
    await expect(page.getByTestId("typing-panel")).toBeVisible();
    await expect(label(page)).toHaveText("Done typing");

    // Keyboard, in the typing panel, opens it; its keys come first in the ring.
    await choosePanel(page, "Keyboard");
    await expect(keyboard(page)).toBeVisible();
    await expect.poll(() => labelText(page)).toBe("On-screen keyboard");
    await expect(field).toBeFocused();

    await chooseKey(page, "a/b fraction");
    await chooseKey(page, "x");
    await chooseKey(page, "Right");
    await chooseKey(page, "2");
    await chooseKey(page, "Right");
    await chooseKey(page, "Equals");
    await chooseKey(page, "3");
    await expect.poll(() => value(field)).toBe(String.raw`\frac{x}{2}=3`);

    // Done typing places the formula; then to the board's object, its bar, and Solve.
    await choosePanel(page, "Done typing");
    await expect(equationsOnBoard(page)).toHaveCount(1);
    await expect(page.getByTestId("typing-panel")).toBeHidden();
    // The formula it placed is selected, so its bar is the first thing the ring goes over.
    await expect.poll(() => selectedCount(page)).toBe(1);
    await tickTo(page, "Equation tools");
    await page.keyboard.press("Enter");
    await tickTo(page, /^Equation tools, part/);
    await page.keyboard.press("Enter");
    await tickTo(page, "Step by step");
    await page.keyboard.press("Enter");
    const left = page.getByTestId("solve-left");
    await expect(left).toBeFocused();
    await expect(keyboard(page)).toBeVisible();

    // One step: 2, Multiply both sides, Check the line.
    await tickTo(page, "On-screen keyboard");
    await chooseKey(page, "2");
    await chooseInRow(page, /^Step by step keys/, "Multiply both sides");
    await expect(left).toHaveJSProperty("value", String.raw`\frac{x}{2}\cdot 2`);
    await chooseInRow(page, /^Step by step keys/, "Check the line");
    await expect(page.getByTestId("solve-step-list").locator('[data-mark="ok"]')).toHaveCount(1);
  });

  test("its keys are pressed by dwell, the pointer resting on them", async ({ page }) => {
    await seed(page, { mathKeyboard: "big", dwell: true, dwellMs: 400 });
    await openApp(page);
    const field = await startFormula(page);
    await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
    await expect(keyboard(page)).toBeVisible();
    // Rest on one key, then another: each is pressed once, and the box keeps the focus.
    for (const name of ["Fraction", "7"]) {
      const box = (await key(page, name).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.locator(".mc-dwell-ring")).toBeVisible();
      await expect.poll(() => value(field)).toContain(name === "7" ? "7" : String.raw`\frac`);
      await page.mouse.move(700, 300);
    }
    await expect(field).toBeFocused();
    expect(await value(field)).toBe(String.raw`\frac{7}{\placeholder{}}`);
  });

  test("a dwell-only user reaches the keyboard from a panel beside the box, in a math box and a text box", async ({
    page,
  }) => {
    await seed(page, { mathKeyboard: "big", dwell: true, dwellMs: 400, scanning: "off" });
    await openApp(page);
    const dwellOn = async (locator: Locator) => {
      const box = (await locator.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.locator(".mc-dwell-ring")).toBeVisible();
    };
    const panel = page.getByTestId("dwell-typing-panel");

    // A math box: the panel's Keyboard button, rested on, opens ours.
    const field = await startFormula(page);
    await expect(panel).toBeVisible();
    await dwellOn(panel.getByRole("button", { name: "Keyboard" }));
    await expect(keyboard(page)).toBeVisible();
    await expect(page.locator(".ML__keyboard")).toHaveCount(0);
    await expect(field).toBeFocused();
    await key(page, "Hide keyboard").click();
    await expect(keyboard(page)).toBeHidden();
    await page.mouse.move(1000, 300);

    // A text box: the same panel, and the letters keyboard.
    await page.keyboard.press("Escape");
    await expect(field).toBeHidden();
    await expect(panel).toBeHidden();
    await addWithKeyboard(page, { kind: "Text", text: "Hi", x: 100, y: 100 });
    await page.getByRole("toolbar", { name: "Text tools" }).getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.locator(".mc-text-editor")).toBeVisible();
    await expect(panel).toBeVisible();
    await page.mouse.move(1000, 300);
    await dwellOn(panel.getByRole("button", { name: "Keyboard" }));
    await expect(keyboard(page)).toBeVisible();
    await expect(keyboard(page)).toHaveAccessibleName("Letters keyboard");
  });

  test("types in a text box with two switches, on a letters keyboard", async ({ page }) => {
    await seed(page, { mathKeyboard: "big" });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Hello", x: 100, y: 100 });
    // Two switches, and their keys keep scanning in a box (set after the setup, which uses the keys).
    const settings = await openSettings(page, "Switch scanning");
    await settings.getByRole("radio", { name: "Two switches" }).click();
    await settings.getByRole("radio", { name: "Keep scanning" }).click();
    await settings.getByRole("button", { name: "Close settings" }).click();
    await expect(settings).toBeHidden();
    await page.getByRole("toolbar", { name: "Text tools" }).getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.locator(".mc-text-editor");
    await expect(editor).toBeVisible();
    // Start scanning from inside the box: Enter is the switch, and types nothing.
    await page.keyboard.press("Enter");
    await expect(label(page)).toHaveText("Done typing");
    await page.keyboard.press("Space");
    await expect(label(page)).toHaveText("Keyboard");
    await page.keyboard.press("Enter");
    await expect(keyboard(page)).toBeVisible();
    await expect(keyboard(page)).toHaveAccessibleName("Letters keyboard");
    await expect(label(page)).toHaveText("On-screen keyboard");

    const moveTo = async (name: RegExp | string) => {
      for (let i = 0; i < 60; i++) {
        const text = await labelText(page);
        if (typeof name === "string" ? text === name : name.test(text)) return;
        await page.keyboard.press("Space");
        await expect.poll(() => labelText(page)).not.toBe(text);
      }
      throw new Error(`The ring never reached ${String(name)}`);
    };
    const choose = async (group: RegExp, name: string) => {
      await moveTo("On-screen keyboard");
      await page.keyboard.press("Enter");
      await moveTo(group);
      await page.keyboard.press("Enter");
      await moveTo(name);
      await page.keyboard.press("Enter");
    };
    await choose(/^Space and marks/, "Space");
    await choose(/^Letters, first row/, "i");
    await choose(/^Letters, third row/, "Shift off, capital letters");
    await choose(/^Letters, first row/, "Capital w");
    await expect(editor).toContainText("Hello iW");
    // The letters went into the box and the focus never left it.
    await expect(
      page.locator(".mc-text-editor[contenteditable], .mc-text-editor [contenteditable]").first(),
    ).toBeFocused();
    expect(((await boardObjects(page))[0] as unknown as { text: string }).text).toBe("Hello");
  });

  test("is chosen in Settings, and stays chosen", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Keys and shortcuts");
    await dialog.getByRole("radio", { name: "Big keys" }).click();
    await expect(dialog.getByRole("radio", { name: "Big keys" })).toBeChecked();
    await dialog.getByRole("button", { name: "Close settings" }).click();
    await page.reload();
    const again = await openSettings(page, "Keys and shortcuts");
    await expect(again.getByRole("radio", { name: "Big keys" })).toBeChecked();
  });
});

async function selectedCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    type State = { selection: string[] };
    const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } }).__mathcanvas;
    return hook.workspace.store.getState().selection.length;
  });
}
