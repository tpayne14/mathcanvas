import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeRecognition,
  focusBoard,
  lastAnnouncement,
  openApp,
  say,
} from "./helpers";

/**
 * Track O step O6 (roadmap 2.26): the tile mode's link and layout gestures, each done with only one kind of input.
 * Only the keyboard, only voice, only two switches, only dwell; then axe at the largest buttons in every theme.
 */

type Piece = { kind: string; sign: string; x: number; y: number };
type Mat = {
  id: string;
  type: "tiles";
  pieces: Record<string, Piece>;
  matLayout: "plain" | "equation" | "area";
  frameAt?: { x: number; y: number };
};
type Eq = { id: string; type: "equation"; latex: string };
const objects = async <T>(page: Page, type: string) =>
  ((await boardObjects(page)) as unknown as { type: string }[]).filter((o) => o.type === type) as unknown as T[];
const mats = (page: Page) => objects<Mat>(page, "tiles");
const equations = (page: Page) => objects<Eq>(page, "equation");
const mode = (page: Page) => page.getByTestId("tile-mode");
const bank = (page: Page, kind: string) => page.getByTestId(`bank-${kind}-positive`);
const layoutButton = (page: Page, name: "mat-plain" | "mat-equation" | "mat-area") => page.getByTestId(name);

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
async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}
async function typeCommand(page: Page, text: string) {
  await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
}
/** Opens the tile mode from the mat's bar with the Enter key. */
async function openFromBar(page: Page) {
  await page.getByRole("toolbar", { name: "Algebra tiles tools" }).getByRole("button", { name: "Edit tiles" }).focus();
  await page.keyboard.press("Enter");
  await modeReady(page);
}
async function modeReady(page: Page) {
  await expect(mode(page)).toBeVisible();
  await expect(page.getByTestId("tile-card").locator("..")).toHaveCSS("opacity", "1");
  await page.waitForTimeout(600);
}

test.describe("only the keyboard", () => {
  test("a linked mat is made, filled from the tray and turned into an area frame; no pointer press", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "2x+3=7", x: 170, y: 300 });
    await expect.poll(async () => (await equations(page)).length).toBe(1);
    await typeCommand(page, "make a mat from the equation");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    await openFromBar(page);
    await expect(page.getByTestId("tile-status")).toContainText("Following");
    // One tray tile by Enter: the linked equation changes with it.
    await bank(page, "x").focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await equations(page))[0]!.latex).not.toBe("2x+3=7");
    // The layout button, by keyboard.
    await layoutButton(page, "mat-area").focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await mats(page))[0]!.matLayout).toBe("area");
    await expect(layoutButton(page, "mat-area")).toHaveAttribute("aria-pressed", "true");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only voice", () => {
  test("“make an area frame”, “put the x tile on the top edge” and “remove zero pairs”", async ({ page }) => {
    await fakeRecognition(page);
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await talk("make an area frame");
    await expect.poll(async () => (await mats(page)).map((m) => m.matLayout)).toEqual(["area"]);
    await modeReady(page);
    await talk("add an x tile");
    await expect.poll(async () => Object.keys((await mats(page))[0]!.pieces).length).toBe(1);
    await talk("put the x tile on the top edge");
    await expect
      .poll(async () => {
        const m = (await mats(page))[0]!;
        return Object.values(m.pieces)[0]!.y < (m.frameAt?.y ?? 5);
      })
      .toBe(true);
    await talk("remove zero pairs");
    await expect.poll(() => lastAnnouncement(page)).toBe("No zero pairs are touching");
    expect(await presses(page)).toBe(0);
  });
});

/** Two switches: Space moves the ring on, Enter chooses. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 90) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return;
    seen.push(text);
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  throw new Error(`The ring never reached ${String(name)}; it went over ${seen.join(" | ")}`);
}
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}
async function scanWithin(page: Page, name: RegExp | string) {
  const first = await labelText(page);
  for (let i = 0; i < 90; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return true;
    if (text === "Back" || (i > 0 && text === first)) return false;
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  return false;
}
async function chooseInParts(page: Page, item: RegExp | string) {
  for (let part = 1; part <= 12; part++) {
    if (!(await scanWithin(page, new RegExp(`, part ${part}$`)))) break;
    await page.keyboard.press("Enter");
    if (await scanWithin(page, item)) {
      await page.keyboard.press("Enter");
      return;
    }
    await scanTo(page, "Back");
    await page.keyboard.press("Enter");
  }
  throw new Error(`No part held ${String(item)}; the ring is on ${await labelText(page)}`);
}

test.describe("only two switches", () => {
  test("a mat is added, opened and made an area frame; no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { scanning: "two" });
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Algebra tiles");
    await choose(page, "Add object", "Add object, part 3", "Add the algebra tiles");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    await choose(page, "Algebra tiles tools");
    await chooseInParts(page, "Edit tiles");
    await expect(mode(page)).toBeVisible();
    await choose(page, /^Tile mode/);
    await chooseInParts(page, "Area frame");
    await expect.poll(async () => (await mats(page))[0]!.matLayout).toBe("area");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("only dwell", () => {
  test("resting on Edit tiles and then on Area frame makes an area frame; no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    const slow = { timeout: 15_000 };
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await rest(page.getByRole("button", { name: "Add object", exact: true }));
    await expect(dialog).toBeVisible();
    await rest(dialog.getByRole("radio", { name: "Algebra tiles", exact: true }));
    await expect(dialog.getByRole("radio", { name: "Algebra tiles", exact: true })).toBeChecked(slow);
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await mats(page)).length, slow).toBe(1);
    await rest(
      page
        .getByRole("toolbar", { name: "Algebra tiles tools" })
        .getByRole("button", { name: "Edit tiles", exact: true }),
    );
    await expect(mode(page)).toBeVisible(slow);
    await rest(layoutButton(page, "mat-area"));
    await expect.poll(async () => (await mats(page))[0]!.matLayout, slow).toBe("area");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("axe at the largest buttons", () => {
  for (const theme of ["light", "dark", "high-contrast"]) {
    test(`a linked mat, the ≠ equation mat and the area frame pass, ${theme} theme`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await seed(page, { buttonSize: "largest", theme });
      await openApp(page);
      await addWithKeyboard(page, { kind: "Formula", latex: "2x+3=7", x: 170, y: 300 });
      await typeCommand(page, "make a mat from the equation");
      await expect.poll(async () => (await mats(page)).length).toBe(1);
      await openFromBar(page);
      await expectAccessible(page, testInfo, `o6-linked-${theme}`);
      await layoutButton(page, "mat-area").click();
      await expect.poll(async () => (await mats(page))[0]!.matLayout).toBe("area");
      await expectAccessible(page, testInfo, `o6-area-${theme}`);
      await page.keyboard.press("Escape");
      await expect(mode(page)).toBeHidden();
    });
  }
});
