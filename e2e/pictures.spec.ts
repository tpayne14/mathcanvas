import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithFile,
  boardKind,
  lastAnnouncement,
  openApp,
  openDetails,
  openList,
  outlineItems,
  outlineName,
  selectedIds,
} from "./helpers";

function details(page: Page) {
  return page.getByTestId("details-description");
}

/** A picture made in the page: a 200 × 120 orange rectangle, as PNG bytes in base64. */
async function pngBase64(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 120;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f08c00";
    ctx.fillRect(0, 0, 200, 120);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
}

/** Sends a picture file to the board the way a drop or a paste does. */
async function sendPicture(page: Page, how: "drop" | "paste") {
  const base64 = await pngBase64(page);
  // Excalidraw's interactive canvas, or the new board itself.
  const canvas = page.locator("canvas.excalidraw__canvas.interactive, #canvas-region .mc-board");
  const box = (await canvas.boundingBox())!;
  // A board takes a paste only while it has focus, as it does after a click on it.
  if (how === "paste") await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await canvas.evaluate(
    (el, { base64, how, x, y }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "orange.png", { type: "image/png" }));
      if (how === "paste") {
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        return;
      }
      for (const type of ["dragenter", "dragover", "drop"]) {
        el.dispatchEvent(
          new DragEvent(type, { dataTransfer: data, clientX: x, clientY: y, bubbles: true, cancelable: true }),
        );
      }
    },
    { base64, how, x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
}

/** The start of each picture's data on the board, on either board: Excalidraw's files, or the SVG board's `<image>`s. */
async function pictureFiles(page: Page) {
  if ((await boardKind(page)) === "svg")
    return page
      .locator('#canvas-region .mc-board [data-object-type="image"] image')
      .evaluateAll((images) => images.map((i) => (i.getAttribute("href") ?? "").slice(0, 14)));
  return page.evaluate(() => {
    const api = (
      window as unknown as {
        __excalidrawAPI: {
          getSceneElements(): { type: string; fileId?: string }[];
          getFiles(): Record<string, { dataURL: string }>;
        };
      }
    ).__excalidrawAPI;
    const files = api.getFiles();
    return api
      .getSceneElements()
      .filter((e) => e.type === "image")
      .map((e) => (e.fileId && files[e.fileId]?.dataURL.slice(0, 14)) || "");
  });
}

test.describe("pictures", () => {
  for (const how of ["drop", "paste"] as const) {
    test(`a picture can be ${how === "drop" ? "dropped" : "pasted"} on the board, described, and is saved`, async ({
      page,
    }) => {
      await openApp(page);
      await sendPicture(page, how);
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Picture 1, Picture"));
      await expect
        .poll(() => lastAnnouncement(page))
        .toBe("Added Picture 1. Describe it in the details panel so it can be read aloud");
      await outlineItems(page).first().click();
      await expect(details(page)).toContainText("not described yet");

      const description = page.getByRole("textbox", { name: "Description (alt text)" });
      await openDetails(page);
      await description.fill("An orange rectangle");
      await description.press("Tab");
      await expect(details(page)).toContainText("showing “An orange rectangle”");

      // After a reload it's still there, drawn from the saved board.
      await page.waitForTimeout(800);
      await openApp(page);
      await openList(page);
      await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Picture 1, Picture"));
      await expect.poll(() => pictureFiles(page)).toEqual(["data:image/png"]);
    });
  }

  test("the bar over a picture has Describe, which goes to its description, and Replace, which swaps the file", async ({
    page,
  }) => {
    await openApp(page);
    await sendPicture(page, "drop");
    await outlineItems(page).first().click();
    const bar = page.getByRole("toolbar", { name: "Picture tools" });
    await bar.getByRole("button", { name: "Describe", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Description (alt text)" })).toBeFocused();
    await page.getByRole("textbox", { name: "Description (alt text)" }).fill("An orange rectangle");
    await page.getByRole("textbox", { name: "Description (alt text)" }).press("Tab");

    const jpeg = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 50;
      canvas.height = 50;
      canvas.getContext("2d")!.fillRect(0, 0, 50, 50);
      return canvas.toDataURL("image/jpeg").split(",")[1]!;
    });
    await openList(page);
    await outlineItems(page).first().click();
    await bar.getByLabel("Choose a picture to put here").setInputFiles({
      name: "black.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(jpeg, "base64"),
    });
    await expect.poll(() => pictureFiles(page)).toEqual(["data:image/jpe"]);
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Replaced the picture/);
    await openDetails(page);
    await expect(details(page)).toContainText("showing “An orange rectangle”");
  });

  test("Add → Picture adds a picture from a file, selected and sized to fit, and its description is added in Details", async ({
    page,
  }) => {
    await openApp(page);
    const base64 = await pngBase64(page);
    await addWithFile(page, "Picture", {
      name: "orange.png",
      mimeType: "image/png",
      buffer: Buffer.from(base64, "base64"),
    });
    await expect
      .poll(() => lastAnnouncement(page))
      .toBe("Added Picture 1. Describe it in the details panel so it can be read aloud");
    await expect.poll(() => selectedIds(page)).toHaveLength(1);
    await openDetails(page);
    await page.getByRole("textbox", { name: "Description (alt text)" }).fill("An orange rectangle");
    await page.getByRole("textbox", { name: "Description (alt text)" }).press("Tab");
    await expect(details(page)).toContainText("Picture 200 wide by 120 tall");
    await openList(page);
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Picture 1, Picture"));
    await expect(details(page)).toContainText("showing “An orange rectangle”");
    await expect.poll(() => pictureFiles(page)).toEqual(["data:image/png"]);
  });
});
