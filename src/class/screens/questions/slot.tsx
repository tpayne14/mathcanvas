/** Connects a set of questions to the board's question boxes (src/doc/questionSlot.ts). */
import { questionWordsChanged, type QuestionSlot } from "../../../doc/questionSlot";
import { splitInlineMath } from "../../../doc/inlineMath";
import { speakLatex } from "../../../math/speech";
import type { QuestionSetStore } from "../../logic/questions/set";
import { printLines } from "./print";
import { QuestionCard, type Looking } from "./QuestionCard";

export function createQuestionSlot(set: QuestionSetStore, looking: Looking = {}): QuestionSlot {
  set.subscribe((now, before) => now.questions !== before.questions && questionWordsChanged());
  return {
    Card: function Card(props) {
      return <QuestionCard set={set} {...looking} {...props} />;
    },
    // Formulas in the words are said, not spelled.
    words: (id) =>
      splitInlineMath(set.getState().questions[id]?.prompt ?? "")
        .map((piece) => (piece.kind === "text" ? piece.value : speakLatex(piece.latex)))
        .join("")
        .trim() || null,
    printLines: (id) => {
      const question = set.getState().questions[id];
      return question ? printLines(question) : null;
    },
    copy: (id) => set.getState().copy(id),
  };
}
