import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { DocObject, ObjectId } from "../src/doc/types";

/**
 * A slice of an Excalidraw element, as read through Excalidraw's e2e test hook. Excalidraw only: tests of the app
 * read the document with `boardObjects` instead, which works on both boards.
 */
export interface SceneElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string | null;
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: number;
  link: string | null;
}

/** Where drags start, below the floating toolbars. */
const CANVAS_TOP = 140;

export async function openDrawers(page: Page) {
  await page.addInitScript(() => {
    const key = "mathcanvas-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":6}');
    // The Board panel starts open on the List tab (Track Q, Q5); a test that works in Details uses `openDetails`.
    saved.state = { boardPanel: { open: true, tab: "list" }, ...saved.state };
    localStorage.setItem(key, JSON.stringify(saved));
  });
}

export async function openApp(page: Page) {
  // The Board panel starts closed (the new shell), but most tests work in it: open it unless the page's saved
  // settings already say otherwise. A test of the shell itself uses `openShell`.
  await openDrawers(page);
  await page.goto("/");
  // Drawing tools are enabled once the canvas has loaded its scene.
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
}

/** Opens the app as a new visitor sees it: nothing saved, so the Board panel is closed. */
export async function openShell(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
}

/** The board the page shows: Excalidraw, or MathCanvas's own (`?canvas=svg`). */
export async function boardKind(page: Page): Promise<"excalidraw" | "svg"> {
  await expect(page.locator("#canvas-region").locator(".excalidraw, .mc-board").first()).toBeAttached();
  return (await page.locator("#canvas-region .mc-board").count()) ? "svg" : "excalidraw";
}

/** The board's focusable element, on either board (F6 lands here). */
export function boardElement(page: Page): Locator {
  return page.locator("#canvas-region .excalidraw, #canvas-region .mc-board");
}

/**
 * Equations, graphs and geometry as the board shows them, bottom first, on either board: Excalidraw's embed
 * boxes, or on the new board the math layer's equations and graphs and geometry's own groups.
 */
export function mathOnBoard(page: Page): Locator {
  return page.locator(
    ".excalidraw__embeddable-container, .mc-board-html > [data-object-id], .mc-objects > [data-object-type=geometry]",
  );
}

/**
 * What a screen reader finds for each equation on the board: Excalidraw's live math (an image named by its
 * spoken form), or the new board's equation group (named the same way, its glyphs drawn in the math layer).
 */
export function equationsOnBoard(page: Page): Locator {
  return page.locator(".excalidraw__embeddable-container [role=img], .mc-objects > [data-object-type=equation]");
}

/** Puts the keyboard focus on the board, as F6 does. */
export async function focusBoard(page: Page) {
  await boardElement(page).focus();
}

/**
 * The document's objects in `doc.order` (bottom first), read through the store's read-only e2e hook
 * (`window.__mathcanvas`, `vite build --mode e2e` only). Board-neutral: it's what either board draws.
 */
export async function boardObjects(page: Page): Promise<DocObject[]> {
  return page.evaluate(() => {
    type State = { doc: { order: string[]; objects: Record<string, unknown> } };
    const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } }).__mathcanvas;
    const { doc } = hook.workspace.store.getState();
    return doc.order.map((id) => doc.objects[id]) as DocObject[];
  });
}

/** The selected object ids in the document's store (what the outline, the details panel and either board show). */
export async function selectedIds(page: Page): Promise<ObjectId[]> {
  return page.evaluate(() => {
    type State = { selection: string[] };
    const hook = (window as unknown as { __mathcanvas: { workspace: { store: { getState(): State } } } }).__mathcanvas;
    return [...hook.workspace.store.getState().selection];
  });
}

/**
 * Where the board's view is, on either board, as Excalidraw keeps it: a point (x, y) on the board is drawn at
 * ((x + scrollX) × zoom, (y + scrollY) × zoom) from the board's top-left corner, `left` and `top` on the page.
 */
export async function boardView(
  page: Page,
): Promise<{ scrollX: number; scrollY: number; zoom: number; left: number; top: number }> {
  if ((await boardKind(page)) === "svg") {
    const box = (await page.locator("#canvas-region .mc-board").boundingBox())!;
    const transform = (await page.locator("#canvas-region .mc-view").getAttribute("transform")) ?? "";
    const [tx, ty, s] = (transform.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    return { scrollX: tx! / s!, scrollY: ty! / s!, zoom: s!, left: box.x, top: box.y };
  }
  const box = (await page.locator(".excalidraw__canvas.interactive").boundingBox())!;
  const state = await page.evaluate(() => {
    type AppState = { scrollX: number; scrollY: number; zoom: { value: number } };
    return (window as unknown as { __excalidrawAPI: { getAppState(): AppState } }).__excalidrawAPI.getAppState();
  });
  return { scrollX: state.scrollX, scrollY: state.scrollY, zoom: state.zoom.value, left: box.x, top: box.y };
}

/** Where a point on the board is on the page, on either board. */
export async function boardToPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const v = await boardView(page);
  return { x: v.left + (x + v.scrollX) * v.zoom, y: v.top + (y + v.scrollY) * v.zoom };
}

/** One object as the board draws it, read from the board itself (Excalidraw's scene, or the SVG board's DOM). */
export interface DrawnObject {
  id: string;
  /** The object's type, or a shape's kind: "text", "rectangle", "arrow", "freehand", "equation", "image", "frame"… */
  type: string;
  /** Where it's drawn: its position in the document (a box's top-left corner, a line's first point). */
  x: number;
  y: number;
  /** The size of its drawing (SVG: the drawing's own box, without the outline's thickness). */
  width: number;
  height: number;
  /** The text drawn in it (a text, or the label of a shape), "" for none. */
  text: string;
}

/**
 * What the board draws, bottom first, on either board: Excalidraw's elements (a shape's label, a separate element
 * there, counts as the shape's text), or the SVG board's object groups (`.mc-objects > [data-object-id]`). Unlike `boardObjects`, this
 * proves the board itself shows the change.
 */
export async function drawnObjects(page: Page): Promise<DrawnObject[]> {
  const objects = new Map((await boardObjects(page)).map((o) => [o.id, o]));
  const typeOf = (id: string, fallback: string) => {
    const o = objects.get(id);
    return o ? (o.type === "shape" ? o.kind : o.type) : fallback;
  };
  if ((await boardKind(page)) === "svg") {
    const drawn = await page.locator("#canvas-region .mc-objects > [data-object-id]").evaluateAll((groups) =>
      groups.map((g) => {
        const drawing = g.querySelector<SVGGElement>(":scope > g[transform]");
        const transform = drawing?.getAttribute("transform") ?? "";
        // What's drawn, not the invisible hit areas the pointer picks it by.
        const boxes = [...(drawing?.children ?? [])]
          .filter((c): c is SVGGraphicsElement => c instanceof SVGGraphicsElement && c.dataset.part !== "hit")
          .map((c) => c.getBBox());
        const left = Math.min(...boxes.map((b) => b.x));
        const top = Math.min(...boxes.map((b) => b.y));
        const width = boxes.length ? Math.max(...boxes.map((b) => b.x + b.width)) - left : 0;
        const height = boxes.length ? Math.max(...boxes.map((b) => b.y + b.height)) - top : 0;
        const [, x, y] = /translate\((-?[\d.e-]+)[ ,]+(-?[\d.e-]+)\)/.exec(transform) ?? [];
        const lines = [...g.querySelectorAll('.mc-text:not([data-part="name"]) tspan')].map((t) => t.textContent ?? "");
        const id = g.getAttribute("data-object-id")!;
        return { id, x: Number(x ?? 0), y: Number(y ?? 0), width, height, text: lines.join("\n") };
      }),
    );
    return drawn.map((d) => ({ ...d, type: typeOf(d.id, "") }));
  }
  const elements = await sceneElements(page);
  const labels = new Map(elements.filter((e) => e.containerId).map((e) => [e.containerId!, e.text ?? ""]));
  const types: Record<string, string> = { freedraw: "freehand" };
  return elements
    .filter((e) => !e.containerId)
    .map((e) => ({
      id: e.id,
      type: typeOf(e.id, types[e.type] ?? e.type),
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      text: e.text ?? labels.get(e.id) ?? "",
    }));
}

export async function sceneElements(page: Page): Promise<SceneElement[]> {
  return page.evaluate(() => {
    const api = (window as unknown as { __excalidrawAPI: { getSceneElements(): SceneElement[] } }).__excalidrawAPI;
    return api.getSceneElements().map((e) => ({
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      text: e.text,
      containerId: e.containerId,
      strokeColor: e.strokeColor,
      backgroundColor: e.backgroundColor,
      strokeWidth: e.strokeWidth,
      link: e.link,
    }));
  });
}

/** Excalidraw's own selection (its element ids). Excalidraw only; `selectedIds` reads the app's. */
export async function canvasSelection(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const api = (
      window as unknown as { __excalidrawAPI: { getAppState(): { selectedElementIds: Record<string, boolean> } } }
    ).__excalidrawAPI;
    return Object.keys(api.getAppState().selectedElementIds);
  });
}

/**
 * What the board itself shows as selected, on either board: Excalidraw's selection, or the new board's
 * selection outlines. Unlike `selectedIds`, this proves the board shows it.
 */
export async function boardSelection(page: Page): Promise<string[]> {
  if ((await boardKind(page)) === "excalidraw") return canvasSelection(page);
  return page
    .locator("#canvas-region .mc-selection-outline")
    .evaluateAll((els) => els.map((el) => (el as SVGElement).dataset.selectedId ?? ""));
}

/** The Board panel: its one top-bar button, and the panel itself. */
export const boardPanelButton = (page: Page) => page.getByRole("button", { name: "Board panel", exact: true });
export const boardPanel = (page: Page) => page.locator("#board-panel");

/**
 * Opens the Board panel if it is shut, and shows one of its tabs (Track Q, Q5). Pressed with the keyboard, not the
 * pointer, so the tests that count every pointer press (Track A, M and D, "no mouse") can use it too.
 */
export async function openBoardPanel(page: Page, tab: "List" | "Details") {
  const button = boardPanelButton(page);
  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.focus();
    await page.keyboard.press("Enter");
  }
  const wanted = boardPanel(page).getByRole("tab", { name: new RegExp(`^${tab}`) });
  if ((await wanted.getAttribute("aria-selected")) !== "true") {
    await wanted.focus();
    await page.keyboard.press("Enter");
  }
}

/** Opens the Board panel on its List tab (it stays open if it is). */
export async function openList(page: Page) {
  await openBoardPanel(page, "List");
}

/** Opens the Board panel on its Details tab. */
export async function openDetails(page: Page) {
  await openBoardPanel(page, "Details");
}

/**
 * Opens one of the Details tab's collapsible sections (Look, Words, Listen and read, Links or Position) if it is
 * shut, and returns it (Track Q, Q6). Open the Details tab first.
 */
export async function openDetailsSection(page: Page, name: string, options: { optional?: boolean } = {}) {
  const header = page.locator("#details-region").getByRole("button", { name, exact: true });
  if (options.optional && (await header.count()) === 0) return header;
  if ((await header.getAttribute("aria-expanded")) === "false") {
    // With the keyboard, not the pointer, so the tests that count every pointer press can use it too.
    await header.focus();
    await page.keyboard.press("Enter");
  }
  return header;
}

/**
 * Chooses one of the choices of a Details field that used to be a native select: a segmented control (a radio group
 * named by the label) or a menu button named "Label: current value" that opens a menu of radio items.
 */
export async function chooseOption(scope: Page | Locator, label: string, option: string | RegExp) {
  const radios = scope.getByRole("radiogroup", { name: label, exact: true });
  if ((await radios.count()) > 0) {
    await radios.getByRole("radio", { name: option, exact: typeof option === "string" }).click();
    return;
  }
  await scope.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:`) }).click();
  const page = "page" in scope && typeof scope.page === "function" ? scope.page() : (scope as Page);
  await page.getByRole("menuitemradio", { name: option, exact: typeof option === "string" }).click();
}

export function outlineItems(page: Page) {
  return page.getByRole("listbox", { name: /Outline/ }).getByRole("option");
}

export async function lastAnnouncement(page: Page, priority: "polite" | "assertive" = "polite") {
  // The announcer alternates a trailing no-break space so repeats are re-read.
  const text = (await page.getByTestId(`announcer-${priority}`).textContent()) ?? "";
  return text.endsWith(String.fromCharCode(0xa0)) ? text.slice(0, -1) : text;
}

/** Chooses an item from the ☰ menu. */
export async function chooseFromMenu(page: Page, item: string) {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByTestId("main-menu").getByRole("button", { name: item, exact: true }).click();
}

/** Opens Settings on one of its sections (they show one at a time) and returns the dialog. */
export async function openSettings(page: Page, section = "Look and text") {
  await chooseFromMenu(page, "Settings");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: section, exact: true }).click();
  return dialog;
}

/**
 * Drags on the board in screen pixels, measured from the board's top-left
 * corner but below the floating toolbars (which take up to two rows there).
 * Works on either board: `#canvas-region` is where both are.
 */
export async function dragOnCanvas(page: Page, from: [number, number], to: [number, number]) {
  const canvas = await page.locator("#canvas-region").boundingBox();
  if (!canvas) throw new Error("Canvas not visible");
  const box = { x: canvas.x, y: canvas.y + CANVAS_TOP };
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + (from[0] + to[0]) / 2, box.y + (from[1] + to[1]) / 2, { steps: 5 });
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 5 });
  await page.mouse.up();
}

/** The Add menu's search box: it is there while the menu is open. */
export const addSearch = (page: Page) => page.getByRole("combobox", { name: "Search what to add" });

/** Opens the Add menu from the + button with the keyboard, and returns its search box. */
export async function openAddMenu(page: Page) {
  const search = addSearch(page);
  // Under load the first Enter can be lost while the page is still settling: try again until the menu is open.
  await expect(async () => {
    if (!(await search.isVisible())) {
      await page.getByRole("button", { name: "Add object" }).focus();
      await page.keyboard.press("Enter");
    }
    await expect(search).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  return search;
}

/** What the old dialog's tiles were called, and what the Add menu calls them. */
const ADD_NAMES: Record<string, string> = { Formula: "Equation", Note: "Sticky note" };

/** Opens the Add menu, searches for a kind by name and chooses the first match with Enter. */
export async function chooseAdd(page: Page, kind: string) {
  const search = await openAddMenu(page);
  await search.fill(ADD_NAMES[kind] ?? kind);
  await page.keyboard.press("Enter");
  await expect(search).toBeHidden();
}

/** Types into the text being edited in place on the board, then finishes it with Escape. */
async function typeIntoBoardText(page: Page, text: string) {
  const editor = page.locator("#canvas-region [contenteditable=true], #canvas-region textarea").first();
  await expect(editor).toBeFocused({ timeout: 10_000 });
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
}

/**
 * Types the new object's place into Details, Position, then puts the Board panel back as it was and the focus on the
 * board. The new object is selected, as the Add menu leaves it.
 */
export async function setPositionWithKeyboard(page: Page, at: { x?: number; y?: number }) {
  const button = boardPanelButton(page);
  // On a portrait phone the Board panel's button is in the Settings panel, and the panel covers the board.
  const phone = (await button.count()) === 0 || !(await button.isVisible());
  const wasOpen = !phone && (await button.getAttribute("aria-expanded")) === "true";
  const wasTab = wasOpen
    ? (await boardPanel(page).getByRole("tab", { selected: true }).textContent())?.startsWith("Details")
      ? "Details"
      : "List"
    : null;
  if (phone) {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("group", { name: "Panels" }).getByRole("button", { name: "Board panel", exact: true }).click();
    const tab = boardPanel(page).getByRole("tab", { name: /^Details/ });
    await tab.focus();
    await page.keyboard.press("Enter");
  } else await openDetails(page);
  await openDetailsSection(page, "Position");
  for (const [name, value] of [
    ["X", at.x],
    ["Y", at.y],
  ] as const) {
    if (value === undefined) continue;
    const field = page.locator("#details-region").getByRole("spinbutton", { name, exact: true });
    await field.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(String(value));
    await page.keyboard.press("Enter");
    await expect(field).toHaveValue(String(value));
  }
  if (phone) await boardPanel(page).getByRole("button", { name: "Close" }).click();
  else if (!wasOpen) {
    await button.focus();
    await page.keyboard.press("Enter");
  } else if (wasTab === "List") await openList(page);
  await boardElement(page).focus();
}

/**
 * Puts the board's view back where it was. On a touch screen the math keyboard comes up with a new graph or equation's
 * field and the app pans the board to keep the field in sight (the view settles within a moment, and how soon the
 * keyboard arrives depends on how busy the machine is); the typed X and Y are board coordinates, so a test that then
 * aims at the object's screen position needs the view as it was. The wheel pans it, one pixel per pixel.
 */
async function restoreView(page: Page, before: { scrollX: number; scrollY: number }) {
  const board = (await page.locator("#canvas-region .mc-board").boundingBox())!;
  // The empty middle of the board's right half, clear of the zoom bar, the dock and the drawer.
  await page.mouse.move(board.x + board.width * 0.6, board.y + board.height * 0.7);
  let last = "";
  await expect
    .poll(
      async () => {
        const now = await boardView(page);
        const [dx, dy] = [before.scrollX - now.scrollX, before.scrollY - now.scrollY];
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return true;
        // Only wheel once a pan in progress has stopped, or the two would add up.
        const here = `${now.scrollX},${now.scrollY}`;
        if (here === last) await page.mouse.wheel(-dx * now.zoom, -dy * now.zoom);
        last = here;
        return false;
      },
      { message: "the board's view goes back to where it was" },
    )
    .toBe(true);
}

/**
 * Adds an object through the Add menu using only the keyboard (Track Q, Q10): + opens it, the kind's name is typed
 * in its search box, Enter adds it, `text` or `latex` is typed into what opens, and `x` and `y` are typed into
 * Details, Position.
 */
export async function addWithKeyboard(
  page: Page,
  options: { kind: string; text?: string; latex?: string; x?: number; y?: number },
) {
  const kind = ADD_NAMES[options.kind] ?? options.kind;
  const view = await boardView(page);
  await chooseAdd(page, kind);
  const math = kind === "Equation" || kind === "Graph" || kind === "Number line";
  if (math) {
    // The math field opens on the board where the object goes; Enter makes it.
    const field = page.getByTestId("inline-math");
    await expect(field).toBeVisible();
    if (options.latex !== undefined) await typeMath(page, field, options.latex);
    await page.keyboard.press("Enter");
    await expect(field).toBeHidden();
  } else if (kind === "System of equations") {
    const rows = page.getByTestId("inline-system-row");
    await expect(rows.first()).toBeVisible();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(rows.first()).toBeHidden();
  } else if (kind === "Text" || kind === "Sticky note") {
    await typeIntoBoardText(page, options.text ?? "");
  } else if (kind === "Table") {
    // Its cells open for typing: leave them as they are.
    const cells = page.getByRole("group", { name: /^Editing the table/ });
    await expect(cells).toBeVisible();
    await expect(cells.locator("input:focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(cells).toBeHidden();
  } else if (options.text !== undefined) {
    // A shape's words: Enter on the selected shape opens them. The app hands focus to the new object's row in the List
    // a few frames after the menu closes (`addFromMenu`); take the board's focus after that, not before, or Enter
    // lands on the row and opens its Details instead.
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        ),
    );
    await boardElement(page).focus();
    await page.keyboard.press("Enter");
    await typeIntoBoardText(page, options.text);
  }
  if (options.x !== undefined || options.y !== undefined) {
    await setPositionWithKeyboard(page, options);
    await restoreView(page, view);
  }
}

/** Adds a system of two equations from the Add menu: its two functions are typed where it goes. */
export async function addSystem(page: Page, first: string, second: string, at?: { x: number; y: number }) {
  const view = await boardView(page);
  await chooseAdd(page, "System of equations");
  const rows = page.getByTestId("inline-system-row");
  await expect(rows.first()).toBeVisible();
  await typeMath(page, rows.nth(0), first);
  await page.keyboard.press("Enter");
  await typeMath(page, rows.nth(1), second);
  await page.keyboard.press("Enter");
  await expect(rows.first()).toBeHidden();
  if (at) {
    await setPositionWithKeyboard(page, at);
    await restoreView(page, view);
  }
}

/**
 * Waits for the transitions and animations that end (a dialog fading in) to have ended: axe measures the contrast of
 * what is painted, and words half faded in fail it. Ones that repeat for ever are left running.
 */
async function settled(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity).length,
      ),
    )
    .toBe(0);
}

/**
 * Fails on any serious or critical axe violation (SPEC section 7). Lesser findings
 * are attached to the report so they stay visible without failing the build.
 */
export async function expectAccessible(page: Page, testInfo: TestInfo, label: string) {
  await settled(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const minor = results.violations.filter((v) => !blocking.includes(v));
  if (minor.length) {
    await testInfo.attach(`axe-minor-${label}`, {
      body: JSON.stringify(
        minor.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target) })),
        null,
        2,
      ),
      contentType: "application/json",
    });
  }
  const summary = blocking.map(
    (v) => `${v.id} [${v.impact}] ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`,
  );
  expect(summary, `axe violations (${label})`).toEqual([]);
}

/**
 * Matches an outline item's accessible name. Browsers may put a space before
 * the visually hidden comma ("Rectangle 1 , Rectangle"); screen readers read both the same.
 */
export function outlineName(name: string): RegExp {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(/,/g, "\\s*,")}$`);
}

/**
 * Types into a MathLive field with real key presses, as a student would.
 * MathLive steps out of a superscript after one digit, so "x^2+1" types as x² + 1.
 */
export async function typeMath(page: Page, field: Locator, keys: string) {
  await field.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(keys);
}

export interface FakeSpeechOptions {
  /** The voices the browser offers (default: one on-device test voice). */
  voices?: { name: string; voiceURI: string; lang: string; localService: boolean; default?: boolean }[];
  /** Whether the voice reports each word as it says it. Chrome's online Google voices don't. */
  reportsWords?: boolean;
  /** Hold back the voice list until the test calls `window.__loadVoices()`, as Chrome does at first. */
  voicesLate?: boolean;
}

/**
 * Replaces speechSynthesis with a fake that "speaks" word by word, so tests are
 * silent and predictable. `window.__speechWordMs` sets its pace and
 * `window.__lastVoice` records the voice it was last asked to use, and
 * `window.__spoken` everything it was asked to say.
 */
export async function fakeSpeech(page: Page, options: FakeSpeechOptions = {}) {
  await page.addInitScript((opts: FakeSpeechOptions) => {
    type Utterance = SpeechSynthesisUtterance & { __cancelled?: boolean };
    type Win = { __speechWordMs?: number; __lastVoice?: string; __loadVoices?: () => void; __spoken?: string[] };
    const win = window as unknown as Win;
    const voices = opts.voices ?? [
      { name: "Test Voice", voiceURI: "test-voice", lang: "en-US", default: true, localService: true },
    ];
    let loaded = !opts.voicesLate;
    const listeners = new Set<() => void>();
    win.__loadVoices = () => {
      loaded = true;
      listeners.forEach((fn) => fn());
    };
    const queue: Utterance[] = [];
    let busy = false;
    const next = () => {
      const u = queue.shift();
      if (!u) {
        busy = false;
        return;
      }
      busy = true;
      win.__lastVoice = u.voice?.voiceURI;
      const words = [...u.text.matchAll(/\S+/g)];
      let i = 0;
      const tick = () => {
        if (u.__cancelled) return;
        const word = words[i++];
        if (word) {
          if (opts.reportsWords !== false)
            u.onboundary?.({ charIndex: word.index, charLength: word[0].length, name: "word" } as SpeechSynthesisEvent);
          setTimeout(tick, win.__speechWordMs ?? 150);
        } else {
          u.onend?.(new Event("end") as SpeechSynthesisEvent);
          next();
        }
      };
      setTimeout(() => {
        u.onstart?.(new Event("start") as SpeechSynthesisEvent);
        tick();
      }, 50);
    };
    const fake = {
      speaking: false,
      getVoices: () => (loaded ? voices : []),
      speak(u: Utterance) {
        (win.__spoken ??= []).push(u.text);
        queue.push(u);
        if (!busy) next();
      },
      cancel() {
        for (const u of queue.splice(0)) u.__cancelled = true;
        busy = false;
      },
      addEventListener: (_type: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: () => void) => listeners.delete(fn),
    };
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
    // The real utterance only takes real voices; the fake voices are plain objects.
    class FakeUtterance extends EventTarget {
      text: string;
      rate = 1;
      lang = "";
      voice: unknown = null;
      onstart = null;
      onboundary = null;
      onend = null;
      onerror = null;
      constructor(text: string) {
        super();
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
  }, options);
}

/**
 * Replaces the browser's speech recognition with a fake the test speaks
 * through: `window.__say(["x squared", …])` delivers one finished phrase (the
 * recognizer's guesses, best first) to the listening recognizer, and
 * `window.__failRecognition("not-allowed")` makes it fail. With
 * `supported: false` the browser has no speech recognition at all.
 */
export async function fakeRecognition(page: Page, options: { supported?: boolean; takesTrack?: boolean } = {}) {
  await page.addInitScript(
    ({ supported, takesTrack }: { supported: boolean; takesTrack: boolean }) => {
      const w = window as unknown as Record<string, unknown>;
      delete w.webkitSpeechRecognition;
      delete w.SpeechRecognition;
      if (!supported) return;
      type Result = { isFinal: boolean; length: number; [index: number]: { transcript: string } };
      class FakeRecognition {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 1;
        onstart: (() => void) | null = null;
        onresult: ((event: { resultIndex: number; results: Result[] }) => void) | null = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        results: Result[] = [];
        running = false;
        /** Like Chrome 133 and newer with `takesTrack`: handed a microphone, it listens to that. */
        start(...args: unknown[]) {
          if (takesTrack && args.length && !(args[0] instanceof MediaStreamTrack))
            throw new TypeError(
              "Failed to execute 'start' on 'SpeechRecognition': parameter 1 is not of type 'MediaStreamTrack'.",
            );
          if (takesTrack) w.__track = args[0] ?? null;
          this.running = true;
          w.__recognition = this;
          w.__recognitionStarts = ((w.__recognitionStarts as number) ?? 0) + 1;
          setTimeout(() => this.onstart?.(), 10);
        }
        stop() {
          if (!this.running) return;
          this.running = false;
          setTimeout(() => this.onend?.(), 30);
        }
        abort() {
          this.stop();
        }
      }
      w.SpeechRecognition = FakeRecognition;
      w.__say = (alternatives: string[]) => {
        const r = w.__recognition as FakeRecognition | undefined;
        if (!r?.running) throw new Error("Nothing is listening");
        const result: Result = { isFinal: true, length: alternatives.length };
        alternatives.forEach((transcript, i) => (result[i] = { transcript }));
        r.results.push(result);
        r.onresult?.({ resultIndex: r.results.length - 1, results: r.results });
      };
      w.__failRecognition = (code: string) => {
        const r = w.__recognition as FakeRecognition | undefined;
        if (!r) throw new Error("No recognizer");
        r.onerror?.({ error: code });
        r.running = false;
        setTimeout(() => r.onend?.(), 10);
      };
    },
    { supported: options.supported ?? true, takesTrack: options.takesTrack ?? false },
  );
}

/**
 * Records what the app asks of the microphone (`__micRequests`). Chromium's
 * fake microphone (playwright.config.ts) plays a beep; `silent` swaps in
 * silence, like a microphone too far away to hear anyone.
 */
export async function watchMicrophone(page: Page, options: { silent?: boolean } = {}) {
  await page.addInitScript((silent: boolean) => {
    const w = window as unknown as Record<string, unknown>;
    const requests: MediaStreamConstraints[] = [];
    w.__micRequests = requests;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
      requests.push(JSON.parse(JSON.stringify(constraints ?? {})) as MediaStreamConstraints);
      if (!silent) return real(constraints);
      return new AudioContext().createMediaStreamDestination().stream;
    };
  }, options.silent ?? false);
}

/** Says something to the fake recognizer from `fakeRecognition`. */
export async function say(page: Page, ...alternatives: string[]) {
  await page.waitForFunction(
    () => (window as unknown as { __recognition?: { running: boolean } }).__recognition?.running,
  );
  await page.evaluate((alts) => (window as unknown as { __say(a: string[]): void }).__say(alts), alternatives);
}

/**
 * Chooses a shape tool (Rectangle, Oval, Diamond, Line or Arrow). They share the dock's Shapes button; its kinds
 * are in the tool style bar above the dock once a shape tool is in hand.
 */
export async function chooseShape(page: Page, name: "Rectangle" | "Oval" | "Diamond" | "Line" | "Arrow") {
  const kind = page.getByRole("group", { name: "Shape", exact: true }).getByRole("button", { name, exact: true });
  if (!(await kind.isVisible())) await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await kind.click();
}

/** Opens a Geometry dock flyout ("Shapes", "Constructions") from the keyboard and gives its menu. */
export async function openFlyout(page: Page, name: string) {
  await page.getByRole("button", { name: new RegExp(`^${name}: `) }).focus();
  await page.keyboard.press("ArrowUp");
  return page.getByRole("menu", { name });
}

/** Opens the More shapes dialog, which is the last choice in the Shapes flyout. */
export async function openMoreShapes(page: Page) {
  const menu = await openFlyout(page, "Shapes");
  await menu.getByTestId("more-shapes-button").click();
}

/**
 * Makes a shape the one the Shapes flyout stands for (its button then has that shape's `data-geometry-tool`);
 * Escape puts the tool back to Select, so the button is as it was before it was pressed.
 */
export async function pickShape(page: Page, shape: string) {
  const menu = await openFlyout(page, "Shapes");
  await menu.locator(`[data-geometry-tool="${shape}"]`).click();
  await page.keyboard.press("Escape");
}

/**
 * Opens one of a shape bar's menus ("Show", "Style" or "Reset") if it isn't open, and gives it. Choosing a Show or Style
 * item leaves the menu open, so several can be changed in a row.
 */
export async function openShapeMenu(menu: Locator, which: "Show" | "Style" | "Reset") {
  const button = menu.getByTestId(`figure-${which.toLowerCase()}`);
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  return menu.page().getByRole("menu", { name: which });
}

/** Chooses a color in a shape bar's Color menu. */
export async function chooseShapeColor(menu: Locator, color: string) {
  await menu.getByTestId("figure-color").click();
  await menu.page().getByRole("menuitemcheckbox", { name: color, exact: true }).click();
}

/** Opens a shape bar's Exact… side panel (what needs typing), if it isn't open, and gives it. */
export async function openExact(menu: Locator) {
  const button = menu.getByTestId("figure-exact");
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  const panel = menu.page().getByTestId("figure-exact-panel");
  await expect(panel).toBeVisible();
  return panel;
}

/** Chooses a checkable or one-of item in a shape bar's menu, opening the menu first. */
export async function chooseShapeItem(menu: Locator, which: "Show" | "Style" | "Reset", item: string | RegExp) {
  const list = await openShapeMenu(menu, which);
  const options = { name: item, exact: typeof item === "string" } as const;
  await list
    .getByRole("menuitem", options)
    .or(list.getByRole("menuitemcheckbox", options))
    .or(list.getByRole("menuitemradio", options))
    .click();
  return list;
}

/** Opens Geometry's "Snap and labels" panel (closed to start with, so the figure has the room), if it isn't open. */
/** Waits for the figure in Geometry mode to stop gliding with the board's zoom, so what is measured next holds still. */
export async function zoomSettled(page: Page) {
  // `data-layout-stale`: the room it has just changed and the glide hasn't begun, so it is about to move.
  await expect(page.locator("[data-zooming], [data-layout-stale]")).toHaveCount(0);
}

export async function openSnapPanel(page: Page) {
  const button = page.getByTestId("snap-labels-button");
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await zoomSettled(page);
}

/**
 * Puts the selected objects on the page's locked background, the way an imported worksheet or a template sits there.
 * There is no button for it any more ("Put in the background" went, because locking does the same job), so a test that
 * needs a worksheet behind the page goes through the workspace.
 */
export async function putSelectionBehind(page: Page) {
  await page.evaluate(() => {
    const { workspace } = (
      window as unknown as {
        __mathcanvas: {
          workspace: {
            store: { getState(): { selection: string[] } };
            actions: { setBackground(ids: string[], on: boolean): boolean };
          };
        };
      }
    ).__mathcanvas;
    workspace.actions.setBackground(workspace.store.getState().selection, true);
  });
}

/** Opens a context bar's Color button and chooses a color in its flyout (the bars show one Color button, T42). */
export async function chooseBarColor(scope: Page | Locator, color: string) {
  const page = "page" in scope && typeof scope.page === "function" ? scope.page() : (scope as Page);
  await scope.getByRole("button", { name: /^(Color|Text color): / }).click();
  await page.getByTestId("color-flyout").getByRole("button", { name: color, exact: true }).click();
}

/** In the table editor's bar: open the Row or Column menu and choose one of its items. */
export async function chooseTableBarItem(editor: Locator, menu: "Row" | "Column", item: string) {
  await editor.getByRole("group", { name: "Table actions" }).getByRole("button", { name: menu, exact: true }).click();
  await editor.page().getByRole("menuitem", { name: item, exact: true }).click();
}

/** Chooses a kind from the Add menu that opens the browser's file chooser (Picture, Worksheet), and gives it the file. */
export async function addWithFile(
  page: Page,
  kind: string,
  files: string | { name: string; mimeType: string; buffer: Buffer },
) {
  // The listener goes up first: Playwright takes the chooser over only once it is listening, which is not instant.
  const chooser = page.waitForEvent("filechooser");
  const search = await openAddMenu(page);
  await search.fill(kind);
  await expect(page.getByRole("group", { name: "Add", exact: true }).getByRole("option").first()).toHaveText(kind);
  await page.keyboard.press("Enter");
  await (await chooser).setFiles(files);
  await expect(search).toBeHidden();
}
