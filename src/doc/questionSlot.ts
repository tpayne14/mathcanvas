/**
 * The slot a question box is filled through. The board knows only a box and a question's id (`QuestionBox`); what is
 * in it is given by whoever opens the board (the class area, src/class). With nothing given, as in the free app, a box
 * reads "A question from a class assignment" and is otherwise an ordinary object. Nothing here ever holds a key.
 */
import { createContext, useContext, useSyncExternalStore, type ComponentType } from "react";
import type { QuestionBox } from "./types";

/** What a box reads with no content to show. */
export const UNFILLED_QUESTION = "A question from a class assignment";

/** A line of a question as it prints: words, or a blank grid to plot on. */
export type PrintLine = { readonly text: string; readonly bold?: true } | { readonly grid: true };

export interface QuestionCardProps {
  readonly object: QuestionBox;
  /** The box's own name ("Question 2"). */
  readonly name: string;
  /** In its box on the board, or opened larger. */
  readonly where: "board" | "dialog";
}

export interface QuestionSlot {
  readonly Card: ComponentType<QuestionCardProps>;
  /** The question's words as a student may see them, for the outline and read aloud; null for one it doesn't have. */
  words(questionId: string): string | null;
  /** The question as it prints. */
  printLines(questionId: string): readonly PrintLine[] | null;
  /** A copy of this question's content under a new id, for a box that is copied; null: don't copy the box. */
  copy(questionId: string): string | null;
}

let current: QuestionSlot | null = null;
const listeners = new Set<() => void>();

export const questionSlot = (): QuestionSlot | null => current;

export function setQuestionSlot(slot: QuestionSlot | null): void {
  if (slot === current) return;
  current = slot;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

let words = 0;
const wordsNow = () => words;

/** Said by a source when a question's words change: nothing on the board did, so those who show them must be told. */
export function questionWordsChanged(): void {
  words++;
  listeners.forEach((listener) => listener());
}

/** Renders again when a question's words change. */
export const useQuestionWords = (): number => useSyncExternalStore(subscribe, wordsNow);

/** A slot for one part of the screen only, in place of the board's: a wall tile's, with that student's answers. */
export const QuestionSlotContext = createContext<QuestionSlot | null>(null);

export function useQuestionSlot(): QuestionSlot | null {
  const own = useContext(QuestionSlotContext);
  const shared = useSyncExternalStore(subscribe, questionSlot);
  return own ?? shared;
}
