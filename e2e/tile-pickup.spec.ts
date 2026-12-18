import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, boardObjects, fakeRecognition, focusBoard, lastAnnouncement, openApp, say } from "./helpers";

/**
 * The tile mode, step O3 (roadmap 2.26): zero pairs, and moving tiles with no pointer: pick up and place with the
 * keyboard, two switches or dwell (each counting its pointer presses: none), and by voice.
 */

type Piece = { kind: "one" | "x" | "xx"; sign: "positive" | "negative"; x: number; y: number; turned: boolean };
type Mat = {
  id: string;
  type: "tiles";
  pieces: Record<string, Piece>;
  unit: number;
  size: { width: number; height: number };
};
const SHOTS = "/tmp/claude-0/s/618840262453/scratchpad/track-o";
const X = 3.6;

const mats = async (page: Page) => ((await boardObjects(page)) as unknown as Mat[]).filter((o) => o.type === "tiles");
const pieces = async (page: Page) => Object.entries((await mats(page))[0]!.pieces).map(([id, p]) => ({ id, ...p }));
const mode = (page: Page) => page.getByTestId("tile-mode");
const bank = (page: Page, kind: string, sign: "positive" | "negative" = "positive") =>
  page.getByTestId(`bank-${kind}-${sign}`);
const tileBtn = (page: Page, id: string) => mode(page).locator(`[data-tile-button="${id}"]`);
const spots = (page: Page) => page.getByTestId("tile-spot");
const removePairs = (page: Page) => page.getByTestId("remove-zero-pairs");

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

async function centre(el: Locator) {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}
async function onMat(page: Page, tx: number, ty: number) {
  const card = (await page.getByTestId("tile-card").boundingBox())!;
  const mat = (await mats(page))[0]!;
  const u = card.width / (mat.size.width / mat.unit);
  return { x: card.x + tx * u, y: card.y + ty * u };
}
/** Opens the mode with the keyboard alone: a mat is added, its bar's Edit tiles is pressed with Enter. */
async function openModeByKeyboard(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
  await page.getByRole("toolbar", { name: "Algebra tiles tools" }).getByRole("button", { name: "Edit tiles" }).focus();
  await page.keyboard.press("Enter");
  await expect(mode(page)).toBeVisible();
  await expect(page.getByTestId("tile-card").locator("..")).toHaveCSS("opacity", "1");
  await page.waitForTimeout(600);
}
async function openMode(page: Page) {
  await openApp(page);
  await addWithKeyboard(page, { kind: "Algebra tiles", x: 100, y: 100 });
  await page.getByRole("toolbar", { name: "Algebra tiles tools" }).getByRole("button", { name: "Edit tiles" }).click();
  await expect(mode(page)).toBeVisible();
  await expect(page.getByTestId("tile-card").locator("..")).toHaveCSS("opacity", "1");
  await page.waitForTimeout(600);
}

test.describe("zero pairs", () => {
  test("touching + and − tiles of one kind are outlined together; × or the dock removes them, one undo step", async ({
    page,
  }) => {
    await openMode(page);
    // Nothing to remove yet: the dock button is there but unavailable.
    await expect(removePairs(page)).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("zero-pair")).toHaveCount(0);
    await drag(page, await centre(bank(page, "x")), await onMat(page, 5, 3));
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    const [a] = await pieces(page);
    // A negative x tile far from it: not a pair that touches.
    await drag(page, await centre(bank(page, "x", "negative")), await onMat(page, 12, 9));
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    await expect(page.getByTestId("zero-pair")).toHaveCount(0);
    await expect(removePairs(page)).toHaveAttribute("aria-disabled", "true");
    // Drag it down against the first, flush: they touch.
    const neg = (await pieces(page)).find((p) => p.sign === "negative")!;
    await drag(page, await centre(tileBtn(page, neg.id)), await onMat(page, a!.x + X / 2 + 0.2, a!.y + 1.5 + 0.3));
    await expect(page.getByTestId("zero-pair")).toHaveCount(1);
    await expect(removePairs(page)).not.toHaveAttribute("aria-disabled", "true");
    const x = page.getByRole("button", { name: "Remove this zero pair" });
    await expect(x).toBeVisible();
    expect(await lastAnnouncement(page)).toMatch(/1 zero pair touching$/);
    // The × sits clear of every tile, and is a real target.
    const xb = (await x.boundingBox())!;
    for (const p of await pieces(page)) {
      const t = (await tileBtn(page, p.id).boundingBox())!;
      expect(xb.x < t.x + t.width && t.x < xb.x + xb.width && xb.y < t.y + t.height && t.y < xb.y + xb.height).toBe(
        false,
      );
    }
    expect(xb.width).toBeGreaterThanOrEqual(40);
    await page.screenshot({ path: `${SHOTS}/5-zero-pair.png` });
    await x.click();
    await expect.poll(async () => (await pieces(page)).length).toBe(0);
    expect(await lastAnnouncement(page)).toBe("Removed 1 zero pair");
    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    // The dock's button takes every highlighted pair.
    await removePairs(page).click();
    await expect.poll(async () => (await pieces(page)).length).toBe(0);
  });

  test("flipping a tile next to its twin makes a pair", async ({ page }) => {
    await openMode(page);
    await drag(page, await centre(bank(page, "one")), await onMat(page, 5, 3));
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    const [a] = await pieces(page);
    await drag(page, await centre(bank(page, "one")), await onMat(page, a!.x + 1.5 + 0.3, a!.y + 0.5));
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    await expect(page.getByTestId("zero-pair")).toHaveCount(0);
    const second = (await pieces(page)).find((p) => p.id !== a!.id)!;
    await tileBtn(page, second.id).click();
    await page.keyboard.press("f");
    await expect(page.getByTestId("zero-pair")).toHaveCount(1);
  });
});

test.describe("moving tiles with no pointer", () => {
  test("keyboard only: pick up, choose a place, put down, put back, then remove the zero pair; no pointer press", async ({
    page,
  }) => {
    await countPointerPresses(page);
    await openModeByKeyboard(page);
    // Two tiles from the tray: Enter on a tray tile adds one at the next free spot.
    await bank(page, "x").focus();
    await page.keyboard.press("Enter");
    await bank(page, "x", "negative").focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    const [plus, minus] = (await pieces(page)).sort((p, q) => (p.sign < q.sign ? 1 : -1));
    // Shift+Tab from the tray reaches the last tile; the arrow keys move between tiles.
    await bank(page, "one").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator(":focus")).toHaveAttribute("data-tile-button", /.+/);
    // Space picks it up: the places it could go are outlined and the nearest is in view.
    await tileBtn(page, minus!.id).focus();
    await page.keyboard.press("Space");
    await expect(spots(page).first()).toBeVisible();
    expect(await spots(page).count()).toBeGreaterThan(2);
    expect(await spots(page).count()).toBeLessThanOrEqual(24);
    await expect(page.locator(":focus")).toHaveAttribute("data-spot-index", "0");
    expect(await lastAnnouncement(page)).toMatch(/places|place/);
    await page.screenshot({ path: `${SHOTS}/6-pick-up-spots.png` });
    // Escape puts it back, and the mode stays open.
    await page.keyboard.press("Escape");
    await expect(spots(page)).toHaveCount(0);
    await expect(mode(page)).toBeVisible();
    const back = (await pieces(page)).find((p) => p.id === minus!.id)!;
    expect(back.x).toBeCloseTo(minus!.x, 3);
    expect(back.y).toBeCloseTo(minus!.y, 3);
    // Pick up again, step with the arrows and Tab, and put it down next to the + tile, matching sides.
    await expect(page.locator(":focus")).toHaveAttribute("data-tile-button", minus!.id);
    await page.keyboard.press("Space");
    await expect(page.locator(":focus")).toHaveAttribute("data-spot-index", "0");
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAttribute("data-spot-index", "1");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("ArrowRight");
    const want = page.getByRole("button", { name: /^Put here: next to the x tile, (above it|below it)$/ }).first();
    await want.focus();
    await page.keyboard.press("Space");
    await expect(spots(page)).toHaveCount(0);
    await expect
      .poll(async () => (await lastAnnouncement(page)).startsWith("Moved the negative x tile, next to the x tile"))
      .toBe(true);
    expect(await lastAnnouncement(page)).toMatch(/1 zero pair touching$/);
    await expect(page.getByTestId("zero-pair")).toHaveCount(1);
    const moved = (await pieces(page)).find((p) => p.id === minus!.id)!;
    expect(moved.x).toBeCloseTo(plus!.x, 2);
    expect(Math.abs(moved.y - plus!.y)).toBeCloseTo(1, 2);
    // Keys on the picked tile, then the dock's Remove zero pairs from the keyboard.
    await removePairs(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await pieces(page)).length).toBe(0);
    expect(await lastAnnouncement(page)).toBe("Removed 1 zero pair");
    expect(await presses(page)).toBe(0);
  });

  test("voice: “move the x tile next to the x squared tile” and “put the negative 1 tile on the right side”", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openMode(page);
    const talk = async (words: string) => {
      await page.keyboard.down("Shift");
      await page.keyboard.down("Space");
      await say(page, words);
      await page.keyboard.up("Space");
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
    };
    await bank(page, "xx").click();
    await bank(page, "x").click();
    await bank(page, "one", "negative").click();
    await expect.poll(async () => (await pieces(page)).length).toBe(3);
    await talk("move the x tile next to the x squared tile");
    await expect
      .poll(async () => {
        const all = await pieces(page);
        const xx = all.find((p) => p.kind === "xx")!;
        const x = all.find((p) => p.kind === "x")!;
        // Flush along a matching side: the x tile (3.6) lies along the big tile's 3.6 edge, or stands up against it.
        const flushX = Math.abs(x.x - (xx.x + X)) < 0.01 || Math.abs(x.x + (x.turned ? 1 : X) - xx.x) < 0.01;
        const flushY = Math.abs(x.y - (xx.y + X)) < 0.01 || Math.abs(x.y + (x.turned ? X : 1) - xx.y) < 0.01;
        return flushX || flushY;
      })
      .toBe(true);
    await talk("put the negative 1 tile on the right side");
    await expect.poll(async () => (await pieces(page)).find((p) => p.kind === "one")!.x).toBeGreaterThanOrEqual(9);
    // Said, and one undo step each.
    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect.poll(async () => (await pieces(page)).find((p) => p.kind === "one")!.x).toBeLessThan(9);
  });
});

/** Seeds settings before the page loads, on top of what the app saves. */
async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((values) => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":16}');
    saved.state = { ...saved.state, ...values };
    localStorage.setItem(key, JSON.stringify(saved));
  }, state);
}

/** Two switches: Space moves the ring on, Enter chooses. Nothing else is pressed in a switch test. */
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
/** Chooses one item of a group whose items are split into parts: each part is entered in turn until it is found. */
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

test.describe("moving tiles with two switches only", () => {
  test("a tile is picked up, a place chosen and the zero pair removed; no pointer press", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, { scanning: "two" });
    await countPointerPresses(page);
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("Enter");
    await choose(page, "Dock", "Tools, part 5", "Add object", "Add object", "Add object, part 2", "Algebra tiles");
    await choose(page, "Add object", "Add object, part 3", "Add the algebra tiles");
    await expect.poll(async () => (await mats(page)).length).toBe(1);
    // Edit tiles, from the bar.
    await choose(page, "Algebra tiles tools");
    await chooseInParts(page, "Edit tiles");
    await expect(mode(page)).toBeVisible();
    // In the mode: the tray's +x and −x tiles.
    await choose(page, /^Tile mode/);
    await chooseInParts(page, "Add a tile: x");
    await expect.poll(async () => (await pieces(page)).length).toBe(1);
    await choose(page, /^Tile mode/);
    await chooseInParts(page, "Add a tile: negative x");
    await expect.poll(async () => (await pieces(page)).length).toBe(2);
    // Pick up the −x tile (a tile is a button in the ring), then choose the place next to the + tile.
    await choose(page, /^Tile mode/);
    await chooseInParts(page, /^negative x tile,/);
    await expect(spots(page).first()).toBeVisible();
    await choose(page, /^Tile mode/);
    await chooseInParts(page, /^Put here: next to the x tile, (above|below) it$/);
    await expect(spots(page)).toHaveCount(0);
    await expect(page.getByTestId("zero-pair")).toHaveCount(1);
    // Remove it from the dock.
    await choose(page, /^Tile mode/);
    await chooseInParts(page, "Remove zero pairs");
    await expect.poll(async () => (await pieces(page)).length).toBe(0);
    expect(await presses(page)).toBe(0);
  });
});

test.describe("moving tiles with dwell only", () => {
  test("a tile is picked up and put down by resting on it, then the zero pair is removed; no pointer press", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seed(page, { dwell: true, dwellMs: 500, scanning: "off" });
    await countPointerPresses(page);
    await openApp(page);
    const slow = { timeout: 15_000 };
    /** Rests the pointer on something until dwell presses it: it is first taken to a quiet corner. */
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
    await rest(bank(page, "x"));
    await expect.poll(async () => (await pieces(page)).length, slow).toBe(1);
    await rest(bank(page, "x", "negative"));
    await expect.poll(async () => (await pieces(page)).length, slow).toBe(2);
    const minus = (await pieces(page)).find((p) => p.sign === "negative")!;
    // Rest on the −x tile to pick it up, then on the place beside the + tile.
    await rest(tileBtn(page, minus.id));
    await expect(spots(page).first()).toBeVisible(slow);
    await rest(page.getByRole("button", { name: /^Put here: next to the x tile, (above|below) it$/ }).first());
    await expect(spots(page)).toHaveCount(0, slow);
    await expect(page.getByTestId("zero-pair")).toHaveCount(1);
    await rest(removePairs(page));
    await expect.poll(async () => (await pieces(page)).length, slow).toBe(0);
    expect(await presses(page)).toBe(0);
  });
});
