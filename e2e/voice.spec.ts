import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  chooseFromMenu,
  expectAccessible,
  fakeRecognition,
  lastAnnouncement,
  openApp,
  outlineItems,
  outlineName,
  say,
} from "./helpers";

const mic = (page: Page) => page.getByTestId("mic");
const strip = (page: Page) => page.getByTestId("voice-strip");

/** Holds the mic button down while `speak` runs, then lets go. */
async function holdMic(page: Page, speak: () => Promise<void>) {
  const box = (await mic(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await speak();
  await page.mouse.up();
}

/** Holds Shift + Space while `speak` runs. */
async function holdShiftSpace(page: Page, speak: () => Promise<void>) {
  await page.keyboard.down("Shift");
  await page.keyboard.down("Space");
  await speak();
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
}

test.describe("voice input", () => {
  test("spoken math goes into the new graph's function, ready to check before Enter", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    await page.mouse.click(500, 400);
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();

    await holdShiftSpace(page, async () => {
      await expect(strip(page)).toContainText("Listening");
      await say(page, "y equals two x plus one");
    });
    await expect(field).toHaveJSProperty("value", "y=2x+1");
    // The field keeps focus, and nothing is saved until Enter.
    await expect(field).toBeFocused();
    await expect(outlineItems(page)).toHaveCount(0);
    await expect(strip(page)).toContainText("Heard “y equals two x plus one”");
    expect(await lastAnnouncement(page)).toBe("Typed y equals 2 x plus 1");

    await page.keyboard.press("Enter");
    await expect(page.locator("#outline-region")).toContainText("Line, slope 2, y-intercept 1");
  });

  test("the mic button types spoken math at the cursor of a graph being edited", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x", x: 100, y: 100 });
    const graph = (await page.locator(".excalidraw__embeddable-container").boundingBox())!;
    await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
    const panel = page.getByRole("group", { name: "Edit Graph 1" });
    await panel.getByRole("button", { name: "Add function" }).click();
    const second = panel.getByTestId("graph-function").nth(1);
    await expect(second).toBeFocused();

    // Pressing the mic doesn't take focus from the field; the recognizer's
    // first guess that reads as math is used.
    await holdMic(page, async () => {
      await expect(mic(page)).toHaveAttribute("aria-pressed", "true");
      await say(
        page,
        "why equals a the quantity x minus h squared plus kay",
        "y equals a the quantity x minus h squared plus k",
      );
    });
    await expect(second).toHaveJSProperty("value", "y=a\\left(x-h\\right)^2+k");
    await expect(second).toBeFocused();
    // Plotted as typed: its letters get sliders.
    for (const name of ["a", "h", "k"]) {
      await expect(page.getByTestId("graph-sliders").locator(`input[data-parameter="${name}"]`)).toBeVisible();
    }
  });

  test("words go to the text being edited, the selected text, or a new text box", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await page.locator("#canvas-region .excalidraw").focus();

    // Nothing open or selected: a new text box, capitalized.
    await holdMic(page, () => say(page, "the slope is 2"));
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("The slope is 2, Text"));
    await expect(strip(page)).toContainText("Added a new text box");

    // It's selected now, so more words are added to it.
    await holdShiftSpace(page, () => say(page, "and more"));
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("The slope is 2 and more, Text"));

    // In a text field (the details panel's Name), at the cursor.
    const name = page.getByRole("textbox", { name: "Name" });
    await name.fill("");
    await name.focus();
    await holdShiftSpace(page, () => say(page, "my notes"));
    await expect(name).toHaveValue("My notes");
    await expect(name).toBeFocused();
  });

  test("speech that isn't math says why and leaves the field alone", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.click(600, 400);
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await holdShiftSpace(page, () => say(page, "x squared plus elephant"));
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect(strip(page)).toContainText("Couldn't read “x squared plus elephant” as math");
    await expect(field).toHaveJSProperty("value", "");
    await expect(field).toBeFocused();
  });

  test("a blocked microphone explains itself", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await holdMic(page, async () => {
      await page.waitForFunction(() => (window as unknown as { __recognition?: unknown }).__recognition);
      await page.evaluate(() =>
        (window as unknown as { __failRecognition(c: string): void }).__failRecognition("not-allowed"),
      );
    });
    await expect(strip(page)).toContainText("isn't allowed to use the microphone");
    expect(await lastAnnouncement(page, "assertive")).toContain("isn't allowed to use the microphone");
  });

  test("Shift + Space never types a space, and Settings can turn it off or make the mic a toggle", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    const name = page.getByRole("textbox", { name: "Name" });
    await addWithKeyboard(page, { kind: "Text", text: "hi", x: 100, y: 100 });
    await name.fill("ab");
    await name.press("Shift+Space");
    await expect(name).toHaveValue("ab");

    await chooseFromMenu(page, "Settings");
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("checkbox", { name: "Hold Shift + Space to talk" }).uncheck();
    await settings.getByRole("checkbox", { name: "Tap to start and stop the mic" }).check();
    await settings.getByRole("button", { name: "Done" }).click();

    await name.focus();
    await name.press("End");
    await name.press("Shift+Space");
    await expect(name).toHaveValue("ab ");

    // Tap mode: press once to start, again to finish.
    await name.focus();
    await mic(page).click();
    await expect(mic(page)).toHaveAttribute("aria-pressed", "true");
    await say(page, "cd");
    await mic(page).click();
    await expect(name).toHaveValue("ab cd");
    await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
  });

  test("without speech recognition the mic is off and says why", async ({ page }) => {
    await fakeRecognition(page, { supported: false });
    await openApp(page);
    await expect(mic(page)).toBeDisabled();
    await expect(mic(page)).toHaveAttribute("title", /can't take voice input/);
  });

  test("the mic and the voice strip pass axe", async ({ page }, testInfo) => {
    await fakeRecognition(page);
    await openApp(page);
    await page.locator("#canvas-region .excalidraw").focus();
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await expect(strip(page)).toContainText("Listening");
    await expectAccessible(page, testInfo, "voice-listening");
    await say(page, "x squared");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect(strip(page)).toContainText("Added a new text box");
    await expectAccessible(page, testInfo, "voice-result");
  });
});
