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

/**
 * Splits text into sentence-sized pieces with their offsets. Long utterances
 * are cut off by some browsers, and short ones keep highlighting accurate.
 */
export function chunkText(text: string, maxLength = 200): { text: string; offset: number }[] {
  const chunks: { text: string; offset: number }[] = [];
  const sentence = /[^.!?\n]+(?:[.!?]+|\n|$)\s*/g;
  let match: RegExpExecArray | null;
  while ((match = sentence.exec(text))) {
    if (!match[0]) break;
    let piece = match[0];
    let offset = match.index;
    while (piece.length > maxLength) {
      const cut = piece.lastIndexOf(" ", maxLength);
      const at = cut > 0 ? cut + 1 : maxLength;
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

let session = 0;

export interface SpeakOptions {
  /** 0.5 (slow) to 2 (fast); 1 is normal. */
  rate: number;
  /** A voice's `voiceURI`, or "" for the browser's default. */
  voiceURI: string;
}

/** Reads `text` aloud, replacing anything already being read. Returns false if it can't. */
export function speak(text: string, options: SpeakOptions): boolean {
  if (!speechSupported() || !text.trim()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const mine = ++session;
  const voice = synth.getVoices().find((v) => v.voiceURI === options.voiceURI);
  const chunks = chunkText(text);
  useReading.setState({ text, speaking: true, wordStart: 0, wordEnd: 0 });

  chunks.forEach((chunk, i) => {
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    utterance.rate = options.rate;
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? document.documentElement.lang ?? "en";
    utterance.onboundary = (event) => {
      if (mine !== session || (event.name && event.name !== "word")) return;
      const start = chunk.offset + event.charIndex;
      const end = event.charLength ? start + event.charLength : wordEndAt(text, start);
      useReading.setState({ wordStart: start, wordEnd: end });
    };
    const finish = () => {
      if (mine === session && i === chunks.length - 1) useReading.setState({ speaking: false });
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    synth.speak(utterance);
  });
  return true;
}

export function stopSpeaking(): void {
  session++;
  if (speechSupported()) window.speechSynthesis.cancel();
  useReading.setState({ speaking: false });
}

/** The voices this browser offers. Some browsers load them after the page does. */
export function useVoices(): readonly SpeechSynthesisVoice[] {
  return useSyncExternalStore(
    (onChange) => {
      if (!speechSupported()) return () => {};
      window.speechSynthesis.addEventListener("voiceschanged", onChange);
      return () => window.speechSynthesis.removeEventListener("voiceschanged", onChange);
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
