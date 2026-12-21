import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { equationsOnBoard, expectAccessible, fakeRecognition, focusBoard, openApp, say, openDetails } from "./helpers";

/**
 * Math prediction (roadmap 2.7, Step M8): a row of suggestions above the big-key keyboard, worked out by rules from the
 * math before the caret. Chosen by tap, by dwell, by voice ("choose one") and with one switch; the same suggestion goes
 * in as the key does.
 */

type Seed = Record<string, unknown>;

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
const suggestions = (page: Page) => page.getByTestId("big-suggestions");
const suggestion = (page: Page, n: number) => suggestions(page).locator(`[data-big-suggestion="${n}"]`);
const value = (field: Locator) => field.evaluate((f) => (f as unknown as { value: string }).value);
const names = (page: Page) =>
  suggestions(page)
    .locator("button")
    .evaluateAll((bs) => bs.map((b) => b.ariaLabel));

async function startFormula(page: Page) {
  await page.getByRole("button", { name: "Formula", exact: true }).click();
  await page.mouse.click(420, 420);
  const field = page.locator("math-field").first();
  await expect(field).toBeFocused();
  await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
  await expect(keyboard(page)).toBeVisible();
  return field;
}

const mic = (page: Page) => page.getByTestId("mic");
async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
}

const ON = { mathKeyboard: "big", mathSuggestions: true };

test.describe("math suggestions", () => {
  test("are off until they are turned on", async ({ page }) => {
    await seed(page, { mathKeyboard: "big" });
    await openApp(page);
    await startFormula(page);
    await expect(suggestions(page)).toHaveCount(0);
  });

  test("close the bracket, offer the next symbol, and are chosen by tap", async ({ page }) => {
    await seed(page, ON);
    await openApp(page);
    const field = await startFormula(page);

    // An empty box: the usual ways to begin, named in words with their numbers, at least 44 px.
    await expect(suggestions(page)).toHaveAccessibleName("Suggestions");
    expect(await names(page)).toEqual([
      "Suggestion 1: x",
      "Suggestion 2: Minus",
      "Suggestion 3: a/b fraction",
      "Suggestion 4: Parentheses",
    ]);
    const box = (await suggestion(page, 1).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);

    // Suggestion 4 is the parentheses key: the same insert, and the focus stays in the box.
    await suggestion(page, 4).click();
    await expect(field).toBeFocused();
    await key(page, "2").click();
    await expect.poll(() => names(page).then((n) => n[0])).toBe("Suggestion 1: Close the bracket");

    // Closing it moves the caret out of the brackets, and the next thing offered is an operator or =.
    await suggestion(page, 1).click();
    await expect(field).toBeFocused();
    await expect.poll(() => names(page).then((n) => n.join("|"))).toContain("Equals");
    await page.getByRole("button", { name: "Suggestion 1: Equals" }).click();
    await expect.poll(() => value(field)).toBe(String.raw`\left(2\right)=`);

    // After "=" it offers x first: and a number then offers x (the letter) before the operators.
    await expect.poll(() => names(page).then((n) => n[0])).toBe("Suggestion 1: x");
    await key(page, "3").click();
    await expect.poll(() => names(page).then((n) => n[0])).toBe("Suggestion 1: x");
    await expect.poll(() => names(page).then((n) => n.join("|"))).not.toContain("Equals");
  });

  test("are chosen by voice: choose one, choose two", async ({ page }) => {
    await fakeRecognition(page);
    await seed(page, ON);
    await openApp(page);
    const field = await startFormula(page);
    // 2 -> x, =, + ... ; "choose one" is x, and "choose two" the second.
    await key(page, "2").click();
    await expect.poll(() => names(page).then((n) => n[0])).toBe("Suggestion 1: x");
    await talk(page, "choose one");
    await expect.poll(() => value(field)).toBe("2x");
    await expect(field).toBeFocused();
    // 2x: Exponent, Equals, Plus ...; "choose two" is Equals.
    await expect
      .poll(() => names(page).then((n) => n.slice(0, 2)))
      .toEqual(["Suggestion 1: xⁿ exponent", "Suggestion 2: Equals"]);
    await talk(page, "choose two");
    await expect.poll(() => value(field)).toBe("2x=");
    // Said as a number, and as what speech recognition hears for "two".
    await talk(page, "choose 3");
    await expect.poll(() => value(field)).toBe(String.raw`2x=\frac{\placeholder{}}{\placeholder{}}`);
  });

  test("are pressed by dwell", async ({ page }) => {
    await seed(page, { ...ON, dwell: true, dwellMs: 400 });
    await openApp(page);
    const field = await startFormula(page);
    const box = (await suggestion(page, 1).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".mc-dwell-ring")).toBeVisible();
    await expect.poll(() => value(field)).toBe("x");
    await expect(field).toBeFocused();
  });

  test("offer the solver's next step while solving", async ({ page }, testInfo) => {
    await seed(page, ON);
    await openApp(page);
    const field = await startFormula(page);
    for (const k of ["2", "x", "Plus", "3", "Equals", "9"]) {
      await key(page, k).click();
    }
    await expect.poll(() => value(field)).toBe("2x+3=9");
    await page.keyboard.press("Enter");
    await expect(equationsOnBoard(page)).toHaveCount(1);
    await openDetails(page);
    await page.locator("#details-region").getByRole("button", { name: "Start step by step", exact: true }).click();
    const left = page.getByTestId("solve-left");
    await expect(left).toBeFocused();
    await expect(keyboard(page)).toBeVisible();

    // The solver's move is a suggestion; choosing it writes the line in the boxes, like "Show me the next step".
    const next = suggestions(page).getByRole("button", { name: /^Suggestion \d: Next step: /iu });
    await expect(next).toBeVisible();
    await expectAccessible(page, testInfo, "math-suggestions-solving");
    await next.click();
    await expect(left).not.toHaveJSProperty("value", "");
    await expect(page.getByTestId("solve-right")).not.toHaveJSProperty("value", "");
    await key(page, "Check the line").click();
    await expect(page.getByTestId("solve-step-list").locator('[data-mark="ok"]')).toHaveCount(1);
  });
});

test.describe("math suggestions by one switch", () => {
  const TICK_MS = 300_000;
  const label = (page: Page) => page.getByTestId("scan-label");
  const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
  async function tick(page: Page) {
    await page.clock.fastForward(TICK_MS);
    await page.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  }
  async function tickTo(page: Page, name: RegExp | string, max = 60) {
    for (let i = 0; i < max; i++) {
      const text = await labelText(page);
      if (typeof name === "string" ? text === name : name.test(text)) return;
      await tick(page);
    }
    throw new Error(`The ring never reached ${String(name)}`);
  }

  test("the ring reads the suggestions as a group, then each by its words", async ({ page }) => {
    await page.clock.install();
    await seed(page, { ...ON, scanning: "one", scanIntervalMs: TICK_MS, typingKeys: "scan" });
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.click(420, 420);
    const field = page.locator("math-field").first();
    await expect(field).toBeFocused();
    await tickTo(page, "Keyboard");
    await page.keyboard.press("Enter");
    await expect(keyboard(page)).toBeVisible();

    // Key 2 by the ring, then the suggestions: x, the letter, is the first.
    const choose = async (group: RegExp, name: string | RegExp) => {
      await tickTo(page, "On-screen keyboard");
      await page.keyboard.press("Enter");
      await tickTo(page, group);
      await page.keyboard.press("Enter");
      await tickTo(page, name);
      await page.keyboard.press("Enter");
    };
    await choose(/^Templates, 1 2 3/, "2");
    await expect.poll(() => value(field)).toBe("2");
    await choose(/^Suggestions/, "Suggestion 1: x");
    await expect.poll(() => value(field)).toBe("2x");
    await choose(/^Suggestions/, "Suggestion 2: Equals");
    await expect.poll(() => value(field)).toBe("2x=");
  });
});
