import { useEffect } from "react";
import { readAloudTextIn } from "../doc/describe";
import { outlineOrder } from "../doc/frames";
import { typeName } from "../doc/naming";
import { pagesOf, type DocObject, type ObjectId, type WorkspaceDocument } from "../doc/types";
import { backgroundSpeech, helpSpeech, marksSpeech, pagePlace } from "../doc/pages";
import { describeLikeTerms } from "../math/likeTerms";
import { useSettings } from "../settings/settings";
import { speak, speechSupported, stopSpeaking, useReading } from "./speech";

/** One object's words, with its like terms when color-coded terms are on (they are not only a look). */
function wordsOf(doc: WorkspaceDocument | undefined, o: DocObject): string {
  const words = readAloudTextIn(doc, o);
  if (o.type !== "equation" || !useSettings.getState().colorTerms) return words;
  const like = describeLikeTerms(o.latex);
  return like ? `${words} ${like}` : words;
}

/** What "Read aloud" says for a list of objects: each one's words, labelled by kind when there are several. */
export function textForObjects(objects: readonly DocObject[], doc?: WorkspaceDocument): string {
  if (objects.length === 1) return wordsOf(doc, objects[0]!);
  return objects.map((o) => `${typeName(o)}. ${wordsOf(doc, o)}`).join("\n");
}

/** Said when a page has a locked background, when it is read. */
export const BEHIND = "This page has a worksheet behind it";

/**
 * The whole board, top to bottom of the outline. `doc` is what's on the page being looked at; with more than
 * one page and the page's id it begins with where it is: "Warm-up. Page 2 of 4. The page has 3 objects."
 */
export function textForBoard(doc: WorkspaceDocument, page?: ObjectId, backdrop?: WorkspaceDocument | null): string {
  const objects = outlineOrder(doc)
    .map((id) => doc.objects[id])
    .filter((o): o is DocObject => Boolean(o));
  const paged = page !== undefined && pagesOf(doc).length > 1;
  const named =
    paged &&
    pagesOf(doc)
      .find((p) => p.id === page)
      ?.name.trim();
  const where = paged ? `${named ? `${named}. ` : ""}${pagePlace(doc, page)}. ` : "";
  // The locked background is not read as objects, only said to be there (Track D, step D2).
  const behind = backdrop?.order.length ? ` ${BEHIND}.` : "";
  if (objects.length === 0) return paged ? `${where}The page is empty.${behind}` : `The board is empty.${behind}`;
  const count = objects.length === 1 ? "1 object" : `${objects.length} objects`;
  return `${where}${paged ? "The page" : "The board"} has ${count}.${behind}\n${textForObjects(objects, doc)}`;
}

/**
 * The board as it is read where others are drawn with it: after the board's own objects, a student's locked work (a
 * teacher marking it, as the List names it) and the teacher's marks over the board.
 */
export function textForSeen(
  doc: WorkspaceDocument,
  page: ObjectId | undefined,
  backdrop: WorkspaceDocument | null | undefined,
  {
    under,
    helped,
    over,
    helpTitle,
  }: {
    under?: WorkspaceDocument | null;
    helped?: WorkspaceDocument | null;
    over?: WorkspaceDocument | null;
    helpTitle?: string;
  },
): string {
  return [
    textForBoard(doc, page, backdrop),
    under ? backgroundSpeech(under).replace(/^Background/, "The student's work") : "",
    helped ? helpSpeech(helped, helpTitle) : "",
    over ? marksSpeech(over) : "",
  ]
    .filter(Boolean)
    .join(" ");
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
