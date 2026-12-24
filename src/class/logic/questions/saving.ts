/** What is handed over for saving an assignment: the questions that have a box on the board, in reading order. */
import type { Keys, Question } from "../../../../shared/questions";
import { readingOrder } from "../../../canvas/svg/readingOrder";
import { pagesOf, type WorkspaceDocument, pageOf } from "../../../doc/types";
import type { QuestionSet } from "./set";

/** The question ids of the board's boxes: page by page, each page in reading order, each question once. */
export function boardQuestions(doc: WorkspaceDocument): string[] {
  const ids = pagesOf(doc).flatMap((page) => {
    const order = doc.order.filter((id) => pageOf(doc, doc.objects[id]!) === page.id);
    const objects = Object.fromEntries(order.map((id) => [id, doc.objects[id]!]));
    return readingOrder({ ...doc, objects, order }).flatMap((id) => {
      const obj = objects[id]!;
      return obj.type === "question" ? [obj.questionId] : [];
    });
  });
  return [...new Set(ids)];
}

/** `{questions, keys}` for these ids, as the server takes them; an id with no content here is left out. */
export function forSaving(set: QuestionSet, ids: readonly string[] = set.order): { questions: Question[]; keys: Keys } {
  const known = ids.filter((id) => Object.hasOwn(set.questions, id));
  return {
    questions: known.map((id) => set.questions[id]!),
    keys: Object.fromEntries(known.flatMap((id) => (set.keys[id] ? [[id, set.keys[id]]] : []))),
  };
}
