import { useEffect } from "react";
import { readAloudTextIn } from "../doc/describe";
import { outlineOrder } from "../doc/frames";
import { typeName } from "../doc/naming";
import type { DocObject, WorkspaceDocument } from "../doc/types";
import { useSettings } from "../settings/settings";
import { speak, speechSupported, stopSpeaking, useReading } from "./speech";

/** What "Read aloud" says for a list of objects: each one's words, labelled by kind when there are several. */
export function textForObjects(objects: readonly DocObject[], doc?: WorkspaceDocument): string {
  if (objects.length === 1) return readAloudTextIn(doc, objects[0]!);
  return objects.map((o) => `${typeName(o)}. ${readAloudTextIn(doc, o)}`).join("\n");
}

/** The whole board, top to bottom of the outline. */
export function textForBoard(doc: WorkspaceDocument): string {
  const objects = outlineOrder(doc)
    .map((id) => doc.objects[id])
    .filter((o): o is DocObject => Boolean(o));
  if (objects.length === 0) return "The board is empty.";
  const count = objects.length === 1 ? "1 object" : `${objects.length} objects`;
  return `The board has ${count}.\n${textForObjects(objects, doc)}`;
}

export function useReadAloud() {
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const speaking = useReading((s) => s.speaking);
  // Ask for the voice list now: Chrome only starts loading it when first asked,
  // and the first Read would otherwise have to wait for it.
  useEffect(() => {
    if (speechSupported()) window.speechSynthesis.getVoices();
  }, []);
  return {
    supported: speechSupported(),
    speaking,
    read: (text: string) => speak(text, { rate, voiceURI }),
    stop: stopSpeaking,
  };
}
