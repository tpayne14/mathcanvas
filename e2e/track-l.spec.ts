import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  expectAccessible,
  fakeSpeech,
  focusBoard,
  openApp,
  openSettings,
  openDetails,
  openDetailsSection,
} from "./helpers";

/**
 * Track L, the check (roadmap 2.21, Step L5): the sound explorer's jumps to special points and the number line sound with only the keyboard, only two
 * switches and only dwell (counting the pointer presses, none), and axe in every theme at the largest buttons.
 * The voice ways in are in special-points.spec.ts.
 */

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const k = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":18}');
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
    // The ring can be rebuilding just after a choice: press again if the first press found it busy.
    await expect
      .poll(async () => {
        if ((await labelText(page)) === text) await page.keyboard.press("Space");
        return labelText(page);
      })
      .not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.slice(0, 40).join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}

const listen = (page: Page) => page.getByTestId("graph-sound");
const explorer = (page: Page) => listen(page).getByRole("slider", { name: "Explore function 1" });
const lineExplorer = (page: Page) => listen(page).getByTestId("number-line-explore");

test.describe("Track L with only the keyboard", () => {
  test("a curve's special points and a number line's dots are jumped to, heard and played, with no pointer press", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await explorer(page).focus();
    await page.keyboard.press("]");
    await page.keyboard.press("]");
    await page.keyboard.press("]");
    await expect(explorer(page)).toHaveAttribute("aria-valuetext", "minimum at (2, -1)");
    await page.keyboard.press("[");
    await expect(explorer(page)).toHaveAttribute("aria-valuetext", "x-intercept at (1, 0)");
    await listen(page).getByRole("button", { name: "Play function 1" }).focus();
    await page.keyboard.press("Enter");
    await expect(listen(page).getByRole("button", { name: "Stop function 1" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(listen(page).getByRole("button", { name: "Play function 1" })).toBeVisible();

    await addWithKeyboard(page, { kind: "Number line", latex: "x>3" });
    await listen(page).getByRole("button", { name: "Play function 1" }).focus();
    await page.keyboard.press("Enter");
    await expect(listen(page).getByRole("button", { name: "Stop function 1" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(listen(page).getByTestId("number-line-words")).toHaveText(/open circle at 3/i);
    await lineExplorer(page).focus();
    await page.keyboard.press("Home");
    await expect(lineExplorer(page)).toHaveAttribute("aria-valuetext", /not in the solution/);
    await page.keyboard.press("]");
    await expect(lineExplorer(page)).toHaveAttribute("aria-valuetext", /open circle at 3/i);
    await page.keyboard.press("End");
    await expect(lineExplorer(page)).toHaveAttribute("aria-valuetext", /in the solution/);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track L with dwell only", () => {
  test("the jump buttons and Play are pressed by resting on them, with no pointer press", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, {
      dwell: true,
      dwellMs: 500,
      scanning: "off",
      boardPanel: { open: true, tab: "details" },
      detailsSections: { listen: true },
    });
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    await rest(listen(page).getByTestId("special-next"));
    await expect(explorer(page)).toHaveAttribute("aria-valuetext", "y-intercept at (0, 3)", { timeout: 15_000 });
    await rest(listen(page).getByRole("button", { name: "Play function 1" }));
    await expect(listen(page).getByRole("button", { name: "Stop function 1" })).toBeVisible({ timeout: 15_000 });
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track L with two switches only", () => {
  test("the next special point is chosen with only Space and Enter, and no pointer press", async ({ page }) => {
    test.setTimeout(180_000);
    await countPointerPresses(page);
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await expect(explorer(page)).toBeVisible();
    // Switch scanning on in Settings, keeping the graph selected.
    const settings = await openSettings(page, "Switch scanning");
    await settings.getByRole("radio", { name: "Two switches" }).click();
    await settings.getByRole("button", { name: "Close settings" }).click();
    await expect(settings).toBeHidden();
    await focusBoard(page);
    await page.evaluate(() => ((window as unknown as { __presses: number }).__presses = 0));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    // The ring: Board, the graph (which selects it), then Details and the jump button.
    await choose(page, "Board", "Graph 1");
    // Choosing the graph may leave the ring in its action bar (Edit, Listen, … Back): Back steps out of it.
    await scanTo(page, /^(Board panel|Back)$/);
    if ((await labelText(page)) === "Back") await choose(page, "Back");
    await choose(page, "Board panel");
    // Choosing Details opens the panel and, if it was not open yet, the ring comes back to the top: choose it again
    // so the ring reads it in parts, each tried until the jump button.
    await expect.poll(() => labelText(page)).not.toBe("Board panel");
    if (!/, part \d+$/.test(await labelText(page))) await choose(page, "Board panel");
    const jump = async () => {
      for (let part = 1; part <= 12; part++) {
        await scanTo(page, new RegExp(`^.*, part ${part}$`));
        await page.keyboard.press("Enter");
        try {
          await scanTo(page, /^Next special point/, 24);
          await page.keyboard.press("Enter");
          return;
        } catch {
          await choose(page, "Back");
        }
      }
      throw new Error("The ring never reached Next special point");
    };
    await jump();
    await expect(explorer(page)).toHaveAttribute("aria-valuetext", "y-intercept at (0, 3)");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track L accessibility", () => {
  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe passes with the sound section open on a curve and on a number line, at the largest buttons, ${theme} theme`, async ({
      page,
    }, testInfo) => {
      await seed(page, { theme, buttonSize: "largest", motion: "reduce" });
      await openApp(page);
      await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2-4x+3" });
      await openDetails(page);
      await openDetailsSection(page, "Listen and read", { optional: true });
      await listen(page).getByTestId("special-next").click();
      await expectAccessible(page, testInfo, `special-points-${theme}`);
      await addWithKeyboard(page, { kind: "Number line", latex: "x>3" });
      await listen(page).getByTestId("special-next").click();
      await expectAccessible(page, testInfo, `number-line-sound-${theme}`);
    });
  }
});
