/**
 * The browser's speech recognition (Web Speech API), behind a small interface.
 * MathCanvas uses whatever the browser offers: Chrome and Edge send the audio
 * to Google or Microsoft to recognize it (Settings says so), Safari recognizes
 * on Apple's servers or the device, and Firefox has none. Nothing is listened
 * to unless the student is holding the mic.
 */

interface RecognitionAlternative {
  readonly transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternative;
}
interface RecognitionResultEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; readonly [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechInputSupported(): boolean {
  return typeof window !== "undefined" && recognitionConstructor() !== null;
}

export interface ListenerHandlers {
  /** The microphone is on: speak now. */
  onStart(): void;
  /** Everything heard so far, including words still being worked out. */
  onHeard(text: string): void;
  /** One finished phrase, as the recognizer's guesses (best first). */
  onPhrase(alternatives: readonly string[]): void;
  onError(code: string): void;
  /** Listening has stopped; every phrase has been delivered. */
  onEnd(): void;
}

export interface Listener {
  start(): void;
  /** Stop listening and deliver what was said. */
  stop(): void;
}

export function createListener(handlers: ListenerHandlers): Listener | null {
  const Ctor = recognitionConstructor();
  if (!Ctor) return null;
  const recognition = new Ctor();
  // The spoken-math reader understands English.
  recognition.lang = "en-US";
  // Hold-to-talk can span pauses; the student decides when it ends.
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;
  let finished = "";
  recognition.onstart = () => handlers.onStart();
  recognition.onresult = (event) => {
    let pending = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]!;
      if (result.isFinal) {
        const alternatives: string[] = [];
        for (let k = 0; k < result.length; k++) alternatives.push(result[k]!.transcript.trim());
        finished = `${finished} ${alternatives[0] ?? ""}`.trim();
        handlers.onPhrase(alternatives.filter(Boolean));
      } else pending += result[0]?.transcript ?? "";
    }
    handlers.onHeard(`${finished} ${pending.trim()}`.trim());
  };
  recognition.onerror = (event) => handlers.onError(event.error);
  recognition.onend = () => handlers.onEnd();
  return {
    start: () => recognition.start(),
    stop: () => recognition.stop(),
  };
}

/** What to tell the student when recognition fails. Null: nothing worth saying. */
export function recognitionErrorMessage(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "no-speech":
      return "Didn't hear anything. Hold the mic button (or Shift + Space) while you speak.";
    case "not-allowed":
      return "MathCanvas isn't allowed to use the microphone. Allow it from the icon in the address bar. On a school Chromebook, your school may need to allow it.";
    case "service-not-allowed":
      return "This browser's speech recognition isn't available here.";
    case "audio-capture":
      return "No microphone was found.";
    case "network":
      return "Voice input needs an internet connection in this browser.";
    case "language-not-supported":
      return "This browser can't recognize English speech.";
    default:
      return `Voice input stopped (${code}).`;
  }
}
