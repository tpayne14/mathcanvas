import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  chooseTableBarItem,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openDrawers,
  selectedIds,
  chooseShape,
  openDetails,
} from "./helpers";

/**
 * MathCanvas's own board (docs/canvas-plan.md), opened with ?canvas=svg. Step 1: the empty board, pan and
 * zoom. Step 4: a saved board's objects drawn on it. Step 5: equations, graphs and geometry on it.
 */

async function openBoard(page: Page) {
  await page.goto("/?canvas=svg");
  await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled();
}

/** The view's transform: where canvas point (0, 0) is drawn on the board, and the zoom. */
async function view(page: Page): Promise<{ tx: number; ty: number; s: number }> {
  const transform = (await page.locator(".mc-view").getAttribute("transform")) ?? "";
  const [tx, ty, s] = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(transform)!.slice(1).map(Number);
  return { tx: tx!, ty: ty!, s: s! };
}

/** Where an object's drawing is on the page, without the invisible hit areas the pointer picks it by. */
async function drawnBox(page: Page, id: string) {
  return page.locator(`.mc-objects > [data-object-id="${id}"] > g`).evaluate((g) => {
    const rects = [...g.children]
      .filter((c) => (c as SVGElement).dataset.part !== "hit" && c.tagName !== "clipPath")
      .map((c) => c.getBoundingClientRect())
      .filter((b) => b.width || b.height);
    const x = Math.min(...rects.map((b) => b.left));
    const y = Math.min(...rects.map((b) => b.top));
    return {
      x,
      y,
      width: Math.max(...rects.map((b) => b.right)) - x,
      height: Math.max(...rects.map((b) => b.bottom)) - y,
    };
  });
}

const zoomPercent = (page: Page) => page.getByRole("button", { name: /^Reset zoom/ });

async function boardMiddle(page: Page) {
  const box = (await page.locator(".mc-board").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const STYLE = { stroke: "#1e1e1e", fill: null, strokeWidth: 2 };
const base = (id: string, x: number, y: number) => ({ id, position: { x, y }, rotation: 0, label: "", style: STYLE });

/** A saved board with one of every type the board draws in step 4, bottom first. */
const EVERY_TYPE = [
  { ...base("frame", 20, 40), type: "frame", label: "Group work", size: { width: 300, height: 200 } },
  {
    ...base("rect", 40, 60),
    type: "shape",
    kind: "rectangle",
    size: { width: 120, height: 80 },
    points: [],
    text: "box",
    style: { ...STYLE, fill: "#a5d8ff" },
    frameId: "frame",
  },
  { ...base("oval", 360, 60), type: "shape", kind: "ellipse", size: { width: 100, height: 60 }, points: [], text: "" },
  {
    ...base("diamond", 500, 60),
    type: "shape",
    kind: "diamond",
    size: { width: 80, height: 80 },
    points: [],
    text: "",
  },
  {
    ...base("arrow", 360, 200),
    type: "shape",
    kind: "arrow",
    size: { width: 160, height: 0 },
    points: [
      { x: 0, y: 0 },
      { x: 160, y: 0 },
    ],
    text: "",
  },
  {
    ...base("line", 360, 260),
    type: "shape",
    kind: "line",
    size: { width: 160, height: 40 },
    points: [
      { x: 0, y: 0 },
      { x: 160, y: 40 },
    ],
    text: "",
  },
  {
    ...base("pen", 40, 300),
    type: "freehand",
    size: { width: 120, height: 30 },
    points: [
      { x: 0, y: 0 },
      { x: 40, y: 30 },
      { x: 80, y: 0 },
      { x: 120, y: 30 },
    ],
  },
  { ...base("text", 200, 300), type: "text", text: "Hello\nboard", fontSize: 28 },
  { ...base("pic", 600, 200), type: "image", size: { width: 60, height: 40 }, src: PNG, alt: "A red square" },
];

/** Equations, graphs and geometry (step 5): an equation, a graph with a slider, and an empty geometry. */
const MATH = [
  { ...base("eq", 40, 40), type: "equation", latex: "x^2+1=5", fontSize: 32 },
  {
    ...base("graph", 300, 40),
    type: "graph",
    size: { width: 360, height: 360 },
    functions: [{ id: "f1", latex: "y=mx", color: "#1971c2" }],
    plotPoints: [],
    parameters: [{ name: "m", value: 1, min: -10, max: 10, step: 0.1 }],
    viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  },
  {
    ...base("geo", 40, 200),
    type: "geometry",
    size: { width: 200, height: 150 },
    unit: 40,
    center: { x: 2.5, y: 1.875 },
    background: "grid",
    geoPoints: [],
    figures: [],
  },
];

async function openSaved(page: Page, objects: readonly { id: string }[]) {
  await openBoard(page);
  const document = {
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "every-type.mathcanvas.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "mathcanvas", schemaVersion: 1, document })),
  });
  await expect(page.locator(".mc-objects > [data-object-id]")).toHaveCount(objects.length);
}

const openEveryType = (page: Page) => openSaved(page, EVERY_TYPE);

test.describe("the SVG board", () => {
  test("is the only board since 1.8: an old ?canvas= address opens it too", async ({ page }) => {
    for (const address of ["/", "/?canvas=excalidraw", "/?canvas=svg"]) {
      await page.goto(address);
      await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".excalidraw")).toHaveCount(0);
    }
  });

  test("the right-click menu opens from the keyboard too, and Escape puts the focus back", async ({
    page,
    context,
    browserName,
  }) => {
    // WebKit's Playwright can't grant clipboard access; there the menu is checked, not what's copied.
    const clipboard = browserName === "chromium";
    if (clipboard) await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openBoard(page);
    // A rectangle drawn with the tool, then focused from the keyboard.
    await chooseShape(page, "Rectangle");
    const box = (await page.locator(".mc-board").boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 320, box.y + 280, { steps: 4 });
    await page.mouse.up();
    const rect = page.locator(".mc-objects > [data-object-id]").first();
    await rect.focus();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Board" });
    await expect(menu).toBeVisible();
    // The tile row first (Left and Right move along it), then Down goes to the list.
    await expect(page.getByRole("menuitem", { name: "Duplicate", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("menuitem", { name: "Lock", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("menuitem", { name: "Copy as picture", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "Cut", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "Copy", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("menuitem", { name: "Duplicate", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(rect).toBeFocused();
    // Chosen with Enter: the selection is copied as a picture, said aloud and shown for a moment.
    await page.keyboard.press("Shift+F10");
    for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(rect).toBeFocused();
    if (!clipboard) return;
    await expect(page.getByTestId("board-notice")).toHaveText("Copied selection to clipboard as PNG");
    await expect(page.getByTestId("announcer-polite")).toHaveText(/Copied selection to clipboard as PNG/);
    const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((item) => item.types));
    expect(types).toContain("image/png");
  });

  test("Ctrl + C and Ctrl + V copy and paste the selection, a little way off; Ctrl + X cuts it", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "WebKit's Playwright can't grant clipboard access.");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openBoard(page);
    await chooseShape(page, "Rectangle");
    const box = (await page.locator(".mc-board").boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 320, box.y + 280, { steps: 4 });
    await page.mouse.up();
    const groups = page.locator(".mc-objects > [data-object-id]");
    await groups.first().focus();
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("mathcanvas/clipboard");
    await expect(page.getByTestId("announcer-polite")).toHaveText(/Copied 1 object/);
    await page.keyboard.press("ControlOrMeta+V");
    await expect(groups).toHaveCount(2);
    const at = await groups.evaluateAll((all) => all.map((g) => g.getBoundingClientRect().x));
    // The copy is the same rectangle, 24 units to the right and down, and it's what's selected now.
    expect(at[1]! - at[0]!).toBeGreaterThan(10);
    await expect(page.locator("#canvas-region .mc-selection-outline")).toHaveCount(1);
    await groups.nth(1).focus();
    await page.keyboard.press("ControlOrMeta+X");
    await expect(groups).toHaveCount(1);
    // The cut object had the focus: it stays on the board.
    await expect(page.locator(".mc-board")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(groups).toHaveCount(2);
  });

  test("the right-click menu wraps the selection in a frame, and takes everything out of it again", async ({
    page,
  }) => {
    await openBoard(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    for (const [x, y] of [
      [200, 200],
      [420, 200],
    ] as const) {
      await chooseShape(page, "Rectangle");
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 120, box.y + y + 80, { steps: 4 });
      await page.mouse.up();
    }
    // Both selected: one clicked, the other Shift-clicked.
    await page.mouse.click(box.x + 260, box.y + 240);
    await page.keyboard.down("Shift");
    await page.mouse.click(box.x + 480, box.y + 240);
    await page.keyboard.up("Shift");
    await expect(page.locator("#canvas-region .mc-selection-outline")).toHaveCount(2);
    await page.mouse.click(box.x + 260, box.y + 240, { button: "right" });
    await page.getByRole("menuitem", { name: "Put in a new frame" }).click();
    await expect(page.getByTestId("announcer-polite")).toHaveText(/^Put 2 objects in a new frame, Frame 1/);
    const frame = page.locator('.mc-objects > [data-object-type="frame"]');
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAccessibleDescription(/Holds 2 objects/);
    // The new frame is what's selected: its menu takes both out again, and one undo puts them back.
    await frame.focus();
    await page.keyboard.press("Shift+F10");
    await page.getByRole("menuitem", { name: "Take everything out of the frame" }).click();
    await expect(page.getByTestId("announcer-polite")).toHaveText(/^Took 2 objects out of Frame 1/);
    await expect(frame).toHaveAccessibleDescription(/Nothing in it yet/);
  });

  test("the Highlighter draws a wide, see-through stroke over anything, in its own color (the owner's request)", async ({
    page,
  }) => {
    await openDrawers(page);
    await openBoard(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    // H picks it; its style bar starts on yellow, with marker colors.
    await page.locator(".mc-board").focus();
    await page.keyboard.press("h");
    await expect(page.getByRole("button", { name: "Highlighter", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const bar = page.getByRole("group", { name: "Highlighter style" });
    await expect(bar.getByRole("button", { name: "medium yellow" })).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(box.x + 200, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 500, box.y + 300, { steps: 10 });
    await page.mouse.up();
    const highlight = page.locator('.mc-objects [data-part="highlight"]');
    await expect(highlight).toHaveCount(1);
    await expect(highlight).toHaveAttribute("fill", "#ffd43b");
    await expect(highlight).toHaveAttribute("fill-opacity", "0.4");
    expect(await highlight.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("multiply");
    // Wide: medium is 15 units across (the pen's 6.4).
    expect((await highlight.boundingBox())!.height).toBeGreaterThan(13);
    await expect(page.locator("#outline-region [role=option]").first()).toHaveAccessibleName(/^Highlight 1/);

    // The pen keeps its own color: black.
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await expect(page.getByRole("group", { name: "Pen style" }).getByRole("button", { name: "black" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The Eraser takes highlights, by their width: 16 above its middle line reaches its edge (7.5 from the
    // line) with the ring (10), where a pen stroke's (3.2) would be out of reach.
    await page.getByRole("button", { name: "Eraser" }).click();
    await page.mouse.move(box.x + 350, box.y + 300 - 16);
    await page.mouse.down();
    await page.mouse.move(box.x + 360, box.y + 300 - 16, { steps: 3 });
    await page.mouse.up();
    await expect(highlight).toHaveCount(0);
  });

  test("the Eraser takes away the pen drawings a drag goes over, in one undo step, and nothing else", async ({
    page,
  }) => {
    await openBoard(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    // Three pen strokes, up and down, and a rectangle under the second.
    await chooseShape(page, "Rectangle");
    await page.mouse.move(box.x + 320, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 420, box.y + 280, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    for (const x of [150, 350, 550]) {
      await page.mouse.move(box.x + x, box.y + 180);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 5, box.y + 300, { steps: 6 });
      await page.mouse.up();
    }
    const groups = page.locator(".mc-objects > [data-object-id]");
    await expect(groups).toHaveCount(4);
    // Across the first two strokes and the rectangle, not the third stroke: only the strokes go.
    await page.getByRole("button", { name: "Eraser" }).click();
    await page.mouse.move(box.x + 120, box.y + 240);
    // A ring shows where the eraser is, in place of the pointer (the owner's report: nothing showed).
    const ring = page.locator(".mc-eraser-ring");
    await expect(ring).toBeVisible();
    const r = (await ring.boundingBox())!;
    expect(Math.abs(r.x + r.width / 2 - (box.x + 120))).toBeLessThan(2);
    expect(Math.abs(r.y + r.height / 2 - (box.y + 240))).toBeLessThan(2);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 240, { steps: 6 });
    await expect(ring).toBeVisible();
    await expect(page.locator(".mc-objects > [data-erasing]")).toHaveCount(1);
    await page.mouse.move(box.x + 450, box.y + 240, { steps: 50 });
    await page.mouse.up();
    await expect(groups).toHaveCount(2);
    await expect(
      page.locator(".mc-objects > [data-object-id] rect, .mc-objects > [data-object-id] path"),
    ).not.toHaveCount(0);
    await expect(page.locator(".mc-objects > [data-erasing]")).toHaveCount(0);
    await page.locator(".mc-board").focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(groups).toHaveCount(4);
    // It takes what its ring touches: passing 8 pixels beside the third stroke takes it.
    await page.getByRole("button", { name: "Eraser" }).click();
    await page.mouse.move(box.x + 555 + 8, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 555 + 8, box.y + 280, { steps: 8 });
    await page.mouse.up();
    await expect(groups).toHaveCount(3);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(groups).toHaveCount(4);
    // Only what's drawn under the ring, exactly (the owner's report): 16 pixels from the stroke's middle line,
    // its edge (4 from the line) is out of the ring's reach, though inside the wider area that picks it.
    await page.getByRole("button", { name: "Eraser" }).click();
    await page.mouse.move(box.x + 552.5 + 16, box.y + 220);
    await page.mouse.down();
    await page.mouse.move(box.x + 552.5 + 16, box.y + 260, { steps: 8 });
    await expect(page.locator(".mc-objects > [data-erasing]")).toHaveCount(0);
    await page.mouse.up();
    await expect(groups).toHaveCount(4);
    // With another tool, no ring.
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await expect(ring).toBeHidden();

    // Two fingers move the board, and erase nothing the first one went over (the owner's report).
    await page.getByRole("button", { name: "Eraser" }).click();
    await page.locator(".mc-board").evaluate((el, b) => {
      const at = (id: number, type: string, x: number, y: number) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: "touch",
            clientX: b.x + x,
            clientY: b.y + y,
            bubbles: true,
          }),
        );
      at(11, "pointerdown", 120, 240);
      for (let x = 130; x <= 200; x += 10) at(11, "pointermove", x, 240);
      at(12, "pointerdown", 200, 400);
      at(11, "pointermove", 260, 260);
      at(12, "pointermove", 260, 420);
      at(11, "pointerup", 260, 260);
      at(12, "pointerup", 260, 420);
    }, box);
    await expect(page.locator(".mc-objects > [data-erasing]")).toHaveCount(0);
    await expect(groups).toHaveCount(4);
  });

  test("the board itself shows no focus outline when a tool is used, only when the keyboard brings the focus", async ({
    page,
  }) => {
    await openBoard(page);
    const board = page.locator(".mc-board");
    const outline = () => board.evaluate((el) => getComputedStyle(el).outlineStyle);
    // A tool chosen with its letter, then the board clicked: focused, but no outline round the whole board.
    await chooseShape(page, "Rectangle");
    await page.keyboard.press("o");
    const box = (await board.boundingBox())!;
    await page.mouse.click(box.x + 300, box.y + 300);
    await expect(board).toBeFocused();
    expect(await outline()).toBe("none");
    // Reached with Shift + F6 (back from the toolbar), it shows where the keyboard is.
    await page.getByRole("button", { name: "Select", exact: true }).first().focus();
    await expect(async () => {
      await page.keyboard.press("Shift+F6");
      await expect(board).toBeFocused({ timeout: 500 });
    }).toPass();
    await expect.poll(outline).toBe("solid");
    // A click on the board, which already has the focus, takes it away (the owner's report).
    await page.mouse.click(box.x + 300, box.y + 300);
    await expect.poll(outline).toBe("none");
    // Enter that finishes something and hands the focus back to the board isn't the keyboard bringing it.
    await page.getByRole("button", { name: "Select", exact: true }).first().focus();
    await page.keyboard.press("Enter");
    await board.focus();
    await page.waitForTimeout(100);
    expect(await outline()).toBe("none");
  });

  test("Alt + = writes a formula in text, as in Word, shown on a light blue highlight and said as words", async ({
    page,
    context,
    browserName,
  }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    const box = (await page.locator(".mc-board").boundingBox())!;
    await page.mouse.click(box.x + 200, box.y + 300);
    await page.keyboard.type("Area is ");
    await page.keyboard.press("Alt+Equal");
    const formula = page.locator(".mc-rich-text-editor math-field");
    await expect(formula).toBeFocused();
    await page.keyboard.type("x^2");
    // The right arrow at its end goes back to the text after it, as in Word.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(formula).not.toBeFocused();
    await page.keyboard.type(" cm");
    await page.keyboard.press("Escape");
    await expect
      .poll(async () =>
        page.evaluate(() => {
          type Doc = { order: string[]; objects: Record<string, { text?: string }> };
          const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): { doc: Doc } } } } })
            .__mathcanvas;
          const { doc } = hook.workspace.store.getState();
          return doc.objects[doc.order[0]!]?.text;
        }),
      )
      .toBe("Area is \\(x^2\\) cm");
    // On the board the formula is typeset on its highlight; the outline says it as words.
    const shown = page.locator(".mc-board-html > .mc-text-math .mc-inline-math");
    await expect(shown).toHaveCount(1);
    expect(await shown.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
    await expect(page.locator(".mc-objects > [data-object-type=text]")).toHaveAccessibleDescription(
      /Area is x squared cm/,
    );
    // Editing it again shows the formula in its field, and leaving it as it was changes nothing.
    await page.locator(".mc-objects > [data-object-type=text]").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".mc-rich-text-editor math-field")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(shown).toHaveCount(1);

    // The formula can be edited again (the owner's request): an arrow key beside it goes into it...
    const docText = () =>
      page.evaluate(() => {
        type Doc = { order: string[]; objects: Record<string, { text?: string }> };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): { doc: Doc } } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.objects[doc.order[0]!]?.text;
      });
    await page.locator(".mc-objects > [data-object-type=text]").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".mc-rich-text-editor")).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
    await expect(formula).not.toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(formula).toBeFocused();
    await page.keyboard.type("+1");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.poll(docText).toBe("Area is \\(x^2+1\\) cm");
    // ...and a double-click on it on the board starts editing in it.
    const f = (await shown.boundingBox())!;
    await page.mouse.dblclick(f.x + f.width / 2, f.y + f.height / 2);
    await expect(formula).toBeFocused();
    await page.keyboard.type("0");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.poll(docText).toBe("Area is \\(x^2+10\\) cm");

    // Copied as a picture, the words and the formula are both in it.
    if (browserName === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.locator(".mc-objects > [data-object-type=text]").focus();
      await page.keyboard.press("Shift+F10");
      await page.getByRole("menuitem", { name: "Copy as picture" }).click();
      await expect(page.getByTestId("board-notice")).toHaveText(/Copied selection to clipboard as PNG/);
      const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((item) => item.types));
      expect(types).toContain("image/png");
    }
  });

  test("a click inside a formula in text puts the cursor where it was clicked", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Text", exact: true }).click();
    const box = (await page.locator(".mc-board").boundingBox())!;
    await page.mouse.click(box.x + 200, box.y + 300);
    await page.keyboard.type("Sum ");
    await page.keyboard.press("Alt+Equal");
    const formula = page.locator(".mc-rich-text-editor math-field");
    await expect(formula).toBeFocused();
    await page.keyboard.type("1+2+3+4+5+6");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(formula).not.toBeFocused();
    // The key hint names the key that started the formula.
    await expect(page.getByTestId("key-hint")).toContainText("Alt+=");
    const f = (await formula.boundingBox())!;
    const value = () => formula.evaluate((el) => (el as unknown as { value: string }).value);
    // Near the start, then near the end: the character typed next goes there, not always at the end.
    await page.mouse.click(f.x + f.width * 0.1, f.y + f.height / 2);
    await expect(formula).toBeFocused();
    await page.keyboard.type("A");
    expect((await value()).indexOf("A")).toBeLessThanOrEqual(2);
    await page.mouse.click(f.x + f.width * 0.9, f.y + f.height / 2);
    await page.keyboard.type("B");
    const typed = await value();
    expect(typed.indexOf("B")).toBeGreaterThan(typed.indexOf("A") + 6);
    expect(typed.indexOf("B")).toBeLessThan(typed.length - 2);
  });

  test("a click on the selected object picks the one behind it there; a double-click still edits the front one", async ({
    page,
  }) => {
    await openBoard(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    // Two filled-in boxes overlapping: the second drawn is in front.
    for (const x of [200, 260]) {
      await chooseShape(page, "Rectangle");
      await page.mouse.move(box.x + x, box.y + 200);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 150, box.y + 300, { steps: 4 });
      await page.mouse.up();
    }
    const ids = await page
      .locator(".mc-objects > [data-object-id]")
      .evaluateAll((gs) => gs.map((g) => g.getAttribute("data-object-id")!));
    const selected = () =>
      page.evaluate(() => {
        const hook = (
          window as unknown as { __mathcanvas: { workspace: { store: { getState(): { selection: string[] } } } } }
        ).__mathcanvas;
        return hook.workspace.store.getState().selection;
      });
    // Where they overlap: inside both.
    const spot = { x: box.x + 300, y: box.y + 250 };
    await expect.poll(selected).toEqual([ids[1]]);
    await page.mouse.click(spot.x, spot.y);
    await expect.poll(selected).toEqual([ids[0]]);
    // Clicked again, the one in front again: clicks there go round the objects under the pointer.
    await page.mouse.click(spot.x, spot.y);
    await page.waitForTimeout(500);
    expect(await selected()).toEqual([ids[1]]);
    // With the front one selected, a double-click edits it, not the one behind.
    await page.mouse.click(box.x + 390, box.y + 250);
    await expect.poll(selected).toEqual([ids[1]]);
    await page.mouse.dblclick(spot.x, spot.y);
    await expect(page.getByRole("textbox", { name: /^Text in Rectangle 2/ })).toBeVisible();
  });

  test("only Select and Move edit what's double-clicked (the owner's request)", async ({ page }) => {
    const graph = {
      ...base("graph", 100, 100),
      type: "graph",
      size: { width: 300, height: 300 },
      functions: [{ id: "f1", latex: "y=x", color: "#1971c2" }],
      plotPoints: [],
      parameters: [],
      viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    };
    const text = { ...base("words", 600, 150), type: "text", text: "Hello", fontSize: 28 };
    await openSaved(page, [graph, text]);
    const g = (await page.locator('.mc-board-html > [data-object-id="graph"]').boundingBox())!;
    const t = (await page.locator('.mc-objects > [data-object-id="words"]').boundingBox())!;
    const onGraph = { x: g.x + g.width * 0.25, y: g.y + g.height * 0.25 };
    const onText = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
    const graphEditor = page.getByTestId("graph-edit");
    const textEditor = page.locator(".mc-text-editor");

    // With Move, a double-click edits what it's on, as with Select.
    await page.getByRole("button", { name: "Move", exact: true }).click();
    await page.mouse.dblclick(onText.x, onText.y);
    await expect(textEditor).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(textEditor).toHaveCount(0);
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.mouse.dblclick(onGraph.x, onGraph.y);
    await expect(graphEditor).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(graphEditor).toHaveCount(0);

    // With any other tool in hand, a double-click edits nothing: not what's under it (the Eraser), and not the
    // shape a drawing tool's first press drew before going back to Select (Rectangle, Line).
    for (const tool of ["Eraser", "Rectangle", "Line", "Pen"]) {
      for (const spot of [onGraph, onText]) {
        if (tool === "Rectangle" || tool === "Line") await chooseShape(page, tool);
        else await page.getByRole("button", { name: tool, exact: true }).click();
        await page.mouse.dblclick(spot.x, spot.y);
        await page.waitForTimeout(300);
        await expect(graphEditor, tool).toHaveCount(0);
        await expect(textEditor, tool).toHaveCount(0);
        await page.keyboard.press("Escape");
      }
    }
  });

  test("a moved object lines up with another when very close, with a dashed guide only then (the owner's request)", async ({
    page,
  }) => {
    const rect = (id: string, x: number, y: number, width: number) => ({
      ...base(id, x, y),
      type: "shape",
      kind: "rectangle",
      size: { width, height: 60 },
      points: [],
      text: "",
    });
    // And a pen drawing, level, its top at y = 500.
    const pen = {
      ...base("pen", 300, 500),
      type: "freehand",
      size: { width: 200, height: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
    };
    await openSaved(page, [rect("a", 100, 100, 100), rect("b", 400, 300, 80), pen]);
    await expect.poll(async () => (await view(page)).tx).not.toBe(0);
    const v = await view(page);
    const board = (await page.locator(".mc-board").boundingBox())!;
    const at = (x: number, y: number) => ({ x: board.x + v.tx + x * v.s, y: board.y + v.ty + y * v.s });
    const position = (id: string) =>
      page.evaluate((id) => {
        type State = { doc: { objects: Record<string, { position: { x: number; y: number } }> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        return hook.workspace.store.getState().doc.objects[id]!.position;
      }, id);
    const guides = page.locator(".mc-align-guide");

    // b's top dragged to 3 units below a's: it snaps level with it, and a guide shows while it's held.
    const grab = at(440, 302);
    await page.mouse.click(grab.x, grab.y);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    const far = at(440 + 100, 302 - 120);
    await page.mouse.move(far.x, far.y, { steps: 5 });
    await expect(guides).toHaveCount(0);
    const near = at(440 + 150, 302 - 197);
    await page.mouse.move(near.x, near.y, { steps: 5 });
    await expect(guides).not.toHaveCount(0);
    await page.mouse.up();
    await expect(guides).toHaveCount(0);
    await expect.poll(() => position("b")).toEqual({ x: 550, y: 100 });

    // Brought 3 units from the pen drawing's line: drawings aren't lined up with (the owner's request).
    const again = at(590, 102);
    await page.mouse.move(again.x, again.y);
    await page.mouse.down();
    const byPen = at(590, 102 + 403);
    await page.mouse.move(byPen.x, byPen.y, { steps: 6 });
    await expect(guides).toHaveCount(0);
    await page.mouse.up();
    await expect.poll(() => position("b")).toEqual({ x: 550, y: 503 });
  });

  test("while a graph is edited, what's drawn over it doesn't take the pointer (the owner's report)", async ({
    page,
  }) => {
    const graph = {
      ...base("graph", 100, 100),
      type: "graph",
      size: { width: 300, height: 300 },
      functions: [{ id: "f1", latex: "y=x", color: "#1971c2" }],
      plotPoints: [],
      parameters: [],
      viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    };
    // A pen stroke drawn across the graph, after it: drawn above it.
    const pen = {
      ...base("pen", 120, 250),
      type: "freehand",
      size: { width: 260, height: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 260, y: 0 },
      ],
    };
    await openSaved(page, [graph, pen]);
    await expect(page.locator('.mc-view-top [data-object-id="pen"]')).toHaveCount(1);
    const state = () =>
      page.evaluate(() => {
        type O = { position: { x: number; y: number }; viewport?: { xMin: number } };
        type State = { doc: { objects: Record<string, O> }; selection: string[] };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc, selection } = hook.workspace.store.getState();
        return { pen: doc.objects.pen!.position, xMin: doc.objects.graph!.viewport!.xMin, selection };
      });
    const g = (await page.locator('.mc-board-html > [data-object-id="graph"]').boundingBox())!;
    await page.mouse.dblclick(g.x + g.width * 0.25, g.y + g.height * 0.25);
    await expect(page.locator(".mc-embed").first()).toHaveClass(/mc-embed-live/);

    // A drag starting on the stroke moves the graph's view, not the stroke, and doesn't select it.
    const on = (await page.locator('.mc-view-top [data-object-id="pen"]').boundingBox())!;
    const from = { x: on.x + on.width / 2, y: on.y + on.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await state()).xMin).toBeLessThan(-10);
    const now = await state();
    expect(now.pen).toEqual({ x: 120, y: 250 });
    expect(now.selection).not.toContain("pen");

    // Once editing ends, the stroke is picked as usual.
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-embed").first()).not.toHaveClass(/mc-embed-live/);
    await page.keyboard.press("Escape");
    await page.mouse.click(from.x, from.y);
    await expect.poll(async () => (await state()).selection).toEqual(["pen"]);
  });

  test("the zoom buttons change the percentage", async ({ page }) => {
    await openBoard(page);
    await expect(zoomPercent(page)).toContainText("100%");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoomPercent(page)).toContainText("125%");
    await expect.poll(async () => (await view(page)).s).toBeCloseTo(1.25);
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(zoomPercent(page)).toContainText("80%");
    await zoomPercent(page).click();
    await expect(zoomPercent(page)).toContainText("100%");
  });

  test("Ctrl + scroll zooms around the pointer; scrolling pans", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(0, 120);
    await expect.poll(async () => (await view(page)).ty).toBe(-120);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect(zoomPercent(page)).toContainText("122%");
    // The point under the pointer stayed under it.
    const v = await view(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    const local = { x: middle.x - box.x, y: middle.y - box.y };
    expect((local.y - v.ty) / v.s).toBeCloseTo(local.y + 120, 3);
    expect((local.x - v.tx) / v.s).toBeCloseTo(local.x, 3);
  });

  test("dragging the empty board with the Hand tool pans it", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Move", exact: true }).click();
    const middle = await boardMiddle(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x + 80, middle.y + 40, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => view(page)).toEqual({ tx: 80, ty: 40, s: 1 });
  });

  test("Shift + F6 from the toolbar reaches the board, and arrow keys pan it", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("navigation", { name: "Tools" }).getByRole("button").first().focus();
    await page.keyboard.press("Shift+F6");
    await expect(page.locator(".mc-board")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => view(page)).toEqual({ tx: -60, ty: -240, s: 1 });
  });

  test("two fingers pinch to zoom around them", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    const board = page.locator(".mc-board");
    const touch = (type: string, pointerId: number, dx: number) =>
      board.dispatchEvent(type, {
        pointerId,
        pointerType: "touch",
        isPrimary: pointerId === 1,
        bubbles: true,
        cancelable: true,
        clientX: middle.x + dx,
        clientY: middle.y,
      });
    await touch("pointerdown", 1, -100);
    await touch("pointerdown", 2, 100);
    for (const spread of [130, 160, 200, 250, 300]) {
      await touch("pointermove", 1, -spread);
      await touch("pointermove", 2, spread);
      // The board follows the fingers once a frame, as they move over several.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    }
    await touch("pointerup", 1, -300);
    await touch("pointerup", 2, 300);
    // Zooming starts past the threshold (260 pixels apart) and follows the fingers from there: 600 / 260.
    await expect(zoomPercent(page)).toContainText("231%");
    const v = await view(page);
    const box = (await board.boundingBox())!;
    const local = { x: middle.x - box.x, y: middle.y - box.y };
    expect((local.x - v.tx) / v.s).toBeCloseTo(local.x, 3);
    expect((local.y - v.ty) / v.s).toBeCloseTo(local.y, 3);
  });

  test("a fast two-finger drag pans without zooming (the owner's report)", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    const before = await view(page);
    // Both fingers move 400 pixels right in big steps, each finger's move arriving on its own, with nothing
    // drawn in between: from one finger's new place and the other's old one, the spacing looks 60 pixels off.
    await page.locator(".mc-board").evaluate((el, m) => {
      const touch = (type: string, pointerId: number, x: number) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            pointerId,
            pointerType: "touch",
            isPrimary: pointerId === 1,
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: m.y,
          }),
        );
      touch("pointerdown", 1, m.x - 100);
      touch("pointerdown", 2, m.x + 100);
      for (let dx = 60; dx <= 360; dx += 60) {
        touch("pointermove", 1, m.x - 100 + dx);
        touch("pointermove", 2, m.x + 100 + dx);
      }
      touch("pointerup", 1, m.x - 100 + 360);
      touch("pointerup", 2, m.x + 100 + 360);
    }, middle);
    await expect.poll(async () => (await view(page)).tx).toBe(before.tx + 360);
    expect(await view(page)).toEqual({ tx: before.tx + 360, ty: before.ty, s: before.s });
    await expect(zoomPercent(page)).toContainText("100%");
  });

  test("draws a saved board's objects in order, each visible where it belongs", async ({ page }) => {
    await openEveryType(page);
    const groups = page.locator(".mc-objects > [data-object-id]");
    expect(await groups.evaluateAll((gs) => gs.map((g) => g.getAttribute("data-object-id")))).toEqual(
      EVERY_TYPE.map((o) => o.id),
    );
    for (const { id } of EVERY_TYPE) await expect(page.locator(`[data-object-id="${id}"]`)).toBeVisible();

    // Opening a file fits it in view (now that the board can). Each object is drawn at its place: canvas
    // point (x, y) is at (tx + x s, ty + y s) on the board.
    const board = (await page.locator(".mc-board").boundingBox())!;
    await expect.poll(async () => (await view(page)).tx).not.toBe(0);
    const v = await view(page);
    expect(v.s).toBeLessThanOrEqual(1);
    const oval = (await page.locator('[data-object-id="oval"]').boundingBox())!;
    // Less half its outline, which is drawn 8 units thick for Medium.
    expect(oval.x - board.x).toBeCloseTo(v.tx + (360 - 4) * v.s, 0);
    expect(oval.width).toBeCloseTo((100 + 8) * v.s, 0);
    // The rectangle is on top of its frame where it's drawn: its fill is what's under its middle.
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-object-id]")?.getAttribute("data-object-id"),
      { x: board.x + v.tx + 100 * v.s, y: board.y + v.ty + 100 * v.s },
    );
    expect(hit).toBe("rect");
    await expect(page.locator('[data-object-id="arrow"] [data-part="arrowhead"]')).toBeVisible();
    await expect(page.locator('[data-object-id="frame"] [data-part="name"]')).toHaveText("Group work");
    await expect(page.locator('[data-object-id="text"] tspan')).toHaveText(["Hello", "board"]);
    // Board text is in the student's font setting (Atkinson Hyperlegible by default), not Excalidraw's Nunito.
    const font = await page.locator('[data-object-id="text"] text').evaluate((t) => getComputedStyle(t).fontFamily);
    expect(font).toContain("Atkinson Hyperlegible");
    const picture = (await page.locator('[data-object-id="pic"] image').boundingBox())!;
    expect(picture.width).toBeCloseTo(60 * v.s, 0);

    // Fit all brings everything into view, at most at 100%.
    await page.mouse.move(board.x + board.width / 2, board.y + board.height / 2);
    await page.mouse.wheel(3000, 2000);
    await expect.poll(async () => (await view(page)).tx).toBeCloseTo(v.tx - 3000);
    await page.getByRole("button", { name: /^Fit all/ }).click();
    await expect.poll(async () => (await view(page)).s).toBeLessThanOrEqual(1);
    await expect
      .poll(async () => {
        const all = (await page.locator(".mc-view .mc-objects").boundingBox())!;
        return (
          all.x >= board.x &&
          all.y >= board.y &&
          all.x + all.width <= board.x + board.width + 1 &&
          all.y + all.height <= board.y + board.height + 1
        );
      })
      .toBe(true);
  });

  test("equations, graphs and geometry show at their place after panning and zooming", async ({ page }) => {
    await openSaved(page, MATH);
    const layer = page.locator(".mc-board-html");
    const glyphs = layer.locator('[data-object-id="eq"] .ML__latex');
    const plot = layer.locator('[data-object-id="graph"] .mc-graph svg').first();
    const slider = layer.locator('[data-object-id="graph"] input[data-parameter="m"]');
    await expect(glyphs).toBeVisible();
    await expect(plot).toBeVisible();
    await expect(slider).toBeVisible();
    await expect(page.locator('[data-object-id="geo"] [data-testid="geometry-view"]')).toBeVisible();
    // The math is hidden from screen readers; each object's group in the SVG has its name.
    await expect(page.locator('.mc-objects > [data-object-id="eq"]')).toHaveAccessibleName(/x squared plus 1 equals 5/);

    /** Each object's HTML (or nested drawing) sits on its SVG group's box, to the pixel. */
    async function expectInPlace() {
      for (const [id, part] of [
        ["eq", layer.locator('[data-object-id="eq"]')],
        ["graph", layer.locator('[data-object-id="graph"]')],
        ["geo", page.locator('[data-object-id="geo"] [data-testid="geometry-view"]')],
      ] as const) {
        const box = id === "geo" ? null : page.locator(`.mc-objects > [data-object-id="${id}"] [data-part="box"]`);
        const target = (await (box ?? page.locator(`.mc-objects > [data-object-id="${id}"] > g`)).boundingBox())!;
        const drawn = (await part.boundingBox())!;
        for (const k of ["x", "y", "width", "height"] as const)
          expect(drawn[k], `${id} ${k}`).toBeCloseTo(target[k], 0);
      }
    }
    await expectInPlace();
    const before = (await glyphs.boundingBox())!;

    // Pan by scrolling, then zoom in around the middle with Ctrl + scroll.
    const middle = await boardMiddle(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(120, 80);
    await expect.poll(async () => (await glyphs.boundingBox())!.x).toBeCloseTo(before.x - 120, 0);
    await expectInPlace();
    const s = (await view(page)).s;
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -300);
    await page.keyboard.up("Control");
    await expect.poll(async () => (await view(page)).s).toBeGreaterThan(s * 1.2);
    await expect.poll(async () => (await glyphs.boundingBox())!.width).toBeGreaterThan(before.width * 1.2);
    await expectInPlace();

    // The slider still works on the zoomed board, and moving it is one undoable change.
    const track = (await slider.boundingBox())!;
    await page.mouse.click(track.x + track.width - 2, track.y + track.height / 2);
    await expect(layer.locator('[data-object-id="graph"] input[data-parameter-value="m"]')).toHaveValue("10");
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(layer.locator('[data-object-id="graph"] input[data-parameter-value="m"]')).toHaveValue("1");
  });

  test("Select picks objects by pointer: click, Shift + click, a Shift + drag box, Ctrl + A, Escape", async ({
    page,
  }, testInfo) => {
    await openEveryType(page);
    const board = (await page.locator(".mc-board").boundingBox())!;
    await expect.poll(async () => (await view(page)).tx).not.toBe(0);
    const v = await view(page);
    const at = (x: number, y: number) => ({ x: board.x + v.tx + x * v.s, y: board.y + v.ty + y * v.s });
    const outlined = () =>
      page
        .locator(".mc-selection-outline")
        .evaluateAll((els) => els.map((el) => (el as SVGElement).dataset.selectedId));
    const selected = { toHaveCount: (n: number) => expect.poll(async () => (await selectedIds(page)).length).toBe(n) };

    // The middle of the unfilled oval (360, 60, 100 by 60) picks it; so does the line, near but not on it.
    let p = at(410, 90);
    await page.mouse.click(p.x, p.y);
    await expect.poll(outlined).toEqual(["oval"]);
    await selected.toHaveCount(1);
    p = at(440, 280);
    await page.mouse.click(p.x, p.y + 5);
    await expect.poll(outlined).toEqual(["line"]);
    // Shift + click adds the picture; a click on the empty board clears.
    p = at(630, 220);
    await page.keyboard.down("Shift");
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up("Shift");
    await expect.poll(outlined).toEqual(["line", "pic"]);
    await selected.toHaveCount(2);
    p = at(700, 20);
    await page.mouse.click(p.x, p.y);
    await expect.poll(outlined).toEqual([]);

    // Shift + drag a box around the pen stroke and the text (40 to 300 across, 300 to 370 down).
    const a = at(30, 290);
    const b = at(330, 380);
    await page.keyboard.down("Shift");
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await expect(page.locator(".mc-select-box")).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await expect.poll(outlined).toEqual(["pen", "text"]);
    await expect(page.locator(".mc-select-box")).toBeHidden();

    // Ctrl + A on the board picks everything; Escape clears it.
    await page.keyboard.press("ControlOrMeta+A");
    await expect.poll(async () => (await outlined()).length).toBe(EVERY_TYPE.length);
    await page.keyboard.press("Escape");
    await expect.poll(outlined).toEqual([]);
    await expectAccessible(page, testInfo, "svg-board-selected");
  });

  test("dragging moves the selection in one undoable step; arrow keys move the focused object", async ({ page }) => {
    await openEveryType(page);
    await expect.poll(async () => (await view(page)).tx).not.toBe(0);
    const v = await view(page);
    const board = (await page.locator(".mc-board").boundingBox())!;
    const at = (x: number, y: number) => ({ x: board.x + v.tx + x * v.s, y: board.y + v.ty + y * v.s });
    const position = (id: string) =>
      page.evaluate((id) => {
        type State = { doc: { objects: Record<string, { position: { x: number; y: number } }> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        return hook.workspace.store.getState().doc.objects[id]!.position;
      }, id);

    // Drag the oval (360, 60) by 100 board units across and 50 down.
    const from = at(410, 90);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 50 * v.s, from.y + 25 * v.s, { steps: 4 });
    await page.mouse.move(from.x + 100 * v.s, from.y + 50 * v.s, { steps: 4 });
    // The preview moves it on the board before anything is saved.
    expect(await position("oval")).toEqual({ x: 360, y: 60 });
    await page.mouse.up();
    await expect.poll(() => position("oval")).toEqual({ x: 460, y: 110 });
    expect(await lastAnnouncement(page)).toBe("Moved Oval");
    await expect(page.locator('.mc-objects > [data-object-id="oval"]')).not.toHaveAttribute("transform");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(() => position("oval")).toEqual({ x: 360, y: 60 });

    // Arrow keys move the focused object: 10 units, 50 with Shift, one undo step for the run.
    await page.locator('.mc-objects > [data-object-id="pic"]').focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => position("pic")).toEqual({ x: 620, y: 250 });
    expect(await lastAnnouncement(page)).toMatch(/^Moved /);
    await expect(page.locator('.mc-objects > [data-object-id="pic"]')).toBeFocused();
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(() => position("pic")).toEqual({ x: 600, y: 200 });
  });

  test("resize handles keep their size at every Button size and zoom; resize and rotate are one step each", async ({
    page,
  }) => {
    await openEveryType(page);
    await expect.poll(async () => (await view(page)).tx).not.toBe(0);
    const size = (id: string) =>
      page.evaluate((id) => {
        type O = { position: { x: number; y: number }; size?: { width: number; height: number }; rotation: number };
        type State = { doc: { objects: Record<string, O> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        return hook.workspace.store.getState().doc.objects[id]!;
      }, id);
    await page.locator('.mc-objects > [data-object-id="oval"]').focus();
    const targets = page.locator(".mc-handles .mc-handle-target");
    const radius = async () => Number(await targets.first().getAttribute("r"));

    // Compact (40), Accessible (56) and Largest (64): the handles grow with the setting, never under 44 (touch).
    for (const [targets_, r] of [
      ["compact", 22],
      ["accessible", 28],
      ["largest", 32],
    ] as const) {
      await page.evaluate((t) => (document.documentElement.dataset.targets = t), targets_);
      await page.locator(".mc-board").focus();
      await page.locator('.mc-objects > [data-object-id="oval"]').focus();
      await expect.poll(radius).toBe(r);
    }
    await page.evaluate(() => (document.documentElement.dataset.targets = "compact"));

    // At 25% the 100 by 60 oval is small on screen, but its handles stay on its corners (the owner's request).
    await zoomPercent(page).click();
    for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Zoom out" }).click();
    await page.locator('.mc-objects > [data-object-id="oval"]').focus();
    await expect(page.locator('.mc-handles [data-board-handle="2"]')).toHaveCount(1);
    for (let i = 0; i < 14; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    await page.locator('.mc-objects > [data-object-id="oval"]').focus();
    await expect(page.locator('.mc-handles [data-board-handle="2"]')).toHaveCount(1);
    expect(await radius()).toBe(22);

    // At 100% (focusing the oval brings it into view), drag the bottom-right corner: one step, "Resized Oval".
    await zoomPercent(page).click();
    await page.locator(".mc-board").focus();
    await page.locator('.mc-objects > [data-object-id="oval"]').focus();
    await expect(page.locator('.mc-handles [data-board-handle="2"]')).toHaveCount(1);
    const before = await size("oval");
    const cornerTarget = page.locator('.mc-handles [data-board-handle="2"] .mc-handle-target');
    await expect(cornerTarget).toBeVisible();
    const corner = (await cornerTarget.boundingBox())!;
    const c = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 30, c.y + 20, { steps: 5 });
    // The handles stay visible while it's resized, the dragged one under the pointer (the owner's request).
    const dragged = page.locator('.mc-handles [data-board-handle="2"] .mc-handle-dot');
    await expect(dragged).toBeVisible();
    const during = (await dragged.boundingBox())!;
    expect(Math.abs(during.x + during.width / 2 - (c.x + 30))).toBeLessThan(6);
    await expect(page.locator(".mc-handles .mc-handle-dot")).toHaveCount(5);
    await page.mouse.up();
    await expect.poll(async () => (await size("oval")).size!.width).toBeGreaterThan(before.size!.width + 10);
    expect(await lastAnnouncement(page)).toMatch(/^Resized Oval/);
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await size("oval")).size).toEqual(before.size);

    // Drag the rotation handle a quarter turn: one step, "Rotated Oval". (Panned down first, so the handle
    // above the oval is on the board.)
    const middleOfBoard = await boardMiddle(page);
    await page.mouse.move(middleOfBoard.x, middleOfBoard.y);
    await page.mouse.wheel(0, -200);
    await page.locator('.mc-objects > [data-object-id="oval"]').focus();
    const handle = (await page.locator('.mc-handles [data-board-handle="rotate"] .mc-handle-target').boundingBox())!;
    const oval = (await page.locator('.mc-objects > [data-object-id="oval"] ellipse').boundingBox())!;
    const middle = { x: oval.x + oval.width / 2, y: oval.y + oval.height / 2 };
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(middle.x + 100, middle.y + 1, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await size("oval")).rotation).toBe(90);
    expect(await lastAnnouncement(page)).toMatch(/^Rotated Oval/);
    // It stays drawn turned once the turn is done, not back at 0 until it's moved (the owner's report).
    await page.waitForTimeout(700);
    await expect(page.locator('.mc-objects > [data-object-id="oval"] > g[transform]')).toHaveAttribute(
      "transform",
      /rotate\(90 /,
    );
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await size("oval")).rotation).toBe(0);
  });

  test("resizing and turning draw live, follow the pointer, and stay as drawn (the owner's reports)", async ({
    page,
  }) => {
    const geo = {
      ...base("geo", 100, 100),
      type: "geometry",
      size: { width: 240, height: 180 },
      unit: 20,
      center: { x: 6, y: 4.5 },
      background: "grid",
      geoPoints: [
        { id: "a", name: "A", x: 2, y: 1 },
        { id: "b", name: "B", x: 10, y: 1 },
        { id: "c", name: "C", x: 10, y: 7 },
      ],
      figures: [
        {
          id: "t",
          type: "polygon",
          vertexIds: ["a", "b", "c"],
          style: { color: "#e03131", filled: true, dashed: false },
        },
      ],
    };
    const graph = {
      ...base("graph", 450, 100),
      type: "graph",
      size: { width: 200, height: 200 },
      functions: [{ id: "f1", latex: "y=x", color: "#1971c2" }],
      plotPoints: [],
      parameters: [],
      viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    };
    const text = { ...base("note", 100, 400), type: "text", text: "Hello", fontSize: 20 };
    await openSaved(page, [geo, graph, text]);
    const obj = (id: string) =>
      page.evaluate((id) => {
        type State = { doc: { objects: Record<string, Record<string, unknown>> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        return hook.workspace.store.getState().doc.objects[id]!;
      }, id);
    const middleOf = async (selector: string) => {
      const b = (await page.locator(selector).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const corner = '.mc-handles [data-board-handle="2"] .mc-handle-target';

    // A graph resized: its plot is drawn at the new size while it's dragged, not only once it's let go.
    await page.locator('.mc-objects > [data-object-id="graph"]').focus();
    let c = await middleOf(corner);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 100, c.y + 50, { steps: 5 });
    const plot = page.locator('.mc-board-html > [data-object-id="graph"]');
    await expect.poll(async () => (await plot.boundingBox())!.width).toBeGreaterThan(290);
    await page.mouse.up();
    await expect.poll(async () => (await obj("graph")).size).toEqual({ width: 300, height: 250 });

    // A geometry keeps its proportions, its shapes grow with it and stay inside its box.
    await page.locator('.mc-objects > [data-object-id="geo"]').focus();
    c = await middleOf(corner);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 120, c.y + 20, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await obj("geo")).size).toEqual({ width: 360, height: 270 });
    expect((await obj("geo")).unit).toBe(30);
    const outline = (await page.locator(".mc-selection-outline").boundingBox())!;
    const triangle = (await page.locator('.mc-objects > [data-object-id="geo"] path').first().boundingBox())!;
    expect(triangle.x).toBeGreaterThan(outline.x);
    expect(triangle.y).toBeGreaterThan(outline.y);
    expect(triangle.x + triangle.width).toBeLessThan(outline.x + outline.width);
    expect(triangle.y + triangle.height).toBeLessThan(outline.y + outline.height);
    // Back to its size: its shapes are back to theirs, not smaller.
    c = await middleOf(corner);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x - 120, c.y - 90, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await obj("geo")).unit).toBe(20);

    // Turned: drawn turned straight away, and still once the document has drawn it.
    const handle = await middleOf('.mc-handles [data-board-handle="rotate"] .mc-handle-target');
    const middle = await middleOf('.mc-objects > [data-object-id="geo"]');
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x + 150, middle.y + 1, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await obj("geo")).rotation).toBe(90);
    await page.waitForTimeout(700);
    await expect(page.locator('.mc-objects > [data-object-id="geo"] > g[transform]')).toHaveAttribute(
      "transform",
      /rotate\(90 /,
    );

    // Text grows with its corner under the pointer, as in Excalidraw, the opposite corner staying put.
    await page.locator('.mc-objects > [data-object-id="note"]').focus();
    const before = (await page.locator(".mc-selection-outline").boundingBox())!;
    c = await middleOf(corner);
    await page.mouse.move(c.x + 3, c.y + 3);
    await page.mouse.down();
    await page.mouse.move(c.x + 3 + before.width, c.y + 3 + before.height, { steps: 6 });
    const dot = await middleOf('.mc-handles [data-board-handle="2"] .mc-handle-dot');
    expect(Math.abs(dot.x - (c.x + before.width))).toBeLessThan(8);
    await page.mouse.up();
    await expect.poll(async () => Math.abs(Number((await obj("note")).fontSize) - 40)).toBeLessThan(5);
    const after = (await page.locator(".mc-selection-outline").boundingBox())!;
    expect(Math.abs(after.x - before.x)).toBeLessThan(3);
    expect(Math.abs(after.y - before.y)).toBeLessThan(3);
  });

  test("Shift draws squares, circles and level or 45° lines; a drag with Select draws a selection box", async ({
    page,
  }) => {
    await openBoard(page);
    const box = (await page.locator(".mc-board").boundingBox())!;
    const objects = () =>
      page.evaluate(() => {
        type O = { kind?: string; size?: { width: number; height: number }; points?: { x: number; y: number }[] };
        type State = { doc: { order: string[]; objects: Record<string, O> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.order.map((id) => doc.objects[id]!);
      });
    const drag = async (tool: string, x: number, y: number, dx: number, dy: number) => {
      if (["Rectangle", "Oval", "Line"].includes(tool)) await chooseShape(page, tool as "Rectangle");
      else await page.getByRole("button", { name: tool, exact: true }).click();
      await page.keyboard.down("Shift");
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + dx, box.y + y + dy, { steps: 4 });
      await page.mouse.up();
      await page.keyboard.up("Shift");
    };
    await drag("Rectangle", 100, 250, 120, 60);
    await drag("Oval", 300, 250, 50, 90);
    await drag("Line", 100, 450, 150, 12);
    const [square, circle, line] = await objects();
    expect(square!.size!.width).toBe(square!.size!.height);
    expect(circle!.size!.width).toBe(circle!.size!.height);
    expect(line!.points![1]!.y).toBe(0);

    // A plain drag with Select over the board's empty part picks what it closes round.
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.mouse.move(box.x + 60, box.y + 210);
    await page.mouse.down();
    await page.mouse.move(box.x + 450, box.y + 400, { steps: 6 });
    await expect(page.locator(".mc-select-box")).toBeVisible();
    await page.mouse.up();
    await expect(page.locator(".mc-selection-outline")).toHaveCount(2);
  });

  test("the right-click menu has Excalidraw's items, and locking keeps an object still (the owner's requests)", async ({
    page,
  }) => {
    const rect = (id: string, x: number) => ({
      ...base(id, x, 100),
      type: "shape",
      kind: "rectangle",
      size: { width: 120, height: 80 },
      points: [],
      text: "",
    });
    const geo = {
      ...base("geo", 100, 300),
      type: "geometry",
      size: { width: 240, height: 180 },
      unit: 20,
      center: { x: 6, y: 4.5 },
      background: "grid",
      geoPoints: [],
      figures: [],
    };
    await openSaved(page, [rect("a", 100), rect("b", 300), geo]);
    // Opening fits the board in view: clicks are aimed once it has stopped moving.
    let last = "";
    await expect
      .poll(async () => {
        const now = JSON.stringify(await view(page));
        const still = now === last && JSON.parse(now).tx !== 0;
        last = now;
        return still;
      })
      .toBe(true);
    const state = () =>
      page.evaluate(() => {
        type O = { locked?: boolean; position: { x: number; y: number }; frameId?: string; type: string };
        type State = { doc: { order: string[]; objects: Record<string, O> }; selection: string[] };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        return hook.workspace.store.getState();
      });
    const group = (id: string) => page.locator(`.mc-objects > [data-object-id="${id}"]`);
    const middleOf = async (id: string) => {
      const b = (await group(id).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const menuOn = async (id: string) => {
      const m = await middleOf(id);
      await page.mouse.click(m.x, m.y, { button: "right" });
      await expect(page.getByRole("menu", { name: "Board" })).toBeVisible();
    };

    // On an object: Excalidraw's items, with their shortcuts.
    await menuOn("a");
    for (const name of [
      "Cut",
      "Copy",
      "Paste",
      "Copy as picture",
      "Copy style",
      "Paste style",
      "Add link…",
      "Put in a new frame",
      "Arrange",
      "Flip horizontal",
      "Flip vertical",
      "Duplicate",
      "Lock",
      "Details",
      "Delete",
    ])
      await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(1);
    await expect(page.getByRole("menuitem", { name: "Copy to clipboard as SVG" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "Duplicate" })).toHaveAttribute("aria-keyshortcuts", "Control+D");
    // Arrange opens a submenu with the order's four moves, with their keys.
    await page.getByRole("menuitem", { name: "Arrange", exact: true }).click();
    for (const name of ["Bring to front", "Bring forward", "Send backward", "Send to back"])
      await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(1);
    await expect(page.getByRole("menuitem", { name: "Bring to front" })).toHaveAttribute(
      "aria-keyshortcuts",
      "Control+Shift+]",
    );
    await page.getByRole("menuitem", { name: "Bring to front" }).click();
    await expect.poll(async () => (await state()).doc.order.at(-1)).toBe("a");
    await menuOn("a");
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect.poll(async () => (await state()).doc.order.length).toBe(4);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await state()).doc.order.length).toBe(3);

    // Ctrl + Shift + L locks it: no handles, it can't be moved or deleted, and a click goes through it.
    await group("a").focus();
    await page.keyboard.press("ControlOrMeta+Shift+L");
    await expect.poll(async () => (await state()).doc.objects.a!.locked).toBe(true);
    await expect(page.locator(".mc-handles [data-board-handle]")).toHaveCount(0);
    await expect(group("a")).toHaveAccessibleDescription(/Locked$/);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await state()).doc.objects.a?.position.x).toBe(100);
    const m = await middleOf("a");
    await page.mouse.click(m.x + 400, m.y + 300);
    await page.mouse.move(m.x, m.y);
    await page.mouse.down();
    await page.mouse.move(m.x + 60, m.y + 30, { steps: 4 });
    await page.mouse.up();
    expect((await state()).doc.objects.a!.position).toEqual({ x: 100, y: 100 });
    expect((await state()).selection).not.toContain("a");
    // Its menu offers Unlock, which unlocks it.
    await menuOn("a");
    // A locked object's menu leaves out everything that would change it: no Delete, Arrange or Flip.
    for (const name of ["Delete", "Arrange", "Flip horizontal", "Duplicate", "Cut"])
      await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(0);
    for (const name of ["Copy", "Copy as picture", "Details"])
      await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(1);
    await page.getByRole("menuitem", { name: "Unlock" }).click();
    await expect.poll(async () => (await state()).doc.objects.a!.locked).toBeUndefined();

    // With something selected, a right-click on the empty board keeps it selected, the menu for it (the
    // owner's request).
    await page.keyboard.press("ControlOrMeta+Shift+L");
    await expect.poll(async () => (await state()).selection).toEqual(["a"]);
    await page.mouse.click(m.x + 400, m.y + 400, { button: "right" });
    await expect(page.getByRole("menuitem", { name: "Unlock", exact: true })).toHaveCount(1);
    expect((await state()).selection).toEqual(["a"]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Board" })).toHaveCount(0);

    // With nothing selected, the empty board's menu: paste, copy the board, select all.
    await page.mouse.click(m.x + 400, m.y + 400);
    await expect.poll(async () => (await state()).selection).toEqual([]);
    await page.mouse.click(m.x + 400, m.y + 400, { button: "right" });
    for (const name of ["Paste", "Copy the board as a picture", "Select all", "Unlock all"])
      await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(1);
    await page.getByRole("menuitem", { name: "Unlock all" }).click();
    await expect.poll(async () => (await state()).doc.objects.a!.locked).toBeUndefined();

    // Select all from the empty board's menu picks the Select tool too (the owner's request).
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await page.mouse.click(m.x + 400, m.y + 400, { button: "right" });
    await page.getByRole("menuitem", { name: "Select all" }).click();
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await state()).selection.length).toBe(3);

    // A grid on the board, from its menu or Ctrl + ', remembered in Settings.
    // Somewhere empty: the board fills the screen now, so the objects, fitted to it, can cover m + 400.
    const boardBox = (await page.locator(".mc-board").boundingBox())!;
    const empty = { x: boardBox.x + boardBox.width * 0.5, y: boardBox.y + 24 };
    await page.mouse.click(empty.x, empty.y);
    await expect.poll(async () => (await state()).selection).toEqual([]);
    await page.mouse.click(empty.x, empty.y, { button: "right" });
    await page.getByRole("menuitem", { name: "Show grid" }).click();
    await expect(page.getByTestId("board-grid")).toBeVisible();
    await page.locator(".mc-board").focus();
    await page.keyboard.press("ControlOrMeta+'");
    await expect(page.getByTestId("board-grid")).toHaveCount(0);

    // A geometry's grid on the board, from its menu: drawn in its box.
    await expect(group("geo").getByTestId("geometry-grid")).toHaveCount(0);
    await menuOn("geo");
    await page.getByRole("menuitem", { name: "Show grid in geometry" }).click();
    await expect(group("geo").getByTestId("geometry-grid")).toHaveCount(1);

    // Wrapped in a frame, the geometry stays whole: the frame's clip is where the frame is (the owner's report).
    await page.locator(".mc-board").focus();
    await page.keyboard.press("ControlOrMeta+a");
    await menuOn("geo");
    await page.getByRole("menuitem", { name: "Put in a new frame" }).click();
    await expect.poll(async () => (await state()).doc.objects.geo!.frameId).toBeTruthy();
    const frameId = (await state()).doc.objects.geo!.frameId!;
    const frame = (await state()).doc.objects[frameId]!;
    const clip = page.locator(`clipPath[id="mc-clip-${frameId}"] rect`);
    await expect(clip).toHaveAttribute("x", String(frame.position.x));
    await expect(clip).toHaveAttribute("y", String(frame.position.y));
  });

  test("the Table tool places a table of values, filled in on the board and in its details", async ({
    page,
  }, testInfo) => {
    await openDrawers(page);
    await openBoard(page);
    const cells = () =>
      page.evaluate(() => {
        type State = { doc: { order: string[]; objects: Record<string, { type: string; cells?: string[][] }> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.order.map((id) => doc.objects[id]!).find((o) => o.type === "table")?.cells;
      });
    const box = (await page.locator(".mc-board").boundingBox())!;
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.mouse.click(box.x + 400, box.y + 300);
    // It opens to fill in, on the first row under the headings.
    const editor = page.locator(".mc-table-editor");
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    await page.keyboard.type("-2");
    await page.keyboard.press("Tab");
    await page.keyboard.type("4");
    // Enter goes down the column; past the bottom, a new row.
    for (let i = 0; i < 4; i++) await page.keyboard.press("Enter");
    await expect(editor.getByRole("textbox", { name: "y, row 5" })).toBeFocused();
    await chooseTableBarItem(editor, "Column", "Add a column to the right");
    await page.keyboard.press("Escape");
    await expect.poll(cells).toEqual([
      ["x", "y", ""],
      ["-2", "4", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ]);
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
    const table = page.locator('.mc-objects > [data-object-type="table"]');
    await expect(table).toHaveAccessibleDescription(
      /^Table, 3 columns by 6 rows; headings x, y, blank; row 1: -2, 4, blank/,
    );
    await expect(table.locator("text")).toHaveCount(4);
    // Each change was its own undo step: Ctrl + Z takes the column away, then the row Enter added.
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells())?.[0]).toEqual(["x", "y"]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells())?.length).toBe(5);
    await page.keyboard.press("ControlOrMeta+y");
    await page.keyboard.press("ControlOrMeta+y");
    await expect.poll(async () => (await cells())?.[0]).toEqual(["x", "y", ""]);

    // Delete row takes the row the caret is in, and Ctrl + Z while still editing puts it back.
    await table.dblclick();
    await expect(editor.getByRole("textbox", { name: "x, row 1" })).toBeFocused();
    await chooseTableBarItem(editor, "Row", "Delete this row");
    await expect.poll(async () => (await cells())?.length).toBe(5);
    expect((await cells())?.[1]).toEqual(["", "", ""]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells())?.length).toBe(6);
    expect((await cells())?.[1]).toEqual(["-2", "4", ""]);
    // With the caret in the bottom row, removing it keeps the table open, the caret in the row above (the
    // owner's report); so does removing the right column with the caret in it.
    await editor.getByRole("textbox", { name: "x, row 5" }).click();
    await chooseTableBarItem(editor, "Row", "Delete this row");
    await expect.poll(async () => (await cells())?.length).toBe(5);
    await expect(editor).toBeVisible();
    await expect(editor.getByRole("textbox", { name: "x, row 4" })).toBeFocused();
    await editor.getByRole("textbox", { name: "Heading of column 3" }).click();
    await chooseTableBarItem(editor, "Column", "Delete this column");
    await expect.poll(async () => (await cells())?.[0]).toEqual(["x", "y"]);
    await expect(editor.getByRole("textbox", { name: "Heading of column 2" })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await cells())?.length).toBe(6);
    await page.keyboard.press("Escape");

    // Its details: rows and columns, and Edit table.
    await table.focus();
    const details = page.getByTestId("table-details");
    await openDetails(page);
    await details.getByRole("spinbutton", { name: "Rows" }).fill("3");
    await details.getByRole("spinbutton", { name: "Rows" }).press("Enter");
    await expect.poll(async () => (await cells())?.length).toBe(3);
    // The cells are edited on the board: Edit table opens the editor there (the details no longer copy them).
    await expect(details.getByRole("textbox")).toHaveCount(0);
    await details.getByRole("button", { name: "Edit table" }).click();
    await expect(editor.getByRole("textbox", { name: "x, row 2" })).toBeVisible();
    await editor.getByRole("textbox", { name: "x, row 2" }).fill("0");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await cells())?.[2]?.[0]).toBe("0");
    await expectAccessible(page, testInfo, "table");
  });

  test("text works as in Excalidraw: a click types freely, a drag makes a box, sides set its width, Ctrl + B, I, U", async ({
    page,
  }) => {
    await openBoard(page);
    const texts = () =>
      page.evaluate(() => {
        type T = { type: string; text: string; width?: number; bold?: boolean; italic?: boolean; underline?: boolean };
        type State = { doc: { order: string[]; objects: Record<string, T> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.order.map((id) => doc.objects[id]!).filter((o) => o.type === "text");
      });
    const box = (await page.locator(".mc-board").boundingBox())!;
    const editor = page.locator(".mc-text-editor");

    // A click: no box, as wide as what's typed; Ctrl + I while typing.
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.mouse.click(box.x + 150, box.y + 200);
    await expect(editor).toBeFocused();
    await page.keyboard.type("Hello there");
    // A click in the text puts the caret there (the owner's report), and typing goes in at that place.
    const typed = (await editor.boundingBox())!;
    await page.mouse.click(typed.x + 1, typed.y + typed.height / 2);
    await expect(editor).toBeFocused();
    await page.keyboard.type("Oh, ");
    // One Enter after typing starts a new line (the owner's report: it took two).
    await page.keyboard.press("End");
    const oneLine = (await editor.boundingBox())!.height;
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await editor.boundingBox())!.height).toBeGreaterThan(oneLine * 1.5);
    await page.keyboard.type("Bye");
    await page.keyboard.press("ControlOrMeta+i");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await texts())[0]).toMatchObject({ text: "Oh, Hello there\nBye", italic: true });
    expect((await texts())[0]!.width).toBeUndefined();
    // Its focus box is its writing's own size.
    const first = page.locator('.mc-objects > [data-object-type="text"]').first();
    await first.focus();
    const drawn = (await first.locator("text").boundingBox())!;
    const outline = (await page.locator(".mc-selection-outline").boundingBox())!;
    expect(Math.abs(outline.width - drawn.width)).toBeLessThan(16);

    // Ctrl + B on the board, and the style bar shows it.
    await page.keyboard.press("ControlOrMeta+b");
    await expect.poll(async () => (await texts())[0]!.bold).toBe(true);
    await expect(page.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Underline" }).click();
    await expect.poll(async () => (await texts())[0]!.underline).toBe(true);

    // A drag: a text box its lines wrap in.
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.mouse.move(box.x + 150, box.y + 320);
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + 340, { steps: 5 });
    await page.mouse.up();
    await expect(editor).toBeFocused();
    await page.keyboard.type("one two three four five six seven eight");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await texts())[1]?.width).toBe(150);
    const second = page.locator('.mc-objects > [data-object-type="text"]').nth(1);
    expect(await second.locator("tspan").count()).toBeGreaterThan(1);

    // Its right side's handle sets the width it wraps at.
    await second.focus();
    const side = (await page.locator('.mc-handles [data-board-handle="e"] .mc-handle-target').boundingBox())!;
    await page.mouse.move(side.x + side.width / 2, side.y + side.height / 2);
    await page.mouse.down();
    await page.mouse.move(side.x + side.width / 2 + 100, side.y + side.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await texts())[1]?.width).toBe(250);
  });

  test("an object held at the board's edge while it's moved moves the view that way (the owner's request)", async ({
    page,
  }) => {
    const shape = {
      ...base("r", 200, 200),
      type: "shape",
      kind: "rectangle",
      size: { width: 120, height: 80 },
      points: [],
      text: "",
    };
    await openSaved(page, [shape]);
    const box = (await page.locator(".mc-board").boundingBox())!;
    const rect = (await page.locator('.mc-objects > [data-object-id="r"]').boundingBox())!;
    const from = { x: rect.x + 20, y: rect.y + rect.height / 2 };
    const before = await view(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // To the board's right edge, and held there a moment.
    await page.mouse.move(box.x + box.width - 4, from.y, { steps: 10 });
    // Held there until the view has moved (slower in CI's WebKit, which has no GPU).
    await expect.poll(async () => (await view(page)).tx, { timeout: 10_000 }).toBeLessThan(before.tx - 50);
    await page.mouse.up();
    // The rectangle went with the view: further along the board than the pointer moved on screen.
    const x = await page.evaluate(() => {
      type State = { doc: { objects: Record<string, { position: { x: number } }> } };
      const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
        .__mathcanvas;
      return hook.workspace.store.getState().doc.objects.r!.position.x;
    });
    expect(x - 200).toBeGreaterThan(box.x + box.width - 4 - from.x + 40);
  });

  test("a drawing goes on top, a pen held still opens no menu, and lines move by their ends (the owner's requests)", async ({
    page,
  }) => {
    const graph = {
      ...base("graph", 100, 100),
      type: "graph",
      size: { width: 300, height: 300 },
      functions: [{ id: "f1", latex: "y=x", color: "#1971c2" }],
      plotPoints: [],
      parameters: [],
      viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    };
    const frame = { ...base("frame", 500, 100), type: "frame", size: { width: 300, height: 300 } };
    await openSaved(page, [graph, frame]);
    const doc = () =>
      page.evaluate(() => {
        type O = { type: string; kind?: string; to?: string; from?: string; position: { x: number; y: number } };
        type O2 = O & { points?: { x: number; y: number }[] };
        type State = { doc: { order: string[]; objects: Record<string, O2> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.order.map((id) => ({ id, ...doc.objects[id]! }));
      });
    const g = (await page.locator('.mc-board-html > [data-object-id="graph"]').boundingBox())!;

    // A pen stroke across the graph is drawn above it.
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await page.mouse.move(g.x + 40, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width - 40, g.y + g.height / 2, { steps: 10 });
    await page.mouse.up();
    const stroke = (await doc()).find((o) => o.type === "freehand")!;
    await expect(page.locator(`.mc-view-top [data-object-id="${stroke.id}"]`)).toHaveCount(1);

    // A stylus held still with the Pen ("right click" to the system) opens no menu.
    await page.locator(".mc-board").evaluate(
      (el, at) => {
        el.dispatchEvent(
          new PointerEvent("pointerdown", { pointerType: "pen", clientX: at.x, clientY: at.y, bubbles: true }),
        );
        el.dispatchEvent(
          new PointerEvent("pointerup", { pointerType: "pen", clientX: at.x, clientY: at.y, bubbles: true }),
        );
        el.dispatchEvent(
          new MouseEvent("contextmenu", { clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }),
        );
      },
      { x: g.x + 50, y: g.y + 50 },
    );
    await expect(page.getByRole("menu", { name: "Board" })).toHaveCount(0);

    // A line ending inside a frame isn't pulled to the frame's edge: it ends where it was let go.
    await chooseShape(page, "Line");
    const f = (await page.locator('.mc-objects > [data-object-id="frame"]').boundingBox())!;
    const start = { x: f.x + 60, y: f.y + 200 };
    const end = { x: f.x + 160, y: f.y + 150 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 5 });
    await page.mouse.up();
    let line = (await doc()).find((o) => o.kind === "line")!;
    expect(line.to).toBeUndefined();
    expect(line.points![1]).toEqual({ x: 100, y: -50 });

    // Its ends have handles (no box corners), and dragging one moves only that end.
    await expect(page.locator('.mc-handles [data-board-handle="0"]')).toHaveCount(0);
    const endHandle = (await page.locator('.mc-handles [data-board-handle="p1"] .mc-handle-target').boundingBox())!;
    await page.mouse.move(endHandle.x + endHandle.width / 2, endHandle.y + endHandle.height / 2);
    await page.mouse.down();
    await page.mouse.move(endHandle.x + endHandle.width / 2 + 40, endHandle.y + endHandle.height / 2 + 30, {
      steps: 5,
    });
    await page.mouse.up();
    await expect.poll(async () => (await doc()).find((o) => o.kind === "line")!.points![1]).toEqual({ x: 140, y: -20 });
    line = (await doc()).find((o) => o.kind === "line")!;
    expect(line.points![0]).toEqual({ x: 0, y: 0 });
  });

  test("a shape tool places a shape with a tap, and a line with two taps", async ({ page }) => {
    await openBoard(page);
    const middle = await boardMiddle(page);
    const objects = () =>
      page.evaluate(() => {
        type O = { kind?: string; points?: { x: number; y: number }[] };
        type State = { doc: { order: string[]; objects: Record<string, O> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.order.map((id) => doc.objects[id]!);
      });
    await chooseShape(page, "Diamond");
    await page.mouse.click(middle.x - 200, middle.y);
    await expect.poll(async () => (await objects()).map((o) => o.kind)).toEqual(["diamond"]);
    expect(await lastAnnouncement(page)).toBe("Drew Diamond 1");
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");

    await chooseShape(page, "Arrow");
    await page.mouse.click(middle.x, middle.y);
    await page.mouse.move(middle.x + 60, middle.y + 20, { steps: 3 });
    await expect(page.locator(".mc-draft")).toBeVisible();
    await page.mouse.click(middle.x + 120, middle.y + 40);
    await expect.poll(async () => (await objects()).map((o) => o.kind)).toEqual(["diamond", "arrow"]);
    const [, arrow] = await objects();
    expect(arrow!.points![1]!.x).toBeCloseTo(120 / (await view(page)).s, 0);
    await expect(page.locator(".mc-draft")).toHaveCount(0);
  });

  test("a 500-object board pans, zooms and edits quickly", async ({ page, browserName }, testInfo) => {
    // Step 16: rectangles, ovals, lines, pen strokes and text, 100 of each, in a 25 by 20 grid.
    const kinds = ["rect", "oval", "line", "pen", "text"] as const;
    const objects = Array.from({ length: 500 }, (_, i) => {
      const at = base(`o${i}`, (i % 25) * 80, Math.floor(i / 25) * 80);
      const kind = kinds[i % 5]!;
      if (kind === "text") return { ...at, type: "text", text: `Note ${i}`, fontSize: 20 };
      if (kind === "pen") {
        const points = Array.from({ length: 20 }, (_, j) => ({ x: j * 3, y: (j % 4) * 5 }));
        return { ...at, type: "freehand", size: { width: 57, height: 15 }, points };
      }
      if (kind === "line") {
        const points = [
          { x: 0, y: 0 },
          { x: 60, y: 40 },
        ];
        return { ...at, type: "shape", kind: "line", size: { width: 60, height: 40 }, points, text: "" };
      }
      const shape = kind === "rect" ? "rectangle" : "ellipse";
      return { ...at, type: "shape", kind: shape, size: { width: 60, height: 40 }, points: [], text: "" };
    });
    const opened = Date.now();
    await openSaved(page, objects);
    const load = Date.now() - opened;

    /** How long `act` takes until the board has drawn the next two frames after it. */
    const timed = (act: string) =>
      page.evaluate(async (act) => {
        const board = document.querySelector<HTMLElement>(".mc-board")!;
        const box = board.getBoundingClientRect();
        const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        const start = performance.now();
        if (act === "pan")
          board.dispatchEvent(new WheelEvent("wheel", { ...at, deltaX: 40, deltaY: 30, bubbles: true }));
        if (act === "zoom") {
          board.dispatchEvent(
            new WheelEvent("wheel", { ...at, deltaY: -60, ctrlKey: true, bubbles: true, cancelable: true }),
          );
        }
        await frame();
        await frame();
        return performance.now() - start;
      }, act);
    const panTimes: number[] = [];
    const zoomTimes: number[] = [];
    for (let i = 0; i < 10; i++) panTimes.push(await timed("pan"));
    for (let i = 0; i < 10; i++) zoomTimes.push(await timed("zoom"));

    // An edit: move one object with an arrow key, until the board shows it moved.
    const target = page.locator('.mc-objects > [data-object-id="o250"]');
    await target.focus();
    const editTimes: number[] = [];
    for (let i = 0; i < 5; i++) {
      const before = await target.locator(":scope > g").getAttribute("transform");
      const start = Date.now();
      await page.keyboard.press("ArrowRight");
      await expect(target.locator(":scope > g")).not.toHaveAttribute("transform", before!);
      editTimes.push(Date.now() - start);
    }
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    const report = `500 objects: open ${load} ms; pan ${median(panTimes).toFixed(0)} ms, zoom ${median(zoomTimes).toFixed(0)} ms (median, to the second frame after); arrow-key move ${median(editTimes)} ms (median, until drawn)`;
    console.log(report);
    await testInfo.attach("timings", { body: report, contentType: "text/plain" });
    // Loose bounds: a slow machine is fine, a slow design isn't. In CI, WebKit draws without a GPU (about 150 ms a
    // pan or zoom), so there its times are only recorded, and an iPad is checked by hand (canvas plan, section 8).
    if (browserName !== "chromium") return;
    expect(median(panTimes)).toBeLessThan(100);
    expect(median(zoomTimes)).toBeLessThan(100);
    expect(median(editTimes)).toBeLessThan(500);
  });

  test("an arrow's ends join other objects only at their attachment points, and follow them live", async ({ page }) => {
    // The owner's decision of 27 November 2026 (arrows stay joined to shapes) and request of 30 November 2026:
    // attachment points on corners and sides, shown while an end is dragged, joined only very near one.
    const two = [
      {
        ...base("left", 100, 100),
        type: "shape",
        kind: "rectangle",
        size: { width: 100, height: 60 },
        points: [],
        text: "",
      },
      {
        ...base("right", 400, 100),
        type: "shape",
        kind: "ellipse",
        size: { width: 100, height: 60 },
        points: [],
        text: "",
      },
    ];
    await openDrawers(page);
    await openSaved(page, two);
    await expect.poll(async () => (await view(page)).tx).not.toBe(0);
    const v = await view(page);
    const board = (await page.locator(".mc-board").boundingBox())!;
    const at = (x: number, y: number) => ({ x: board.x + v.tx + x * v.s, y: board.y + v.ty + y * v.s });
    type O = {
      id: string;
      type: string;
      from?: string;
      to?: string;
      fromAnchor?: { x: number; y: number };
      toAnchor?: { x: number; y: number };
      position: { x: number; y: number };
      points: { x: number; y: number }[];
    };
    const objects = () =>
      page.evaluate(() => {
        type State = { doc: { order: string[]; objects: Record<string, O> } };
        const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } })
          .__mathcanvas;
        const { doc } = hook.workspace.store.getState();
        return doc.order.map((id) => doc.objects[id]!);
      });
    const endOf = (o: O) => ({ x: o.position.x + o.points.at(-1)!.x, y: o.position.y + o.points.at(-1)!.y });
    const points = page.locator(".mc-attach-point");

    // Drawn from the rectangle's middle to near the oval's left side's middle: the start, away from any
    // attachment point, isn't joined; the end, a few pixels off one, goes onto it and is joined there.
    await chooseShape(page, "Arrow");
    const a = at(150, 130);
    const b = at(403, 132);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    // While drawing, only the object the end is close to shows its 8 points (the owner's request), and the
    // one the end would join is marked.
    await expect(points).toHaveCount(8);
    await expect(page.locator('.mc-attach-point[data-attach^="right:"]')).toHaveCount(8);
    await expect(page.locator(".mc-attach-point[data-hot]")).toHaveCount(1);
    await page.mouse.up();
    await expect(points).toHaveCount(0);
    await expect.poll(async () => (await objects()).length).toBe(3);
    let arrow = (await objects())[2]!;
    expect(arrow.from).toBeUndefined();
    expect(arrow).toMatchObject({ to: "right", toAnchor: { x: 0, y: 0.5 } });
    expect(arrow.position).toEqual({ x: 150, y: 130 });
    expect(endOf(arrow)).toEqual({ x: 400, y: 130 });
    await expect(page.locator("#outline-region [role=option]").last()).toHaveAccessibleDescription(/Oval/);

    // Its start dragged onto the rectangle's top right corner joins it there.
    const startHandle = page.locator('.mc-handles [data-board-handle="p0"] .mc-handle-target');
    let h = (await startHandle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    // Halfway there, far from both shapes, no points show.
    const between = at(300, 40);
    await page.mouse.move(between.x, between.y, { steps: 3 });
    await expect(points).toHaveCount(0);
    const corner = at(198, 102);
    await page.mouse.move(corner.x, corner.y, { steps: 5 });
    await expect(page.locator('.mc-attach-point[data-attach^="left:"]')).toHaveCount(8);
    await expect(page.locator('.mc-attach-point[data-attach^="right:"]')).toHaveCount(0);
    await expect(page.locator(".mc-attach-point[data-hot]")).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(async () => (await objects())[2]!.from).toBe("left");
    arrow = (await objects())[2]!;
    expect(arrow.fromAnchor).toEqual({ x: 1, y: 0 });
    expect(arrow.position).toEqual({ x: 200, y: 100 });
    await expect(page.locator("#outline-region [role=option]").last()).toHaveAccessibleDescription(
      /Joins Rectangle to Oval/,
    );

    // Dragging the oval down with the mouse takes the arrow's end with it while it moves, before it's let go.
    const oval = at(450, 110);
    await page.mouse.click(oval.x, oval.y);
    await page.mouse.move(oval.x, oval.y);
    await page.mouse.down();
    await page.mouse.move(oval.x, oval.y + 100 * v.s, { steps: 6 });
    const drawnEnd = async () => {
      const line = page.locator(`.mc-objects > [data-object-id="${arrow.id}"]`);
      const box = (await line.boundingBox())!;
      return box.y + box.height;
    };
    await expect.poll(drawnEnd).toBeGreaterThan(at(0, 220).y);
    await page.mouse.up();
    await expect.poll(async () => (await objects())[1]!.position.y).toBe(200);
    expect(endOf((await objects())[2]!)).toEqual({ x: 400, y: 230 });

    // Moving the oval by arrow keys takes it too, and undo puts both back in one step.
    await page.locator('.mc-objects > [data-object-id="right"]').focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
    await expect.poll(async () => (await objects())[1]!.position.y).toBe(250);
    expect(endOf((await objects())[2]!)).toEqual({ x: 400, y: 280 });
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await objects())[1]!.position.y).toBe(200);
    expect(endOf((await objects())[2]!)).toEqual({ x: 400, y: 230 });

    // Its end dragged away from every point lets go: no longer joined, it stays where it was let go.
    await page.locator(`.mc-objects > [data-object-id="${arrow.id}"]`).focus();
    const endHandle = page.locator('.mc-handles [data-board-handle="p1"] .mc-handle-target');
    h = (await endHandle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    const away = at(320, 300);
    await page.mouse.move(away.x, away.y, { steps: 5 });
    await expect(page.locator(".mc-attach-point[data-hot]")).toHaveCount(0);
    await page.mouse.up();
    await expect.poll(async () => (await objects())[2]!.to).toBeUndefined();
    arrow = (await objects())[2]!;
    expect(arrow.toAnchor).toBeUndefined();
    expect(arrow.from).toBe("left");
    expect(endOf(arrow).x).toBeCloseTo(320, 0);

    // A drag let go before the board has drawn its last move (a fast drag, a slow device) still moves the
    // rectangle and the arrow's start with it, and the page stays up (the owner's report: it went blank).
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const inRect = at(150, 158);
    await page.mouse.click(inRect.x, inRect.y);
    await expect.poll(async () => (await objects()).length).toBe(3);
    await page.locator(".mc-board").evaluate((el, from) => {
      const event = (type: string, x: number, y: number) =>
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: x,
          clientY: y,
          bubbles: true,
        });
      const target = document.elementFromPoint(from.x, from.y)!;
      target.dispatchEvent(event("pointerdown", from.x, from.y));
      for (let i = 1; i <= 5; i++) target.dispatchEvent(event("pointermove", from.x, from.y + i * 20));
      target.dispatchEvent(event("pointerup", from.x, from.y + 100));
    }, inRect);
    await expect.poll(async () => (await objects())[0]!.position.y).toBeGreaterThan(100);
    await expect(page.getByRole("button", { name: "Shapes", exact: true })).toBeVisible();
    const moved = (await objects())[0]!;
    expect((await objects())[2]!.position).toEqual({ x: moved.position.x + 100, y: moved.position.y });
    expect(errors).toEqual([]);
  });

  // Step 7: the objects in the accessibility tree and the keyboard. Reading order for EVERY_TYPE: the first
  // row runs from the frame's top to its bottom (the arrow and the picture start inside it); in it the frame
  // and its rectangle, then the oval, the diamond and the arrow (overlapping across, so top down), then the
  // picture. The line is a row of its own; the pen and the text, side by side, the last.
  const READING = ["frame", "rect", "oval", "diamond", "arrow", "pic", "line", "pen", "text"];

  test("Tab and Shift + Tab walk the objects in reading order; focus selects; Delete and undo", async ({ page }) => {
    await openDrawers(page);
    await openEveryType(page);
    const focusedId = () => page.evaluate(() => document.activeElement?.getAttribute("data-object-id") ?? null);
    const ring = page.locator(".mc-focus-ring");
    await expect(ring).toBeHidden();

    await page.getByRole("navigation", { name: "Tools" }).getByRole("button").first().focus();
    await page.keyboard.press("Shift+F6");
    await expect(page.locator(".mc-board")).toBeFocused();
    const seen: (string | null)[] = [];
    for (const id of READING) {
      await page.keyboard.press("Tab");
      seen.push(await focusedId());
      // The ring is drawn around the focused object, outside it, and it's selected.
      await expect(ring).toBeVisible();
      const [r, o] = [await ring.boundingBox(), await drawnBox(page, id)];
      // Text is measured by its font's full height in WebKit, a few pixels taller than the lines the ring goes round.
      const slack = id === "text" ? 6 : 0;
      expect(r!.x, id).toBeLessThan(o!.x + slack);
      expect(r!.y, id).toBeLessThan(o!.y + slack);
      expect(r!.x + r!.width, id).toBeGreaterThan(o!.x + o!.width - slack);
      expect(r!.y + r!.height, id).toBeGreaterThan(o!.y + o!.height - slack);
    }
    expect(seen).toEqual(READING);
    const selected = page.locator('[role="option"][aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    await expect(page.getByTestId("announcer-polite")).toHaveText(/^Selected Text|^Selected Hello/);

    // Names and descriptions are the outline's.
    const frame = page.locator('.mc-objects > [data-object-id="frame"]');
    await expect(frame).toHaveAccessibleName("Group work");
    await expect(frame).toHaveAccessibleDescription(/^Frame 300 wide by 200 tall at .*Holds 1 object: Rectangle$/);
    await expect(page.locator('.mc-objects > [data-object-id="pic"]')).toHaveAccessibleDescription(
      /^Picture .*showing “A red square”$/,
    );
    await expect(page.getByRole("group", { name: "Group work" })).toHaveAttribute("aria-roledescription", "frame");

    // After the last object, Tab leaves the board; Shift + Tab comes back to it and walks back.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".mc-board")))).toBe(false);
    await expect(ring).toBeHidden();
    const back: (string | null)[] = [];
    for (let i = 0; i < READING.length; i++) {
      await page.keyboard.press("Shift+Tab");
      back.push(await focusedId());
    }
    expect(back).toEqual([...READING].reverse());

    // Delete removes the focused object and goes back to the board, selecting nothing; undo brings it back.
    await page.keyboard.press("Tab"); // rect
    await page.keyboard.press("Tab"); // oval
    expect(await focusedId()).toBe("oval");
    await page.keyboard.press("Delete");
    await expect(page.locator('[data-object-id="oval"]')).toHaveCount(0);
    await expect(page.getByTestId("announcer-polite")).toHaveText(/^Deleted Oval/);
    expect(await focusedId()).toBeNull();
    await expect(selected).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator('.mc-objects > [data-object-id="oval"]')).toHaveCount(1);
    // From the board, Tab goes through the objects again in reading order, to the oval.
    await page.locator(".mc-board").focus();
    for (const id of READING.slice(0, READING.indexOf("oval") + 1)) {
      await page.keyboard.press("Tab");
      expect(await focusedId()).toBe(id);
    }

    // Escape clears the selection, then goes back to the board.
    await page.keyboard.press("Escape");
    await expect(selected).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".mc-board")).toBeFocused();
  });

  test("with Reduce motion, nothing on the board animates: focusing an object off screen jumps to it", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openEveryType(page);
    const middle = await boardMiddle(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(4000, 3000);
    await expect.poll(async () => (await view(page)).tx).toBeLessThan(-2000);
    await page.locator('.mc-objects > [data-object-id="pic"]').focus();
    // In view on the next frame, with nothing animating on the way.
    await expect.poll(async () => (await view(page)).tx).toBeGreaterThan(-2000);
    const animating = await page.evaluate(() =>
      document
        .getAnimations()
        // The app's Reduce motion rule leaves only 0.01 ms animations (and no transitions), which are instant.
        .filter((a) => Number(a.effect?.getTiming().duration) > 1)
        .filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest?.(".mc-board"))
        .map((a) => {
          const target = (a.effect as KeyframeEffect).target as Element;
          return `${(a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName} ${target.outerHTML.slice(0, 80)}`;
        }),
    );
    expect(animating).toEqual([]);
  });

  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`axe: an object focused on the board, ${theme} theme`, async ({ page }, testInfo) => {
      await page.goto("/");
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t, canvas: "svg" }, version: 3 }));
      }, theme);
      await openEveryType(page);
      await page.locator('.mc-objects > [data-object-id="frame"]').focus();
      await expect(page.locator(".mc-focus-ring")).toBeVisible();
      const width = await page.locator(".mc-focus-ring").evaluate((r) => getComputedStyle(r).strokeWidth);
      expect(width).toBe(theme === "high-contrast" ? "4px" : "3px");
      // The selection's outline and handles are in the theme's accent, which has the contrast the tokens test checks.
      const accent = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--mc-accent").trim(),
      );
      const outline = page.locator(".mc-selection-outline").first();
      await expect(outline).toBeVisible();
      const stroke = await outline.evaluate((el) => getComputedStyle(el).stroke);
      const toRgb = await page.evaluate((c) => {
        const probe = document.createElement("span");
        probe.style.color = c;
        document.body.append(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        return rgb;
      }, accent);
      expect(stroke).toBe(toRgb);
      await expect(page.locator(".mc-handles .mc-handle-dot").first()).toBeVisible();
      await expectAccessible(page, testInfo, `svg-board-focused-${theme}`);
    });

    test(`axe: the board with every drawn type, ${theme} theme`, async ({ page }, testInfo) => {
      await page.goto("/");
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t, canvas: "svg" }, version: 3 }));
      }, theme);
      await openEveryType(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expectAccessible(page, testInfo, `svg-board-objects-${theme}`);
    });

    test(`axe: the empty board, ${theme} theme`, async ({ page }, testInfo) => {
      await page.goto("/?canvas=svg");
      await page.evaluate((t) => {
        localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { theme: t, canvas: "svg" }, version: 3 }));
      }, theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("group", { name: "Board" })).toBeVisible({ timeout: 30_000 });
      await expectAccessible(page, testInfo, `svg-board-${theme}`);
    });
  }
});
