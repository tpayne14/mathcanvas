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
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: number;
  link: string | null;
}

/** Where drags start, below the floating toolbars. */
const CANVAS_TOP = 140;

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
      strokeColor: e.strokeColor,
      backgroundColor: e.backgroundColor,
      strokeWidth: e.strokeWidth,
      link: e.link,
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

export async function lastAnnouncement(page: Page, priority: "polite" | "assertive" = "polite") {
  // The announcer alternates a trailing no-break space so repeats are re-read.
  const text = (await page.getByTestId(`announcer-${priority}`).textContent()) ?? "";
  return text.endsWith(String.fromCharCode(0xa0)) ? text.slice(0, -1) : text;
}

/** Chooses an item from the ☰ menu. */
export async function chooseFromMenu(page: Page, item: string) {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: item, exact: true }).click();
}

/**
 * Drags on the canvas in screen pixels, measured from the canvas's top-left
 * corner but below the floating toolbars (which take up to two rows there).
 */
export async function dragOnCanvas(page: Page, from: [number, number], to: [number, number]) {
  const canvas = await page.locator(".excalidraw__canvas.interactive").boundingBox();
  if (!canvas) throw new Error("Canvas not visible");
  const box = { x: canvas.x, y: canvas.y + CANVAS_TOP };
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

export interface FakeSpeechOptions {
  /** The voices the browser offers (default: one on-device test voice). */
  voices?: { name: string; voiceURI: string; lang: string; localService: boolean; default?: boolean }[];
  /** Whether the voice reports each word as it says it. Chrome's online Google voices don't. */
  reportsWords?: boolean;
  /** Hold back the voice list until the test calls `window.__loadVoices()`, as Chrome does at first. */
  voicesLate?: boolean;
}

/**
 * Replaces speechSynthesis with a fake that "speaks" word by word, so tests are
 * silent and predictable. `window.__speechWordMs` sets its pace and
 * `window.__lastVoice` records the voice it was last asked to use, and
 * `window.__spoken` everything it was asked to say.
 */
export async function fakeSpeech(page: Page, options: FakeSpeechOptions = {}) {
  await page.addInitScript((opts: FakeSpeechOptions) => {
    type Utterance = SpeechSynthesisUtterance & { __cancelled?: boolean };
    type Win = { __speechWordMs?: number; __lastVoice?: string; __loadVoices?: () => void; __spoken?: string[] };
    const win = window as unknown as Win;
    const voices = opts.voices ?? [
      { name: "Test Voice", voiceURI: "test-voice", lang: "en-US", default: true, localService: true },
    ];
    let loaded = !opts.voicesLate;
    const listeners = new Set<() => void>();
    win.__loadVoices = () => {
      loaded = true;
      listeners.forEach((fn) => fn());
    };
    const queue: Utterance[] = [];
    let busy = false;
    const next = () => {
      const u = queue.shift();
      if (!u) {
        busy = false;
        return;
      }
      busy = true;
      win.__lastVoice = u.voice?.voiceURI;
      const words = [...u.text.matchAll(/\S+/g)];
      let i = 0;
      const tick = () => {
        if (u.__cancelled) return;
        const word = words[i++];
        if (word) {
          if (opts.reportsWords !== false)
            u.onboundary?.({ charIndex: word.index, charLength: word[0].length, name: "word" } as SpeechSynthesisEvent);
          setTimeout(tick, win.__speechWordMs ?? 150);
        } else {
          u.onend?.(new Event("end") as SpeechSynthesisEvent);
          next();
        }
      };
      setTimeout(() => {
        u.onstart?.(new Event("start") as SpeechSynthesisEvent);
        tick();
      }, 50);
    };
    const fake = {
      speaking: false,
      getVoices: () => (loaded ? voices : []),
      speak(u: Utterance) {
        (win.__spoken ??= []).push(u.text);
        queue.push(u);
        if (!busy) next();
      },
      cancel() {
        for (const u of queue.splice(0)) u.__cancelled = true;
        busy = false;
      },
      addEventListener: (_type: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: () => void) => listeners.delete(fn),
    };
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
    // The real utterance only takes real voices; the fake voices are plain objects.
    class FakeUtterance extends EventTarget {
      text: string;
      rate = 1;
      lang = "";
      voice: unknown = null;
      onstart = null;
      onboundary = null;
      onend = null;
      onerror = null;
      constructor(text: string) {
        super();
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
  }, options);
}

/**
 * Replaces the browser's speech recognition with a fake the test speaks
 * through: `window.__say(["x squared", …])` delivers one finished phrase (the
 * recognizer's guesses, best first) to the listening recognizer, and
 * `window.__failRecognition("not-allowed")` makes it fail. With
 * `supported: false` the browser has no speech recognition at all.
 */
export async function fakeRecognition(page: Page, options: { supported?: boolean; takesTrack?: boolean } = {}) {
  await page.addInitScript(
    ({ supported, takesTrack }: { supported: boolean; takesTrack: boolean }) => {
      const w = window as unknown as Record<string, unknown>;
      delete w.webkitSpeechRecognition;
      delete w.SpeechRecognition;
      if (!supported) return;
      type Result = { isFinal: boolean; length: number; [index: number]: { transcript: string } };
      class FakeRecognition {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 1;
        onstart: (() => void) | null = null;
        onresult: ((event: { resultIndex: number; results: Result[] }) => void) | null = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        results: Result[] = [];
        running = false;
        /** Like Chrome 133 and newer with `takesTrack`: handed a microphone, it listens to that. */
        start(...args: unknown[]) {
          if (takesTrack && args.length && !(args[0] instanceof MediaStreamTrack))
            throw new TypeError(
              "Failed to execute 'start' on 'SpeechRecognition': parameter 1 is not of type 'MediaStreamTrack'.",
            );
          if (takesTrack) w.__track = args[0] ?? null;
          this.running = true;
          w.__recognition = this;
          w.__recognitionStarts = ((w.__recognitionStarts as number) ?? 0) + 1;
          setTimeout(() => this.onstart?.(), 10);
        }
        stop() {
          if (!this.running) return;
          this.running = false;
          setTimeout(() => this.onend?.(), 30);
        }
        abort() {
          this.stop();
        }
      }
      w.SpeechRecognition = FakeRecognition;
      w.__say = (alternatives: string[]) => {
        const r = w.__recognition as FakeRecognition | undefined;
        if (!r?.running) throw new Error("Nothing is listening");
        const result: Result = { isFinal: true, length: alternatives.length };
        alternatives.forEach((transcript, i) => (result[i] = { transcript }));
        r.results.push(result);
        r.onresult?.({ resultIndex: r.results.length - 1, results: r.results });
      };
      w.__failRecognition = (code: string) => {
        const r = w.__recognition as FakeRecognition | undefined;
        if (!r) throw new Error("No recognizer");
        r.onerror?.({ error: code });
        r.running = false;
        setTimeout(() => r.onend?.(), 10);
      };
    },
    { supported: options.supported ?? true, takesTrack: options.takesTrack ?? false },
  );
}

/**
 * Records what the app asks of the microphone (`__micRequests`). Chromium's
 * fake microphone (playwright.config.ts) plays a beep; `silent` swaps in
 * silence, like a microphone too far away to hear anyone.
 */
export async function watchMicrophone(page: Page, options: { silent?: boolean } = {}) {
  await page.addInitScript((silent: boolean) => {
    const w = window as unknown as Record<string, unknown>;
    const requests: MediaStreamConstraints[] = [];
    w.__micRequests = requests;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
      requests.push(JSON.parse(JSON.stringify(constraints ?? {})) as MediaStreamConstraints);
      if (!silent) return real(constraints);
      return new AudioContext().createMediaStreamDestination().stream;
    };
  }, options.silent ?? false);
}

/** Says something to the fake recognizer from `fakeRecognition`. */
export async function say(page: Page, ...alternatives: string[]) {
  await page.waitForFunction(
    () => (window as unknown as { __recognition?: { running: boolean } }).__recognition?.running,
  );
  await page.evaluate((alts) => (window as unknown as { __say(a: string[]): void }).__say(alts), alternatives);
}
