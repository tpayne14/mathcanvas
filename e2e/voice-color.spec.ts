import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { fakeRecognition, focusBoard, lastAnnouncement, openApp, say } from "./helpers";

/** "make it red", "color it blue", "change the color to green" (owner follow-up, 17 December 2026). */

type Doc = { objects: Record<string, { type: string; style?: { stroke: string }; color?: string }> };
const doc = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __mathcanvas: { workspace: { store: { getState(): { doc: Doc } } } } };
    return Object.values(w.__mathcanvas.workspace.store.getState().doc.objects);
  });

async function talk(page: Page, words: string) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await say(page, words);
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("mic").last()).toHaveAttribute("aria-pressed", "false");
}

test.describe("color commands", () => {
  test("the command box colors the selected shape, and says so; undo puts it back", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("add a rectangle");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
    await focusBoard(page);
    await page.keyboard.press("/");
    await page.keyboard.type("make it red");
    await expect(page.getByRole("listbox", { name: "Things to do" }).getByRole("option").first()).toHaveAccessibleName(
      /Run “make it red”/,
    );
    await page.keyboard.press("Enter");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Colored .* red$/);
    expect((await doc(page)).find((o) => o.type === "shape")?.style?.stroke.toLowerCase()).toBe("#e03131");
    await page.getByRole("button", { name: "Undo" }).click();
    expect((await doc(page)).find((o) => o.type === "shape")?.style?.stroke.toLowerCase()).not.toBe("#e03131");
  });

  test("voice: a shape, a sticky note, an unknown color and nothing selected", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await talk(page, "add a rectangle");
    await expect.poll(async () => (await doc(page)).some((o) => o.type === "shape")).toBe(true);
    await talk(page, "make it blue");
    await expect.poll(() => lastAnnouncement(page)).toMatch(/^Colored .* blue$/);
    expect((await doc(page)).find((o) => o.type === "shape")?.style?.stroke.toLowerCase()).toBe("#1971c2");

    await talk(page, "color it banana");
    await expect(page.getByTestId("voice-strip").last()).toContainText("I don't know the color “banana”");

    await talk(page, "add a note: check my work");
    await talk(page, "select note 1");
    await talk(page, "make it pink");
    await expect.poll(async () => (await doc(page)).find((o) => o.type === "note")?.color).toBe("pink");
    await talk(page, "change the color to red");
    await expect(page.getByTestId("voice-strip").last()).toContainText("A sticky note can't be red");

    // A shape takes any palette color.
    await talk(page, "select rectangle 1");
    await talk(page, "make it green");
    await expect
      .poll(async () => (await doc(page)).find((o) => o.type === "shape")?.style?.stroke.toLowerCase())
      .toBe("#2f9e44");
  });
});
