/** Connects a set of questions to the board's question boxes (src/doc/questionSlot.ts). */
import type { QuestionSlot } from "../../../doc/questionSlot";
import type { QuestionSetStore } from "../../logic/questions/set";
import { printLines } from "./print";
import { QuestionCard } from "./QuestionCard";

export function createQuestionSlot(set: QuestionSetStore): QuestionSlot {
  return {
    Card: function Card(props) {
      return <QuestionCard set={set} {...props} />;
    },
    words: (id) => set.getState().questions[id]?.prompt.trim() || null,
    printLines: (id) => {
      const question = set.getState().questions[id];
      return question ? printLines(question) : null;
    },
    copy: (id) => set.getState().copy(id),
  };
}
