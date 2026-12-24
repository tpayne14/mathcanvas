// The question box (handoff step Q2a), on the bench's page (e2e-class/page/): every type answered with only a keyboard
// and by touch, found by role and name; the student's locks against mouse, keys, voice, paste, undo and the list; the
// editor; what a board, its clipboard and its pictures hold; and the layout and axe checks.
import type { Locator, Page } from "@playwright/test";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import { chooseFromMenu, expectAccessible, lastAnnouncement, openList, outlineItems } from "../e2e/helpers";
import { expect, test } from "../e2e/test";

const PAGE = "/e2e-class/page/questions.html";
type Box = { id: string; position: { x: number; y: number } };

async function open(page: Page, state: string, settings?: object) {
  if (settings) {
    await page.addInitScript((values) => {
      localStorage.setItem("mathcanvas-settings", JSON.stringify({ state: values, version: 25 }));
    }, settings);
  }
  await page.goto(`${PAGE}?view=board&state=${state}`);
  await expect(card(page, 1)).toBeVisible();
}

const card = (page: Page, n: number) => page.getByRole("region", { name: `Question ${n}`, exact: true });
const answers = (page: Page) =>
  page.evaluate(() => (window as unknown as { __questions: { answers(): object } }).__questions.answers());
const objects = (page: Page) =>
  page.evaluate(() => {
    const { workspace } = (
      window as unknown as { __mathcanvas: { workspace: { store: { getState(): { doc: object } } } } }
    ).__mathcanvas;
    return workspace.store.getState().doc as { objects: Record<string, Box>; order: string[] };
  });

/**
 * Presses a button of a box from the keyboard: a box off the screen is brought into view by the focus, which a click
 * can't do on a board that pans and doesn't scroll.
 */
async function pressButton(page: Page, control: Locator) {
  await control.focus();
  await page.keyboard.press("Enter");
}

/** Who has the focus: a board object by its id, anything else by its name. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement!;
    return `${el.tagName} ${el.getAttribute("data-object-id") ?? el.getAttribute("aria-label") ?? el.textContent}`;
  });

/** One Tab, waiting for the focus to move: a math field takes it a moment after it is asked. */
async function tab(page: Page) {
  const before = await focused(page);
  await page.keyboard.press("Tab");
  await expect
    .poll(() => focused(page), { intervals: [10, 20, 50], timeout: 2000 })
    .not.toBe(before)
    .catch(() => {});
}

/** Tabs forward to a control, as someone with only a keyboard would. */
async function tabTo(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  const there = () => control.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 120 && !(await there()); i++) await tab(page);
  await expect(control).toBeFocused();
}

/** Tabs through the board to a question box and presses Enter, as someone with only a keyboard does. */
async function goInto(page: Page, n: number) {
  await page.getByRole("link", { name: "Skip to canvas" }).focus();
  await page.keyboard.press("Enter");
  // The box's own stop, by the object's id; what is inside each box comes after it in the order.
  const id = ["number", "choice", "graph", "steps", "table", "match", "geometry", "open"][n - 1];
  const seen: string[] = [];
  for (let i = 0; i < 120 && !(await focused(page)).startsWith(`g box-${id}`); i++) {
    await tab(page);
    seen.push((await focused(page)).slice(0, 40));
  }
  expect(await focused(page), seen.join(" / ")).toMatch(new RegExp(`^g box-${id}`));
  await page.keyboard.press("Enter");
  await expect(card(page, n).getByRole("button", { name: `Open larger: Question ${n}` })).toBeFocused();
}

async function pressOn(page: Page, control: Locator, key = "Enter") {
  await tabTo(page, control);
  await page.keyboard.press(key);
}

async function typeIn(page: Page, control: Locator, text: string) {
  await tabTo(page, control);
  await page.keyboard.type(text);
}

async function checked(page: Page, n: number) {
  await pressOn(page, card(page, n).getByRole("button", { name: `Check Question ${n}` }));
  await expect(card(page, n).getByText("That's right")).toBeVisible();
}

test.describe("answering with only a keyboard", () => {
  test("a number", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 1);
    await typeIn(page, card(page, 1).locator("math-field"), "5");
    await checked(page, 1);
    // Escape goes back to the box, and the box keeps its place in the Tab order.
    await page.keyboard.press("Escape");
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-object-id")))
      .toBe("box-number");
  });

  test("a choice", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 2);
    const three = card(page, 2).getByRole("button", { name: "3", exact: true });
    await pressOn(page, three, "Space");
    await expect(three).toHaveAttribute("aria-pressed", "true");
    await checked(page, 2);
  });

  test("a graph, with the arrow keys and Enter", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 3);
    const plane = card(page, 3).getByRole("application", { name: /^Graph\. The grid goes from -10 to 10 across/ });
    await tabTo(page, plane);
    for (const key of ["ArrowUp", "Enter", "ArrowRight", "ArrowUp", "Enter"]) await page.keyboard.press(key);
    expect(await answers(page)).toMatchObject({
      "example-graph": {
        points: [
          [0, 1],
          [1, 2],
        ],
      },
    });
    // The box itself didn't move.
    expect((await objects(page)).objects["box-graph"]!.position).toEqual({ x: 40, y: 480 });
    await checked(page, 3);
  });

  test("step by step", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 4);
    const lines = card(page, 4).locator("math-field");
    await typeIn(page, lines.nth(0), "2x=14");
    await typeIn(page, lines.nth(1), "x=7");
    await checked(page, 4);
  });

  test("a table", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 5);
    await typeIn(page, card(page, 5).getByRole("textbox", { name: "y, row 1" }), "3");
    await typeIn(page, card(page, 5).getByRole("textbox", { name: "y, row 2" }), "5");
    await checked(page, 5);
  });

  test("a match", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 6);
    const item = (name: string) => card(page, 6).getByRole("group", { name: `${name} goes with` });
    await pressOn(page, item("2(x + 3)").getByRole("button", { name: "2x + 6" }));
    await pressOn(page, item("x + x + x").getByRole("button", { name: "3x" }));
    await checked(page, 6);
  });

  test("a part of a figure", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 7);
    await pressOn(page, card(page, 7).getByRole("button", { name: "Corner A" }));
    await checked(page, 7);
  });

  test("an open answer, which the computer doesn't check", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 8);
    await typeIn(page, card(page, 8).getByRole("textbox", { name: "Your answer" }), "I put it back in.");
    expect(await answers(page)).toMatchObject({ "example-open": { text: "I put it back in." } });
    await expect(card(page, 8).getByRole("button", { name: /^Check/ })).toHaveCount(0);
  });

  test("what the computer can't read waits for the teacher, and is never called wrong", async ({ page }) => {
    await open(page, "answer");
    await goInto(page, 5);
    await typeIn(page, card(page, 5).getByRole("textbox", { name: "y, row 1" }), "three-ish");
    await typeIn(page, card(page, 5).getByRole("textbox", { name: "y, row 2" }), "5");
    await pressOn(page, card(page, 5).getByRole("button", { name: "Check Question 5" }));
    await expect(card(page, 5).getByText("Your teacher will look at this one")).toBeVisible();
    await expect(card(page, 5).getByText("Check this again")).toHaveCount(0);
  });

  test("with the key held back there is nothing to check with", async ({ page }) => {
    await open(page, "held");
    await card(page, 2).getByRole("button", { name: "3", exact: true }).click();
    await expect(card(page, 2).getByRole("button", { name: /^Check/ })).toHaveCount(0);
  });
});

test.describe("answering by touch", () => {
  test.use({ hasTouch: true });

  test("taps pick, place points and open the larger view", async ({ page }) => {
    await open(page, "answer");
    await card(page, 2).getByRole("button", { name: "3", exact: true }).tap();
    await card(page, 2).getByRole("button", { name: "Check Question 2" }).tap();
    await expect(card(page, 2).getByText("That's right")).toBeVisible();
    await card(page, 3).getByRole("button", { name: "Up", exact: true }).tap();
    await card(page, 3).getByRole("button", { name: "Put a point" }).tap();
    // A tap on the grid itself puts a point where it lands.
    const plane = card(page, 3).getByRole("application");
    await plane.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const box = (await plane.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width * 0.75, box.y + box.height * 0.25);
    expect(await answers(page)).toMatchObject({
      "example-graph": {
        points: [
          [0, 1],
          [5, 5],
        ],
      },
    });
    await card(page, 1).getByRole("button", { name: "Open larger: Question 1" }).tap();
    const dialog = page.getByRole("dialog", { name: "Question 1" });
    await expect(dialog.locator("math-field")).toBeVisible();
    // Nothing on the board moved for any of it.
    expect((await objects(page)).objects["box-choice"]!.position).toEqual({ x: 540, y: 40 });
  });
});

test.describe("switches and dwell", () => {
  test("choosing a question box offers Open question, and two switches answer it", async ({ page }) => {
    await open(page, "answer", { scanning: "two" });
    await page.locator(".mc-board").focus();
    const label = page.getByTestId("scan-label");
    const choose = async (name: RegExp) => {
      // A press straight after another counts as one (the ignore-a-repeated-press setting).
      await page.waitForTimeout(400);
      for (let i = 0; i < 60; i++) {
        const now = (await label.textContent())!.trim();
        if (name.test(now)) break;
        await page.keyboard.press("Space");
        await expect.poll(async () => (await label.textContent())!.trim()).not.toBe(now);
      }
      await expect(label).toHaveText(name);
      await page.keyboard.press("Enter");
    };
    await page.keyboard.press("Enter");
    await choose(/^Board$/);
    await choose(/^Question 2/);
    // The box's bar is scanned next, Open question first; then the dialog, which holds everything in the box.
    await choose(/^Open question$/);
    await choose(/^Question 2$/);
    await choose(/^Question 2, part 2$/);
    await choose(/^3$/);
    await expect.poll(() => answers(page)).toMatchObject({ "example-choice": { chosen: ["p1"] } });
  });

  test("resting on a choice picks it", async ({ page }) => {
    await open(page, "answer", { dwell: true, dwellMs: 500 });
    await card(page, 2).getByRole("button", { name: "3", exact: true }).hover();
    await expect.poll(() => answers(page)).toMatchObject({ "example-choice": { chosen: ["p1"] } });
  });
});

test.describe("the student's locks (3.10)", () => {
  /** The teacher's objects as the board holds them. */
  const theirs = async (page: Page) => {
    const doc = await objects(page);
    return doc.order.filter((id) => id.startsWith("box-") || id === "teachers-shape").map((id) => doc.objects[id]);
  };

  async function command(page: Page, words: string) {
    const box = page.getByRole("combobox", { name: "What would you like to do?" });
    await box.fill(words);
    await box.press("Enter");
    await box.press("Escape");
  }

  test("mouse, keys, voice and typed commands, paste, undo and the list change nothing", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "answer");
    const was = await theirs(page);
    const shape = page.locator('.mc-objects > [data-object-id="teachers-shape"]').first();
    const same = async (after: string) => expect(await theirs(page), after).toEqual(was);

    // Mouse: dragging the teacher's shape and a box by its header.
    for (const target of [shape, card(page, 2).getByRole("heading", { name: "Question 2" })]) {
      const at = (await target.boundingBox())!;
      await page.mouse.move(at.x + at.width / 2, at.y + 3);
      await page.mouse.down();
      await page.mouse.move(at.x + 200, at.y + 150, { steps: 6 });
      await page.mouse.up();
    }
    await same("a drag");

    // Keys on the focused object.
    await shape.focus();
    for (const key of ["ArrowRight", "Delete", "Control+Shift+L", "Control+x", "Backspace"]) {
      await page.keyboard.press(key);
      await same(key);
    }
    await page.keyboard.press("Delete");
    expect(await lastAnnouncement(page)).toContain("Your teacher put this here");
    await page.locator(".mc-board").focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await same("select all, delete");

    // Commands, as typed or said.
    for (const words of ["delete question 1", "move question 1 right", "delete the rectangle", "clear the board"]) {
      await command(page, words);
      await same(words);
    }

    // Paste: a copy is the student's own, and the teacher's stay.
    await shape.focus();
    await page.keyboard.press("Control+c");
    await page.locator(".mc-board").focus();
    await page.keyboard.press("Control+v");
    await same("paste");
    const pasted = (await objects(page)).order.length;
    expect(pasted).toBe(was.length + 1);

    // Undo takes back the student's paste, and nothing before it.
    for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
    await same("undo");
    expect((await objects(page)).order.length).toBe(was.length);

    // The list.
    await openList(page);
    await outlineItems(page).filter({ hasText: "Rectangle 1" }).focus();
    for (const key of ["Delete", "Alt+ArrowRight", "Enter"]) {
      await page.keyboard.press(key);
      await same(`list ${key}`);
    }
  });
});

test.describe("making", () => {
  test("a key the computer can't read is refused as it is typed, and Try it checks an answer", async ({ page }) => {
    await open(page, "make");
    await card(page, 1).getByRole("button", { name: "Edit Question 1" }).click();
    const dialog = page.getByRole("dialog", { name: "Question 1" });
    const key = dialog.getByRole("textbox", { name: "Right answer" });
    await key.fill("about five");
    await expect(dialog.getByText("The computer can't read this")).toBeVisible();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeVisible();

    await key.fill("[[a]] + 4");
    await expect(dialog.getByText("A [[letter]] here has no made-up number")).toBeVisible();
    await dialog.getByRole("button", { name: "Add a made-up number" }).click();
    await dialog.getByRole("textbox", { name: "Smallest for [[a]]" }).fill("2");
    await dialog.getByRole("textbox", { name: "Largest for [[a]]" }).fill("2");
    await dialog.getByRole("textbox", { name: "Question" }).fill("What is [[a]] and 4?");
    const tried = dialog.getByRole("region", { name: "What a student gets" });
    await expect(tried.getByText("What is 2 and 4?")).toBeVisible();
    await tried.locator("math-field").focus();
    await page.keyboard.type("6");
    await tried.getByRole("button", { name: "Check the answer" }).click();
    await expect(tried.getByText("That's right")).toBeVisible();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(card(page, 1).getByText("What is [[a]] and 4?")).toBeVisible();
  });

  test("a copied box gets content of its own, and the clipboard holds only the box", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "make");
    await page.locator('.mc-objects > [data-object-id="box-choice"]').first().focus();
    await page.keyboard.press("Control+c");
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain("example-choice");
    for (const word of ["slope", "correct", "p1"]) expect(clipboard).not.toContain(word);
    await page.locator(".mc-board").focus();
    await page.keyboard.press("Control+v");
    await expect(card(page, 9)).toContainText("Which is the slope");
    const ids = Object.values((await objects(page)).objects).map((o) => (o as { questionId?: string }).questionId);
    expect(new Set(ids.filter(Boolean)).size).toBe(9);
    // A board file holds frames and ids alone.
    const file = JSON.stringify(await objects(page));
    for (const word of ["slope", "correct", "Solve", "Corner A"]) expect(file).not.toContain(word);
  });
});

test.describe("the list", () => {
  test("shows a question's new words straight after an edit", async ({ page }) => {
    await open(page, "make");
    await openList(page);
    await expect(outlineItems(page).filter({ hasText: "Question 1" })).toContainText("Solve 3x");
    await pressButton(page, card(page, 1).getByRole("button", { name: "Edit Question 1" }));
    const dialog = page.getByRole("dialog", { name: "Question 1" });
    await dialog.getByRole("textbox", { name: "Question", exact: true }).fill("What is one more?");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(outlineItems(page).filter({ hasText: "Question 1" })).toContainText("What is one more?");
  });
});

test.describe("looking at", () => {
  test("verdicts and parts are said in words", async ({ page }) => {
    await open(page, "look");
    await expect(card(page, 1).getByText("Your teacher will look at this one")).toBeVisible();
    await expect(card(page, 2).getByText("Check this again")).toBeVisible();
    await expect(card(page, 5).getByText("Partly right")).toBeVisible();
    await expect(card(page, 5).getByRole("textbox")).toHaveCount(0);
  });
});

test.describe("printing", () => {
  test("a printed page shows the questions, and never a key or an answer", async ({ page }) => {
    await page.addInitScript(() => (window.print = () => {}));
    await open(page, "look");
    await chooseFromMenu(page, "Print or save as PDF");
    await page.getByRole("dialog", { name: "Print" }).getByRole("button", { name: "Print", exact: true }).click();
    const picture = page.locator("#print-root img");
    await expect(picture).toHaveCount(1);
    const svg = decodeURIComponent((await picture.getAttribute("src"))!.split(",")[1]!);
    for (const words of ["Solve 3x", "Which is the slope", "Fill in the table", "Corner A"])
      expect(svg).toContain(words);
    // A formula prints typeset, as a picture of itself, not as what was typed.
    expect(svg).toContain("<image");
    expect(svg).not.toContain("2x + 5 = 19");
    for (const secret of ["x = 7", "2x = 14", "about five", "both sides were equal", "Right answer"])
      expect(svg).not.toContain(secret);
  });
});

test.describe("layout and accessibility", () => {
  async function inTheme(page: Page, theme: string) {
    await page.locator("html").evaluate((el, theme) => {
      el.setAttribute("data-motion", "reduce");
      (el as HTMLElement).dataset.theme = theme;
    }, theme);
  }

  for (const theme of ["light", "dark", "high-contrast"]) {
    test(`axe on every question in every state, ${theme}`, async ({ page }, testInfo) => {
      test.setTimeout(240_000);
      await page.goto(`${PAGE}?view=all`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await inTheme(page, theme);
      await expectAccessible(page, testInfo, `questions-all-${theme}`);
    });
  }

  test("axe on the board in each state, and on the editor", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    for (const state of ["answer", "make", "look"]) {
      await open(page, state);
      await expectAccessible(page, testInfo, `questions-board-${state}`);
    }
    await open(page, "make");
    await pressButton(page, card(page, 5).getByRole("button", { name: "Edit Question 5" }));
    await expectAccessible(page, testInfo, "questions-editor");
  });

  const SIZES = [
    [360, 800],
    [768, 900],
    [1024, 800],
    [1366, 900],
    [1366, 600],
  ] as const;

  const TEXT = ["1", "1.5", "2"];
  const BUTTONS = ["compact", "accessible", "largest"];

  /** The check of docs/phase3-plan.md section 6, at each of these widths, text sizes and button sizes. */
  async function everySize(page: Page, what: string) {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      for (const text of TEXT) {
        for (const targets of BUTTONS) {
          await page.locator("html").evaluate(
            (el, [text, targets]) => {
              (el as HTMLElement).style.setProperty("--mc-text-scale", text!);
              (el as HTMLElement).dataset.targets = targets;
            },
            [text, targets],
          );
          // The check scrolls to each control in turn: each size starts from the top again.
          await page.evaluate(() => document.querySelectorAll("*").forEach((el) => el.scrollTop && (el.scrollTop = 0)));
          expect(await findLayoutProblems(page), `${what} at ${width}x${height}, text ${text}, ${targets}`).toEqual([]);
        }
      }
    }
  }

  test("every question in every state fits at every size", async ({ page }) => {
    test.setTimeout(400_000);
    await page.goto(`${PAGE}?view=all`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await everySize(page, "all");
  });

  for (let n = 1; n <= 8; n++) {
    test(`question ${n} opened larger, and its editor, fit at every size`, async ({ page }) => {
      test.setTimeout(400_000);
      await open(page, "look");
      await pressButton(page, card(page, n).getByRole("button", { name: `Open larger: Question ${n}` }));
      await everySize(page, `larger ${n}`);
      await page.setViewportSize({ width: 1366, height: 900 });
      await open(page, "make");
      await pressButton(page, card(page, n).getByRole("button", { name: `Edit Question ${n}` }));
      await everySize(page, `editing ${n}`);
    });
  }
});
