import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { addWithKeyboard, openApp, openSettings, openShell } from "./helpers";

/**
 * The Eye gaze profile's layout (the owner's list of 17 December 2026, T48, T49, T50): at the regular text size on a
 * laptop, a desktop and an iPad, the dock wraps instead of scrolling sideways, the big math keyboard overlays the bottom
 * at under half the screen and never pushes bars over the top bar, the Keyboard button never covers the formula's edit
 * menu, and no two floating bars overlap. Turning the profile off takes its dashed outlines with it, and each profile
 * choice remembers its settings.
 */

/** What Eye gaze sets (src/settings/profiles.ts), at the regular text size. */
const EYE_GAZE = {
  buttonSize: "largest",
  textScale: 1,
  motion: "reduce",
  voiceTap: true,
  repeatGuardMs: 500,
  dwell: true,
  mathKeyboard: "big",
  mathSuggestions: true,
  activeProfile: "ready-eye-gaze",
};

async function seedEyeGaze(page: Page, drawers: boolean) {
  await page.addInitScript(
    ([values, open]) => {
      const key = "mathcanvas-settings";
      const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":22}');
      saved.state = {
        ...saved.state,
        ...(values as object),
        ...(open ? { boardPanel: { open: true, tab: "list" } } : {}),
      };
      saved.version = 22;
      localStorage.setItem(key, JSON.stringify(saved));
    },
    [EYE_GAZE, drawers] as const,
  );
}

/** Every floating bar that is showing, by name, with its box; and which pairs share any area. */
async function floatingBars(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && style.visibility !== "hidden" && !el.closest("[inert]");
    };
    const boxes: { name: string; left: number; top: number; right: number; bottom: number }[] = [];
    const add = (name: string, el: Element) => {
      if (!visible(el)) return;
      const r = el.getBoundingClientRect();
      boxes.push({ name, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    };
    document.querySelectorAll("[data-canvas-bar=top]").forEach((el, i) => add(`top bar ${i + 1}`, el));
    for (const el of document.querySelectorAll<HTMLElement>("[data-canvas-bar=bottom] *")) {
      if (getComputedStyle(el).pointerEvents !== "auto") continue;
      const parent = el.parentElement;
      if (parent && getComputedStyle(parent).pointerEvents === "auto") continue;
      add(`bottom island (${el.getAttribute("aria-label") ?? el.className.toString().slice(0, 20)})`, el);
    }
    for (const [name, selector] of [
      ["context bar", "[data-testid=context-bar]"],
      ["tool style bar", "[data-testid=style-bar][data-floating-bar]"],
      ["big keyboard", "[data-testid=big-keyboard]"],
      ["Keyboard button", "[data-testid=dwell-typing-panel]"],
      ["formula edit menu", "[data-typing-island]"],
    ] as const)
      document.querySelectorAll(selector).forEach((el) => add(name, el));
    const overlaps: string[] = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) overlaps.push(`${a.name} overlaps ${b.name}`);
      }
    return { boxes, overlaps };
  });
}

/** The box of the object being edited (its equation hides under the field) and of the field, client pixels. */
async function editedObject(page: Page) {
  return page.evaluate(() => {
    const boxes = [
      ...document.querySelectorAll(".mc-objects > [data-editing], .mc-board-html > .mc-text-math[data-editing]"),
      ...document.querySelectorAll("[data-testid=inline-math]"),
    ]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    return {
      left: Math.min(...boxes.map((r) => r.left)),
      top: Math.min(...boxes.map((r) => r.top)),
      right: Math.max(...boxes.map((r) => r.right)),
      bottom: Math.max(...boxes.map((r) => r.bottom)),
    };
  });
}

const SCREENS = [
  { name: "a 1920 x 1080 desktop", width: 1920, height: 1080 },
  { name: "a 1366 x 768 laptop", width: 1366, height: 768 },
  { name: "an iPad", width: 1180, height: 820 },
] as const;

for (const screen of SCREENS)
  for (const drawers of [false, true])
    test.describe(`Eye gaze on ${screen.name}, drawers ${drawers ? "open" : "closed"}`, () => {
      test.use({ viewport: { width: screen.width, height: screen.height } });

      test("the dock wraps, the page doesn't scroll sideways, and no two bars overlap", async ({ page }) => {
        await seedEyeGaze(page, drawers);
        await (drawers ? openApp(page) : openShell(page));
        await addWithKeyboard(page, { kind: "Rectangle" });
        await expect(page.getByTestId("context-bar")).toBeVisible();
        // Let the bar settle where it goes.
        await expect.poll(async () => (await floatingBars(page)).overlaps, { timeout: 5000 }).toEqual([]);
        const dock = page.getByRole("navigation", { name: "Tools" });
        const sideways = await dock.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(sideways, "the dock scrolls sideways").toBeLessThanOrEqual(1);
        const page_ = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(page_, "the page scrolls sideways").toBeLessThanOrEqual(1);
      });

      test("editing a formula with the big keyboard open keeps the object clear of every bar, the keyboard and the drawers", async ({
        page,
      }) => {
        await seedEyeGaze(page, drawers);
        await (drawers ? openApp(page) : openShell(page));
        await page.getByRole("button", { name: "Formula", exact: true }).click();
        const x = Math.round(screen.width * 0.3);
        const y = Math.round(screen.height * 0.4);
        await page.mouse.click(x, y);
        await page.keyboard.type("x+1");
        await page.keyboard.press("Enter");
        await expect(page.locator("[data-testid=inline-math]")).toHaveCount(0);
        await page.mouse.dblclick(x + 20, y + 15);
        await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
        const keyboard = page.getByTestId("big-keyboard");
        await expect(keyboard).toBeVisible();
        await expect(page.getByTestId("dwell-typing-panel")).toBeVisible();
        const clear = async () => {
          const object = await editedObject(page);
          const { boxes } = await floatingBars(page);
          const hits = boxes
            .filter(
              (b) =>
                Math.min(b.right, object.right) - Math.max(b.left, object.left) > 1 &&
                Math.min(b.bottom, object.bottom) - Math.max(b.top, object.top) > 1,
            )
            .map((b) => b.name);
          // The object is in the visible area: on the screen, above the keyboard, under the top bar.
          const kb = (await keyboard.boundingBox())!;
          const topBar = (await page.locator("[data-canvas-bar=top]").first().boundingBox())!;
          if (object.bottom > kb.y) hits.push("keyboard");
          if (object.top < topBar.y + topBar.height) hits.push("top bar");
          if (object.left < 0 || object.right > screen.width) hits.push("screen edge");
          // The keyboard stays beside an open drawer, never over it.
          for (const drawer of await page.locator("aside[id$=-drawer]").all()) {
            const d = await drawer.boundingBox();
            // (A board too narrow for the keys, an iPad with a drawer open, uses the whole page.)
            if (d && d.width > 0 && d.x >= 900 && kb.x + kb.width > d.x + 1) hits.push("drawer");
            if (d && d.width > 0 && object.right > d.x + 1) hits.push("drawer (object)");
          }
          return hits;
        };
        // The board pans to make room, so give it a moment.
        await expect.poll(clear, { timeout: 5000 }).toEqual([]);
      });

      test("the big keyboard overlays the bottom, under half the screen, over nothing", async ({ page }) => {
        await seedEyeGaze(page, drawers);
        await (drawers ? openApp(page) : openShell(page));
        await page.getByRole("button", { name: "Formula", exact: true }).click();
        await page.mouse.click(Math.round(screen.width * 0.3), Math.round(screen.height * 0.4));
        await page.getByRole("button", { name: "Math keyboard", exact: true }).click();
        const keyboard = page.getByTestId("big-keyboard");
        await expect(keyboard).toBeVisible();
        await expect.poll(async () => (await floatingBars(page)).overlaps, { timeout: 5000 }).toEqual([]);
        const box = (await keyboard.boundingBox())!;
        expect(box.height).toBeLessThanOrEqual(screen.height * 0.45 + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
        // The formula's edit menu sits above the keyboard, never under it.
        const menu = (await page.locator("[data-typing-island]").boundingBox())!;
        expect(menu.y + menu.height).toBeLessThanOrEqual(box.y + 1);
        // Nothing is left over the top bar, and the Keyboard button is clear of the edit menu.
        const topBar = (await page.locator("[data-canvas-bar=top]").first().boundingBox())!;
        expect(menu.y).toBeGreaterThanOrEqual(topBar.y + topBar.height - 1);
        // Putting the keyboard away brings the dock back.
        await keyboard.getByRole("button", { name: "Hide" }).click();
        await expect(keyboard).toHaveCount(0);
        await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
      });
    });

test.describe("profiles remember their settings", () => {
  test("turning Eye gaze off removes its dashed dwell outline and its large buttons", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    await dialog.getByRole("button", { name: "Use Eye gaze" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
    await dialog.getByRole("button", { name: "Close settings" }).click();
    // The profile menu in the gear: No profile.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("combobox", { name: "Profile" }).selectOption({ label: "No profile" });
    await expect(page.locator("html")).not.toHaveAttribute("data-targets", "largest");
    await expect(page.locator("html")).not.toHaveAttribute("data-motion", "reduce");
    await page.keyboard.press("Escape");
    // Resting on a button no longer shows a ring at all.
    const select = page.getByRole("button", { name: "Add object" });
    const at = (await select.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.waitForTimeout(700);
    await expect(page.locator(".mc-dwell-ring")).toHaveCount(0);
  });

  test("each choice, No profile included, comes back as it was left", async ({ page }) => {
    await openApp(page);
    const dialog = await openSettings(page, "Profiles");
    await dialog.getByRole("button", { name: "Use Eye gaze" }).click();
    await dialog.getByRole("button", { name: "Use Voice" }).click();
    await dialog.getByRole("button", { name: "Use Eye gaze" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-targets", "largest");
    await dialog.getByRole("button", { name: "Use Keyboard only" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-targets", "largest");
  });
});
