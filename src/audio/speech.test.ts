import { afterEach, describe, expect, it, vi } from "vitest";
import { createEquation, createGraph, createText } from "../doc/factories";
import {
  bestVoice,
  chooseVoice,
  chunkText,
  isOnlineVoice,
  speak,
  stopSpeaking,
  syllables,
  useReading,
  voiceProvider,
  wordTimeline,
} from "./speech";
import { textForBoard, textForObjects } from "./useReadAloud";

describe("chunkText", () => {
  it("splits into sentences and keeps their offsets", () => {
    const text = "First one. Second one! Third";
    const chunks = chunkText(text);
    expect(chunks.map((c) => c.text.trim())).toEqual(["First one.", "Second one!", "Third"]);
    for (const c of chunks) expect(text.slice(c.offset, c.offset + c.text.length)).toBe(c.text);
  });

  it("breaks very long sentences at spaces", () => {
    const text = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkText(text, 50);
    expect(chunks.every((c) => c.text.length <= 50)).toBe(true);
    expect(chunks.map((c) => c.text).join("")).toBe(text);
  });

  it("prefers to break a long sentence after a comma", () => {
    const text = "Parabola opening upward, vertex (0, -4), y-intercept -4, crosses the x-axis at x = -2 and x = 2";
    const chunks = chunkText(text, 60);
    expect(chunks[0]!.text).toBe("Parabola opening upward, vertex (0, -4), y-intercept -4, ");
    expect(chunks.map((c) => c.text).join("")).toBe(text);
  });
});

describe("read-aloud text", () => {
  it("reads text as written and equations as spoken math", () => {
    const text = createText({ text: "Solve for x", position: { x: 0, y: 0 } });
    const eq = createEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    expect(textForObjects([text])).toBe("Solve for x");
    expect(textForObjects([eq])).toBe("2 x plus 3 equals 7");
    expect(textForObjects([text, eq])).toBe("Text. Solve for x\nEquation. 2 x plus 3 equals 7");
  });

  it("reads a graph by its description", () => {
    const graph = { ...createGraph({ position: { x: 0, y: 0 }, functions: ["y=2x+1"] }), label: "Graph 1" };
    expect(textForObjects([graph])).toContain("Line, slope 2, y-intercept 1");
  });

  it("introduces the whole board", () => {
    const t = createText({ text: "hello", position: { x: 0, y: 0 } });
    expect(textForBoard({ schemaVersion: 1, objects: {}, order: [] })).toBe("The board is empty.");
    expect(textForBoard({ schemaVersion: 1, objects: { [t.id]: t }, order: [t.id] })).toBe(
      "The board has 1 object.\nhello",
    );
  });
});

function voice(name: string, lang: string, localService = true, isDefault = false): SpeechSynthesisVoice {
  return { name, lang, localService, default: isDefault, voiceURI: name } as SpeechSynthesisVoice;
}

const WINDOWS_CHROME = [
  voice("Microsoft David - English (United States)", "en-US", true, true),
  voice("Microsoft Zira - English (United States)", "en-US"),
  voice("Google Deutsch", "de-DE", false),
  voice("Google US English", "en-US", false),
  voice("Google UK English Female", "en-GB", false),
];

describe("choosing a voice", () => {
  it("prefers the most natural English voice for the device's English", () => {
    expect(bestVoice(WINDOWS_CHROME, { lang: "en-us" })?.name).toBe("Google US English");
    expect(bestVoice(WINDOWS_CHROME, { lang: "en-gb" })?.name).toBe("Google UK English Female");
    const edge = [
      voice("Microsoft David", "en-US", true, true),
      voice("Microsoft Aria Online (Natural)", "en-US", false),
    ];
    expect(bestVoice(edge, { lang: "en-us" })?.name).toBe("Microsoft Aria Online (Natural)");
    const mac = [voice("Albert", "en-US"), voice("Samantha", "en-US", true, true), voice("Ava (Enhanced)", "en-US")];
    expect(bestVoice(mac, { lang: "en-us" })?.name).toBe("Ava (Enhanced)");
  });

  it("can keep to voices on this device", () => {
    expect(bestVoice(WINDOWS_CHROME, { lang: "en-us", onDeviceOnly: true })?.name).toMatch(/^Microsoft David/);
  });

  it("uses the chosen voice, or the most natural one when set to automatic", () => {
    expect(chooseVoice(WINDOWS_CHROME, "Microsoft Zira - English (United States)")?.name).toMatch(/Zira/);
    expect(chooseVoice(WINDOWS_CHROME, "")?.name).toMatch(/^Google/);
    expect(chooseVoice(WINDOWS_CHROME, "a voice that was uninstalled")?.name).toMatch(/^Google/);
  });

  it("says who an online voice sends the words to", () => {
    expect(isOnlineVoice(WINDOWS_CHROME[3]!)).toBe(true);
    expect(voiceProvider(WINDOWS_CHROME[3]!)).toBe("Google");
    expect(voiceProvider(voice("Microsoft Aria Online (Natural)", "en-US", false))).toBe("Microsoft");
  });
});

describe("estimated word timing", () => {
  it("counts syllables roughly, reading numbers and letters as words", () => {
    expect(syllables("x")).toBe(1);
    expect(syllables("plus")).toBe(1);
    expect(syllables("equals")).toBe(2);
    expect(syllables("parabola")).toBe(4);
    expect(syllables("line,")).toBe(1);
    expect(syllables("10")).toBe(3);
    expect(syllables("(0,")).toBe(2);
  });

  it("spreads words across the utterance by length, with pauses after punctuation", () => {
    const { words, units } = wordTimeline("x equals 10, slope 2.");
    expect(words.map((w) => "x equals 10, slope 2.".slice(w.start, w.end))).toEqual([
      "x",
      "equals",
      "10,",
      "slope",
      "2.",
    ]);
    expect(words[0]!.from).toBe(0);
    expect(words.at(-1)!.to).toBeCloseTo(1);
    for (let i = 1; i < words.length; i++) expect(words[i]!.from).toBeCloseTo(words[i - 1]!.to);
    // "equals" takes longer than "x"; the comma adds a pause after "10,".
    expect(words[1]!.to - words[1]!.from).toBeGreaterThan(words[0]!.to - words[0]!.from);
    expect(units).toBeGreaterThan(8);
  });
});

interface FakeUtteranceShape {
  text: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onstart: (() => void) | null;
  onboundary: ((e: { charIndex: number; charLength: number; name: string }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

/** Replaces the browser's speech with a fake that records what it was asked to say. */
function fakeSynth(voices: () => SpeechSynthesisVoice[]) {
  const spoken: FakeUtteranceShape[] = [];
  const listeners = new Set<() => void>();
  class FakeUtterance {
    text: string;
    rate = 1;
    lang = "";
    voice: SpeechSynthesisVoice | null = null;
    onstart = null;
    onboundary = null;
    onend = null;
    onerror = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("speechSynthesis", {
    cancel: vi.fn(),
    getVoices: voices,
    speak: (u: FakeUtteranceShape) => spoken.push(u),
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  });
  return { spoken, voicesChanged: () => listeners.forEach((fn) => fn()) };
}

describe("speak", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    stopSpeaking();
  });

  it("does nothing (and says so) where the browser has no speech", () => {
    expect(speak("hello", { rate: 1, voiceURI: "" })).toBe(false);
    expect(useReading.getState().speaking).toBe(false);
  });

  it("queues one utterance per sentence and tracks the spoken word", () => {
    const { spoken } = fakeSynth(() => [voice("Local", "en-US")]);

    expect(speak("One two. Three four.", { rate: 1.5, voiceURI: "" })).toBe(true);
    expect(spoken.map((u) => u.text.trim())).toEqual(["One two.", "Three four."]);
    expect(spoken[0]!.rate).toBe(1.5);

    // A boundary in the second sentence maps back to the whole text.
    spoken[1]!.onboundary!({ charIndex: 6, charLength: 4, name: "word" });
    const { text, wordStart, wordEnd } = useReading.getState();
    expect(text.slice(wordStart, wordEnd)).toBe("four");

    spoken[0]!.onend!();
    expect(useReading.getState().speaking).toBe(true);
    spoken[1]!.onend!();
    expect(useReading.getState().speaking).toBe(false);
  });

  it("waits for the voice list, so the chosen voice is used right after the page opens", () => {
    let voices: SpeechSynthesisVoice[] = [];
    const { spoken, voicesChanged } = fakeSynth(() => voices);
    speak("Hello there.", { rate: 1, voiceURI: "Microsoft Zira - English (United States)" });
    expect(spoken).toEqual([]);
    expect(useReading.getState().speaking).toBe(true);

    voices = WINDOWS_CHROME;
    voicesChanged();
    return vi.waitFor(() => expect(spoken[0]?.voice?.name).toMatch(/Zira/));
  });

  it("estimates the highlighted word for voices that don't report it", () => {
    vi.useFakeTimers();
    const { spoken } = fakeSynth(() => WINDOWS_CHROME);
    const text = "y equals 2 x plus 1.";
    speak(text, { rate: 1, voiceURI: "" });
    expect(spoken[0]!.voice?.name).toBe("Google US English");

    const word = () => text.slice(useReading.getState().wordStart, useReading.getState().wordEnd);
    spoken[0]!.onstart!();
    expect(word()).toBe("y");
    vi.advanceTimersByTime(500);
    expect(word()).toBe("equals");
    vi.advanceTimersByTime(1000);
    expect(["plus", "1."]).toContain(word());
  });

  it("follows the voice's own word positions once it reports them", () => {
    vi.useFakeTimers();
    const { spoken } = fakeSynth(() => [voice("Reports words", "en-US")]);
    const text = "one two three four five six";
    speak(text, { rate: 1, voiceURI: "" });
    spoken[0]!.onstart!();
    spoken[0]!.onboundary!({ charIndex: 0, charLength: 3, name: "word" });
    vi.advanceTimersByTime(2000);
    // The estimate stopped: the highlight stays where the voice said it is.
    expect(text.slice(useReading.getState().wordStart, useReading.getState().wordEnd)).toBe("one");
  });

  it("carries on with a voice on this device when the online voice can't be reached", () => {
    const { spoken } = fakeSynth(() => WINDOWS_CHROME);
    const text = "First sentence. Second sentence.";
    speak(text, { rate: 1, voiceURI: "" });
    expect(spoken).toHaveLength(2);
    spoken[0]!.onerror!({ error: "network" });
    expect(spoken).toHaveLength(4);
    expect(spoken[2]!.voice?.name).toMatch(/^Microsoft David/);
    expect(spoken[2]!.text.trim()).toBe("First sentence.");
    // The abandoned queue's events no longer count.
    spoken[1]!.onend!();
    expect(useReading.getState().speaking).toBe(true);
    window.dispatchEvent(new Event("online"));
  });
});
