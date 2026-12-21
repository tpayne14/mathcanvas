import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import {
  addWithKeyboard,
  boardObjects,
  expectAccessible,
  fakeRecognition,
  fakeSpeech,
  focusBoard,
  lastAnnouncement,
  mathOnBoard,
  openApp,
  outlineItems,
  outlineName,
  say,
  watchMicrophone,
  openSettings,
  openDetails,
  openDetailsSection,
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
    const graph = (await mathOnBoard(page).boundingBox())!;
    await page.mouse.dblclick(graph.x + graph.width * 0.25, graph.y + graph.height * 0.25);
    const panel = page.getByRole("group", { name: "Edit Graph 1" });
    await expect(panel.getByTestId("graph-function").first()).toBeFocused();
    // The empty row at the end of the list adds a function when typed into.
    const second = panel.getByTestId("graph-function").nth(1);
    await second.click();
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
    await focusBoard(page);

    // Nothing open or selected: a new text box, capitalized.
    await holdMic(page, () => say(page, "the slope is 2"));
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("The slope is 2, Text"));
    await expect(strip(page)).toContainText("Added a new text box");

    // It's selected now, so more words are added to it.
    await holdShiftSpace(page, () => say(page, "and more"));
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("The slope is 2 and more, Text"));

    // In a text field (the details panel's Name), at the cursor.
    const name = page.getByRole("textbox", { name: "Name" });
    await openDetails(page);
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
    await openDetails(page);
    await name.fill("ab");
    await name.press("Shift+Space");
    await expect(name).toHaveValue("ab");

    const settings = await openSettings(page, "Voice input");
    await settings.getByRole("switch", { name: "Hold Shift + Space to talk" }).uncheck();
    await settings.getByRole("switch", { name: "Tap to start and stop the mic" }).check();
    await settings.getByRole("button", { name: "Close settings" }).click();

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
    await expect(mic(page)).toHaveAttribute("aria-label", /can't take voice input/);
  });

  test("the mic and the voice strip pass axe", async ({ page }, testInfo) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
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

  test("what the mic hears shows in the command field: nothing on the board moves when it shows or goes", async ({
    page,
  }) => {
    await fakeRecognition(page);
    await openApp(page);
    // The canvas (Excalidraw's, or the SVG board's), and the toolbars along its top and bottom.
    const board = "#canvas-region .mc-board-svg:not(.mc-board-top)";
    const boxes = () =>
      Promise.all(
        ["#canvas-region", board, "[data-canvas-bar=tools]", "[data-canvas-bar=bottom]"].map((selector) =>
          page.locator(selector).boundingBox(),
        ),
      );
    const before = await boxes();
    // Once the words make a new text box, it's selected and its style toolbar joins the top bar.
    const withoutTopBar = (all: Awaited<ReturnType<typeof boxes>>) => all.filter((_, i) => i !== 2);

    await focusBoard(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await expect(strip(page)).toContainText("Listening");
    await expect(strip(page)).toContainText("Let go to finish");
    await expect(strip(page).getByTestId("voice-recording")).toBeVisible();
    expect(await boxes()).toEqual(before);
    // On a wide screen the words show in the command field itself (the Direction C design), not over the board:
    // only the words take the pointer, and the mic beside them stays free to stop.
    await expect(strip(page).locator("..")).toHaveCSS("pointer-events", "none");
    await expect(strip(page)).toHaveCSS("pointer-events", "auto");
    const pill = (await strip(page).boundingBox())!;
    const field = (await page.getByTestId("command-field").boundingBox())!;
    expect(pill.y).toBeGreaterThanOrEqual(field.y - 0.5);
    expect(pill.y + pill.height).toBeLessThanOrEqual(field.y + field.height + 0.5);
    const mic = (await page.getByTestId("command-field").getByTestId("mic").boundingBox())!;
    expect(pill.x + pill.width).toBeLessThanOrEqual(mic.x + 0.5);

    await say(page, "x squared");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await expect(strip(page)).toContainText("Added a new text box");
    expect(withoutTopBar(await boxes())).toEqual(withoutTopBar(before));

    // Dismiss is a real button, reached from the keyboard.
    await strip(page).getByRole("button", { name: "Dismiss" }).focus();
    await page.keyboard.press("Enter");
    await expect(strip(page)).toHaveCount(0);
    expect(withoutTopBar(await boxes())).toEqual(withoutTopBar(before));
  });

  test("in Interactive graphing the graph stays put while the pill shows", async ({ page }) => {
    await fakeRecognition(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2", x: 40, y: 200 });
    await focusBoard(page);
    await holdShiftSpace(page, () => say(page, "interactive mode"));
    const graphing = page.getByTestId("interactive-graphing");
    await expect(graphing).toBeVisible();
    await expect(graphing.getByTestId("mic")).toHaveAttribute("aria-pressed", "false");
    const plot = () => graphing.getByTestId("graphing-plot").boundingBox();
    const before = await plot();

    await holdShiftSpace(page, async () => {
      await expect(graphing.getByTestId("voice-strip")).toContainText("Listening");
      // The mic's label turns bold, without making the header wrap differently.
      expect(await plot()).toEqual(before);
      await say(page, "add a closed point at 2, 3");
    });
    await expect(graphing.getByTestId("voice-strip")).toContainText("Added a closed point at (2, 3)");
    expect(await plot()).toEqual(before);
  });
});

/** Holds Shift + Space, says one thing (the recognizer's guesses, best first), and lets go. */
async function talk(page: Page, ...alternatives: string[]) {
  await holdShiftSpace(page, () => say(page, ...alternatives));
  await expect(mic(page)).toHaveAttribute("aria-pressed", "false");
}

test.describe("voice commands", () => {
  test("an equation from start to finish by voice: add, say the math, check it, done", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);

    await talk(page, "add equation");
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await expect(strip(page)).toHaveAttribute("data-kind", "command");
    await expect(strip(page)).toContainText("New equation");

    await talk(page, "x squared plus elephant", "x squared plus one");
    await expect(field).toHaveJSProperty("value", "x^2+1");
    // "scratch that" takes back what was just said; nothing is on the board yet.
    await talk(page, "scratch that");
    await expect(field).toHaveJSProperty("value", "");
    await talk(page, "x squared plus 3x");
    await expect(outlineItems(page)).toHaveCount(0);

    await talk(page, "done");
    await expect(field).toBeHidden();
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("x squared plus 3 x, Equation"));
    expect(await lastAnnouncement(page)).toBe("Added equation x squared plus 3 x");

    // Commands with math in them open the field holding it, to check first.
    await talk(page, "add equation y equals 2x plus 1");
    await expect(field).toHaveJSProperty("value", "y=2x+1");
    await expect(field).toBeFocused();
    await talk(page, "done");
    await expect(outlineItems(page)).toHaveCount(2);
  });

  test("plot starts a graph, then adds to the selected one", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);

    await talk(page, "plot y equals x squared");
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    await expect(field).toHaveJSProperty("value", "y=x^2");
    await talk(page, "done");
    await expect(page.locator("#outline-region")).toContainText("Parabola");

    // The new graph is selected, so "plot" adds a function to it, ready to check.
    await talk(page, "select graph 1");
    await expect(strip(page)).toContainText("Selected Graph 1");
    await talk(page, "plot y equals 2x plus 1");
    const panel = page.getByRole("group", { name: "Edit Graph 1" });
    const rows = panel.getByTestId("graph-function");
    // The new function, and the empty row after it.
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toBeFocused();
    await expect(rows.nth(1)).toHaveJSProperty("value", "y=2x+1");

    // "scratch that" takes back what the command put in, once.
    await talk(page, "scratch that");
    await expect(rows.nth(1)).toHaveJSProperty("value", "");
    await talk(page, "scratch that");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect(rows.nth(1)).toHaveJSProperty("value", "");
    // "plot" in the editor fills an empty row, and adds a row after a full one.
    await talk(page, "plot y equals 2x plus 1");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toHaveJSProperty("value", "y=2x+1");
    await talk(page, "plot y equals 5");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(2)).toBeFocused();
    await expect(rows.nth(2)).toHaveJSProperty("value", "y=5");
    await talk(page, "scratch that");
    await expect(rows.nth(2)).toHaveJSProperty("value", "");

    await talk(page, "done");
    await expect(panel).toBeHidden();
    await expect(page.locator("#outline-region")).toContainText("Line, slope 2, y-intercept 1");

    // "undo" takes the added function back off.
    await talk(page, "undo");
    await expect(page.locator("#outline-region")).not.toContainText("Line, slope 2");
    expect(await lastAnnouncement(page)).toMatch(/^Undid: /);
  });

  test("select, set a slider, delete and undo by voice", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=mx+b", x: 100, y: 100 });
    await addWithKeyboard(page, { kind: "Text", text: "The slope is m", x: 600, y: 100 });

    await talk(page, "select the graph");
    await talk(page, "set m to negative two");
    await expect(page.getByTestId("graph-sliders").locator('input[data-parameter-value="m"]')).toHaveValue("-2");
    expect(await lastAnnouncement(page)).toBe("Set m to -2 on Graph 1");

    await talk(page, "set q to 3");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect(strip(page)).toContainText("Graph 1 has no slider called q. Its sliders are b, m.");

    await talk(page, "next");
    await expect(strip(page)).toContainText("Selected The slope is m");
    await talk(page, "delete this");
    await expect(outlineItems(page)).toHaveCount(1);
    await talk(page, "undo");
    await expect(outlineItems(page)).toHaveCount(2);
    await talk(page, "redo");
    await expect(outlineItems(page)).toHaveCount(1);
  });

  test("“play the graph” plays the selected graph's sound, and “stop” stops it", async ({ page }) => {
    await fakeSpeech(page);
    await fakeRecognition(page);
    // Slow, so it's still playing when "stop" is said.
    await page.addInitScript(() =>
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: { graphSoundSeconds: 8 }, version: 2 })),
    );
    await openApp(page);
    await addWithKeyboard(page, { kind: "Graph", latex: "y=x^2", x: 100, y: 100 });
    await talk(page, "play the graph");
    await expect(strip(page)).toContainText("Playing Graph 1: y equals x squared");
    await openDetails(page);
    await openDetailsSection(page, "Listen and read", { optional: true });
    await expect(page.getByRole("button", { name: "Stop function 1" })).toBeVisible();
    await talk(page, "stop");
    await expect(strip(page)).toContainText("Stopped the graph's sound");
    await expect(page.getByRole("button", { name: "Play function 1" })).toBeVisible();

    await addWithKeyboard(page, { kind: "Formula", latex: "a+b", x: 600, y: 100 });
    await talk(page, "play it");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect(strip(page)).toContainText("isn't a graph, so it has no sound");
    await talk(page, "play graph 1");
    await expect(strip(page)).toContainText("Playing Graph 1");
  });

  test("words that aren't a command are still typed, and Settings can turn commands off", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "the answer is next to the graph");
    await expect(outlineItems(page).first()).toHaveAccessibleName(outlineName("The answer is next to the graph, Text"));

    // In a text box, "scratch that" takes back the words just said.
    const name = page.getByRole("textbox", { name: "Name" });
    await openDetails(page);
    await name.fill("Notes");
    await name.focus();
    await name.press("End");
    await talk(page, "about slope");
    await expect(name).toHaveValue("Notes about slope");
    await talk(page, "scratch that");
    await expect(name).toHaveValue("Notes");

    const settings = await openSettings(page, "Voice input");
    await settings.getByRole("switch", { name: "Voice commands" }).uncheck();
    await settings.getByRole("button", { name: "Close settings" }).click();
    await focusBoard(page);
    await talk(page, "undo");
    await expect(strip(page)).toHaveAttribute("data-kind", "text");
    await expect(page.getByRole("textbox", { name: "Text", exact: true })).toHaveValue(
      "The answer is next to the graph undo",
    );
  });

  test("tools are chosen by name, and any button in the dock or the bar is pressed by name", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    const pen = page.getByRole("button", { name: "Pen", exact: true });
    await talk(page, "pen tool");
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await talk(page, "use the highlighter");
    await expect(page.getByRole("button", { name: "Highlighter", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(pen).toHaveAttribute("aria-pressed", "false");
    await talk(page, "select tool");
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
    await talk(page, "press pen");
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await talk(page, "select tool");

    // The bar over a selected object: a size changes the text's, More opens its menu.
    await addWithKeyboard(page, { kind: "Text", text: "Size me", x: 100, y: 100 });
    const size = async () => ((await boardObjects(page))[0] as unknown as { fontSize: number }).fontSize;
    const start = await size();
    await talk(page, "press bigger text");
    await expect.poll(size).toBeGreaterThan(start);
    await talk(page, "press more");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");

    // A name that is no button, and one that fits several, say so and press nothing.
    await talk(page, "press banana");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect(strip(page)).toContainText("There's no button called “banana”");
    await talk(page, "press s");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
  });

  test("typed commands choose tools and press buttons through the same path", async ({ page }) => {
    await openApp(page);
    await focusBoard(page);
    const typeCommand = async (text: string) => {
      await page.keyboard.press("/");
      await page.keyboard.type(text);
      await page.keyboard.press("Enter");
    };
    await typeCommand("eraser tool");
    await expect(page.getByRole("button", { name: "Eraser", exact: true })).toHaveAttribute("aria-pressed", "true");
    await typeCommand("press select");
    await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
    await focusBoard(page);
    await typeCommand("press move and resize");
    // Nothing is selected, so there is no bar to press: a typed failure is shown and announced like a spoken one.
    await expect(page.getByTestId("voice-strip")).toHaveAttribute("data-kind", "error");
    await expect(page.getByTestId("voice-strip")).toContainText("There's no button called");
    await expect.poll(() => lastAnnouncement(page, "assertive")).toContain("There's no button called");
  });

  test("the cursor moves in a math field: left, right, next term and out of the fraction", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.click(600, 400);
    const field = page.getByTestId("inline-math");
    await expect(field).toBeFocused();
    const value = () => field.evaluate((f) => (f as unknown as { value: string }).value);

    // Typing x/2 leaves the cursor in the denominator; "out of the fraction" gets out of it.
    await page.keyboard.type("x/2");
    await expect.poll(value).toBe("\\frac{x}{2}");
    await talk(page, "out of the fraction");
    await expect(strip(page)).toContainText("Moved out");
    await page.keyboard.type("+3");
    await expect.poll(value).toBe("\\frac{x}{2}+3");

    // Left and right are one place each: the 4 goes between + and 3.
    await talk(page, "left");
    await page.keyboard.type("4");
    await expect.poll(value).toBe("\\frac{x}{2}+43");
    await talk(page, "right");
    await page.keyboard.type("5");
    await expect.poll(value).toBe("\\frac{x}{2}+435");

    // A move with nowhere to go says so, and changes nothing.
    await talk(page, "out of the fraction");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect.poll(value).toBe("\\frac{x}{2}+435");

    // Terms: from the start, just after each + in turn; and back to the start of the term.
    await talk(page, "go to the start");
    await talk(page, "next term");
    await page.keyboard.type("A");
    await expect.poll(value).toBe("\\frac{x}{2}+A435");
    await talk(page, "previous term");
    await page.keyboard.type("B");
    await expect.poll(value).toBe("\\frac{x}{2}+BA435");
    // Already at the start of that term, so on to the start of the one before.
    await talk(page, "previous term");
    await talk(page, "previous term");
    await page.keyboard.type("C");
    await expect.poll(value).toBe("C\\frac{x}{2}+BA435");
    // At the very start there is no earlier term.
    await talk(page, "go to the start");
    await talk(page, "previous term");
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
  });

  test("spoken punctuation is typed as the marks, in the selected text and a text box", async ({ page }) => {
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Text", text: "The slope is 2", x: 100, y: 100 });
    const text = async () => ((await boardObjects(page))[0] as unknown as { text: string }).text;
    await talk(page, "period");
    await expect.poll(text).toBe("The slope is 2.");
    await talk(page, "what is the intercept question mark new line it is 3 comma I think");
    await expect.poll(text).toBe("The slope is 2. What is the intercept?\nIt is 3, I think");

    // In a one-line text field, at the cursor.
    const name = page.getByRole("textbox", { name: "Name" });
    await openDetails(page);
    await name.fill("Notes");
    await name.focus();
    await name.press("End");
    await talk(page, "comma");
    await talk(page, "page two");
    await expect(name).toHaveValue("Notes, page two");

    // With voice commands off the words are only words.
    const settings = await openSettings(page, "Voice input");
    await settings.getByRole("switch", { name: "Voice commands" }).uncheck();
    await settings.getByRole("button", { name: "Close settings" }).click();
    await name.focus();
    await name.press("End");
    await talk(page, "comma");
    await expect(name).toHaveValue("Notes, page two comma");
  });

  test("“what can I say” lists the commands, and “close” closes the list", async ({ page }, testInfo) => {
    await fakeRecognition(page);
    await openApp(page);
    await focusBoard(page);
    await talk(page, "what can I say");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("voice-commands")).toContainText("plot y equals x squared");
    await expectAccessible(page, testInfo, "voice-commands-list");

    // Other commands wait until the dialog is closed.
    await talk(page, "add equation");
    await expect(strip(page)).toContainText("Close the open dialog first");
    await talk(page, "close");
    await expect(dialog).toBeHidden();
  });

  test("“read this” reads the selection aloud and “read it back” reads a math field", async ({ page }) => {
    await fakeSpeech(page);
    await fakeRecognition(page);
    await openApp(page);
    await addWithKeyboard(page, { kind: "Formula", latex: "y=2x+1", x: 100, y: 100 });
    await talk(page, "read this");
    await expect(page.getByTestId("reading-strip")).toContainText("y equals 2 x plus 1");
    await talk(page, "stop reading");
    await expect(page.getByTestId("reading-strip")).toBeHidden();

    await page.getByRole("button", { name: "Formula", exact: true }).click();
    await page.mouse.click(600, 500);
    await expect(page.getByTestId("inline-math")).toBeFocused();
    await talk(page, "x cubed");
    await talk(page, "read it back");
    await expect(page.getByTestId("reading-strip")).toContainText("x cubed");
  });
});

/** What the page can see of the microphone handed to the fake recognizer, and what it asked for. */
interface MicWindow {
  __track: MediaStreamTrack | null;
  __micRequests: { audio: Record<string, unknown> }[];
  __failRecognition(code: string): void;
}
const handedTrack = (page: Page) =>
  page.evaluate(() => {
    const track = (window as unknown as MicWindow).__track;
    return track ? { kind: track.kind, state: track.readyState } : null;
  });
const micRequests = (page: Page) => page.evaluate(() => (window as unknown as MicWindow).__micRequests);
/** How far the meter's bar is filled, 0 to 1. */
const meterLevel = (meter: Locator) =>
  meter.evaluate((el) => {
    const bar = el.firstElementChild as HTMLElement;
    return Number(/scaleX\(([\d.e-]+)\)/.exec(bar.style.transform)?.[1] ?? 0);
  });

test.describe("microphone", () => {
  test("voice input opens the microphone turned up, shows how loud it is, and closes it after", async ({ page }) => {
    await fakeRecognition(page, { takesTrack: true });
    await watchMicrophone(page);
    await openApp(page);
    await focusBoard(page);
    await holdShiftSpace(page, async () => {
      await expect(strip(page)).toContainText("Listening");
      // The recognizer listens to the microphone MathCanvas opened.
      expect(await handedTrack(page)).toEqual({ kind: "audio", state: "live" });
      const meter = strip(page).getByTestId("mic-meter");
      await expect(meter).toBeVisible();
      // Chromium's fake microphone beeps.
      await expect.poll(() => meterLevel(meter), { timeout: 5000 }).toBeGreaterThan(0);
      await say(page, "the slope is 2");
    });
    await expect(strip(page)).toContainText("Added a new text box");
    expect(await handedTrack(page)).toEqual({ kind: "audio", state: "ended" });
    const requests = await micRequests(page);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.audio).toEqual({ autoGainControl: true, noiseSuppression: true, echoCancellation: true });
  });

  test("a voice too quiet to hear says what to do", async ({ page }) => {
    await fakeRecognition(page, { takesTrack: true });
    await watchMicrophone(page, { silent: true });
    await openApp(page);
    await focusBoard(page);
    await holdShiftSpace(page, async () => {
      await expect(strip(page)).toContainText("Listening");
      await page.waitForTimeout(1200);
    });
    await expect(strip(page)).toHaveAttribute("data-kind", "error");
    await expect(strip(page)).toContainText(
      "That was too quiet to make out. Move closer, choose another microphone in Settings",
    );
    expect(await lastAnnouncement(page, "assertive")).toContain("too quiet");

    // A quick slip of the key isn't a quiet voice.
    await holdShiftSpace(page, () => expect(strip(page)).toContainText("Listening"));
    await expect(strip(page)).toContainText("Didn't catch anything");
  });

  test("Mic sensitivity starts at Highest, also for settings saved when Normal was the default", async ({ page }) => {
    await fakeRecognition(page, { takesTrack: true });
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem(
          "mathcanvas-settings",
          JSON.stringify({ state: { micSensitivity: "normal", theme: "dark" }, version: 1 }),
        );
      }
    });
    await openApp(page);
    const settings = await openSettings(page, "Voice input");
    await expect(settings.getByRole("radio", { name: /^Highest/ })).toBeChecked();
    // Everything else saved is kept.
    await settings.getByRole("button", { name: "Look and text", exact: true }).click();
    await expect(settings.getByRole("radio", { name: /^Dark/ })).toBeChecked();
    await settings.getByRole("button", { name: "Voice input", exact: true }).click();
    // A choice made now stays.
    await settings.getByRole("radio", { name: /^Normal/ }).check();
    await openApp(page);
    await openSettings(page, "Voice input");
    await expect(settings.getByRole("radio", { name: /^Normal/ })).toBeChecked();
  });

  test("Settings chooses the microphone and sensitivity, and tests them", async ({ page }, testInfo) => {
    await fakeRecognition(page, { takesTrack: true });
    await watchMicrophone(page);
    await openApp(page);
    const settings = await openSettings(page, "Voice input");
    const picker = settings.getByRole("combobox", { name: "Microphone" });
    await expect(picker).toHaveValue("");

    await settings.getByRole("button", { name: "Test the microphone" }).click();
    const meter = settings.getByTestId("mic-meter");
    await expect(meter).toBeVisible();
    await expect(settings.getByTestId("mic-test-verdict")).toBeVisible();
    await expect.poll(() => meterLevel(meter), { timeout: 5000 }).toBeGreaterThan(0);
    // Allowed now, so the microphones are listed by name.
    await expect(picker).toContainText("Fake");
    await expectAccessible(page, testInfo, "mic-settings");

    // Changing either opens the microphone again, as voice input will.
    const chosen = (await picker.locator("option").nth(1).getAttribute("value"))!;
    await picker.selectOption(chosen);
    await expect(settings.getByRole("radio", { name: /^Highest/ })).toBeChecked();
    await settings.getByRole("radio", { name: /^Normal/ }).check();
    await expect.poll(async () => (await micRequests(page)).at(-1)?.audio.deviceId).toEqual({ ideal: chosen });
    expect((await micRequests(page)).length).toBeGreaterThanOrEqual(3);

    await settings.getByRole("button", { name: "Stop the test" }).click();
    await expect(meter).toBeHidden();
    expect(await lastAnnouncement(page)).toMatch(/^Test stopped\. You came through/);

    // Closing Settings during a test ends it.
    await settings.getByRole("button", { name: "Test the microphone" }).click();
    await expect(meter).toBeVisible();
    await settings.getByRole("button", { name: "Close settings" }).click();
    await openSettings(page, "Voice input");
    await expect(settings.getByRole("button", { name: "Test the microphone" })).toBeVisible();
    await expect(meter).toBeHidden();
    await settings.getByRole("button", { name: "Close settings" }).click();

    // Voice input uses the chosen microphone.
    await focusBoard(page);
    await holdShiftSpace(page, () => say(page, "hello"));
    await expect(strip(page)).toContainText("Added a new text box");
    expect((await micRequests(page)).at(-1)!.audio.deviceId).toEqual({ ideal: chosen });
  });

  test("a browser that listens on its own microphone is left to it, and Settings says so", async ({ page }) => {
    await fakeRecognition(page);
    await watchMicrophone(page);
    await openApp(page);
    await focusBoard(page);
    await holdShiftSpace(page, async () => {
      await expect(strip(page)).toContainText("Listening");
      await expect(strip(page).getByTestId("mic-meter")).toBeHidden();
      await say(page, "hello");
    });
    await expect(strip(page)).toContainText("Added a new text box");
    expect(await micRequests(page)).toHaveLength(0);

    const settings = await openSettings(page, "Voice input");
    await expect(settings.getByTestId("mic-untuned")).toContainText(
      "turn the microphone up in your device's sound settings",
    );
    await expect(settings.getByRole("combobox", { name: "Microphone" })).toBeHidden();
  });

  test("a recognizer that fails on the microphone it's handed falls back to its own", async ({ page }) => {
    await fakeRecognition(page, { takesTrack: true });
    await watchMicrophone(page);
    await openApp(page);
    await focusBoard(page);
    await holdShiftSpace(page, async () => {
      await expect(strip(page)).toContainText("Listening");
      await page.evaluate(() => (window as unknown as MicWindow).__failRecognition("audio-capture"));
    });
    await expect(strip(page)).toContainText("Voice input had trouble with the microphone");
    expect(await handedTrack(page)).toEqual({ kind: "audio", state: "ended" });

    await holdShiftSpace(page, () => say(page, "hello"));
    await expect(strip(page)).toContainText("Added a new text box");
    expect(await handedTrack(page)).toBeNull();
    expect(await micRequests(page)).toHaveLength(1);
  });
});
