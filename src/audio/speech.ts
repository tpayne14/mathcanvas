import { useSyncExternalStore } from "react";
import { create } from "zustand";

/**
 * Read-aloud through the browser's built-in speech (Web Speech API). Only ever
 * starts when the student presses a Read button (SPEC section 7: never auto-start audio).
 */

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export interface ReadingState {
  /** The full text being read. */
  readonly text: string;
  readonly speaking: boolean;
  /** The word being spoken, as character offsets into `text` (end exclusive). */
  readonly wordStart: number;
  readonly wordEnd: number;
}

export const useReading = create<ReadingState>(() => ({ text: "", speaking: false, wordStart: 0, wordEnd: 0 }));

/* ------------------------------------------------------------------ voices */

/**
 * Online voices (Google's in Chrome, Microsoft's "Natural" ones in Edge) send
 * the words being read to that company to be turned into speech.
 */
export function isOnlineVoice(voice: Pick<SpeechSynthesisVoice, "localService">): boolean {
  return voice.localService === false;
}

/** Who an online voice sends the words to, for the privacy note in Settings. */
export function voiceProvider(voice: Pick<SpeechSynthesisVoice, "name">): string {
  if (/google/i.test(voice.name)) return "Google";
  if (/microsoft/i.test(voice.name)) return "Microsoft";
  return "the browser's speech service";
}

/** Apple's joke and retro voices: never a sensible default. */
const NOVELTY =
  /\b(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Eddy|Flo|Fred|Good News|Grandma|Grandpa|Hysterical|Jester|Junior|Kathy|Organ|Ralph|Reed|Rocko|Sandy|Shelley|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/i;

function normalLang(lang: string): string {
  return lang.replace(/_/g, "-").toLowerCase();
}

/** The English variety to prefer: the device's own if it's English, otherwise US English. */
export function preferredLang(): string {
  const languages = typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
  return normalLang(languages.find((l) => /^en\b/i.test(l)) ?? "en-US");
}

/** How natural a voice is likely to sound, from what browsers call them. Higher is better. */
function naturalness(voice: SpeechSynthesisVoice, lang: string): number {
  const voiceLang = normalLang(voice.lang);
  let score = voiceLang === lang ? 100 : voiceLang.split("-")[0] === lang.split("-")[0] ? 50 : 0;
  if (/natural|neural/i.test(voice.name)) score += 40; // Edge's online voices
  if (/^google/i.test(voice.name)) score += 30; // Chrome's online voices
  if (/enhanced|premium/i.test(voice.name)) score += 25; // Apple's downloadable voices
  if (NOVELTY.test(voice.name)) score -= 60;
  if (voice.default) score += 5;
  return score;
}

/** The most natural-sounding English voice, or undefined if there are none. */
export function bestVoice(
  voices: readonly SpeechSynthesisVoice[],
  options: { onDeviceOnly?: boolean; lang?: string } = {},
): SpeechSynthesisVoice | undefined {
  const lang = options.lang ?? preferredLang();
  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -Infinity;
  for (const voice of voices) {
    if (options.onDeviceOnly && isOnlineVoice(voice)) continue;
    const score = naturalness(voice, lang);
    if (score > bestScore) [best, bestScore] = [voice, score];
  }
  return best;
}

/** Online voices stop working without the internet; until it's back, use on-device ones. */
let onlineVoicesFailed = false;
if (typeof window !== "undefined") window.addEventListener("online", () => (onlineVoicesFailed = false));

function onlineVoicesUsable(): boolean {
  return !onlineVoicesFailed && (typeof navigator === "undefined" || navigator.onLine !== false);
}

/**
 * The voice to read with: the one chosen in Settings, or the most natural one
 * when the setting is "Automatic" (""). Falls back to an on-device voice when
 * online voices can't be reached.
 */
export function chooseVoice(
  voices: readonly SpeechSynthesisVoice[],
  voiceURI: string,
): SpeechSynthesisVoice | undefined {
  const onDeviceOnly = !onlineVoicesUsable();
  const chosen = voiceURI ? voices.find((v) => v.voiceURI === voiceURI) : undefined;
  if (chosen && !(onDeviceOnly && isOnlineVoice(chosen))) return chosen;
  return bestVoice(voices, { onDeviceOnly });
}

/**
 * Resolves with the browser's voices. Chrome fills the list in only after it
 * is first asked for, so reading right after the page opens has to wait for
 * it, or it would quietly use the default voice instead of the chosen one.
 */
export function loadVoices(timeoutMs = 2000): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([]);
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", done);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener?.("voiceschanged", done);
  });
}

/** The voices this browser offers. Some browsers load them after the page does. */
export function useVoices(): readonly SpeechSynthesisVoice[] {
  return useSyncExternalStore(
    (onChange) => {
      if (!speechSupported()) return () => {};
      window.speechSynthesis.addEventListener?.("voiceschanged", onChange);
      return () => window.speechSynthesis.removeEventListener?.("voiceschanged", onChange);
    },
    () => (speechSupported() ? cachedVoices(window.speechSynthesis.getVoices()) : NO_VOICES),
    () => NO_VOICES,
  );
}

const NO_VOICES: readonly SpeechSynthesisVoice[] = [];
let lastVoices: readonly SpeechSynthesisVoice[] = NO_VOICES;

/** getVoices() returns a new array every call; keep the old one while nothing changed. */
function cachedVoices(voices: SpeechSynthesisVoice[]): readonly SpeechSynthesisVoice[] {
  const same = voices.length === lastVoices.length && voices.every((v, i) => v.voiceURI === lastVoices[i]?.voiceURI);
  if (!same) lastVoices = voices;
  return lastVoices;
}

/* ------------------------------------------------------------------ text */

/**
 * A full stop, question mark or exclamation mark (and any closing quote or
 * bracket after it) followed by a space or the end of the text, or a line
 * break. The point in a decimal (3.5, .5, 1.2.3) has a digit right after it,
 * so it never ends a sentence.
 */
const SENTENCE_END = /[.!?]+["'”’)\]]*(?=\s|$)|\n/g;

/** Abbreviations whose full stop doesn't end the sentence ("e.g. 2.5", "Dr. Lee"). */
const ABBREVIATION = /\b(?:mrs?|ms|dr|prof|st|vs|cf|approx|fig|eq|ex|e\.g|i\.e)\.$/i;

/** Splits text into sentences, each with the spaces after it, and their offsets. */
function sentences(text: string): { text: string; offset: number }[] {
  const pieces: { text: string; offset: number }[] = [];
  const end = new RegExp(SENTENCE_END);
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = end.exec(text))) {
    let stop = match.index + match[0].length;
    if (match[0] === "." && ABBREVIATION.test(text.slice(start, stop))) continue;
    while (stop < text.length && /\s/.test(text[stop]!)) stop++;
    pieces.push({ text: text.slice(start, stop), offset: start });
    start = end.lastIndex = stop;
  }
  if (start < text.length) pieces.push({ text: text.slice(start), offset: start });
  return pieces;
}

/** A sentence broken after each semicolon or colon (with the spaces after it), keeping offsets. */
function clausesOf(sentence: { text: string; offset: number }): { text: string; offset: number }[] {
  const out: { text: string; offset: number }[] = [];
  let start = 0;
  for (const match of sentence.text.matchAll(/[;:]\s+/g)) {
    const stop = match.index + match[0].length;
    if (stop >= sentence.text.length) break;
    out.push({ text: sentence.text.slice(start, stop), offset: sentence.offset + start });
    start = stop;
  }
  out.push({ text: sentence.text.slice(start), offset: sentence.offset + start });
  return out;
}

/**
 * Splits text into sentence-sized pieces with their offsets. Long utterances
 * are cut off by some browsers (Chrome's online voices stop after about 15
 * seconds), and short ones keep highlighting accurate. Each piece is spoken on
 * its own, ending like a sentence, so pieces never break inside a number: "3."
 * then "5" would be read as two sentences. A sentence that is too long is
 * broken after a comma, colon or semicolon if it has one, else at a space.
 *
 * With `clauses`, every sentence is also broken after each semicolon and
 * colon: for voices that don't say which word they're on, each piece starts
 * the estimated highlight afresh, in step with the voice, so it can't drift far.
 */
export function chunkText(
  text: string,
  maxLength = 200,
  options: { clauses?: boolean } = {},
): { text: string; offset: number }[] {
  const chunks: { text: string; offset: number }[] = [];
  const pieces = options.clauses ? sentences(text).flatMap(clausesOf) : sentences(text);
  for (const sentence of pieces) {
    let piece = sentence.text;
    let offset = sentence.offset;
    while (piece.length > maxLength) {
      const head = piece.slice(0, maxLength);
      const pause = Math.max(head.lastIndexOf(", "), head.lastIndexOf(": "), head.lastIndexOf("; "));
      const space = head.lastIndexOf(" ");
      const at = pause > maxLength / 3 ? pause + 2 : space > 0 ? space + 1 : maxLength;
      chunks.push({ text: piece.slice(0, at), offset });
      piece = piece.slice(at);
      offset += at;
    }
    if (piece.trim()) chunks.push({ text: piece, offset });
  }
  return chunks;
}

/** End of the word starting at `start`, for browsers that don't report its length. */
function wordEndAt(text: string, start: number): number {
  const match = /^\S+/.exec(text.slice(start));
  return start + (match ? match[0].length : 0);
}

/** Syllables in each digit's name, 0 to 9 ("zero", "one", … "seven" …). */
const DIGIT_SYLLABLES = [2, 1, 1, 1, 1, 1, 1, 2, 1, 1];
/** Syllables in 10 to 19 ("ten", "eleven", "twelve", "thirteen" …). */
const TEEN_SYLLABLES = [1, 3, 1, 2, 2, 2, 2, 3, 2, 2];
/** Syllables in 20, 30 … 90 ("twenty" … "seventy" …). */
const TENS_SYLLABLES = [0, 0, 2, 2, 2, 2, 2, 3, 2, 2];

/** Syllables in a whole number said as words: 12 "twelve" (1), 345 "three hundred forty five" (6). */
function wholeNumberSyllables(n: number): number {
  if (n < 10) return DIGIT_SYLLABLES[n]!;
  if (n < 20) return TEEN_SYLLABLES[n - 10]!;
  if (n < 100) return TENS_SYLLABLES[Math.floor(n / 10)]! + (n % 10 ? DIGIT_SYLLABLES[n % 10]! : 0);
  for (const [size, word] of [
    [1e9, 2], // "billion"
    [1e6, 2], // "million"
    [1e3, 2], // "thousand"
    [100, 2], // "hundred"
  ] as const) {
    if (n >= size) {
      const rest = n % size;
      return wholeNumberSyllables(Math.floor(n / size)) + word + (rest ? wholeNumberSyllables(rest) : 0);
    }
  }
  return 1;
}

/**
 * Syllables in a number as it's read: "53.13" fifty-three point one three,
 * "1,250" one thousand two hundred fifty. Long digit strings are read digit
 * by digit, as voices do.
 */
function numberSyllables(digits: string): number {
  const [whole = "", decimals = ""] = digits.replace(/,/g, "").split(".");
  const value = Number(whole || "0");
  const wholePart = !whole
    ? 0
    : whole.length > 12
      ? [...whole].reduce((sum, d) => sum + DIGIT_SYLLABLES[Number(d)]!, 0)
      : wholeNumberSyllables(value);
  const decimalPart = decimals ? 1 + [...decimals].reduce((sum, d) => sum + DIGIT_SYLLABLES[Number(d)]!, 0) : 0;
  return wholePart + decimalPart;
}

/** Symbols voices read as words, and how many syllables those words take. */
const SYMBOL_SYLLABLES: Record<string, number> = {
  "°": 2, // degrees
  "=": 2, // equals
  "+": 1, // plus
  "−": 2, // minus
  "×": 1, // times
  "÷": 3, // divided by
  "%": 2, // percent
  π: 1, // pi
  "√": 3, // square root
  "²": 2, // squared
  "³": 1, // cubed
  "<": 4, // less than
  ">": 4, // greater than
  "≤": 6, // less than or equal to
  "≥": 6, // greater than or equal to
  "≠": 4, // not equal to
  "∠": 2, // angle
  "&": 1, // and
  $: 2, // dollars
};

/**
 * A rough syllable count, for timing words when the voice doesn't report
 * them: numbers, symbols, and letters on their own or in capitals (a shape's
 * corners, "ABC") are counted as they're said.
 */
export function syllables(word: string): number {
  let count = 0;
  for (const symbol of word) count += SYMBOL_SYLLABLES[symbol] ?? 0;
  // A minus sign before a number is read "minus" (or "negative").
  if (/(^|[^\w])[-−]\d/.test(word)) count += 2;
  for (const number of word.match(/\d[\d,]*(?:\.\d+)?|\.\d+/g) ?? []) count += numberSyllables(number);
  for (const part of word.match(/[A-Za-z]+/g) ?? []) {
    if (part.length === 1 || (part.length <= 5 && part === part.toUpperCase() && !/^(?:I|A)$/.test(part))) {
      // Said letter by letter, each by its name: "W" is "double you", the rest one syllable.
      for (const letter of part.toLowerCase()) count += letter === "w" ? 3 : 1;
      continue;
    }
    const w = part.toLowerCase();
    let n = (w.match(/[aeiouy]+/g) ?? []).length;
    if (/[^aeiou]e$/.test(w) && !/[^aeiou]le$/.test(w) && n > 1) n--;
    count += Math.max(1, n);
  }
  // A prime (A′) is read "prime".
  count += (word.match(/′/g) ?? []).length;
  return count || 1;
}

export interface TimedWord {
  /** Character offsets within the timed text (end exclusive). */
  start: number;
  end: number;
  /** When the word starts and ends, as fractions of the whole utterance (0 to 1). */
  from: number;
  to: number;
}

/**
 * When each word should be spoken, as fractions of the utterance, from its
 * syllables plus a pause after commas and full stops. `units` is the total
 * length in syllable-sized units, which the reader calibrates against how long
 * the voice actually takes.
 */
export function wordTimeline(text: string): { words: TimedWord[]; units: number } {
  const raw: { start: number; end: number; weight: number }[] = [];
  const all = [...text.matchAll(/\S+/g)];
  all.forEach((match, i) => {
    const word = match[0];
    // The utterance ends with its last word: no pause is spoken after it.
    const last = i === all.length - 1;
    const pause = last ? 0 : /[.!?]$/.test(word) ? 2.5 : /[,;:)]$/.test(word) ? 1.5 : 0;
    raw.push({ start: match.index, end: match.index + word.length, weight: syllables(word) + 0.3 + pause });
  });
  const units = raw.reduce((sum, w) => sum + w.weight, 0);
  let at = 0;
  const words = raw.map((w) => {
    const from = at / units;
    at += w.weight;
    return { start: w.start, end: w.end, from, to: at / units };
  });
  return { words, units };
}

/* ------------------------------------------------------------------ timing */

/**
 * Milliseconds per syllable unit at normal speed, per voice, learned from how
 * long each sentence actually took. Starts at about 175 words a minute.
 */
const DEFAULT_UNIT_MS = 190;
const unitMs = new Map<string, number>();
/** Voices that report each word as they say it (most on-device voices and Edge's). */
const reportsWords = new Set<string>();

/**
 * What was learned about each voice is kept on this device between visits, so the first sentence read after the
 * page opens is already in step with the voice (T43): its speed, and whether it reports each word.
 */
const LEARNED_KEY = "mathcanvas-voice-timing";

function loadLearned() {
  try {
    const saved = JSON.parse(localStorage.getItem(LEARNED_KEY) ?? "{}") as {
      unitMs?: Record<string, number>;
      reportsWords?: string[];
    };
    for (const [voice, ms] of Object.entries(saved.unitMs ?? {})) {
      if (typeof ms === "number" && ms > 40 && ms < 1000) unitMs.set(voice, ms);
    }
    for (const voice of saved.reportsWords ?? []) if (typeof voice === "string") reportsWords.add(voice);
  } catch {
    // No storage, or nothing saved: start from the defaults.
  }
}

function saveLearned() {
  try {
    localStorage.setItem(
      LEARNED_KEY,
      JSON.stringify({ unitMs: Object.fromEntries(unitMs), reportsWords: [...reportsWords] }),
    );
  } catch {
    // Storage full or blocked: what was learned lasts until the page closes.
  }
}

if (typeof window !== "undefined") loadLearned();

/** Moves the highlight through a sentence by estimated timing. */
class WordClock {
  private timer: ReturnType<typeof setInterval> | undefined;
  private startedAt = 0;

  constructor(
    private readonly words: readonly TimedWord[],
    private readonly durationMs: number,
    private readonly onWord: (word: TimedWord) => void,
  ) {}

  start() {
    this.startedAt = performance.now();
    let current = -1;
    const tick = () => {
      const t = (performance.now() - this.startedAt) / this.durationMs;
      let i = current < 0 ? 0 : current;
      while (i < this.words.length - 1 && this.words[i]!.to <= t) i++;
      if (i !== current) {
        current = i;
        this.onWord(this.words[i]!);
      }
    };
    tick();
    this.timer = setInterval(tick, 40);
  }

  /** How long it has been running, in milliseconds. */
  elapsed(): number {
    return performance.now() - this.startedAt;
  }

  stop() {
    clearInterval(this.timer);
  }
}

let session = 0;
let activeClock: WordClock | null = null;

function stopClock() {
  activeClock?.stop();
  activeClock = null;
}

export interface SpeakOptions {
  /** 0.5 (slow) to 2 (fast); 1 is normal. */
  rate: number;
  /** A voice's `voiceURI`, or "" for the most natural voice available. */
  voiceURI: string;
}

/** Reads `text` aloud, replacing anything already being read. Returns false if it can't. */
export function speak(text: string, options: SpeakOptions): boolean {
  if (!speechSupported() || !text.trim()) return false;
  // A new session first: what was being read ends as it's cancelled, and that's no longer this reading's.
  const mine = ++session;
  window.speechSynthesis.cancel();
  stopClock();
  useReading.setState({ text, speaking: true, wordStart: 0, wordEnd: 0 });
  const voices = window.speechSynthesis.getVoices();
  if (voices.length) speakWith(mine, text, options, voices);
  else
    void loadVoices().then((loaded) => {
      if (mine === session) speakWith(mine, text, options, loaded);
    });
  return true;
}

/** Queues `text` from character `from` onwards, one utterance per sentence. */
function speakWith(
  mine: number,
  text: string,
  options: SpeakOptions,
  voices: readonly SpeechSynthesisVoice[],
  from = 0,
) {
  const synth = window.speechSynthesis;
  const voice = chooseVoice(voices, options.voiceURI);
  const voiceKey = voice?.voiceURI ?? "";
  const online = voice ? isOnlineVoice(voice) : false;
  // Shorter pieces for online voices: Chrome cuts them off after about 15 seconds. A voice that
  // doesn't say which word it's on (or hasn't yet) reads clause by clause, so the estimate keeps in step.
  const chunks = chunkText(text.slice(from), online ? Math.round(160 * Math.min(1, options.rate)) : 200, {
    clauses: !reportsWords.has(voiceKey),
  }).map((c) => ({
    text: c.text,
    offset: c.offset + from,
  }));

  chunks.forEach((chunk, i) => {
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    utterance.rate = options.rate;
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? document.documentElement.lang ?? "en";
    const timeline = wordTimeline(chunk.text);
    let clock: WordClock | null = null;
    const highlight = (start: number, end: number) => useReading.setState({ wordStart: start, wordEnd: end });

    utterance.onstart = () => {
      if (mine !== session || !timeline.words.length) return;
      // A voice that reports its words: the first word is lit as the sentence begins, not after it has spoken it.
      if (reportsWords.has(voiceKey)) {
        const first = timeline.words[0]!;
        highlight(chunk.offset + first.start, chunk.offset + first.end);
        return;
      }
      // This voice may not say where it is: estimate it until it does.
      stopClock();
      const duration = (timeline.units * (unitMs.get(voiceKey) ?? DEFAULT_UNIT_MS)) / options.rate;
      clock = new WordClock(timeline.words, duration, (w) => highlight(chunk.offset + w.start, chunk.offset + w.end));
      activeClock = clock;
      clock.start();
    };
    utterance.onboundary = (event) => {
      if (mine !== session || (event.name && event.name !== "word")) return;
      if (!reportsWords.has(voiceKey)) {
        reportsWords.add(voiceKey);
        saveLearned();
      }
      if (clock) {
        clock.stop();
        clock = null;
      }
      const start = chunk.offset + event.charIndex;
      const end = event.charLength ? start + event.charLength : wordEndAt(text, start);
      highlight(start, end);
    };
    utterance.onend = () => {
      if (clock) {
        // Learn how fast this voice really speaks, so the next sentence lines up better: only from a
        // sentence read to its end (one cut short by Stop, or by reading something else, would teach
        // it that the voice is far faster than it is, and the highlight would run ahead from then on).
        const measured = (clock.elapsed() * options.rate) / timeline.units;
        if (mine === session && timeline.units >= 4 && measured > 40 && measured < 1000) {
          unitMs.set(voiceKey, ((unitMs.get(voiceKey) ?? DEFAULT_UNIT_MS) + measured) / 2);
          saveLearned();
        }
        clock.stop();
        if (activeClock === clock) activeClock = null;
        clock = null;
        // A sentence read to its end: the highlight is on its last word, never stuck part-way through it.
        const lastWord = timeline.words[timeline.words.length - 1];
        if (mine === session && lastWord) highlight(chunk.offset + lastWord.start, chunk.offset + lastWord.end);
      }
      if (mine === session && i === chunks.length - 1) useReading.setState({ speaking: false });
    };
    utterance.onerror = (event) => {
      clock?.stop();
      if (mine !== session) return;
      const unreachable = ["network", "synthesis-unavailable", "synthesis-failed"].includes(event.error);
      if (online && unreachable && !onlineVoicesFailed) {
        // The online voice can't be reached: carry on from here with a voice on this device.
        onlineVoicesFailed = true;
        const next = ++session; // the rest of this queue is cancelled: ignore its events
        synth.cancel();
        stopClock();
        speakWith(next, text, options, voices, chunk.offset);
        return;
      }
      if (i === chunks.length - 1) useReading.setState({ speaking: false });
    };
    synth.speak(utterance);
  });
}

/**
 * Says a short phrase, like a point while exploring a graph, cutting off
 * whatever was being said. No reading strip: the phrase is already on screen.
 */
export function sayBrief(text: string, options: SpeakOptions): boolean {
  if (!speechSupported() || !text.trim()) return false;
  session++;
  stopClock();
  window.speechSynthesis.cancel();
  useReading.setState({ speaking: false });
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = chooseVoice(window.speechSynthesis.getVoices(), options.voiceURI);
  utterance.rate = options.rate;
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? document.documentElement.lang ?? "en";
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  session++;
  stopClock();
  if (speechSupported()) window.speechSynthesis.cancel();
  useReading.setState({ speaking: false });
}
