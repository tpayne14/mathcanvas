// Stickers (Phase 3, Q4c): which one and a frame, in files, through the clipboard and sync, named and described.
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { parseDocumentFile, serializeDocument } from "../persistence/file";
import { documentOf } from "../test/documents";
import { clipboardText, pasteCopies, readClipboard } from "./clipboard";
import { applyCommand } from "./commands";
import { describe as describeObject, describeInDocument, readAloudText } from "./describe";
import { createSticker } from "./factories";
import { displayName, markWords, nextAutoLabel } from "./naming";
import { marksSpeech } from "./pages";
import { STICKER_KINDS, STICKER_MAX_SIZE, STICKER_MIN_SIZE, STICKER_WORDS } from "./stickers";
import { emptyDocument } from "./types";
import { validateDocument, validateObject } from "./validate";
import { createWorkspace } from "./workspace";
import { readObject, toYDoc, objectsOf } from "./ydoc";

const sticker = createSticker({ id: "s1", position: { x: 10, y: 20 }, sticker: "goodEffort" });

describe("a sticker on the board", () => {
  it("is named and described by its words, which are all it says", () => {
    expect(displayName(sticker)).toBe("Sticker: Good effort");
    expect(describeObject(sticker)).toBe("Sticker: Good effort, at (10, 20)");
    expect(describeInDocument(documentOf([sticker]), sticker)).toBe("Sticker: Good effort, at (10, 20)");
    expect(readAloudText(sticker)).toContain("Sticker: Good effort");
    expect(nextAutoLabel(emptyDocument(), sticker)).toBe("");
    expect(markWords(sticker)).toBe("Sticker: Good effort");
    expect(marksSpeech(documentOf([sticker]))).toBe("Your teacher's marks: Sticker: Good effort");
  });

  it("keeps only which one and its frame from a file or another device", () => {
    const hostile = {
      ...sticker,
      rotation: 45,
      label: "planted",
      link: "https://planted.example",
      studentsMayChange: true,
      text: "planted",
      size: { width: 1, height: 1e9 },
    };
    const clean = validateObject(hostile, "s1");
    expect(clean).toMatchObject({ type: "sticker", sticker: "goodEffort", rotation: 0, label: "" });
    expect(clean).toMatchObject({ size: { width: STICKER_MIN_SIZE.width, height: STICKER_MAX_SIZE.height } });
    expect(JSON.stringify(clean)).not.toContain("planted");
    expect(clean).not.toHaveProperty("studentsMayChange");
  });

  it("refuses a sticker that isn't in the list", () => {
    for (const kind of ["", "rude", 3, null, undefined])
      expect(() => validateObject({ ...sticker, sticker: kind }, "s1")).toThrow(/sticker/);
  });

  it("goes through a file and the clipboard as it is, for every kind", () => {
    for (const kind of STICKER_KINDS) {
      const one = createSticker({ id: kind, position: { x: 1, y: 2 }, sticker: kind });
      const doc = documentOf([one]);
      expect(validateDocument(parseDocumentFile(serializeDocument(doc))).objects[kind]).toEqual(one);
      const [pasted] = pasteCopies(readClipboard(clipboardText([one])));
      expect(pasted).toMatchObject({ type: "sticker", sticker: kind });
      expect(displayName(pasted!)).toBe(`Sticker: ${STICKER_WORDS[kind]}`);
    }
  });

  it("syncs to another document whole", () => {
    const a = toYDoc(documentOf([sticker]));
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(readObject(objectsOf(b).get("s1"), "s1").obj).toEqual(sticker);
  });

  it("can be moved and resized, but not turned, restyled or renamed, and undo takes it away", () => {
    const { actions, store } = createWorkspace();
    const [made] = actions.addObjects([sticker]);
    const id = made!.id;
    expect(actions.moveTo(id, { x: 50 })).toBe(true);
    expect(actions.resize(id, { width: 300, height: 90 })).toBe(true);
    expect(actions.rotate(id, 30)).toBe(false);
    expect(actions.rename(id, "hi")).toBe(false);
    expect(actions.setStyle(id, { stroke: "#e03131" })).toBe(false);
    expect(store.getState().doc.objects[id]).toMatchObject({ rotation: 0, label: "", position: { x: 50, y: 20 } });
    expect(() => applyCommand(documentOf([sticker]), { type: "update", id: "s1", patch: { label: "x" } })).toThrow();
  });

  it("is named on the list after being added", () => {
    const { actions, store } = createWorkspace();
    actions.addObjects([sticker]);
    const [obj] = Object.values(store.getState().doc.objects);
    expect(displayName(obj!)).toBe("Sticker: Good effort");
  });
});
