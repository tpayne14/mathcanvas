import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  focusBoard,
  fakeRecognition,
  fakeSpeech,
  lastAnnouncement,
  openApp,
  openDetails,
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

/** A formula with 3/4 + √5, open in the Details tab's Equation field with the cursor at its end. */
async function formulaField(page: Page) {
  await addWithKeyboard(page, { kind: "Formula", latex: "\\frac{3}{4}+\\sqrt{5}" });
  await openDetails(page);
  const details = page.locator("#details-region");
  await typeMath(page, details.locator("math-field").first(), "\\frac{3}{4}+\\sqrt{5}");
  return details;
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
    await formulaField(page);
    const live = () =>
      page.evaluate(() => {
        const f = document.querySelector("#details-region math-field") as HTMLElement;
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
    await formulaField(page);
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
      const details = await formulaField(page);
      await page.keyboard.press("ArrowLeft");
      await expect(details.getByRole("button", { name: /^Read out where the cursor is in / })).toBeVisible();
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
  test("type 3/4 with the big keyboard, move out of the fraction and ask where you are, with no pointer press", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seed(page, {
      scanning: "two",
      mathKeyboard: "big",
      typingKeys: "scan",
      boardPanel: { open: true, tab: "details" },
    });
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add", "Math, part 1", "Equation");
    // The formula's field opens on the board; the typing panel's Keyboard is the big one.
    await expect(page.getByTestId("inline-math")).toBeFocused();
    await choose(page, "Keyboard");
    await expect(page.getByTestId("big-keyboard")).toBeVisible();
    await page.waitForTimeout(400);
    const key = (name: string) =>
      chooseKeyByName(page, (group, k) => choose(page, "On-screen keyboard", group, k), name);
    await key("3");
    await key("a/b fraction");
    await key("4");
    // Out of the denominator with the keyboard's Right key.
    await key("Right");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "\\frac34");
    await choose(page, "Done typing");
    // The equation is on the board and selected: its Details has the field and the Where am I button.
    await page.waitForTimeout(600);
    await choose(page, "Board panel");
    await choose(page, "Board panel, part 1", /^Read out where the cursor is in /);
    await expect.poll(() => ask(page)).toMatch(/^The whole formula: .*three quarter/);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track G with dwell only", () => {
  test("the formula is typed on the big keyboard and asked about, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, {
      dwell: true,
      dwellMs: 500,
      scanning: "off",
      mathKeyboard: "big",
      boardPanel: { open: true, tab: "details" },
    });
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
    await rest(page.getByRole("option", { name: "Equation", exact: true }));
    // The formula's field opens on the board, with its island: the math keyboard is a button there.
    await rest(page.getByRole("button", { name: "Math keyboard", exact: true }));
    const keyboard = page.getByTestId("big-keyboard");
    await expect(keyboard).toBeVisible(slow);
    const field = page.getByTestId("inline-math");
    for (const [name, value] of [
      ["3", "3"],
      ["a/b fraction", "\\frac{3}{\\placeholder{}}"],
    ] as const) {
      await rest(keyboard.getByRole("button", { name, exact: true }));
      await expect
        .poll(() => field.evaluate((f: HTMLElement & { value: string }) => f.value), slow)
        .toContain(value.slice(0, 5));
    }
    await rest(page.getByRole("button", { name: "Done", exact: true }));
    // The equation's Details has the Where am I button.
    await rest(page.locator("#details-region").getByRole("button", { name: /^Read out where the cursor is in / }));
    await expect.poll(() => ask(page), slow).toMatch(/The whole formula: /);
    expect(await presses(page)).toBe(0);
  });
});
