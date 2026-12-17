import { create } from "zustand";
import { GLOSSARY, type GlossaryEntry } from "../../math/glossary";

/**
 * Whether the glossary dialog is open and which word it shows (roadmap 2.20, K3). A small store of its own so the
 * main menu, the command box, voice, a hint's word and the equation's Details all open it the same way.
 */
interface GlossaryState {
  open: boolean;
  /** The entry shown, by its word; "" shows the list only. */
  word: string;
  /** Goes up each time it is opened, so asking for the same word again (or the list) is a new ask. */
  asked: number;
  /** Opens it, on a word if one is given (any way of saying it: "coefficients" finds "coefficient"). */
  openGlossary(word?: string): void;
  closeGlossary(): void;
}

export const useGlossary = create<GlossaryState>((set) => ({
  open: false,
  word: "",
  asked: 0,
  openGlossary: (word = "") => set((s) => ({ open: true, word, asked: s.asked + 1 })),
  closeGlossary: () => set({ open: false }),
}));

export const openGlossary = (word?: string) => useGlossary.getState().openGlossary(word);

/**
 * The words that match what was typed, best first, for the glossary card's picker (P14): words that start with it
 * (or a short form of them that does), then words that have it anywhere, then words whose meaning has it. At most
 * `limit`. Nothing typed gives the first few words, so the list is never empty to begin with.
 */
export function searchGlossary(query: string, limit = 6): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return GLOSSARY.slice(0, limit);
  const names = (e: GlossaryEntry) => [e.word, ...e.also];
  const starts = GLOSSARY.filter((e) => names(e).some((n) => n.startsWith(q)));
  const inside = GLOSSARY.filter((e) => !starts.includes(e) && names(e).some((n) => n.includes(q)));
  const meaning = GLOSSARY.filter(
    (e) => !starts.includes(e) && !inside.includes(e) && e.definition.toLowerCase().includes(q),
  );
  return [...starts, ...inside, ...meaning].slice(0, limit);
}

/**
 * Where the glossary card picker is open (P14): to make a new card, or to change a card's word. Voice, the command
 * box, the Add object menu and the card's bar all open it the same way.
 */
export type CardPickerTarget = { readonly kind: "new" } | { readonly kind: "change"; readonly id: string };

interface CardPickerState {
  open: boolean;
  target: CardPickerTarget;
  /** What the search box starts with (a word that was said but isn't in the glossary, say). */
  query: string;
  asked: number;
  openPicker(target: CardPickerTarget, query?: string): void;
  closePicker(): void;
}

export const useCardPicker = create<CardPickerState>((set) => ({
  open: false,
  target: { kind: "new" },
  query: "",
  asked: 0,
  openPicker: (target, query = "") => set((s) => ({ open: true, target, query, asked: s.asked + 1 })),
  closePicker: () => set({ open: false }),
}));

export const openCardPicker = (target: CardPickerTarget, query?: string) =>
  useCardPicker.getState().openPicker(target, query);
