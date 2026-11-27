import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { boardKind, lastAnnouncement, openApp, outlineItems, outlineName } from "./helpers";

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
  const canvas = page.locator("canvas.excalidraw__canvas.interactive");
  const box = (await canvas.boundingBox())!;
  // Excalidraw takes a paste only while the board has focus, as it does after a click on it.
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
    // Pasting and dropping pictures on the board: 1.8.
    test(
      `a picture can be ${how === "drop" ? "dropped" : "pasted"} on the board, described, and is saved`,
      { tag: ["@excalidraw", "@needs-1.8"] },
      async ({ page }) => {
        await openApp(page);
        await sendPicture(page, how);
        await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Picture 1, Picture"));
        await expect
          .poll(() => lastAnnouncement(page))
          .toBe("Added Picture 1. Describe it in the details panel so it can be read aloud");
        await outlineItems(page).first().click();
        await expect(details(page)).toContainText("not described yet");

        const description = page.getByRole("textbox", { name: "Description (alt text)" });
        await description.fill("An orange rectangle");
        await description.press("Tab");
        await expect(details(page)).toContainText("showing “An orange rectangle”");

        // After a reload it's still there, drawn from the saved board.
        await page.waitForTimeout(800);
        await openApp(page);
        await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Picture 1, Picture"));
        await expect.poll(() => pictureFiles(page)).toEqual(["data:image/png"]);
      },
    );
  }

  test("Add object adds a picture from a file, with its description, sized to fit", async ({ page }) => {
    await openApp(page);
    const base64 = await pngBase64(page);
    await page.getByRole("button", { name: "Add object" }).click();
    const dialog = page.getByRole("dialog", { name: "Add object" });
    await dialog.getByRole("radio", { name: "Picture", exact: true }).check();
    await dialog.getByLabel("Picture file").setInputFiles({
      name: "orange.png",
      mimeType: "image/png",
      buffer: Buffer.from(base64, "base64"),
    });
    await expect(dialog.locator("img")).toBeVisible();
    await dialog.getByRole("textbox", { name: "Description (alt text)" }).fill("An orange rectangle");
    await dialog.getByRole("button", { name: "Add to board" }).click();
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("Picture 1, Picture"));
    await expect(details(page)).toContainText("Picture 200 wide by 120 tall");
    await expect(details(page)).toContainText("showing “An orange rectangle”");
    await expect.poll(() => pictureFiles(page)).toEqual(["data:image/png"]);
  });
});
