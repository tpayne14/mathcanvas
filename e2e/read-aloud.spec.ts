import { expect, test } from "./test";
import { addWithKeyboard, chooseFromMenu, expectAccessible, fakeSpeech, openApp, outlineItems } from "./helpers";

test.describe("read aloud", () => {
  test.beforeEach(async ({ page }) => {
    await fakeSpeech(page);
  });

  test("nothing plays until a Read button is pressed", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "hello there" });
    await expect(page.getByTestId("reading-strip")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
  });

  test("reads the selected object with the current word highlighted, and stops", async ({ page }, testInfo) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Equation", latex: "2x+3=7" });
    // Slow the fake voice so the strip is still up while axe scans it.
    await page.evaluate(() => ((window as unknown as { __speechWordMs: number }).__speechWordMs = 3000));
    await page.getByRole("button", { name: "Read selected" }).click();

    const strip = page.getByTestId("reading-strip");
    await expect(strip).toContainText("2 x plus 3 equals 7");
    await expect(strip.locator("mark")).toHaveText(/\S+/);
    await expectAccessible(page, testInfo, "reading");

    await strip.getByRole("button", { name: "Stop reading" }).click();
    await expect(strip).toHaveCount(0);
  });

  test("reads the whole board when nothing is selected", async ({ page }) => {
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "Solve for x" });
    await addWithKeyboard(page, { kind: "Graph", latex: "y=2x+1" });
    await outlineItems(page).first().focus();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Read board" }).click();
    const strip = page.getByTestId("reading-strip");
    await expect(strip).toContainText("The board has 2 objects.");
    await expect(strip).toContainText("Line, slope 2, y-intercept 1");
  });

  test("the chosen voice is used even if the browser is still loading its voices", async ({ page }) => {
    await fakeSpeech(page, {
      voicesLate: true,
      voices: [
        { name: "Test Voice", voiceURI: "test-voice", lang: "en-US", default: true, localService: true },
        { name: "Other Voice", voiceURI: "other-voice", lang: "en-US", localService: true },
      ],
    });
    await page.addInitScript(() =>
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { voiceURI: "other-voice" }, version: 1 })),
    );
    await openApp(page);
    await page.getByRole("button", { name: "Read board" }).click();
    await expect(page.getByTestId("reading-strip")).toBeVisible();
    await page.evaluate(() => (window as unknown as { __loadVoices(): void }).__loadVoices());
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __lastVoice?: string }).__lastVoice))
      .toBe("other-voice");
  });

  test("speed, voice and highlighting are remembered", async ({ page }) => {
    await openApp(page);
    await chooseFromMenu(page, "Settings");
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("combobox", { name: "Voice" }).selectOption("test-voice");
    await dialog.getByRole("slider", { name: /Speed/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByText("Speed: 1.25×")).toBeVisible();
    await dialog.getByRole("checkbox", { name: "Highlight each word as it's read" }).uncheck();
    await page.reload();
    await chooseFromMenu(page, "Settings");
    await expect(page.getByRole("combobox", { name: "Voice" })).toHaveValue("test-voice");
    await expect(page.getByText("Speed: 1.25×")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Highlight each word as it's read" })).not.toBeChecked();
  });
});

test.describe("read aloud with an online voice", () => {
  const google = { name: "Google US English", voiceURI: "Google US English", lang: "en-US", localService: false };
  const local = { name: "Microsoft David", voiceURI: "david", lang: "en-US", localService: true, default: true };

  test("the most natural voice is the default, and Settings says it's online", async ({ page }) => {
    await fakeSpeech(page, { voices: [local, google], reportsWords: false });
    await openApp(page);
    await chooseFromMenu(page, "Settings");
    const voice = page.getByRole("combobox", { name: "Voice" });
    await expect(voice.locator("option").first()).toHaveText("Most natural: Google US English");
    await expect(voice).toHaveAccessibleDescription(/Google US English is an online voice.*sent to Google/);
    await voice.selectOption("david");
    await expect(voice).toHaveAccessibleDescription(/nothing is sent anywhere/);
  });

  test("words are highlighted even though the voice doesn't say where it is", async ({ page }) => {
    await fakeSpeech(page, { voices: [local, google], reportsWords: false });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "one two three four five six seven eight nine ten" });
    await page.evaluate(() => ((window as unknown as { __speechWordMs: number }).__speechWordMs = 400));
    await page.getByRole("button", { name: "Read selected" }).click();
    const mark = page.getByTestId("reading-strip").locator("mark");
    await expect(mark).toHaveText("one");
    await expect(mark).toHaveText(/^(three|four|five|six)$/);
    expect(await page.evaluate(() => (window as unknown as { __lastVoice?: string }).__lastVoice)).toBe(
      "Google US English",
    );
  });
});
