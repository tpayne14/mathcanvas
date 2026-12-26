/**
 * A board as pictures for the download: drawn out of sight as the live wall draws it, one page at a time, then turned
 * into a picture by the board's own "Copy as PNG" code. Where the browser can't make a PNG, the picture's SVG is given.
 */
import { createRoot } from "react-dom/client";
import { Suspense } from "react";
import { BoardStill, loadPicture } from "../../../canvas";
import { referenceOn } from "../../../doc/pages";
import { pagesOf, type WorkspaceDocument } from "../../../doc/types";
import { questionSlot, setQuestionSlot, type PrintLine } from "../../../doc/questionSlot";
import type { StaffWork } from "../../../../shared/replies";
import { answerWords } from "../../logic/live/answerWords";
import { latestOf } from "../../logic/live/latest";
import { lookSet } from "../../logic/marking/open";
import { createQuestionSlot } from "../questions/slot";
import { boundsOfObjects } from "../../../canvas/svg/drawing";
import type { PictureOfBoard } from "../../logic/classDownload";

/** The longest side of a picture, in pixels: browsers refuse a bigger canvas. */
const SIDE = 4000;

const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

async function picturePage(doc: WorkspaceDocument) {
  const objects = doc.order.flatMap((id) => doc.objects[id] ?? []);
  const box = boundsOfObjects(objects);
  if (!box) return null;
  const { boardPicture, pictureAsPng } = await loadPicture();
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-100000px;top:0;display:flex;width:${Math.min(SIDE, box.maxX - box.minX + 8)}px;height:${Math.min(SIDE, box.maxY - box.minY + 8)}px`;
  document.body.append(host);
  const root = createRoot(host);
  try {
    root.render(
      <Suspense>
        <BoardStill document={doc} theme="light" />
      </Suspense>,
    );
    for (let i = 0; i < 300 && !host.querySelector(".mc-board-svg .mc-objects"); i++) await frame();
    await document.fonts.ready;
    await frame();
    await frame();
    const svg = host.querySelector<SVGSVGElement>(".mc-board-svg");
    const board = host.querySelector<HTMLElement>(".mc-board");
    if (!svg || !board) throw new Error("The board couldn't be drawn.");
    const picture = await boardPicture(objects, svg, board, { printQuestions: true });
    if (!picture) return null;
    try {
      const png = await pictureAsPng(picture, Math.min(1, SIDE / Math.max(picture.width, picture.height)));
      return { type: "png" as const, data: new Uint8Array(await png.arrayBuffer()) };
    } catch (error) {
      console.warn(error);
      return { type: "svg" as const, data: new TextEncoder().encode(picture.svg) };
    }
  } finally {
    root.unmount();
    host.remove();
  }
}

/** The question boxes as printed, with the student's answer and the teacher's mark under each question. */
function answered(work: StaffWork) {
  const base = createQuestionSlot(lookSet(work), { theirs: true });
  const { answers } = latestOf(work);
  return {
    ...base,
    printLines: (id: string): readonly PrintLine[] | null => {
      const lines = base.printLines(id);
      const question = work.questions.find((q) => q.id === id);
      if (!lines || !question) return lines;
      const answer = answers[id];
      const mark = work.marks[id];
      const said = [
        mark?.done === true ? "Done" : mark?.done === false ? "Not yet" : "",
        mark?.points === null || mark?.points === undefined ? "" : `${mark.points} points`,
        mark?.comment ?? "",
      ].filter(Boolean);
      return [
        // The student's answer follows, so the line left blank for writing one on paper goes.
        ...lines.filter((line) => !("text" in line && /^(Answer|Measure): _+$/.test(line.text))),
        { text: `Answer: ${answer ? answerWords(question, answer) || "nothing written" : "none"}`, bold: true },
        ...(said.length ? [{ text: `Teacher's mark: ${said.join(". ")}` }] : []),
      ];
    },
  };
}

export const boardPictures: PictureOfBoard = async (doc, work) => {
  const before = questionSlot();
  if (work) setQuestionSlot(answered(work));
  try {
    const found = [];
    for (const page of pagesOf(doc)) {
      const shown = referenceOn(doc, doc, page.id);
      const picture = shown && (await picturePage(shown));
      if (picture) found.push(picture);
    }
    return found;
  } finally {
    setQuestionSlot(before);
  }
};
