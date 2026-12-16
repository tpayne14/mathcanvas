import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  openApp,
  say,
} from "./helpers";

/**
 * Track B, the whole track (roadmap 2.10, Step B4): one problem taken from start to finish with one way of working
 * at a time. Make algebra tiles, turn 2x + 3 = 7 into a mat and solve it, then factor x² + 5x + 6 in an X-box and
 * write the factored form. The pieces are in algebra-tiles.spec.ts and x-box.spec.ts; these do the whole flow.
 */

type Counts = { one: number; negOne: number; x: number; negX: number; xx: number; negXx: number };
type Tiles = { id: string; type: "tiles"; counts: Counts; right?: Counts; equation?: string };
type Box = { id: string; type: "xbox"; a: number; b: number; c: number; entries: Record<string, number> };
type Eq = { id: string; type: "equation"; latex: string };

const THEMES = ["light", "dark", "high-contrast"] as const;
const of = async <T extends { type: string }>(page: Page, type: string) =>
  ((await boardObjects(page)) as unknown as T[]).filter((o) => o.type === type);
const sets = async (page: Page) => (await of<Tiles>(page, "tiles")).filter((o) => !o.right);
const mats = async (page: Page) => (await of<Tiles>(page, "tiles")).filter((o) => o.right);
const boxes = (page: Page) => of<Box>(page, "xbox");
const equations = (page: Page) => of<Eq>(page, "equation");

/** Counts every mouse, pen and touch press, so a test can say it used none. */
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

/** Seeds settings before the page loads, on top of what the app saves. */
async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

/** Holds Shift + Space, says one thing, and lets go: every voice command. */
async function talk(page: Page, ...alternatives: string[]) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, ...alternatives);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("Track B, one input method at a time", () => {
  test("by voice only: tiles, 2x + 3 = 7 solved on a mat, and x² + 5x + 6 factored in an X-box", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);

    // Make tiles.
    await talk(page, "add two x tiles");
    await talk(page, "add three one tiles");
    await expect.poll(async () => (await sets(page))[0]?.counts).toMatchObject({ x: 2, one: 3 });
    await talk(page, "add a negative x tile");
    await talk(page, "remove zero pairs");
    await expect.poll(async () => (await sets(page))[0]?.counts).toMatchObject({ x: 1, negX: 0 });

    // The equation, said and checked, then its mat.
    await talk(page, "add equation 2x plus 3 equals 7");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "2x+3=7");
    await talk(page, "done");
    await expect.poll(async () => (await equations(page)).length).toBe(1);
    await talk(page, "make an equation mat");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    expect((await mats(page))[0]).toMatchObject({ counts: { x: 2, one: 3 }, right: { one: 7 } });

    // Solve: take 3 from both sides, share into 2 equal groups, write the equation.
    await talk(page, "remove three one tiles from both sides");
    await expect.poll(async () => (await mats(page))[0]!.right!.one).toBe(4);
    await talk(page, "split into 2 equal groups");
    await expect.poll(async () => (await mats(page))[0]!.right!.one).toBe(2);
    await talk(page, "write the mat as an equation");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=2");

    // Factor x² + 5x + 6.
    await talk(page, "add equation x squared plus 5x plus 6");
    await expect(page.getByTestId("inline-math")).toHaveJSProperty("value", "x^2+5x+6");
    await talk(page, "done");
    await expect.poll(async () => (await equations(page)).length).toBe(2);
    await talk(page, "make an x box");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    expect((await boxes(page))[0]).toMatchObject({ a: 1, b: 5, c: 6, entries: {} });
    await talk(page, "x box product 6");
    await talk(page, "x box sum 5");
    await talk(page, "x box hint");
    await talk(page, "x box factors 2 and 3");
    await expect.poll(async () => (await boxes(page))[0]!.entries).toEqual({ top: 6, bottom: 5, left: 2, right: 3 });
    await talk(page, "write the factored form");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toContain("(x+2)(x+3)=0");
  });
});

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
const label = (page: Page) => page.getByTestId("scan-label");
const labelText = async (page: Page) => (await label(page).textContent())?.trim() ?? "";
async function scanTo(page: Page, name: RegExp | string, max = 80) {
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
/** Moves the ring to each name in turn and chooses it: a path down through the groups to one item. */
async function choose(page: Page, ...names: (RegExp | string)[]) {
  for (const name of names) {
    await scanTo(page, name);
    await page.keyboard.press("Enter");
  }
}
/**
 * Moves the ring over this level until it is on a match, and says whether it got there: false once it has been all
 * the way round, or onto Back (the end of a group). Leaves the ring on the match.
 */
async function scanWithin(page: Page, name: RegExp | string) {
  const first = await labelText(page);
  for (let i = 0; i < 80; i++) {
    const text = await labelText(page);
    if (typeof name === "string" ? text === name : name.test(text)) return true;
    if (text === "Back" || (i > 0 && text === first)) return false;
    await page.keyboard.press("Space");
    await expect.poll(() => labelText(page)).not.toBe(text);
  }
  return false;
}
/**
 * Chooses one item of a group whose items are split into parts ("Add object, part 2"): the ring is on the group's
 * first part. Each part is entered in turn, and left again by its Back, until the item is found and chosen.
 */
async function chooseInParts(page: Page, item: RegExp | string) {
  for (let part = 1; part <= 8; part++) {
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
/** Takes the ring back to the top of the screen: out of whatever group it is in, until it reaches the Dock. */
async function toTop(page: Page) {
  for (let i = 0; i < 8; i++) {
    if (await scanWithin(page, "Dock")) return;
    await scanTo(page, "Back");
    await page.keyboard.press("Enter");
  }
  throw new Error(`The ring never got back to the top; it is on ${await labelText(page)}`);
}
/**
 * Chooses a button of the selected object's bar. The ring may be on the bar as a whole or already inside it (on its
 * first part), so it is taken in if it is not in yet. `then` is an item of the menu the button opens.
 */
async function chooseFromBar(page: Page, bar: string, button: string, then?: string) {
  if (!/, part \d+$/.test(await labelText(page))) await choose(page, bar);
  await chooseInParts(page, button);
  if (then) await choose(page, "Menu", then);
}
/** Chooses a key of the big keyboard: the keyboard, the group it is in, then the key. */
async function chooseKey(page: Page, group: RegExp, name: string) {
  await choose(page, "On-screen keyboard", group, name);
}
const keyboardOpen = (page: Page) => page.getByTestId("big-keyboard");

test.describe("Track B with two switches only", () => {
  test("tiles, 2x + 3 = 7 solved on a mat, and x² + 5x + 6 factored in an X-box", async ({ page }) => {
    // About fifty choices, each a walk of the ring; the X-box's boxes are filled by +1 presses.
    test.setTimeout(240_000);
    await seed(page, { scanning: "two", mathKeyboard: "big", typingKeys: "scan" });
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    // The first Enter starts the ring; from here on only Space and Enter are pressed.
    await page.keyboard.press("Enter");

    // Make tiles: Add object, Algebra tiles, Add, then two x tiles and a negative one from the bar's menus.
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Algebra tiles");
    await choose(page, "Add object", "Add object, part 3", "Add the algebra tiles");
    await expect.poll(async () => (await sets(page)).length).toBe(1);
    const tilesBar = "Algebra tiles tools";
    await chooseFromBar(page, tilesBar, "Add tile", "Add x tile");
    await chooseFromBar(page, tilesBar, "Add tile", "Add x tile");
    await chooseFromBar(page, tilesBar, "Add tile", "Add negative 1 tile");
    await expect.poll(async () => (await sets(page))[0]?.counts).toMatchObject({ x: 2, negOne: 1 });

    await expect.poll(async () => (await sets(page))[0]?.counts).toMatchObject({ x: 2, negOne: 1 });

    // The equation, typed on the big keyboard: Add object, Formula, its keyboard, six keys, Add the formula.
    await toTop(page);
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Formula");
    await choose(page, "Add object", "Add object, part 3", "Math keyboard for Formula");
    await expect(keyboardOpen(page)).toBeVisible();
    await chooseKey(page, /^Numbers/, "2");
    await chooseKey(page, /^Letters/, "x");
    await chooseKey(page, /^Operations/, "Plus");
    await chooseKey(page, /^Numbers/, "3");
    await chooseKey(page, /^Operations/, "Equals");
    await chooseKey(page, /^Numbers/, "7");
    await expect(page.getByRole("dialog", { name: "Add object" }).locator("math-field")).toHaveJSProperty(
      "value",
      "2x+3=7",
    );
    await choose(page, "Done typing");
    await choose(page, "Add object", "Add object, part 3", "Add the formula");
    await expect.poll(async () => (await equations(page)).length).toBe(1);

    // The mat: Show with tiles on the equation's bar, then each move from the mat's bar.
    await chooseFromBar(page, "Equation tools", "More", "Show with tiles");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    expect((await mats(page))[0]).toMatchObject({ counts: { x: 2, one: 3 }, right: { one: 7 } });
    for (let i = 0; i < 3; i++)
      await chooseFromBar(page, tilesBar, "Take from both sides", "Take away 1 tile from both sides");
    await expect.poll(async () => (await mats(page))[0]!.right!.one).toBe(4);
    await chooseFromBar(page, tilesBar, "Split", "Split into 2 equal groups");
    await expect.poll(async () => (await mats(page))[0]!.right!.one).toBe(2);
    expect((await mats(page))[0]!.counts).toMatchObject({ x: 1, one: 0 });
    await chooseFromBar(page, tilesBar, "Write equation");
    await expect.poll(async () => (await equations(page))[0]!.latex).toBe("x=2");

    // The quadratic, typed the same way: x, its exponent 2, out of the exponent, + 5 x + 6.
    await toTop(page);
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Formula");
    await choose(page, "Add object", "Add object, part 3", "Math keyboard for Formula");
    await chooseKey(page, /^Letters/, "x");
    await chooseKey(page, /^Templates/, "xⁿ exponent");
    await chooseKey(page, /^Numbers/, "2");
    await chooseKey(page, /^Moving and deleting/, "Right");
    await chooseKey(page, /^Operations/, "Plus");
    await chooseKey(page, /^Numbers/, "5");
    await chooseKey(page, /^Letters/, "x");
    await chooseKey(page, /^Operations/, "Plus");
    await chooseKey(page, /^Numbers/, "6");
    await expect(page.getByRole("dialog", { name: "Add object" }).locator("math-field")).toHaveJSProperty(
      "value",
      "x^2+5x+6",
    );
    await choose(page, "Done typing");
    await choose(page, "Add object", "Add object, part 3", "Add the formula");
    await expect.poll(async () => (await equations(page)).length).toBe(2);

    // The X-box, made from it; its boxes are filled with the bar's Change a box menu, a choice each.
    await chooseFromBar(page, "Equation tools", "More", "Factor in an X-box");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    expect((await boxes(page))[0]).toMatchObject({ a: 1, b: 5, c: 6, entries: {} });
    const xboxBar = "X-box tools";
    const addToBox = async (box: string) => {
      await toTop(page);
      await chooseFromBar(page, xboxBar, "Change a box", `Add 1 to the ${box} box`);
    };
    for (const [box, times] of [
      ["top", 6],
      ["bottom", 5],
      ["left", 2],
    ] as const)
      for (let i = 0; i < times; i++) await addToBox(box);
    // The right box by the +1 buttons of the details, which the ring reaches too.
    await chooseFromBar(page, xboxBar, "Fill in the boxes");
    await expect(page.getByTestId("xbox-details")).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await toTop(page);
      await choose(page, "Details");
      await chooseInParts(page, "+1 to the right box");
    }
    await expect.poll(async () => (await boxes(page))[0]!.entries).toEqual({ top: 6, bottom: 5, left: 2, right: 3 });
    await expect(page.getByTestId("xbox-note-right")).toContainText("✓ Right");

    // Write the factored form from the bar.
    await toTop(page);
    await chooseFromBar(page, "X-box tools", "Write factored form");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex)).toContain("(x+2)(x+3)=0");
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track B with dwell only", () => {
  test("tiles, 2x + 3 = 7 solved on a mat, and x² + 5x + 6 factored in an X-box", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { dwell: true, dwellMs: 500, mathKeyboard: "big", scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    const slow = { timeout: 15_000 };

    /** Rests the pointer on something until dwell presses it: it is first taken to a quiet corner, so nothing is "spent". */
    const rest = async (el: Locator) => {
      await expect(el).toBeVisible();
      await page.mouse.move(2, 898);
      const box = (await el.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const bar = (name: string) => page.getByRole("toolbar", { name });
    const fromBar = async (toolbar: string, button: string, item?: string) => {
      await rest(bar(toolbar).getByRole("button", { name: button, exact: true }));
      if (item) await rest(page.getByRole("menuitem", { name: item, exact: true }));
    };
    const key = (name: string) => page.getByTestId("big-keyboard").locator(`[data-big-key="${name}"]`);
    const typeKeys = async (field: Locator, ...keys: string[]) => {
      for (const k of keys) {
        const before = await field.evaluate((f) => (f as unknown as { value: string }).value);
        await rest(key(k));
        if (k === "Right") {
          // Moving the caret changes no value: the ring fills, and is gone once the key has been pressed.
          await expect(page.locator(".mc-dwell-ring")).toBeVisible();
          await expect(page.locator(".mc-dwell-ring")).toHaveCount(0, slow);
        } else
          await expect
            .poll(() => field.evaluate((f) => (f as unknown as { value: string }).value), slow)
            .not.toBe(before);
      }
    };
    const dialog = page.getByRole("dialog", { name: "Add object" });
    const addObject = async (kind: string) => {
      await rest(page.getByRole("button", { name: "Add object", exact: true }));
      await expect(dialog).toBeVisible();
      await rest(dialog.getByRole("radio", { name: kind, exact: true }));
      await expect(dialog.getByRole("radio", { name: kind, exact: true })).toBeChecked(slow);
    };

    // Make tiles.
    await addObject("Algebra tiles");
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await sets(page)).length, slow).toBe(1);
    await fromBar("Algebra tiles tools", "Add tile", "Add x tile");
    await expect.poll(async () => (await sets(page))[0]!.counts.x, slow).toBe(1);
    await fromBar("Algebra tiles tools", "Add tile", "Add x tile");
    await expect.poll(async () => (await sets(page))[0]!.counts.x, slow).toBe(2);
    await fromBar("Algebra tiles tools", "Add tile", "Add negative 1 tile");
    await expect.poll(async () => (await sets(page))[0]!.counts, slow).toMatchObject({ x: 2, negOne: 1 });

    // 2x + 3 = 7, typed on the big keyboard by resting on its keys.
    await addObject("Formula");
    await rest(dialog.getByRole("button", { name: "Math keyboard for Formula" }));
    await expect(page.getByTestId("big-keyboard")).toBeVisible();
    await typeKeys(dialog.locator("math-field"), "2", "x", "Plus", "3", "Equals", "7");
    await expect(dialog.locator("math-field")).toHaveJSProperty("value", "2x+3=7");
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await equations(page)).length, slow).toBe(1);

    // The mat, and its moves.
    await fromBar("Equation tools", "More", "Show with tiles");
    await expect.poll(async () => (await mats(page)).length, slow).toBe(1);
    for (let i = 1; i <= 3; i++) {
      await fromBar("Algebra tiles tools", "Take from both sides", "Take away 1 tile from both sides");
      await expect.poll(async () => (await mats(page))[0]!.right!.one, slow).toBe(7 - i);
    }
    await fromBar("Algebra tiles tools", "Split", "Split into 2 equal groups");
    await expect.poll(async () => (await mats(page))[0]!.right!.one, slow).toBe(2);
    await fromBar("Algebra tiles tools", "Write equation");
    await expect.poll(async () => (await equations(page))[0]!.latex, slow).toBe("x=2");

    // x² + 5x + 6, and its X-box.
    await addObject("Formula");
    await rest(dialog.getByRole("button", { name: "Math keyboard for Formula" }));
    await expect(page.getByTestId("big-keyboard")).toBeVisible();
    await typeKeys(dialog.locator("math-field"), "x", "Exponent", "2", "Right", "Plus", "5", "x", "Plus", "6");
    await expect(dialog.locator("math-field")).toHaveJSProperty("value", "x^2+5x+6");
    await rest(dialog.getByRole("button", { name: /^Add the/ }));
    await expect.poll(async () => (await equations(page)).length, slow).toBe(2);
    await fromBar("Equation tools", "More", "Factor in an X-box");
    await expect.poll(async () => (await boxes(page)).length, slow).toBe(1);
    // The bar's Change a box menu: a rest to open it, a rest on an item, with nothing to type and nothing to scroll to.
    let soFar = 0;
    for (const [name, times] of [
      ["top", 6],
      ["bottom", 5],
      ["left", 2],
      ["right", 3],
    ] as const) {
      for (let i = 1; i <= times; i++) {
        await fromBar("X-box tools", "Change a box", `Add 1 to the ${name} box`);
        await expect.poll(async () => (await boxes(page))[0]!.entries[name], slow).toBe(i);
        soFar++;
      }
    }
    expect(soFar).toBe(16);
    await rest(bar("X-box tools").getByRole("button", { name: "Fill in the boxes", exact: true }));
    await expect(page.getByTestId("xbox-note-right")).toContainText("✓ Right", slow);
    await fromBar("X-box tools", "Write factored form");
    await expect.poll(async () => (await equations(page)).map((e) => e.latex), slow).toContain("(x+2)(x+3)=0");
    // Resting never pressed anything: no mouse, pen or touch press was made.
    expect(await presses(page)).toBe(0);
  });
});

test.describe("Track B read aloud", () => {
  test("a set of tiles, a mat and an X-box are each read aloud, with what they add up to and their checks", async ({
    page,
  }) => {
    await fakeSpeech(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "x^2+5x+6=0", x: 40, y: 40 });
    const spokenText = async () => {
      await page.getByRole("button", { name: "Read selected" }).click();
      const strip = page.getByTestId("reading-strip");
      await expect(strip).toBeVisible();
      const text = (await strip.textContent()) ?? "";
      await strip.getByRole("button", { name: "Stop reading" }).click();
      return text;
    };
    const ask = async (text: string) => {
      await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
    };
    await focusBoard(page);
    await ask("add two x tiles");
    await ask("add three negative ones");
    await expect.poll(async () => (await sets(page)).length).toBe(1);
    const tiles = await spokenText();
    expect(tiles).toContain("Algebra tiles");
    expect(tiles).toContain("2 x tiles");
    expect(tiles).toContain("3 negative 1 tiles");
    expect(tiles).toContain("Together: 2 x minus 3");

    await ask("select equation 1");
    await ask("make an equation mat");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    const mat = await spokenText();
    expect(mat).toContain("Equation mat");
    expect(mat).toContain("Left side:");
    expect(mat).toContain("Right side:");
    expect(mat).toContain("Linked to");

    await ask("select equation 1");
    await ask("make an x box");
    await expect.poll(async () => (await boxes(page)).length).toBe(1);
    await ask("x box product 6");
    await ask("x box sum 4");
    const box = await spokenText();
    expect(box).toContain("X-box for x squared plus 5 x plus 6");
    expect(box).toContain("Top box (the product): 6, right");
    expect(box).toContain("Bottom box (the sum): 4, not yet");
    expect(box).toContain("Left box");
  });
});

/** Axe at the Largest button size in a theme: the bar, a menu of it and the details open. */
const largest = (theme: string) => ({ theme, buttonSize: "largest" });

test.describe("Track B at the largest buttons, in every theme", () => {
  for (const theme of THEMES) {
    test(`axe passes on a mat and on an X-box, ${theme} theme`, async ({ page }, testInfo) => {
      await seed(page, largest(theme));
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
      const ask = async (text: string) => {
        await page.getByRole("combobox", { name: "What would you like to do?" }).fill(text);
        await page.keyboard.press("Enter");
        await expect(page.getByRole("listbox", { name: "Things to do" })).toHaveCount(0);
      };
      await focusBoard(page);
      await ask("make an equation mat");
      await ask("add two x tiles to the left side");
      await ask("add three negative one tiles to the left side");
      await ask("add four one tiles to the right side");
      await ask("add a negative x tile to the right side");
      await expect.poll(async () => (await mats(page)).length).toBe(1);
      const matBar = page.getByRole("toolbar", { name: "Algebra tiles tools" });
      await expect(matBar).toBeVisible();
      await expectAccessible(page, testInfo, `track-b-mat-${theme}`);
      await matBar.getByRole("button", { name: "Add to both sides", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: "Add x tile to both sides", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `track-b-mat-menu-${theme}`);
      await page.keyboard.press("Escape");

      await ask("make an x box for x squared minus x minus 12");
      await expect.poll(async () => (await boxes(page)).length).toBe(1);
      await ask("x box product 12");
      await ask("x box sum negative 1");
      await ask("x box factors negative 4 and 3");
      const boxBar = page.getByRole("toolbar", { name: "X-box tools" });
      await expect(boxBar).toBeVisible();
      await boxBar.getByRole("button", { name: "Fill in the boxes", exact: true }).click();
      await expect(page.getByTestId("xbox-details")).toBeVisible();
      await page.getByTestId("xbox-details").getByRole("button", { name: "Hint", exact: true }).click();
      await expectAccessible(page, testInfo, `track-b-xbox-${theme}`);
      // By the keyboard: at the Largest size a tall object's bar is pushed to the top edge, under the top corners, where
      // a pointer can't reach its first row (see "Open" in the Track B Progress line).
      await boxBar.getByRole("button", { name: "Change a box", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menuitem", { name: "Add 1 to the top box", exact: true })).toBeVisible();
      await expectAccessible(page, testInfo, `track-b-xbox-menu-${theme}`);
    });
  }
});
