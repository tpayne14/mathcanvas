import { afterEach, describe, expect, it, vi } from "vitest";
import { createEquation, createGraph, createText } from "../doc/factories";
import {
  bestVoice,
  chooseVoice,
  chunkText,
  isOnlineVoice,
  sayBrief,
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

  // Each piece is its own utterance, which the voice ends like a sentence:
  // "x equals 0." then "25" would be read as two sentences.
  it.each([
    ["It is 3.5. Next sentence.", ["It is 3.5. ", "Next sentence."]],
    ["x equals 0.25", ["x equals 0.25"]],
    ["y equals .5 x. Then .5 is half.", ["y equals .5 x. ", "Then .5 is half."]],
    [".5 is half of 1.", [".5 is half of 1."]],
    ["minus 1.75 and -1.75 and -.5 and −2.5", ["minus 1.75 and -1.75 and -.5 and −2.5"]],
    ["1,234.5 people paid $2.50 or €0.99, about 3.5%.", ["1,234.5 people paid $2.50 or €0.99, about 3.5%."]],
    ["2.5 0.25 0.125 3.14159 10.0", ["2.5 0.25 0.125 3.14159 10.0"]],
    ["Version 1.2.3 is out. 1.2.4 is next", ["Version 1.2.3 is out. ", "1.2.4 is next"]],
    ["Wait... 2.5 more. And...", ["Wait... ", "2.5 more. ", "And..."]],
    ["Count 1, 2, 3, ... up to 10.5", ["Count 1, 2, 3, ... ", "up to 10.5"]],
    ["The answer is 2.5", ["The answer is 2.5"]],
    ["The answer is 2.5.", ["The answer is 2.5."]],
    ["Is it 2.5? Yes! It is 2.5!", ["Is it 2.5? ", "Yes! ", "It is 2.5!"]],
    [
      "passes through (0, 1.25) and (1, 1.75). Vertex (2.5, -1.25).",
      ["passes through (0, 1.25) and (1, 1.75). ", "Vertex (2.5, -1.25)."],
    ],
    [
      "Dr. Lee said e.g. 0.25 vs. 0.5, i.e. less. Then stop.",
      ["Dr. Lee said e.g. 0.25 vs. 0.5, i.e. less. ", "Then stop."],
    ],
    ["“It is 4.5.” She wrote 4.5.", ["“It is 4.5.” ", "She wrote 4.5."]],
    ["Text. 1.5\nEquation. x equals 2.5", ["Text. ", "1.5\n", "Equation. ", "x equals 2.5"]],
  ])("keeps the numbers in %j whole", (text, expected) => {
    const chunks = chunkText(text);
    expect(chunks.map((c) => c.text)).toEqual(expected);
    for (const c of chunks) expect(text.slice(c.offset, c.offset + c.text.length)).toBe(c.text);
  });

  it("breaks a long sentence at a space, never inside a number", () => {
    const text = Array.from({ length: 40 }, (_, i) => `x = ${i}.25 or -${i}.5 at (${i}.75, -0.${i})`).join(", ");
    const chunks = chunkText(text, 60);
    expect(chunks.map((c) => c.text).join("")).toBe(text);
    for (const number of text.matchAll(/-?\d*\.\d+/g)) {
      const start = number.index;
      const end = start + number[0].length;
      expect(
        chunks.some((c) => c.offset <= start && end <= c.offset + c.text.length),
        number[0],
      ).toBe(true);
    }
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
    expect(syllables("(0,")).toBe(2);
  });

  it("counts numbers, letters said by name and symbols as they're spoken", () => {
    expect(syllables("10")).toBe(1); // ten
    expect(syllables("12,")).toBe(1); // twelve
    expect(syllables("17")).toBe(3); // seventeen
    expect(syllables("345")).toBe(6); // three hundred forty five
    expect(syllables("1,250")).toBe(8); // one thousand two hundred fifty
    expect(syllables("53.13")).toBe(6); // fifty three point one three
    expect(syllables("-2.75.")).toBe(7); // minus two point seven five
    expect(syllables("ABC,")).toBe(3); // A B C
    expect(syllables("AB")).toBe(2);
    expect(syllables("A1")).toBe(2); // A one
    expect(syllables("B′")).toBe(2); // B prime
    expect(syllables("90°")).toBe(4); // ninety degrees
    expect(syllables("x²")).toBe(3); // x squared
    expect(syllables("Quadrilateral")).toBe(5);
    expect(syllables("I")).toBe(1);
  });

  it("reads clause by clause when asked, so an estimated highlight starts afresh at each", () => {
    const text = "Triangle ABC, blue: sides AB 4, BC 3 and CA 5; angles A 90 degrees. Next one.";
    expect(chunkText(text).map((c) => c.text)).toEqual([
      "Triangle ABC, blue: sides AB 4, BC 3 and CA 5; angles A 90 degrees. ",
      "Next one.",
    ]);
    const clauses = chunkText(text, 200, { clauses: true });
    expect(clauses.map((c) => c.text)).toEqual([
      "Triangle ABC, blue: ",
      "sides AB 4, BC 3 and CA 5; ",
      "angles A 90 degrees. ",
      "Next one.",
    ]);
    for (const c of clauses) expect(text.slice(c.offset, c.offset + c.text.length)).toBe(c.text);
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

  it("learns the voice's speed only from sentences read to the end, not ones cut short", () => {
    vi.useFakeTimers();
    const { spoken } = fakeSynth(() => WINDOWS_CHROME);
    const text = "one two three four five six seven eight nine ten.";
    const word = () => text.slice(useReading.getState().wordStart, useReading.getState().wordEnd);
    const wordAt = (ms: number) => {
      spoken.length = 0;
      speak(text, { rate: 1, voiceURI: "" });
      spoken[0]!.onstart!();
      vi.advanceTimersByTime(ms);
      return word();
    };
    const before = wordAt(1000);
    // Stopped a moment in: as the voice is cancelled, its sentence ends early.
    stopSpeaking();
    spoken[0]!.onend!();
    // Read again: the highlight is where it was the first time, not far ahead.
    expect(wordAt(1000)).toBe(before);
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

  it("keeps up across sentences: each starts on its first word and ends on its last, from boundaries alone (T43)", () => {
    const { spoken } = fakeSynth(() => [voice("Boundary voice", "en-US")]);
    const text = "First sentence here. Second one follows now.";
    speak(text, { rate: 1, voiceURI: "" });
    const word = () => text.slice(useReading.getState().wordStart, useReading.getState().wordEnd);
    expect(spoken).toHaveLength(2);
    const sayAll = (u: FakeUtteranceShape) => {
      u.onstart!();
      for (const m of u.text.matchAll(/\S+/g)) {
        u.onboundary!({ charIndex: m.index, charLength: m[0].length, name: "word" });
        expect(word()).toBe(m[0]);
      }
      u.onend!();
    };
    sayAll(spoken[0]!);
    expect(useReading.getState().speaking).toBe(true);
    sayAll(spoken[1]!);
    expect(word()).toBe("now.");
    expect(useReading.getState().speaking).toBe(false);
    // The next sentence's first word is lit when it starts (the voice is known to report words by now).
    spoken.length = 0;
    speak(text, { rate: 1, voiceURI: "" });
    spoken[0]!.onstart!();
    expect(word()).toBe("First");
  });

  it("snaps an estimated highlight to the sentence's last word when the voice finishes it", () => {
    vi.useFakeTimers();
    const { spoken } = fakeSynth(() => WINDOWS_CHROME);
    const text = "one two three four five six seven eight nine ten.";
    speak(text, { rate: 1, voiceURI: "" });
    spoken[0]!.onstart!();
    vi.advanceTimersByTime(300);
    spoken[0]!.onend!();
    expect(text.slice(useReading.getState().wordStart, useReading.getState().wordEnd)).toBe("ten.");
  });

  it("hands each decimal to the voice whole, and highlights it whole", () => {
    const { spoken } = fakeSynth(() => [voice("Local", "en-US")]);
    const text = "It is 3.5. Next, .5 and -1.75 at (2.5, -1.25) cost $2.50 in 1.2.3...";
    speak(text, { rate: 1, voiceURI: "" });
    expect(spoken.map((u) => u.text)).toEqual([
      "It is 3.5. ",
      "Next, .5 and -1.75 at (2.5, -1.25) cost $2.50 in 1.2.3...",
    ]);

    // The voice reports each word of each utterance; the strip highlights the same words in the whole text.
    const highlighted: string[] = [];
    for (const u of spoken) {
      for (const word of u.text.matchAll(/\S+/g)) {
        u.onboundary!({ charIndex: word.index, charLength: word[0].length, name: "word" });
        highlighted.push(text.slice(useReading.getState().wordStart, useReading.getState().wordEnd));
      }
    }
    expect(highlighted).toEqual(text.match(/\S+/g));
  });

  it("estimates the highlight a whole decimal at a time for voices that don't report it", () => {
    vi.useFakeTimers();
    const { spoken } = fakeSynth(() => WINDOWS_CHROME);
    const text = "x equals 0.25 and y is 1.5, so the slope is -2.75.";
    speak(text, { rate: 1, voiceURI: "" });
    expect(spoken.map((u) => u.text)).toEqual([text]);
    spoken[0]!.onstart!();
    const seen: string[] = [];
    for (let t = 0; t < 6000; t += 20) {
      const word = text.slice(useReading.getState().wordStart, useReading.getState().wordEnd);
      if (word !== seen.at(-1)) seen.push(word);
      vi.advanceTimersByTime(20);
    }
    expect(seen).toEqual(text.match(/\S+/g));
  });

  it("reads the decimals in text, equations, graphs and number lines without breaking them", () => {
    const { spoken } = fakeSynth(() => [voice("Local", "en-US")]);
    const read = (objects: Parameters<typeof textForObjects>[0]) => {
      spoken.length = 0;
      speak(textForObjects(objects), { rate: 1, voiceURI: "" });
      return spoken.map((u) => u.text);
    };
    const at = { x: 0, y: 0 };

    expect(read([createText({ text: "It costs $2.50. Then 3.5 and .5 and -1.75.", position: at })])).toEqual([
      "It costs $2.50. ",
      "Then 3.5 and .5 and -1.75.",
    ]);
    expect(read([createEquation({ latex: "y=0.5x+1.25", position: at })])).toEqual(["y equals 0.5 x plus 1.25"]);
    expect(read([createEquation({ latex: "y=-.5x+.25", position: at })])).toEqual(["y equals minus .5 x plus .25"]);

    const graph = createGraph({ position: at, functions: ["y=0.5x+1.25", "y=x^2-2.25", "x>2.5"] });
    const numberLine = createGraph({ position: at, functions: ["-1.5\\le x<2.5"] });
    for (const objects of [[graph], [numberLine], [graph, numberLine]]) {
      const text = textForObjects(objects);
      const utterances = read(objects);
      expect(utterances.join("")).toBe(text);
      // Every decimal in the description is inside one utterance.
      let offset = 0;
      const ranges = utterances.map((u) => [offset, (offset += u.length)] as const);
      const decimals = [...text.matchAll(/-?\d*\.\d+/g)];
      expect(decimals.length).toBeGreaterThan(5);
      for (const d of decimals) {
        const [start, end] = [d.index, d.index + d[0].length];
        expect(
          ranges.some(([from, to]) => from <= start && end <= to),
          `${d[0]} in ${JSON.stringify(utterances)}`,
        ).toBe(true);
      }
    }
  });

  it("says a point while exploring a graph as one utterance", () => {
    const { spoken } = fakeSynth(() => [voice("Local", "en-US")]);
    sayBrief("x is 2.5, y is 6.25", { rate: 1, voiceURI: "" });
    expect(spoken.map((u) => u.text)).toEqual(["x is 2.5, y is 6.25"]);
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
