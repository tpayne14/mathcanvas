import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardKind,
  boardObjects,
  boardSelection,
  boardToPage,
  dragOnCanvas,
  expectAccessible,
  focusBoard,
  lastAnnouncement,
  openApp,
  outlineItems,
  outlineName,
} from "./helpers";

/**
 * What's on the board with what frames need: its type (Excalidraw's: a shape's kind, "embeddable" for math),
 * frame and name, on either board.
 */
async function frameScene(page: Page) {
  if ((await boardKind(page)) === "svg") {
    return (await boardObjects(page)).map((o) => {
      const size = "size" in o ? o.size : { width: 0, height: 0 };
      return {
        id: o.id,
        type:
          o.type === "shape" ? o.kind : o.type === "equation" || o.type === "graph" ? "embeddable" : (o.type as string),
        frameId: o.frameId ?? null,
        name: o.type === "frame" ? o.label : null,
        containerId: null,
        x: o.position.x,
        y: o.position.y,
        width: size.width,
        height: size.height,
      };
    });
  }
  return page.evaluate(() => {
    const api = (
      window as unknown as {
        __excalidrawAPI: {
          getSceneElements(): {
            id: string;
            type: string;
            frameId: string | null;
            name?: string | null;
            containerId?: string | null;
            x: number;
            y: number;
            width: number;
            height: number;
          }[];
        };
      }
    ).__excalidrawAPI;
    return api.getSceneElements().map(({ id, type, frameId, name, containerId, x, y, width, height }) => ({
      id,
      type,
      frameId,
      name: name ?? null,
      containerId: containerId ?? null,
      x,
      y,
      width,
      height,
    }));
  });
}

/** Where a point on the board (canvas units) is on screen. */
const toScreen = boardToPage;

/** Drops a picture (a 200 × 120 orange rectangle) in the middle of the board. */
async function dropPicture(page: Page) {
  const canvas = page.locator("canvas.excalidraw__canvas.interactive, #canvas-region .mc-board");
  const box = (await canvas.boundingBox())!;
  await canvas.evaluate(
    (el, { x, y }) => {
      const picture = document.createElement("canvas");
      picture.width = 200;
      picture.height = 120;
      const ctx = picture.getContext("2d")!;
      ctx.fillStyle = "#f08c00";
      ctx.fillRect(0, 0, 200, 120);
      const base64 = picture.toDataURL("image/png").split(",")[1]!;
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "orange.png", { type: "image/png" }));
      for (const type of ["dragenter", "dragover", "drop"]) {
        el.dispatchEvent(
          new DragEvent(type, { dataTransfer: data, clientX: x, clientY: y, bubbles: true, cancelable: true }),
        );
      }
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
}

const frames = async (page: Page) => (await frameScene(page)).filter((e) => e.type === "frame");

/** The frame's name, written above it on the board (either board). */
function frameName(page: Page, name: string) {
  return page
    .locator('#canvas-region .excalidraw, #canvas-region .mc-objects [data-part="name"]')
    .getByText(name, { exact: true })
    .or(page.locator('#canvas-region .mc-objects text[data-part="name"]', { hasText: new RegExp(`^${name}$`) }));
}

/** An item on the board's right-click menu: Excalidraw's, or the new board's. */
function menuItem(page: Page, name: string) {
  return page
    .locator(".context-menu")
    .getByText(name, { exact: true })
    .or(page.getByRole("menuitem", { name, exact: true }));
}

async function wrapOnCanvas(page: Page, at: { x: number; y: number }) {
  const point = await toScreen(page, at.x, at.y);
  await page.mouse.click(point.x, point.y, { button: "right" });
  await menuItem(page, "Wrap selection in frame").click();
}

const shotDir = process.env.FRAME_SHOTS;

test.describe("frames", () => {
  // On the new board, still to do (1.8's board-only part, on the board).
  test(
    "a frame wrapped on the canvas stays after deselecting, undoes, and comes back after a reload",
    { tag: ["@excalidraw", "@needs-1.8"] },
    async ({ page }, testInfo) => {
      await openApp(page);
      await page.getByRole("button", { name: "Rectangle" }).click();
      await dragOnCanvas(page, [100, 100], [260, 200]);
      await page.getByRole("button", { name: "Oval" }).click();
      await dragOnCanvas(page, [320, 100], [440, 220]);
      await expect(outlineItems(page)).toHaveCount(2);

      // Select both with a box drawn around them, then "Wrap selection in frame" from the right-click menu.
      await dragOnCanvas(page, [60, 60], [500, 260]);
      await expect(outlineItems(page).nth(1)).toHaveAttribute("aria-selected", "true");
      const [rect] = await frameScene(page);
      await wrapOnCanvas(page, { x: rect!.x + 4, y: rect!.y + rect!.height / 2 });
      await expect.poll(async () => (await frames(page)).length).toBe(1);
      expect(await lastAnnouncement(page)).toBe("Put 2 objects in a new frame, Frame 1");

      // Clicking empty board deselects. The frame stays, holding both shapes.
      await dragOnCanvas(page, [700, 400], [701, 401]);
      await expect(outlineItems(page).first()).toHaveAttribute("aria-selected", "false");
      await page.waitForTimeout(300);
      const [frame] = await frames(page);
      expect(frame).toMatchObject({ name: "Frame 1" });
      const shapes = (await frameScene(page)).filter((e) => e.type === "rectangle" || e.type === "ellipse");
      expect(shapes.map((e) => e.frameId)).toEqual([frame!.id, frame!.id]);
      await expect(frameName(page, "Frame 1")).toBeVisible();
      await expect(outlineItems(page)).toHaveCount(3);
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Frame 1, Frame"));
      await expect(outlineItems(page).first()).toHaveAccessibleDescription(/Holds 2 objects: Rectangle 1 and Oval 1$/);
      await expect(outlineItems(page).nth(1)).toHaveAccessibleDescription(/\. In Frame 1$/);
      if (shotDir) await page.screenshot({ path: `${shotDir}/after-deselect.png` });
      // Its name on the board is readable (axe checks its contrast), and the outline stays a valid listbox.
      await expectAccessible(page, testInfo, "frame");

      // One undo step takes the frame away, and redo brings it back.
      await focusBoard(page);
      await page.keyboard.press("ControlOrMeta+Z");
      await expect.poll(async () => (await frames(page)).length).toBe(0);
      await expect(outlineItems(page)).toHaveCount(2);
      expect(await lastAnnouncement(page)).toBe("Undid: Put 2 objects in a new frame, Frame 1");
      expect((await frameScene(page)).map((e) => e.frameId)).toEqual([null, null]);
      await page.keyboard.press("ControlOrMeta+Y");
      await expect.poll(async () => (await frames(page)).length).toBe(1);

      // It's saved: after a reload it's there, with both shapes in it.
      await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
      await page.reload();
      await expect(page.getByRole("button", { name: "Rectangle" })).toBeEnabled();
      await expect(outlineItems(page)).toHaveCount(3);
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Frame 1, Frame"));
      await expect.poll(async () => (await frames(page)).length).toBe(1);
      const reloaded = await frameScene(page);
      const reloadedFrame = reloaded.find((e) => e.type === "frame")!;
      expect(reloaded.filter((e) => e.type !== "frame").map((e) => e.frameId)).toEqual([
        reloadedFrame.id,
        reloadedFrame.id,
      ]);
      await expect(frameName(page, "Frame 1")).toBeVisible();
      if (shotDir) await page.screenshot({ path: `${shotDir}/after-reload.png` });
    },
  );

  // On the new board, still to do (1.8's board-only part, on the board).
  test(
    "moving, renaming and deleting a frame on the canvas, and taking things out of it",
    { tag: ["@excalidraw", "@needs-1.8"] },
    async ({ page }) => {
      await openApp(page);
      await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 100 });
      await addWithKeyboard(page, { kind: "Oval", x: 320, y: 100 });
      await outlineItems(page).first().click();
      await outlineItems(page)
        .nth(1)
        .click({ modifiers: ["Shift"] });
      await wrapOnCanvas(page, { x: 104, y: 150 });
      await expect.poll(async () => (await frames(page)).length).toBe(1);
      const [frame] = await frames(page);

      // Dragging the frame by its name moves what's in it too, as one undo step.
      const name = (await frameName(page, "Frame 1").boundingBox())!;
      await page.mouse.move(name.x + 10, name.y + name.height / 2);
      await page.mouse.down();
      await page.mouse.move(name.x + 60, name.y + 40, { steps: 5 });
      await page.mouse.move(name.x + 110, name.y + 80, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => (await frames(page))[0]!.x).toBeGreaterThan(frame!.x + 50);
      expect(await lastAnnouncement(page)).toBe("Moved Frame 1 and the 2 objects in it");
      const moved = await frameScene(page);
      expect(moved.find((e) => e.type === "rectangle")!.x).toBeGreaterThan(150);
      await expect(
        page.getByRole("option", { name: outlineName("Rectangle 1, Rectangle") }),
      ).toHaveAccessibleDescription(/\. In Frame 1$/);

      // Double-clicking its name renames it.
      const newName = (await frameName(page, "Frame 1").boundingBox())!;
      await page.mouse.dblclick(newName.x + 10, newName.y + newName.height / 2);
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("Problem 1");
      await page.keyboard.press("Enter");
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Problem 1, Frame"));
      expect(await lastAnnouncement(page)).toBe("Renamed Frame 1 to Problem 1");
      expect((await frames(page))[0]!.name).toBe("Problem 1");

      // "Remove all elements from frame" from the right-click menu on the frame.
      const label = (await frameName(page, "Problem 1").boundingBox())!;
      await page.mouse.click(label.x + 10, label.y + label.height / 2, { button: "right" });
      await menuItem(page, "Remove all elements from frame").click();
      // Now in no frame, the shapes are listed in stacking order again, the frame (on top) last.
      await expect(outlineItems(page).last()).toHaveAccessibleDescription(/\. Nothing in it yet$/);
      expect(await lastAnnouncement(page)).toBe("Took 2 objects out of Problem 1");
      await page.keyboard.press("ControlOrMeta+Z");
      await expect(outlineItems(page).first()).toHaveAccessibleDescription(/Holds 2 objects/);

      // Deleting the frame leaves what was in it on the board.
      await outlineItems(page).first().click();
      await focusBoard(page);
      await page.keyboard.press("Delete");
      await expect.poll(async () => (await frames(page)).length).toBe(0);
      await expect(outlineItems(page)).toHaveCount(2);
      expect(await lastAnnouncement(page)).toBe("Deleted Problem 1. The 2 objects in it stayed on the board");
      expect((await frameScene(page)).map((e) => e.frameId)).toEqual([null, null]);
      await page.keyboard.press("ControlOrMeta+Z");
      await expect.poll(async () => (await frames(page)).length).toBe(1);
      await expect(outlineItems(page).first()).toHaveAccessibleDescription(/Holds 2 objects/);
    },
  );

  test("equations and pictures can be put in a frame from the details panel, and copied with it", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "x^2=9", x: 100, y: 100 });
    await addWithKeyboard(page, { kind: "Rectangle", x: 100, y: 220 });
    await dropPicture(page);
    await expect(outlineItems(page)).toHaveCount(3);
    await outlineItems(page).first().click();
    await outlineItems(page)
      .nth(1)
      .click({ modifiers: ["Shift"] });
    await outlineItems(page)
      .nth(2)
      .click({ modifiers: ["Shift"] });
    await page.getByRole("button", { name: "Put in a new frame" }).click();
    await expect.poll(async () => (await frames(page)).length).toBe(1);
    const [frame] = await frames(page);
    const inside = (await frameScene(page)).filter((e) => e.type === "embeddable" || e.type === "image");
    expect(inside.map((e) => e.frameId)).toEqual([frame!.id, frame!.id]);
    // The frame fits around both, with a little room.
    expect(frame!.x).toBeLessThan(100);
    expect(frame!.y).toBeLessThan(100);
    expect(frame!.y + frame!.height).toBeGreaterThan(320);
    await expect(page.getByRole("heading", { name: "In this frame" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Take out Rectangle 1$/ })).toBeVisible();

    // An object's details choose its frame.
    await outlineItems(page).nth(1).click();
    await expect(page.getByRole("combobox", { name: "Frame" })).toHaveValue(frame!.id);
    await page.getByRole("combobox", { name: "Frame" }).selectOption({ label: "Not in a frame" });
    await expect.poll(async () => (await frameScene(page)).find((e) => e.type === "embeddable")!.frameId).toBeNull();
    await page.keyboard.press("ControlOrMeta+Z");
    await expect
      .poll(async () => (await frameScene(page)).find((e) => e.type === "embeddable")!.frameId)
      .toBe(frame!.id);

    // Copy and paste the frame on the canvas: a second frame, with copies of what's in it.
    await outlineItems(page).first().click();
    // Copy only once the board has the frame selected too (the outline's selection reaches it a moment later).
    await expect.poll(() => boardSelection(page)).toContain(frame!.id);
    await focusBoard(page);
    await page.keyboard.press("ControlOrMeta+C");
    // Excalidraw pastes where the pointer is, and only while it's over the board.
    const empty = await toScreen(page, 800, 150);
    await page.mouse.move(empty.x, empty.y);
    await page.keyboard.press("ControlOrMeta+V");
    await expect.poll(async () => (await frames(page)).length).toBe(2);
    await expect(outlineItems(page)).toHaveCount(8);
    const pasted = await frameScene(page);
    const second = pasted.filter((e) => e.type === "frame")[1]!;
    expect(
      pasted
        .filter((e) => e.frameId === second.id && !e.containerId)
        .map((e) => e.type)
        .sort(),
    ).toEqual(["embeddable", "image", "rectangle"]);
    await expect(page.getByRole("option", { name: outlineName("Frame 2, Frame") })).toHaveAccessibleDescription(
      /Holds 3 objects/,
    );
  });
});
