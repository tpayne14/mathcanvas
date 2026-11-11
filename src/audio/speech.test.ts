import { afterEach, describe, expect, it, vi } from "vitest";
import { createEquation, createGraph, createText } from "../doc/factories";
import { chunkText, speak, stopSpeaking, useReading } from "./speech";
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

describe("speak", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    stopSpeaking();
  });

  it("does nothing (and says so) where the browser has no speech", () => {
    expect(speak("hello", { rate: 1, voiceURI: "" })).toBe(false);
    expect(useReading.getState().speaking).toBe(false);
  });

  it("queues one utterance per sentence and tracks the spoken word", () => {
    const spoken: SpeechSynthesisUtterance[] = [];
    class FakeUtterance {
      text: string;
      rate = 1;
      lang = "";
      voice: unknown = null;
      onboundary: ((e: { charIndex: number; charLength: number; name: string }) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", {
      cancel: vi.fn(),
      getVoices: () => [],
      speak: (u: SpeechSynthesisUtterance) => spoken.push(u),
    });

    expect(speak("One two. Three four.", { rate: 1.5, voiceURI: "" })).toBe(true);
    expect(spoken.map((u) => u.text.trim())).toEqual(["One two.", "Three four."]);
    expect(spoken[0]!.rate).toBe(1.5);

    // A boundary in the second sentence maps back to the whole text.
    spoken[1]!.onboundary!({ charIndex: 6, charLength: 4, name: "word" } as SpeechSynthesisEvent);
    const { text, wordStart, wordEnd } = useReading.getState();
    expect(text.slice(wordStart, wordEnd)).toBe("four");

    spoken[0]!.onend!(new Event("end") as SpeechSynthesisEvent);
    expect(useReading.getState().speaking).toBe(true);
    spoken[1]!.onend!(new Event("end") as SpeechSynthesisEvent);
    expect(useReading.getState().speaking).toBe(false);
  });
});
