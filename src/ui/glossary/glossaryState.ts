import { create } from "zustand";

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
