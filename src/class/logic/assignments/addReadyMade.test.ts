// A ready-made assignment's board: a box for each question, in order, none covering another.
import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import { fromYDoc } from "../../../doc/ydoc";
import { boardFor } from "./addReadyMade";
import { ALGEBRA_SET } from "./algebraSet";
import { audit, boxes } from "./board";
import { contentFrom } from "./content";
import { DEFAULT_SETTINGS } from "../../../../shared/questions";

describe("a ready-made assignment's board", () => {
  it("has a box for each question, in order, one below another", () => {
    for (const ready of ALGEBRA_SET) {
      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, boardFor(ready.questions.map((q) => q.id)));
      const doc = fromYDoc(ydoc);
      const all = boxes(doc);
      expect(all.map((b) => b.questionId)).toEqual(ready.questions.map((q) => q.id));
      expect(all.map((b) => b.label)).toEqual(ready.questions.map((_, i) => `Question ${i + 1}`));
      all
        .slice(1)
        .forEach((b, i) => expect(b.position.y).toBeGreaterThanOrEqual(all[i]!.position.y + all[i]!.size.height));
      const content = contentFrom({ ...ready, settings: DEFAULT_SETTINGS });
      expect(audit(doc, content)).toEqual({ empty: [], unplaced: [] });
    }
  });
});
