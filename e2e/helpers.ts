import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

/** A slice of an Excalidraw element, as read through the e2e test hook. */
export interface SceneElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string | null;
}

export async function openApp(page: Page) {
  await page.goto("/");
  // Drawing tools are enabled once the canvas has loaded its scene.
  await expect(page.getByRole("button", { name: "Rectangle" })).toBeEnabled({ timeout: 30_000 });
}

export async function sceneElements(page: Page): Promise<SceneElement[]> {
  return page.evaluate(() => {
    const api = (window as unknown as { __excalidrawAPI: { getSceneElements(): SceneElement[] } }).__excalidrawAPI;
    return api.getSceneElements().map((e) => ({
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      text: e.text,
      containerId: e.containerId,
    }));
  });
}

export async function canvasSelection(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const api = (
      window as unknown as { __excalidrawAPI: { getAppState(): { selectedElementIds: Record<string, boolean> } } }
    ).__excalidrawAPI;
    return Object.keys(api.getAppState().selectedElementIds);
  });
}

export function outlineItems(page: Page) {
  return page.getByRole("listbox", { name: /Outline/ }).getByRole("option");
}

export async function lastAnnouncement(page: Page) {
  // The announcer alternates a trailing no-break space so repeats are re-read.
  const text = (await page.getByTestId("announcer-polite").textContent()) ?? "";
  return text.endsWith(String.fromCharCode(0xa0)) ? text.slice(0, -1) : text;
}

/** Drags on the canvas in screen pixels relative to its top-left corner. */
export async function dragOnCanvas(page: Page, from: [number, number], to: [number, number]) {
  const box = await page.locator(".excalidraw__canvas.interactive").boundingBox();
  if (!box) throw new Error("Canvas not visible");
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + (from[0] + to[0]) / 2, box.y + (from[1] + to[1]) / 2, { steps: 5 });
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 5 });
  await page.mouse.up();
}

/** Adds an object through the Add object dialog using only the keyboard. */
export async function addWithKeyboard(
  page: Page,
  options: { kind: string; text?: string; latex?: string; x?: number; y?: number },
) {
  await page.getByRole("button", { name: "Add object" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add object" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("radio", { name: options.kind, exact: true }).focus();
  await page.keyboard.press("Space");
  if (options.text !== undefined) {
    await dialog.getByRole("textbox").focus();
    await page.keyboard.type(options.text);
  }
  if (options.latex !== undefined) {
    await typeMath(page, dialog.locator("math-field"), options.latex);
  }
  if (options.x !== undefined) {
    await dialog.getByRole("spinbutton", { name: "X", exact: true }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(String(options.x));
  }
  if (options.y !== undefined) {
    await dialog.getByRole("spinbutton", { name: "Y", exact: true }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(String(options.y));
  }
  await dialog.getByRole("button", { name: "Add to board" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
}

/**
 * Fails on any serious or critical axe violation (SPEC section 7). Lesser findings
 * are attached to the report so they stay visible without failing the build.
 */
export async function expectAccessible(page: Page, testInfo: TestInfo, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const minor = results.violations.filter((v) => !blocking.includes(v));
  if (minor.length) {
    await testInfo.attach(`axe-minor-${label}`, {
      body: JSON.stringify(
        minor.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target) })),
        null,
        2,
      ),
      contentType: "application/json",
    });
  }
  const summary = blocking.map(
    (v) => `${v.id} [${v.impact}] ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`,
  );
  expect(summary, `axe violations (${label})`).toEqual([]);
}

/**
 * Matches an outline item's accessible name. Browsers may put a space before
 * the visually hidden comma ("Rectangle 1 , Rectangle"); screen readers read both the same.
 */
export function outlineName(name: string): RegExp {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(/,/g, "\\s*,")}$`);
}

/**
 * Types into a MathLive field with real key presses, as a student would.
 * MathLive steps out of a superscript after one digit, so "x^2+1" types as x² + 1.
 */
export async function typeMath(page: Page, field: Locator, keys: string) {
  await field.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(keys);
}

/** Replaces speechSynthesis with a fake that "speaks" word by word, so tests are silent and predictable. */
export async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    type Utterance = SpeechSynthesisUtterance & { __cancelled?: boolean };
    const queue: Utterance[] = [];
    let busy = false;
    const next = () => {
      const u = queue.shift();
      if (!u) {
        busy = false;
        return;
      }
      busy = true;
      const words = [...u.text.matchAll(/\S+/g)];
      let i = 0;
      const tick = () => {
        if (u.__cancelled) return;
        const word = words[i++];
        if (word) {
          u.onboundary?.({ charIndex: word.index, charLength: word[0].length, name: "word" } as SpeechSynthesisEvent);
          setTimeout(tick, (window as unknown as { __speechWordMs?: number }).__speechWordMs ?? 150);
        } else {
          u.onend?.(new Event("end") as SpeechSynthesisEvent);
          next();
        }
      };
      setTimeout(tick, 50);
    };
    const fake = {
      speaking: false,
      getVoices: () => [
        { name: "Test Voice", voiceURI: "test-voice", lang: "en-US", default: true, localService: true },
      ],
      speak(u: Utterance) {
        queue.push(u);
        if (!busy) next();
      },
      cancel() {
        for (const u of queue.splice(0)) u.__cancelled = true;
        busy = false;
      },
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
  });
}
