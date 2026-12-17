import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  expectAccessible,
  focusBoard,
  fakeRecognition,
  fakeSpeech,
  lastAnnouncement,
  openApp,
  say,
  typeMath,
} from "./helpers";
import { chooseKeyByName } from "./bigKeyboardKeys";

/**
 * Track G, the whole track (roadmap 2.16, Step G3): moving through `3/4 + √5` and asking where you are, with one way
 * of working at a time. The pieces are in math-moves.spec.ts.
 */

const THEMES = ["light", "dark", "high-contrast"] as const;
const WHOLE = /The whole formula: .*three quarter.*square root of 5/;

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

/** A formula dialog with 3/4 + √5 typed in, the cursor at the end. */
async function formulaDialog(page: Page) {
  await page.getByRole("button", { name: "Add object" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add object" });
  await dialog.getByRole("radio", { name: "Formula", exact: true }).focus();
  await page.keyboard.press("Space");
  await typeMath(page, dialog.locator("math-field"), "\\frac{3}{4}+\\sqrt{5}");
  return dialog;
}
const ask = (page: Page, priority: "polite" | "assertive" = "assertive") => lastAnnouncement(page, priority);

async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("Track G, one input method at a time", () => {
  test("with the keyboard only: arrows move through the parts, each is spoken, and Alt + W says where you are", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await formulaDialog(page);
    const live = () =>
      page.evaluate(() => {
        const f = document.querySelector("dialog math-field") as HTMLElement;
        return [...f.shadowRoot!.querySelectorAll("[aria-live]")].map((e) => e.textContent ?? "").join(" ");
      });
    const parts: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("ArrowLeft");
      await expect.poll(live).not.toMatch(/[<>]/);
      parts.push(await live());
    }
    expect(parts.join(" | ")).toMatch(/radicand/);
    expect(parts.join(" | ")).toMatch(/denominator/);
    await page.keyboard.press("Alt+W");
    await expect.poll(() => ask(page)).toMatch(/^You are in 4.*The whole formula: .*three quarter/);
    expect(await presses(page)).toBe(0);
  });

  test("by voice only: move out of the fraction, next term, and ask where you are", async ({ page }) => {
    await fakeRecognition(page);
    await fakeSpeech(page);
    await openApp(page);
    await formulaDialog(page);
    await talk(page, "go to the start");
    await talk(page, "next term");
    await talk(page, "where am i");
    await expect.poll(() => ask(page, "polite")).toMatch(WHOLE);
  });
});

test.describe("Track G at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes with the formula field and its Where am I button, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce" });
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      const dialog = await formulaDialog(page);
      await page.keyboard.press("ArrowLeft");
      await expect(dialog.getByRole("button", { name: /^Read out where the cursor is in / })).toBeVisible();
      await expectAccessible(page, testInfo, `track-g-field-${theme}`);
    });
  }
});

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

test.describe("Track G with two switches only", () => {
  test("move with the big keyboard's arrows and ask where you are, with no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { scanning: "two", mathKeyboard: "big", typingKeys: "scan" });
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Formula");
    await choose(page, "Add object", "Add object, part 3", /^Math keyboard for Formula/);
    await expect(page.getByTestId("big-keyboard")).toBeVisible();
    const key = (name: string) =>
      chooseKeyByName(page, (group, k) => choose(page, "On-screen keyboard", group, k), name);
    await key("3");
    await key("a/b fraction");
    await key("4");
    await choose(page, "Done typing");
    await choose(page, "Add object");
    await choose(page, "Add object, part 3", /^Read out where the cursor is in /);
    await expect.poll(() => ask(page)).toMatch(/^You are in 4.*The whole formula: .*three quarter/);
    // Out of the denominator with the keyboard's Right key, and ask again: now it is the whole formula.
    await key("Right");
    await choose(page, "Done typing");
    await choose(page, "Add object", "Add object, part 3", /^Read out where the cursor is in /);
    await expect.poll(() => ask(page)).toMatch(/^The whole formula: .*three quarter/);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track G with dwell only", () => {
  test("the formula is typed on the big keyboard and asked about, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off", mathKeyboard: "big" });
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    const slow = { timeout: 15_000 };
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(page.getByRole("button", { name: "Add object" }));
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await rest(dialog.getByRole("radio", { name: "Formula", exact: true }));
    await rest(dialog.getByRole("button", { name: /^Math keyboard for Formula/ }));
    const keyboard = page.getByTestId("big-keyboard");
    await expect(keyboard).toBeVisible(slow);
    const field = dialog.locator("math-field");
    for (const [name, value] of [
      ["3", "3"],
      ["a/b fraction", "\\frac{3}{\\placeholder{}}"],
    ] as const) {
      await rest(keyboard.getByRole("button", { name, exact: true }));
      await expect
        .poll(() => field.evaluate((f: HTMLElement & { value: string }) => f.value), slow)
        .toContain(value.slice(0, 5));
    }
    await rest(dialog.getByRole("button", { name: /^Read out where the cursor is in / }));
    await expect.poll(() => ask(page), slow).toMatch(/^You are in .*The whole formula: /);
    expect(await presses(page)).toBe(0);
  });
});
