/** A layer over a student's work is on the same pages as the work: those the layer doesn't have yet are added. */
import { pagesOf, withPages, type WorkspaceDocument } from "../../../doc/types";
import type { Workspace } from "../../../doc/workspace";

/** Not a step to undo. */
export function samePages(workspace: Workspace, under: WorkspaceDocument) {
  const { doc, load } = workspace.store.getState();
  const have = new Set(pagesOf(doc).map((p) => p.id));
  if (pagesOf(under).every((p) => have.has(p.id))) return;
  // A layer with no pages of its own has only the default one, which theirs names.
  const own = (doc.pages ?? []).filter((p) => !pagesOf(under).some((u) => u.id === p.id));
  load(withPages(doc, [...pagesOf(under), ...own]));
}
