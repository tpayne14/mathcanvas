/** Changing an answer, part by part: each gives a new `Answer` of its kind (shared/questions.ts). */
import { LINES_MAX, POINTS_MAX, type Answer, type Question } from "../../../../shared/questions";

export const textOf = (a: Answer | undefined): string => (a && "text" in a ? a.text : "");
export const linesOf = (a: Answer | undefined): string[] => (a && "lines" in a ? a.lines : []);
export const chosenOf = (a: Answer | undefined): string[] => (a && "chosen" in a ? a.chosen : []);
export const pointsOf = (a: Answer | undefined): [number, number][] => (a && "points" in a ? a.points : []);
export const cellsOf = (a: Answer | undefined): Record<string, string> => (a && "cells" in a ? a.cells : {});
export const pairsOf = (a: Answer | undefined): Record<string, string> => (a && "pairs" in a ? a.pairs : {});

/** Picks or un-picks one; where only one may be picked, it takes the place of the other. */
export function toggleChosen(a: Answer | undefined, id: string, several: boolean): Answer {
  const chosen = chosenOf(a);
  if (chosen.includes(id)) return { chosen: chosen.filter((c) => c !== id) };
  return { chosen: several ? [...chosen, id] : [id] };
}

export function setLine(a: Answer | undefined, at: number, text: string): Answer {
  const lines = [...linesOf(a)];
  while (lines.length <= at && lines.length < LINES_MAX) lines.push("");
  if (at < lines.length) lines[at] = text;
  return { lines };
}

export const setCell = (a: Answer | undefined, cell: string, text: string): Answer => ({
  cells: { ...cellsOf(a), [cell]: text },
});

export const setPair = (a: Answer | undefined, item: string, target: string): Answer => ({
  pairs: { ...pairsOf(a), [item]: target },
});

export function addPoint(a: Answer | undefined, point: [number, number]): Answer {
  const points = pointsOf(a);
  const there = points.some((p) => p[0] === point[0] && p[1] === point[1]);
  return { points: there || points.length >= POINTS_MAX ? points : [...points, point] };
}

export const removePoint = (a: Answer | undefined, at: number): Answer => ({
  points: pointsOf(a).filter((_, i) => i !== at),
});

/** The cells a table leaves for the student, as "row,column". */
export function openCells(question: Question & { type: "table" }): string[] {
  return question.rows.flatMap((row, r) => row.flatMap((cell, c) => (cell === null ? [`${r},${c}`] : [])));
}
