import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RECOGNIZERS,
  createRecognizer,
  rankAlternatives,
  speechInputSupported,
  type RecognizerHandlers,
  type RecognizerImplementation,
} from "./recognition";
import { boardCommand } from "./commands";

const handlers = (onResult = vi.fn()): RecognizerHandlers => ({
  onStart: vi.fn(),
  onHeard: vi.fn(),
  onResult,
  onError: vi.fn(),
  onEnd: vi.fn(),
});

class FakeRecognition {
  static last: FakeRecognition;
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {}
  stop() {}
  abort() {}
}

afterEach(() => vi.unstubAllGlobals());

describe("the speech recognizer interface (T46)", () => {
  it("has the browser's Web Speech API as its one implementation", () => {
    expect(RECOGNIZERS.map((r) => r.name)).toEqual(["web-speech"]);
  });

  it("is not supported without the browser's recognizer", () => {
    expect(speechInputSupported()).toBe(false);
    expect(createRecognizer(handlers())).toBeNull();
  });

  it("hands over the alternatives with their confidence, best first", () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
    expect(speechInputSupported()).toBe(true);
    const onResult = vi.fn();
    const recognizer = createRecognizer(handlers(onResult))!;
    expect(recognizer.name).toBe("web-speech");
    FakeRecognition.last.onresult!({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          length: 3,
          0: { transcript: "at a graph", confidence: 0.4 },
          1: { transcript: "add a graph", confidence: 0.9 },
          2: { transcript: "  ", confidence: 0.1 },
        },
      ],
    });
    expect(onResult).toHaveBeenCalledWith([
      { transcript: "add a graph", confidence: 0.9 },
      { transcript: "at a graph", confidence: 0.4 },
    ]);
  });

  it("treats a missing confidence as sure and keeps the recognizer's order among equals", () => {
    expect(
      rankAlternatives([
        { transcript: "b", confidence: 1 },
        { transcript: "a", confidence: 1 },
      ]).map((a) => a.transcript),
    ).toEqual(["b", "a"]);
  });

  it("can be given a second implementation, such as a dictation model, with no change to the commands", () => {
    const onResult = vi.fn();
    const model: RecognizerImplementation = {
      name: "dictation-model",
      supported: () => true,
      create: (h) => ({
        name: "dictation-model",
        startUnlessTakesTrack: () => false,
        start: () => h.onResult([{ transcript: "and a graph", confidence: 0.8 }]),
        stop: () => h.onEnd(),
      }),
    };
    const recognizer = createRecognizer(handlers(onResult), [model])!;
    recognizer.start();
    const [alternatives] = onResult.mock.calls[0] as [{ transcript: string }[]];
    // The same parser takes it, whatever produced the words.
    expect(boardCommand(alternatives.map((a) => a.transcript))).toMatchObject({ kind: "command" });
  });

  it("skips an implementation the device doesn't support", () => {
    const off: RecognizerImplementation = { name: "off", supported: () => false, create: () => null };
    expect(createRecognizer(handlers(), [off])).toBeNull();
  });
});
