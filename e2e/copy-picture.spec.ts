import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardKind, boardObjects, focusBoard, mathOnBoard, openApp, outlineItems, selectedIds } from "./helpers";

type Color = readonly [number, number, number];

/** The colors things are drawn in, as the board below gives them. */
const CURVE: Color = [0x19, 0x71, 0xc2];
const PLACED_LINE: Color = [0x2f, 0x9e, 0x44];
const INK: Color = [0x1e, 0x1e, 0x1e];
/** The grey Excalidraw fills an embed with when it can't put it in a picture. */
const PLACEHOLDER: Color = [0xd3, 0xd3, 0xd3];

const style = { stroke: "#1e1e1e", fill: null, strokeWidth: 2 };
const base = (id: string, x: number, y: number) => ({ id, position: { x, y }, rotation: 0, label: "", style });

/** A graph with a curve and a slider, an inequality's shading, and a placed point, line, segment and shaded region. */
const graph = (id: string, x: number, y: number) => ({
  ...base(id, x, y),
  type: "graph",
  size: { width: 400, height: 440 },
  functions: [
    { id: "f1", latex: "y=ax^2-3", color: "#1971c2" },
    { id: "f2", latex: "y<x", color: "#e03131" },
  ],
  plotPoints: [{ id: "p1", name: "A", x: 2, y: 4 }],
  plotLines: [
    { id: "l1", kind: "line", a: { x: -6, y: 6 }, b: { x: 6, y: -2 }, dashed: false, color: "#2f9e44" },
    { id: "s1", kind: "segment", a: { x: -8, y: -8 }, b: { x: -2, y: -6 }, dashed: true, color: "#9c36b5" },
  ],
  shadedRegions: [{ id: "r1", at: { x: 6, y: 8 }, color: "#2f9e44" }],
  parameters: [{ name: "a", value: 0.5, min: -10, max: 10, step: 0.1 }],
  viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  display: "plane",
});

const numberLine = (id: string, x: number, y: number) => ({
  ...base(id, x, y),
  type: "graph",
  size: { width: 600, height: 110 },
  functions: [{ id: "n1", latex: "-2\\le x<5", color: "#1971c2" }],
  plotPoints: [],
  parameters: [],
  viewport: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  display: "numberLine",
});

const equation = (id: string, x: number, y: number) => ({
  ...base(id, x, y),
  type: "equation",
  latex: "x^2+3x=10",
  fontSize: 32,
});

/** A geometry with a filled red right triangle on a unit grid. */
const geometry = (id: string, x: number, y: number) => ({
  ...base(id, x, y),
  type: "geometry",
  size: { width: 480, height: 360 },
  unit: 40,
  center: { x: 6, y: 4.5 },
  background: "grid",
  geoPoints: [
    { id: "a", name: "A", x: 2, y: 1 },
    { id: "b", name: "B", x: 10, y: 1 },
    { id: "c", name: "C", x: 10, y: 7 },
  ],
  figures: [
    { id: "t", type: "polygon", vertexIds: ["a", "b", "c"], style: { color: "#e03131", filled: true, dashed: false } },
  ],
});
const RED: Color = [0xe0, 0x31, 0x31];

const rectangle = (id: string, x: number, y: number) => ({
  ...base(id, x, y),
  type: "shape",
  kind: "rectangle",
  size: { width: 160, height: 90 },
  points: [],
  text: "box",
});

/** Opens a board with these objects, as a saved file, so nothing has to be typed. */
async function openBoard(page: Page, objects: { id: string }[]) {
  await openApp(page);
  const file = {
    format: "mathcanvas",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    document: {
      schemaVersion: 1,
      objects: Object.fromEntries(objects.map((o) => [o.id, o])),
      order: objects.map((o) => o.id),
    },
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "board.mathcanvas.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(outlineItems(page)).toHaveCount(objects.length);
  await expect.poll(async () => (await boardObjects(page)).length).toBe(objects.length);
  await page.evaluate(() => navigator.clipboard.writeText(""));
}

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where an element is in a copied picture whose top-left element is at (left, top): Excalidraw leaves 10 pixels around. */
function inPicture(e: Region, left = e.x, top = e.y): Region {
  return {
    x: Math.round(e.x - left + 10),
    y: Math.round(e.y - top + 10),
    width: Math.round(e.width),
    height: Math.round(e.height),
  };
}

/**
 * The PNG on the clipboard, decoded: its size, and for each region the share of
 * its pixels (0 to 1) that are each of `colors`, or close to it.
 */
async function clipboardPng(page: Page, colors: readonly Color[], regions: readonly Region[]) {
  return page.evaluate(
    async ({ colors, regions }) => {
      const items = await navigator.clipboard.read();
      const item = items.find((i) => i.types.includes("image/png"));
      if (!item) return null;
      const bitmap = await createImageBitmap(await item.getType("image/png"));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const shares = regions.map((r) => {
        const data = context.getImageData(r.x, r.y, r.width, r.height).data;
        return colors.map(([red, green, blue]) => {
          let n = 0;
          for (let i = 0; i < data.length; i += 4) {
            const near =
              Math.abs(data[i]! - red) < 12 &&
              Math.abs(data[i + 1]! - green) < 12 &&
              Math.abs(data[i + 2]! - blue) < 12;
            if (near && data[i + 3]! > 200) n++;
          }
          return n / (r.width * r.height);
        });
      });
      return { width: bitmap.width, height: bitmap.height, shares };
    },
    { colors, regions },
  );
}

/** Right-clicks at a point on screen and picks an item from Excalidraw's menu. */
async function fromContextMenu(page: Page, at: { x: number; y: number }, item: string) {
  await page.mouse.click(at.x, at.y, { button: "right" });
  // Excalidraw's menu items are buttons; the new board's menu is a menu of menu items.
  const svg = (await boardKind(page)) === "svg";
  await page.getByRole(svg ? "menuitem" : "button", { name: item }).click();
  await expect(page.locator(svg ? '[data-testid="context-menu"]' : ".context-menu")).toBeHidden();
}

/** What the board says when something is copied: Excalidraw's toast, or the new board's notice. */
const copyNotice = (page: Page) => page.locator('.Toast, [data-testid="board-notice"]');

/** Where an object is on the board, in board units, as either board draws it. */
async function boxOf(page: Page, id: string): Promise<Region> {
  return page.evaluate((id) => {
    const api = (
      window as unknown as {
        __excalidrawAPI?: { getSceneElements(): { id: string; x: number; y: number; width: number; height: number }[] };
      }
    ).__excalidrawAPI;
    const el = api?.getSceneElements().find((e) => e.id === id);
    if (el && !document.querySelector("#canvas-region .mc-board"))
      return { x: el.x, y: el.y, width: el.width, height: el.height };
    // The new board: equations and graphs at their boxes in the math layer, anything else as the document says.
    const math = document.querySelector<HTMLElement>(`.mc-board-html > [data-object-id="${id}"]`);
    if (math) {
      const n = (v: string) => Number.parseFloat(v);
      return { x: n(math.style.left), y: n(math.style.top), width: n(math.style.width), height: n(math.style.height) };
    }
    type Obj = { position: { x: number; y: number }; size: { width: number; height: number } };
    const hook = (
      window as unknown as {
        __mathcanvas: { workspace: { store: { getState(): { doc: { objects: Record<string, Obj> } } } } };
      }
    ).__mathcanvas;
    const o = hook.workspace.store.getState().doc.objects[id]!;
    return { x: o.position.x, y: o.position.y, width: o.size.width, height: o.size.height };
  }, id);
}

test.describe("copy to clipboard as a picture", () => {
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("a graph copied as PNG shows its curves and placed pieces, not a grey box", async ({ page }) => {
    await openBoard(page, [graph("g", 200, 160)]);
    const g = await boxOf(page, "g");
    await outlineItems(page).first().click();
    await expect.poll(() => selectedIds(page)).toEqual(["g"]);

    const box = (await mathOnBoard(page).boundingBox())!;
    await fromContextMenu(page, { x: box.x + box.width / 2, y: box.y + box.height / 3 }, "Copy to clipboard as PNG");
    await expect(copyNotice(page)).toContainText("Copied selection to clipboard as PNG");

    // The picture is the graph, with Excalidraw's room around it, drawn in its
    // curve's and placed line's colors rather than filled with grey.
    const picture = await clipboardPng(page, [CURVE, PLACED_LINE, PLACEHOLDER], [inPicture(g)]);
    expect(picture).not.toBeNull();
    expect(picture!.width).toBe(Math.round(g.width) + 20);
    expect(picture!.height).toBe(Math.round(g.height) + 20);
    const [[curve, line, grey]] = picture!.shares as [[number, number, number]];
    expect(curve).toBeGreaterThan(0.01);
    expect(line).toBeGreaterThan(0.005);
    expect(grey).toBeLessThan(0.2);
  });

  test("the whole board copies with its equation, number line and a graph out of view, as PNG and SVG", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openBoard(page, [
      equation("e", 40, 40),
      numberLine("n", 40, 160),
      rectangle("r", 700, 160),
      graph("g", 2600, 160),
    ]);
    const [eq, line, far] = await Promise.all(["e", "n", "g"].map((id) => boxOf(page, id)));
    await expect(outlineItems(page).nth(1)).toHaveAccessibleName(/Number line/);
    // Opening a board fits it all in view; back at 100%, the far graph is out of
    // view, so Excalidraw doesn't draw it on the board at all (the new board draws everything).
    if ((await boardKind(page)) === "excalidraw") {
      await page.getByRole("button", { name: /Reset zoom/ }).click();
      const offScreen = () =>
        page.evaluate((x) => {
          const api = (
            window as unknown as {
              __excalidrawAPI: { getAppState(): { scrollX: number; width: number; zoom: { value: number } } };
            }
          ).__excalidrawAPI;
          const s = api.getAppState();
          return s.zoom.value === 1 && (x + s.scrollX) * s.zoom.value > s.width;
        }, far!.x);
      await expect.poll(offScreen).toBe(true);
    }

    // Nothing selected (after a click on an empty spot): the whole board.
    await page.mouse.click(900, 700);
    await expect.poll(() => selectedIds(page)).toEqual([]);
    await fromContextMenu(page, { x: 900, y: 700 }, "Copy to clipboard as PNG");
    await expect(copyNotice(page)).toContainText("Copied canvas to clipboard as PNG");
    const picture = await clipboardPng(
      page,
      [CURVE, PLACEHOLDER, INK],
      [eq!, line!, far!].map((e) => inPicture(e, 40, 40)),
    );
    expect(picture).not.toBeNull();
    const [eqShares, lineShares, farShares] = picture!.shares as [number, number, number][];
    // The equation is in dark ink, the number line's answer and the far graph's curve are blue, and none is grey.
    expect(eqShares![2]).toBeGreaterThan(0.02);
    expect(lineShares![0]).toBeGreaterThan(0.01);
    expect(farShares![0]).toBeGreaterThan(0.01);
    for (const shares of [eqShares!, lineShares!, farShares!]) expect(shares[1]).toBeLessThan(0.2);

    // As SVG: the same pictures inside it, and no placeholders.
    await fromContextMenu(page, { x: 900, y: 700 }, "Copy to clipboard as SVG");
    await expect(copyNotice(page)).toContainText("Copied canvas to clipboard as SVG");
    const svg = await page.evaluate(() => navigator.clipboard.readText());
    expect(svg).toMatch(/^<svg/);
    expect(svg).not.toContain("mathcanvas:");
    expect(svg.match(/href="data:image\/svg\+xml/g)).toHaveLength(3);
    // Its fonts are inside it too. On Excalidraw, shrinking them to the letters used needs eval, which the policy blocks
    // (e2e/test.ts), so Excalidraw embeds each whole font file instead.
    expect(svg).toMatch(/@font-face\s*\{[^}]*src:\s*url\(data:font\/woff2;base64,/);
  });

  test("a geometry copied as PNG shows its shapes, not a grey box", async ({ page }) => {
    await openBoard(page, [geometry("geo", 200, 160)]);
    const geo = await boxOf(page, "geo");
    await outlineItems(page).first().click();
    await expect.poll(() => selectedIds(page)).toEqual(["geo"]);
    await focusBoard(page);
    await page.keyboard.press("Shift+Alt+KeyC");
    await expect(copyNotice(page)).toContainText("Copied selection to clipboard as PNG");
    const picture = await clipboardPng(page, [RED, PLACEHOLDER], [inPicture(geo)]);
    expect(picture!.width).toBe(Math.round(geo.width) + 20);
    // Its outline is red (its fill is only a tint of it), and none of it is grey.
    const [[red, grey]] = picture!.shares as [[number, number]];
    expect(red).toBeGreaterThan(0.01);
    expect(grey).toBeLessThan(0.2);
  });

  test("Shift+Alt+C copies the selection as PNG too", async ({ page }) => {
    await openBoard(page, [numberLine("n", 100, 160)]);
    const line = await boxOf(page, "n");
    await outlineItems(page).first().click();
    await expect.poll(() => selectedIds(page)).toEqual(["n"]);
    await focusBoard(page);
    await page.keyboard.press("Shift+Alt+KeyC");
    await expect(copyNotice(page)).toContainText("Copied selection to clipboard as PNG");
    const picture = await clipboardPng(page, [CURVE, PLACEHOLDER], [inPicture(line)]);
    const [[answer, grey]] = picture!.shares as [[number, number]];
    expect(answer).toBeGreaterThan(0.01);
    expect(grey).toBeLessThan(0.2);
  });
});
