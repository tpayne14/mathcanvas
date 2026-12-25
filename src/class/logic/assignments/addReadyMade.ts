/** Adds one of the ready-made set to a teacher's assignments, its question boxes laid out on its board. */
import * as Y from "yjs";
import { DEFAULT_SETTINGS } from "../../../../shared/questions";
import { createQuestionBox } from "../../../doc/factories";
import { currentPageId } from "../../../doc/pages";
import { createWorkspace } from "../../../doc/workspace";
import { fill } from "../boards/library";
import { api } from "../endpoints";
import type { ReadyMade } from "./algebraSet";
import { freeSpot } from "./board";

/** A board with a box for each question, one below another, as the form lays them out. */
export function boardFor(questionIds: readonly string[]): Uint8Array {
  const { store, actions } = createWorkspace(() => false);
  for (const questionId of questionIds) {
    const { doc, page } = store.getState();
    actions.addObjects([createQuestionBox({ questionId, position: freeSpot(doc, currentPageId(doc, page)) })]);
  }
  return Y.encodeStateAsUpdate(store.getState().ydoc);
}

export async function addReadyMade(userId: string, organizationId: string, ready: ReadyMade): Promise<string> {
  const made = await api.createAssignment(userId, {
    organizationId,
    title: ready.title,
    settings: DEFAULT_SETTINGS,
    questions: ready.questions,
    keys: ready.keys,
  });
  await fill(userId, made.boardId, boardFor(ready.questions.map((q) => q.id)));
  return made.id;
}
