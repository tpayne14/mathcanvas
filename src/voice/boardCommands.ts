/**
 * Carries out voice commands said on the board (see commands.ts for what they
 * are). The app hands in what only it can do, like opening a formula field;
 * everything else goes through the workspace's actions, so each change is one
 * undo step and is announced like any other.
 */
import { createSticker } from "../doc/factories";
import { STICKER_SIZE, STICKER_WORDS } from "../doc/stickers";
import { describeLink, effectiveLinks, linkKey, linksOf, portKey, portLabel } from "../doc/connections";
import { graphFrame, labelsOf, linkBetween, refusalBetween } from "../canvas/svg/connectionPoints";
import { placeOf } from "../canvas/svg/labelPlaces";
import { openConnectDialog, toggleEquations, useConnectMode } from "../ui/connectMode";
import { endFocus, moveFocus, startFocus } from "../ui/focusMode";
import { announce } from "../a11y/announcer";
import { endParts, nextPart, previousPart, repeatPart, startParts } from "../audio/parts";
import { playGraph, requestJump, stopSound, useGraphSound } from "../audio/graphSound";
import { textForObjects, textForSeen } from "../audio/useReadAloud";
import type { CanvasController } from "../canvas";
import { calculateLine } from "../doc/calculatorKeys";
import { calculatorSize, DEFAULT_CALCULATOR_UNIT } from "../doc/calculator";
import {
  createCalculator,
  createEquation,
  createTiles,
  createXBox,
  DEFAULT_BOX_SIZE,
  DEFAULT_FONT_SIZE,
} from "../doc/factories";
import { tileName, tilesSpoken, DEFAULT_TILE_UNIT } from "../doc/tiles";
import { formOf, latexOfMat, tileLinkOf } from "../doc/tileLink";
import { matMove } from "../doc/tileMoves";
import { equationToRows, rowsToLatex } from "../doc/gridConvert";
import { createGridMath, DEFAULT_GRID_MATH_FONT_SIZE, layoutOf, newRows, settledPosition } from "../doc/gridMath";
import { joinRows } from "../math/systemRows";
import { placedBox } from "../canvas/svg/drawing";
import { addTiles, touchingZeroPairs, defaultMatSize, takePairs, takeTiles, tileCountsOf } from "../doc/tilePieces";
import { glossaryEntry } from "../math/glossary";
import { GLOSSARY_CARD_DEFAULT_WIDTH, NOTE_DEFAULT_SIZE, pagesOf, SYSTEM_FUNCTIONS_MAX, XBOX_MAX } from "../doc/types";
import { focusedFunctionOf } from "../ui/system/functionKind";
import {
  BOX_LABELS,
  DEFAULT_XBOX_UNIT,
  quadraticSpoken,
  xboxChecks,
  xboxDone,
  xboxFactored,
  xboxFromQuadratic,
  xboxHint,
  xboxSize,
  type BoxName,
} from "../doc/xbox";
import { displayName } from "../doc/naming";
import { colorByName, SPOKEN_COLOR_EXAMPLES } from "../doc/palette";
import { styleParts } from "../doc/style";
import { NOTE_COLORS, type NoteColor } from "../doc/types";
import { templateInfo } from "../doc/templates";
import { openWorksheetPicker } from "../ui/worksheetPicker";
import { requestRenamePage } from "../ui/pageRequest";
import { requestPrint } from "../ui/printRequest";
import {
  backdropDoc,
  backgroundSpeech,
  backdropOf,
  hasBackground,
  liveDoc,
  pageAnnouncement,
  shownDoc,
  shownPage,
} from "../doc/pages";
import type { Calculator, DocObject, Graph, Port, ObjectId, WorkspaceDocument } from "../doc/types";
import type { Workspace } from "../doc/workspace";
import { showsNumberLine } from "../math/numberLine";
import { speakLatex } from "../math/speech";
import { rememberedTextSize, useSettings } from "../settings/settings";
import { sliderStripHeight } from "../ui/math/squareGraph";
import { spokenNumber, type BoardCommand, type SelectTarget } from "./commands";
import { TOOL_INFO, type AppTool } from "../ui/tools";
import { focusRegion, regionName } from "../ui/regions";
import { pressButton } from "./pressCommands";
import { editChosenColor, resetColors } from "./colorSlotCommands";
import { CALCULATOR_OFF, HINTS_OFF } from "../ui/classRules";
import { spokenToLatex } from "./spokenMath";

export interface BoardContext {
  readonly workspace: Workspace;
  /** What is drawn with the board and read with it: a student's work under a teacher's marks, and the marks over. */
  readonly under?: WorkspaceDocument | null;
  readonly over?: WorkspaceDocument | null;
  /** A teacher's help written on the work, and the words it is named by. */
  readonly helped?: WorkspaceDocument | null;
  readonly helpTitle?: string;
  readonly canvas: CanvasController | null;
  /** Opens a formula field in the middle of the view, holding `latex`. */
  newFormula(latex: string): void;
  /** Opens a new graph's function field in the middle of the view, holding `latex`. */
  newGraph(latex: string): void;
  /** Edits an equation or graph on the board. For a graph, `addFunction` is added as a new function to check. */
  editOnBoard(id: ObjectId, addFunction?: string): void;
  /** Opens the details panel for what's selected, in its first field. */
  editDetails(): void;
  /** Opens a graph in Interactive graphing. */
  openGraphing(id: ObjectId): void;
  /** Opens a geometry in Geometry mode. */
  openGeometry(id: ObjectId): void;
  /** Opens a mat in the tile mode (where tile commands are carried out by hand or by voice). */
  openTiles(id: ObjectId): void;
  /** Adds an empty geometry in the middle of the view and opens it in Geometry mode. */
  newGeometry(): void;
  /** A new system of functions, typed in the middle of the view. */
  newSystem(): void;
  /** Opens an equation to solve step by step. */
  openSolving(id: ObjectId): void;
  read(text: string): void;
  stopReading(): void;
  openHelp(): void;
  /** Opens the glossary, on a word ("" for the list). */
  openGlossary(word: string): void;
  /** Opens the glossary card picker: to make a card or change one's word, with this typed in the search box. */
  openGlossaryCardPicker(target: { kind: "new" } | { kind: "change"; id: string }, query: string): void;
  /** Chooses a tool, as pressing it in the dock does. */
  chooseTool(tool: AppTool): void;
  /** Class work: says the student is stuck, or no longer. Missing anywhere else. */
  readonly stuck?: (stuck: boolean) => string;
  /** Class work: shows or hides the teacher's help and marks. Missing anywhere else. */
  readonly teacherMarks?: (show: boolean) => string;
  /** The teacher turned the calculator off: none is added, and one on the board isn't worked. */
  readonly noCalculator?: boolean;
  /** A test whose teacher turned hints off: no X-box hint is given. */
  readonly noHints?: boolean;
  /** Whoever opened the board offers stickers (a teacher's marking board). */
  readonly stickers?: boolean;
}

export type BoardOutcome =
  | {
      readonly ok: true;
      readonly message: string;
      /** Math to show beside the message. */
      readonly latex?: string;
      /** False when the change announces itself (undo, a new object) or speech follows. */
      readonly announce: boolean;
    }
  | { readonly ok: false; readonly message: string };

const CHECK = "Check it, then say “done” or press Enter.";

// ---------------------------------------------------------------- names

const NUMBER_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  to: "2",
  too: "2",
  three: "3",
  four: "4",
  for: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
};

const ORDINALS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
};

/** A name as it might be said: lower case, numbers as digits, without "the" or "number" (but "number line" stays). */
function spokenForm(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/\.(?!\d)/g, " ")
      .replace(/[^a-z0-9.\s]/g, " ")
      .split(/\s+/)
      .filter((w, i, all) => w && w !== "the" && !(w === "number" && !/^lines?$/.test(all[i + 1] ?? "")))
      // "graph two", "graph to": Graph 2. Only after a word, so a name can still start with "one".
      .map((w, i) => (i > 0 && w in NUMBER_WORDS ? NUMBER_WORDS[w]! : w))
      .join(" ")
  );
}

type Kind = { readonly singular: string; readonly plural: string; readonly is: (o: DocObject) => boolean };

const KINDS: [RegExp, Kind][] = [
  [
    /^graphs?$/,
    {
      singular: "graph",
      plural: "graphs",
      is: (o) => o.type === "graph" && !showsNumberLine(o.display, o.functions),
    },
  ],
  [
    /^number lines?$/,
    {
      singular: "number line",
      plural: "number lines",
      is: (o) => o.type === "graph" && showsNumberLine(o.display, o.functions),
    },
  ],
  [/^geometr(?:y|ies)$/, { singular: "geometry", plural: "geometries", is: (o) => o.type === "geometry" }],
  [/^(?:pictures?|images?|photos?)$/, { singular: "picture", plural: "pictures", is: (o) => o.type === "image" }],
  [
    /^(?:algebra )?tiles?$|^algebra tile sets?$/,
    { singular: "set of algebra tiles", plural: "sets of algebra tiles", is: (o) => o.type === "tiles" },
  ],
  [/^stickers?$/, { singular: "sticker", plural: "stickers", is: (o) => o.type === "sticker" }],
  [/^questions?$/, { singular: "question", plural: "questions", is: (o) => o.type === "question" }],
  [/^frames?$/, { singular: "frame", plural: "frames", is: (o) => o.type === "frame" }],
  [/^(?:equations?|formulas?)$/, { singular: "equation", plural: "equations", is: (o) => o.type === "equation" }],
  [/^(?:function )?systems?$/, { singular: "system", plural: "systems", is: (o) => o.type === "system" }],
  [/^(?:texts?|text box(?:es)?)$/, { singular: "text box", plural: "text boxes", is: (o) => o.type === "text" }],
  [/^glossary cards?$/, { singular: "glossary card", plural: "glossary cards", is: (o) => o.type === "glossaryCard" }],
  [/^(?:sticky )?notes?$/, { singular: "sticky note", plural: "sticky notes", is: (o) => o.type === "note" }],
  [
    /^(?:rectangles?|squares?|box(?:es)?)$/,
    { singular: "rectangle", plural: "rectangles", is: (o) => o.type === "shape" && o.kind === "rectangle" },
  ],
  [
    /^(?:ovals?|circles?|ellipses?)$/,
    { singular: "oval", plural: "ovals", is: (o) => o.type === "shape" && o.kind === "ellipse" },
  ],
  [/^diamonds?$/, { singular: "diamond", plural: "diamonds", is: (o) => o.type === "shape" && o.kind === "diamond" }],
  [/^lines?$/, { singular: "line", plural: "lines", is: (o) => o.type === "shape" && o.kind === "line" }],
  [/^arrows?$/, { singular: "arrow", plural: "arrows", is: (o) => o.type === "shape" && o.kind === "arrow" }],
  [
    /^(?:drawings?|freehand drawings?|pen strokes?|strokes?)$/,
    { singular: "drawing", plural: "drawings", is: (o) => o.type === "freehand" },
  ],
];

function kindOf(words: string): Kind | null {
  return KINDS.find(([pattern]) => pattern.test(words))?.[1] ?? null;
}

/** LaTeX compared loosely: no spaces or sizing commands. */
function sameMath(a: string, b: string): boolean {
  const loose = (s: string) => s.replace(/\\left|\\right|\\cdot|\s/g, "");
  return loose(a) === loose(b);
}

/**
 * Finds what a student named: by its name ("graph 1", "the slope is 2"), by
 * kind ("the equation", "the second graph", "the last rectangle", "equation
 * 2"), or by the math it holds ("y equals 2x plus 1").
 */
export function findObjects(
  doc: WorkspaceDocument,
  spoken: string,
): { readonly ids: readonly ObjectId[] } | { readonly error: string } {
  const objects = doc.order.map((id) => doc.objects[id]).filter((o): o is DocObject => Boolean(o));
  const wanted = spokenForm(spoken);
  if (!wanted) return { error: "Say what to select, like “select graph 1”." };
  if (!objects.length) return { error: "The board is empty." };

  const named = objects.filter((o) => spokenForm(displayName(o)) === wanted);
  if (named.length) return { ids: named.map((o) => o.id) };

  // By kind: "graph", "graph 2", "second graph", "last graph".
  const words = wanted.split(" ");
  const first = words[0]!;
  const last = words.at(-1)!;
  let kind = kindOf(wanted);
  let index: number | "last" | null = null;
  if (!kind && words.length > 1 && (first in ORDINALS || first === "last")) {
    kind = kindOf(words.slice(1).join(" "));
    index = first === "last" ? "last" : ORDINALS[first]!;
  } else if (!kind && words.length > 1 && /^\d+$/.test(last)) {
    kind = kindOf(words.slice(0, -1).join(" "));
    index = Number(last);
  }
  if (kind) {
    const ofKind = objects.filter(kind.is);
    if (!ofKind.length) return { error: `There's no ${kind.singular} on the board.` };
    if (index === null) {
      if (ofKind.length === 1) return { ids: [ofKind[0]!.id] };
      return {
        error: `There are ${ofKind.length} ${kind.plural}. Say which one, like “the first ${kind.singular}” or “the last ${kind.singular}”.`,
      };
    }
    const pick = index === "last" ? ofKind.at(-1) : ofKind[index - 1];
    if (pick) return { ids: [pick.id] };
    return {
      error: `There ${ofKind.length === 1 ? "is only 1" : `are only ${ofKind.length}`} ${ofKind.length === 1 ? kind.singular : kind.plural}.`,
    };
  }

  // By the math it holds.
  const math = spokenToLatex(spoken);
  if (math.ok) {
    const holding = objects.filter(
      (o) =>
        (o.type === "equation" && sameMath(o.latex, math.latex)) ||
        (o.type === "graph" && o.functions.some((fn) => sameMath(fn.latex, math.latex))),
    );
    if (holding.length) return { ids: holding.map((o) => o.id) };
  }

  // The start of a name: "the slope" for "The slope is 2".
  const starting = objects.filter((o) => spokenForm(displayName(o)).startsWith(`${wanted}`));
  if (starting.length === 1) return { ids: [starting[0]!.id] };
  if (starting.length > 1) return { error: `More than one thing starts with “${spoken}”. Say more of its name.` };
  return { error: `Couldn't find “${spoken}” on the board.` };
}

function namesOf(objects: readonly DocObject[]): string {
  if (objects.length === 1) return displayName(objects[0]!);
  return `${objects.length} objects`;
}

// ---------------------------------------------------------------- running

function selected(doc: WorkspaceDocument, selection: readonly ObjectId[]): DocObject[] {
  return selection.map((id) => doc.objects[id]).filter((o): o is DocObject => Boolean(o));
}

/** The target of a select or edit command, as ids. */
function resolveTarget(
  doc: WorkspaceDocument,
  selection: readonly ObjectId[],
  target: SelectTarget,
): { readonly ids: readonly ObjectId[] } | { readonly error: string } {
  switch (target.by) {
    case "name":
      return findObjects(doc, target.name);
    case "all":
      return doc.order.length ? { ids: doc.order } : { error: "The board is empty." };
    case "none":
      return { ids: [] };
    case "next":
    case "previous": {
      if (!doc.order.length) return { error: "The board is empty." };
      const current = selection.length ? doc.order.indexOf(selection.at(-1)!) : -1;
      const step = target.by === "next" ? 1 : -1;
      const at = current === -1 ? (step === 1 ? 0 : doc.order.length - 1) : current + step;
      if (at < 0) return { error: "That's the first object." };
      if (at >= doc.order.length) return { error: "That's the last object." };
      return { ids: [doc.order[at]!] };
    }
  }
}

/** The last change, as the workspace announced it. */
function lastChange(ctx: BoardContext, fallback: string): string {
  const event = ctx.workspace.store.getState().lastEvent;
  if (!event) return fallback;
  return event.kind === "undo"
    ? `Undid: ${event.label}`
    : event.kind === "redo"
      ? `Redid: ${event.label}`
      : event.label;
}

/** Where a new box of this size goes: the middle of the view. */
function centred(ctx: BoardContext, size: { width: number; height: number }) {
  const center = ctx.canvas?.getViewportCenter() ?? { x: 200, y: 150 };
  return { x: Math.round(center.x - size.width / 2), y: Math.round(center.y - size.height / 2) };
}

/** Where a template's top-left goes: so it sits in the middle of what the student is looking at. */
function templateCorner(ctx: BoardContext) {
  const center = ctx.canvas?.getViewportCenter() ?? { x: 200, y: 150 };
  return { x: Math.round(center.x - 240), y: Math.round(center.y - 200) };
}

/**
 * An attachment point said by name: "equation 1", "graph 1", "graph 1 function 2", "table 1 column y" (the heading, or
 * its number counting the first column as 1). Ambiguity is asked about, never guessed.
 */
function portNamed(doc: WorkspaceDocument, spoken: string): { port: Port } | { error: string } {
  const text = spoken.trim();
  const part = /^(.+?)\s+(function|column|row)\s+(.+)$/i.exec(text);
  const found = findObjects(doc, part ? part[1]! : text);
  if ("error" in found) return found;
  const hit = selected(doc, found.ids);
  if (hit.length !== 1) return { error: `“${part ? part[1] : text}” isn't one object. Say, for example, “graph 1”.` };
  const obj = hit[0]!;
  if (!part) return { port: { object: obj.id } };
  const which = part[3]!.trim();
  const n = spokenNumber(which);
  if (part[2]!.toLowerCase() === "row") {
    const row = n === null ? undefined : obj.type === "gridMath" ? obj.gridRows[n - 1] : undefined;
    if (obj.type !== "gridMath") return { error: `${displayName(obj)} has no rows of boxes.` };
    if (!row) return { error: `${displayName(obj)} has no row ${which}.` };
    return { port: { object: obj.id, function: row.id } };
  }
  if (part[2]!.toLowerCase() === "function") {
    if (obj.type !== "graph" || n === null || !obj.functions[n - 1])
      return { error: `${displayName(obj)} has no function ${which}.` };
    return { port: { object: obj.id, function: obj.functions[n - 1]!.id } };
  }
  if (obj.type !== "table") return { error: `${displayName(obj)} has no columns.` };
  const headings = obj.cells[0] ?? [];
  const byName = headings.findIndex((h, c) => c > 0 && h.trim().toLowerCase() === which.toLowerCase());
  const index = byName >= 1 ? byName : n !== null ? n - 1 : -1;
  if (index < 1 || index >= headings.length)
    return { error: `${displayName(obj)} has no column “${which}” after the first.` };
  return { port: { object: obj.id, column: index } };
}

export function runBoardCommand(command: BoardCommand, ctx: BoardContext): BoardOutcome {
  const { store, actions } = ctx.workspace;
  const state = store.getState();
  const { selection } = state;
  const doc = liveDoc(state);

  // A dialog covers the board: only closing it (or the help) makes sense.
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (dialog && command.kind !== "close" && command.kind !== "stopReading") {
    return { ok: false, message: "Close the open dialog first: say “close”, or press Escape." };
  }

  switch (command.kind) {
    case "undo":
      if (!actions.undo()) return { ok: false, message: "Nothing to undo." };
      return { ok: true, message: lastChange(ctx, "Undone"), announce: false };
    case "redo":
      if (!actions.redo()) return { ok: false, message: "Nothing to redo." };
      return { ok: true, message: lastChange(ctx, "Redone"), announce: false };

    case "stuck":
      return ctx.stuck
        ? { ok: true, message: ctx.stuck(command.on), announce: true }
        : { ok: false, message: "Asking your teacher for help is only in class work." };
    case "teacherMarks":
      return ctx.teacherMarks
        ? { ok: true, message: ctx.teacherMarks(command.show), announce: true }
        : { ok: false, message: "Your teacher's marks are only in class work." };
    case "read": {
      const objects = command.what === "selection" ? selected(doc, selection) : [];
      if (objects.length) {
        ctx.read(textForObjects(objects, doc));
        return { ok: true, message: `Reading ${namesOf(objects)}`, announce: false };
      }
      ctx.read(textForSeen(doc, shownPage(state), backdropDoc(state), ctx));
      return { ok: true, message: "Reading the board", announce: false };
    }
    case "snapToGrid": {
      const settings = useSettings.getState();
      settings.update({ snapToGrid: command.on });
      return {
        ok: true,
        message: command.on
          ? settings.boardGrid
            ? "Snap to grid on: objects land on the gridlines"
            : "Snap to grid on. It works while the grid is shown: right-click the board, or press Ctrl + '"
          : "Snap to grid off",
        announce: true,
      };
    }
    case "colorTerms": {
      useSettings.getState().update({ colorTerms: command.on });
      return {
        ok: true,
        message: command.on
          ? "Color-coded terms on: like terms match, each with its own line, and each side has a tint"
          : "Color-coded terms off",
        announce: true,
      };
    }
    case "connect": {
      const [from, to] = [portNamed(doc, command.from), portNamed(doc, command.to)];
      if ("error" in from) return { ok: false, message: from.error };
      if ("error" in to) return { ok: false, message: to.error };
      const link = linkBetween(doc, from.port, to.port);
      if (!link) {
        return { ok: false, message: refusalBetween(doc, from.port, to.port) || "Those two can't be connected." };
      }
      const out = actions.connect(link);
      return out.ok
        ? { ok: true, message: `Connected. ${describeLink(doc, link)}`, announce: true }
        : { ok: false, message: out.message };
    }
    case "disconnect": {
      const end = portNamed(doc, command.what);
      if ("error" in end) return { ok: false, message: end.error };
      const key = portKey(end.port);
      const mine = effectiveLinks(doc).filter((l) => portKey(l.from) === key || portKey(l.to) === key);
      if (!mine.length) return { ok: false, message: `${portLabel(doc, end.port)} isn't connected.` };
      const stored = new Set(linksOf(doc).map(linkKey));
      let undone = 0;
      for (const link of mine) {
        if (stored.has(linkKey(link)) || doc.objects[link.to.object]?.type === "tiles") {
          if (actions.disconnect(link)) undone++;
        } else {
          const source = [link.from.object, link.to.object].find((id) => doc.objects[id]?.type !== "graph");
          if (source && actions.unlinkGraph(source)) undone++;
        }
      }
      return undone
        ? { ok: true, message: `Disconnected ${portLabel(doc, end.port)}`, announce: true }
        : { ok: false, message: `${portLabel(doc, end.port)} couldn't be disconnected.` };
    }
    case "connectDialog": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      if (
        !only ||
        (only.type !== "equation" &&
          only.type !== "system" &&
          only.type !== "table" &&
          only.type !== "graph" &&
          only.type !== "gridMath")
      )
        return { ok: false, message: "Select one equation, system, graph, table or block of grid math to connect." };
      openConnectDialog(only.id, command.mode);
      return {
        ok: true,
        message: command.mode === "connect" ? "Choose where to connect it" : "Choose what to disconnect",
        announce: false,
      };
    }
    case "moveLabel": {
      const { label } = useConnectMode.getState();
      const graph = label && doc.objects[label.graph]?.type === "graph" ? label.graph : null;
      const selected = selection.length === 1 && doc.objects[selection[0]!]?.type === "graph" ? selection[0]! : null;
      const id = graph ?? selected;
      if (!id) return { ok: false, message: "Select a graph or a function label first." };
      const first = labelsOf(doc, id);
      const target = (graph ? first.find((l) => l.fn === label!.fn) : undefined) ?? first[0];
      const frame = graphFrame(doc, id);
      if (!target || !frame)
        return { ok: false, message: "That graph has no function label to move. Show its equations first." };
      const place = placeOf(frame, target);
      const moved = actions.setGraphLabel(id, target.fn, { side: command.side, t: place.t });
      return moved
        ? { ok: true, message: `Moved the label to the ${command.side}`, announce: true }
        : { ok: true, message: `The label is already on the ${command.side}`, announce: true };
    }
    case "showEquations": {
      const graphsOf = (ids: readonly ObjectId[]) =>
        ids.map((id) => doc.objects[id]).filter((o): o is Graph => o?.type === "graph" && o.display !== "numberLine");
      // The selected graphs, or every graph when none is selected.
      const graphs = graphsOf(selection).length ? graphsOf(selection) : graphsOf(doc.order);
      if (!graphs.length) return { ok: false, message: "There's no graph to show the equations of." };
      for (const g of graphs) toggleEquations(g.id, command.on);
      const names = namesOf(graphs);
      return {
        ok: true,
        message: command.on ? `Showing the equations of ${names}` : `Hiding the equations of ${names}`,
        announce: true,
      };
    }
    case "focus": {
      const out =
        command.what === "start"
          ? startFocus(doc, selection)
          : command.what === "end"
            ? endFocus()
            : moveFocus(doc, command.what === "next" ? 1 : -1);
      if (out.id) actions.select([out.id]);
      return out.ok ? { ok: true, message: out.message, announce: true } : { ok: false, message: out.message };
    }
    case "parts": {
      if (command.what === "start") {
        const objects = selected(doc, selection);
        const text = objects.length
          ? textForObjects(objects, doc)
          : textForSeen(doc, shownPage(state), backdropDoc(state), ctx);
        const out = startParts(text);
        return { ok: out.ok, message: out.message, announce: false };
      }
      const out = command.what === "next" ? nextPart() : command.what === "previous" ? previousPart() : repeatPart();
      return { ok: out.ok, message: out.message, announce: false };
    }
    case "specialPoint": {
      const jumped = requestJump(command.dir);
      return jumped
        ? { ok: true, message: `Jumped to the ${command.dir} special point`, announce: false }
        : {
            ok: false,
            message: "Select a graph so its Details show the sound explorer, then say it again.",
          };
    }

    case "glossary":
      ctx.openGlossary(command.word);
      return { ok: true, message: command.word ? `Glossary: ${command.word}` : "Glossary", announce: false };

    case "braille": {
      const formulas = selected(doc, selection).filter((o) => o.type === "equation");
      if (!formulas.length) return { ok: false, message: "Select an equation first, then ask for braille." };
      const latex = formulas.map((o) => (o.type === "equation" ? o.latex : "")).join(" ");
      void import("../braille/nemeth").then(({ toNemeth }) =>
        toNemeth(latex).then((r) => {
          const words = r.ok ? `Braille: ${r.cells}` : r.error;
          announce(r.ok ? `${words}. Not yet checked by a braille transcriber.` : words, "assertive");
        }),
      );
      return { ok: true, message: "Writing it in braille", announce: false };
    }
    case "stopReading": {
      const sounding = useGraphSound.getState().playing !== null;
      stopSound();
      ctx.stopReading();
      endParts();
      return { ok: true, message: sounding ? "Stopped the graph's sound" : "Stopped reading", announce: false };
    }

    case "play": {
      const found = command.target ? resolveTarget(doc, selection, command.target) : { ids: selection };
      if ("error" in found) return { ok: false, message: found.error };
      const named = selected(doc, found.ids);
      const graphs = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "graph");
      const graph =
        named.length === 1 ? named[0] : !command.target && graphs.length === 1 && !named.length ? graphs[0] : undefined;
      if (graph?.type !== "graph") {
        return {
          ok: false,
          message: !graphs.length
            ? "There's no graph to play."
            : named.length === 1
              ? `${displayName(named[0]!)} isn't a graph, so it has no sound.`
              : "Select the graph first, like “select graph 1”.",
        };
      }
      const played = playGraph(graph);
      return played.ok ? { ok: true, message: played.message, announce: true } : { ok: false, message: played.message };
    }

    case "delete": {
      const objects = selected(doc, selection);
      if (!objects.length)
        return { ok: false, message: "Nothing is selected. Select something first, like “select graph 1”." };
      actions.remove(objects.map((o) => o.id));
      return { ok: true, message: lastChange(ctx, `Deleted ${namesOf(objects)}`), announce: false };
    }

    case "addEquation":
      ctx.newFormula(command.latex);
      return command.latex
        ? {
            ok: true,
            message: `New equation: ${speakLatex(command.latex)}. ${CHECK}`,
            latex: command.latex,
            announce: true,
          }
        : {
            ok: true,
            message: "New equation: say the math or type it, then say “done” or press Enter.",
            announce: true,
          };
    case "addGraph":
      ctx.newGraph(command.latex);
      return command.latex
        ? {
            ok: true,
            message: `New graph of ${speakLatex(command.latex)}. ${CHECK}`,
            latex: command.latex,
            announce: true,
          }
        : {
            ok: true,
            message: "New graph: say its function or type it, then say “done” or press Enter.",
            announce: true,
          };
    case "plot": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      if (only?.type === "graph") {
        ctx.editOnBoard(only.id, command.latex);
        return {
          ok: true,
          message: `Added ${speakLatex(command.latex)} to ${displayName(only)}. ${CHECK}`,
          latex: command.latex,
          announce: true,
        };
      }
      ctx.newGraph(command.latex);
      return {
        ok: true,
        message: `New graph of ${speakLatex(command.latex)}. ${CHECK}`,
        latex: command.latex,
        announce: true,
      };
    }

    case "addShape": {
      const added = actions.addShape({ kind: command.shape, position: centred(ctx, DEFAULT_BOX_SIZE) });
      actions.select([added.id]);
      return { ok: true, message: lastChange(ctx, `Added ${displayName(added)}`), announce: false };
    }
    case "addText": {
      const text = command.words.charAt(0).toUpperCase() + command.words.slice(1);
      const center = ctx.canvas?.getViewportCenter() ?? { x: 200, y: 150 };
      const added = actions.addText({
        text,
        position: center,
        fontSize: rememberedTextSize("text", DEFAULT_FONT_SIZE),
      });
      actions.select([added.id]);
      return { ok: true, message: lastChange(ctx, "Added a new text box"), announce: false };
    }

    case "addNote": {
      const center = ctx.canvas?.getViewportCenter() ?? { x: 200, y: 150 };
      const text = command.words.charAt(0).toUpperCase() + command.words.slice(1);
      const added = actions.addNote({
        text,
        position: { x: center.x - NOTE_DEFAULT_SIZE / 2, y: center.y - NOTE_DEFAULT_SIZE / 2 },
        ...(command.color ? { color: command.color } : {}),
      });
      actions.select([added.id]);
      // Said with no words: it opens for typing, so they can go straight on.
      if (!text) ctx.editOnBoard(added.id);
      return {
        ok: true,
        message: lastChange(ctx, `Added a ${command.color ? `${command.color} ` : ""}sticky note`),
        announce: false,
      };
    }

    case "addGlossaryCard": {
      const entry = command.word ? glossaryEntry(command.word) : undefined;
      if (!entry) {
        // No word, or one the glossary doesn't have: the picker, with what was said in its search box.
        ctx.openGlossaryCardPicker({ kind: "new" }, command.word);
        return { ok: true, message: "Choose a word for the glossary card", announce: false };
      }
      const center = ctx.canvas?.getViewportCenter() ?? { x: 200, y: 150 };
      const added = actions.addGlossaryCard({
        term: entry.word,
        position: { x: center.x - GLOSSARY_CARD_DEFAULT_WIDTH / 2, y: center.y - 120 },
      });
      actions.select([added.id]);
      return { ok: true, message: lastChange(ctx, `Added a glossary card: ${entry.word}`), announce: false };
    }

    case "glossaryCardWord": {
      const chosen = selected(doc, selection).filter((o) => o.type === "glossaryCard");
      const cards = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "glossaryCard");
      const targets = chosen.length ? chosen : cards.length === 1 ? cards : [];
      if (targets.length !== 1)
        return { ok: false, message: "Select one glossary card first, like “select glossary card 1”." };
      const card = targets[0]!;
      const entry = command.word ? glossaryEntry(command.word) : undefined;
      if (!entry) {
        ctx.openGlossaryCardPicker({ kind: "change", id: card.id }, command.word);
        return { ok: true, message: "Choose the new word", announce: false };
      }
      actions.setGlossaryTerm(card.id, entry.word);
      return { ok: true, message: lastChange(ctx, `Changed the glossary card to ${entry.word}`), announce: false };
    }

    case "glossaryCardFormat": {
      const chosen = selected(doc, selection).filter((o) => o.type === "glossaryCard");
      const cards = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "glossaryCard");
      const targets = chosen.length ? chosen : cards.length === 1 ? cards : [];
      if (!targets.length) return { ok: false, message: "Select a glossary card first." };
      // All on if any is off, else all off, so a mixed selection ends up the same.
      const on = !targets.every((o) => o.type === "glossaryCard" && o[command.format]);
      actions.applyChanges(
        targets.map((o) => ({ kind: "update" as const, id: o!.id, patch: { [command.format]: on } })),
      );
      return {
        ok: true,
        message: lastChange(ctx, `Made the card ${on ? "" : "not "}${command.format}`),
        announce: false,
      };
    }

    case "noteColor": {
      const chosen = selected(doc, selection).filter((o) => o.type === "note");
      const notes = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "note");
      const targets = chosen.length ? chosen : notes.length === 1 ? notes : [];
      if (!targets.length) return { ok: false, message: "Select a sticky note first, like “select note 1”." };
      const changes = targets.map((o) => ({ kind: "update" as const, id: o!.id, patch: { color: command.color } }));
      actions.applyChanges(changes);
      return {
        ok: true,
        message: lastChange(ctx, `Made ${targets.length === 1 ? "the note" : "the notes"} ${command.color}`),
        announce: false,
      };
    }

    case "color": {
      const color = colorByName(command.name);
      if (!color) {
        return {
          ok: false,
          message: `I don't know the color “${command.name}”. Try ${SPOKEN_COLOR_EXAMPLES}.`,
        };
      }
      // With nothing selected and a single sticky note on the board, "make it pink" means that note (as before).
      const lone = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "note");
      const chosen = selection.length || lone.length !== 1 ? selected(doc, selection) : [lone[0]!];
      if (!chosen.length) {
        return { ok: false, message: "Select something first, like “select line 1”, then say the color." };
      }
      // A sticky note has its own six colors; everything else with a color takes any in the palette.
      const noteId = NOTE_COLORS.find((c) => c === color.name);
      const notes = noteId ? chosen.filter((o) => o.type === "note") : [];
      const others = chosen.filter((o) => o.type !== "note" && styleParts(o).stroke);
      if (!notes.length && !others.length) {
        const onlyNotes = chosen.every((o) => o.type === "note");
        return {
          ok: false,
          message: onlyNotes
            ? `A sticky note can't be ${color.name}. Its colors are ${NOTE_COLORS.join(", ")}.`
            : "Nothing selected has a color to change. Select a shape, line, arrow, pen stroke, text or geometry first.",
        };
      }
      const before = store.getState().lastEvent;
      if (notes.length)
        actions.applyChanges(
          notes.map((o) => ({ kind: "update" as const, id: o.id, patch: { color: noteId as NoteColor } })),
        );
      if (others.length)
        actions.restyle(
          others.map((o) => o.id),
          { stroke: color.value },
        );
      if (store.getState().lastEvent === before) {
        return { ok: true, message: `Already ${color.name}`, announce: false };
      }
      const skipped = chosen.length - notes.length - others.length;
      const target = chosen.length === 1 ? displayName(chosen[0]!) : `${chosen.length - skipped} objects`;
      return {
        ok: true,
        message: `${lastChange(ctx, `Colored ${target} ${color.name}`)}${skipped ? `. ${skipped} selected can't take a color` : ""}`,
        announce: false,
      };
    }

    case "xboxMake": {
      const chosen = selected(doc, selection);
      const equations = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "equation");
      const own = chosen.length === 1 && chosen[0]!.type === "xbox" ? chosen[0] : undefined;
      const linked = own?.type === "xbox" && own.equation ? doc.objects[own.equation] : undefined;
      const source = command.latex
        ? undefined
        : chosen.length === 1 && chosen[0]!.type === "equation"
          ? chosen[0]
          : linked?.type === "equation"
            ? linked
            : !chosen.length && equations.length === 1
              ? equations[0]
              : undefined;
      if (!command.latex && source?.type !== "equation")
        return {
          ok: false,
          message:
            chosen.length || equations.length > 1
              ? "Select the quadratic equation first, like “select equation 1”."
              : "Say the quadratic, like “x box for x squared plus 5 x plus 6”, or add an equation first.",
        };
      const latex = command.latex || (source?.type === "equation" ? source.latex : "");
      const made = xboxFromQuadratic(latex);
      if ("error" in made) return { ok: false, message: made.error };
      if (own?.type === "xbox" && source?.type === "equation") {
        actions.update(own.id, { ...made, entries: {}, equation: source.id }, "Updated the X-box from the equation");
        actions.select([own.id]);
      } else {
        const at =
          source?.type === "equation"
            ? { x: Math.round(source.position.x), y: Math.round(source.position.y + 80) }
            : centred(ctx, xboxSize(DEFAULT_XBOX_UNIT));
        const [added] = actions.addObjects(
          [createXBox({ position: at, ...made, ...(source?.type === "equation" ? { equation: source.id } : {}) })],
          `Made an X-box for ${quadraticSpoken(made)}`,
        );
        actions.select([added!.id]);
      }
      return {
        ok: true,
        message: `${lastChange(ctx, "Made an X-box")}.${ctx.noHints ? "" : ` ${xboxHint({ ...made, entries: {} })}`}`,
        announce: false,
      };
    }
    case "xboxSet":
    case "xboxStep":
    case "xboxHint":
    case "xboxWrite": {
      const boxes = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "xbox");
      const chosen = selected(doc, selection);
      const box =
        chosen.length === 1 && chosen[0]!.type === "xbox"
          ? chosen[0]
          : !chosen.length && boxes.length === 1
            ? boxes[0]
            : undefined;
      if (box?.type !== "xbox")
        return {
          ok: false,
          message: boxes.length
            ? "Select the X-box first, like “select X-box 1”."
            : "There is no X-box on the board. Say “make an x box”.",
        };
      if (command.kind === "xboxHint")
        return ctx.noHints ? { ok: false, message: HINTS_OFF } : { ok: true, message: xboxHint(box), announce: true };
      if (command.kind === "xboxWrite") {
        const factored = xboxFactored(box);
        if (!factored) return { ok: false, message: ctx.noHints ? "Not yet." : `Not yet. ${xboxHint(box)}` };
        const latex = `${factored}=0`;
        const eq = box.equation ? doc.objects[box.equation] : undefined;
        if (eq?.type === "equation") {
          if (!actions.setLatex(eq.id, latex))
            return { ok: true, message: `${displayName(eq)} already says it`, announce: true };
          return { ok: true, message: lastChange(ctx, `Wrote ${displayName(eq)}`), announce: false };
        }
        const size = xboxSize(box.unit);
        const made = createEquation({
          latex,
          position: { x: Math.round(box.position.x + size.width + 40), y: box.position.y },
        });
        actions.applyChanges([
          { kind: "add", object: made },
          { kind: "update", id: box.id, patch: { equation: made.id } },
        ]);
        actions.select([box.id]);
        return { ok: true, message: `Wrote the factored form: ${speakLatex(latex)}`, announce: true };
      }
      // "x box top plus 1" is the box's number now, one more.
      const set =
        command.kind === "xboxStep"
          ? { box: command.box, values: [(box.entries[command.box] ?? 0) + command.by] }
          : command.kind === "xboxSet"
            ? command
            : null;
      if (!set) return { ok: false, message: "Say what to put in the X-box." };
      const [first, second] = set.values;
      const entries = set.box === "factors" ? { left: first!, right: second! } : { [set.box]: first! };
      if (Object.values(entries).some((v) => !Number.isInteger(v) || Math.abs(v) > XBOX_MAX))
        return { ok: false, message: `Boxes hold whole numbers up to ${XBOX_MAX}.` };
      const next = { ...box.entries, ...entries };
      actions.update(
        box.id,
        { entries: next },
        `Set the X-box: ${Object.entries(entries)
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}`,
      );
      actions.select([box.id]);
      const checks = xboxChecks({ ...box, entries: next });
      const said = Object.keys(entries)
        .map((k) => `${BOX_LABELS[k as BoxName]} ${next[k as BoxName]}: ${checks[k as BoxName].note}`)
        .join(". ");
      return {
        ok: true,
        message: xboxDone({ ...box, entries: next }) ? `${said}. All four boxes are right` : said,
        announce: true,
      };
    }
    case "page": {
      const pages = pagesOf(state.doc);
      const page = actions.goToPage(command.to);
      if (!page) {
        return {
          ok: false,
          message:
            typeof command.to === "number"
              ? `There is no page ${command.to}. This board has ${pages.length === 1 ? "1 page" : `${pages.length} pages`}.`
              : command.to === "next"
                ? "That's the last page."
                : command.to === "previous"
                  ? "That's the first page."
                  : "There is no such page.",
        };
      }
      // The arrival is said by the app as the page changes.
      return { ok: true, message: pageAnnouncement(store.getState().doc, page.id), announce: false };
    }
    case "addPage": {
      const page = actions.addPage();
      if (!page) return { ok: false, message: "This board has as many pages as it can." };
      return {
        ok: true,
        message: `Added a page. ${pageAnnouncement(store.getState().doc, page.id)}`,
        announce: false,
      };
    }
    case "renamePage": {
      const pages = pagesOf(state.doc);
      const target = command.page === undefined ? undefined : pages[command.page - 1];
      if (command.page !== undefined && !target)
        return { ok: false, message: `This board has no page ${command.page}. It has ${pages.length}.` };
      if (!actions.renamePage(command.name, target?.id))
        return { ok: false, message: "The page already has that name." };
      return { ok: true, message: lastChange(ctx, "Named the page"), announce: false };
    }
    case "renamePageDialog": {
      if (!requestRenamePage()) return { ok: false, message: "Naming a page isn't ready yet. Try again in a moment." };
      return { ok: true, message: "Type the page's name", announce: true };
    }
    case "background": {
      const behind = backdropOf(shownDoc(state));
      if (command.what === "read") {
        if (!behind) return { ok: true, message: "This page has nothing on its background.", announce: true };
        const said = backgroundSpeech(behind);
        ctx.read(said);
        return { ok: true, message: said, announce: false };
      }
      // The rest is for a teacher: a student can't reach the background.
      if (useSettings.getState().mode !== "teacher")
        return { ok: false, message: "Only a teacher can change the background. Switch to Teacher mode first." };
      if (command.what === "unlock" || command.what === "lock") {
        const on = command.what === "unlock";
        if (state.editBackground === on)
          return {
            ok: true,
            message: on ? "The background is already unlocked." : "The background is already locked.",
            announce: true,
          };
        actions.editBackground(on);
        return {
          ok: true,
          message: on
            ? "Background unlocked. You can select, move and delete what is on it. Say lock the background when you are done."
            : "Background locked. Students can't reach it.",
          announce: true,
        };
      }
      return { ok: false, message: "That is not a background command." };
    }
    case "template": {
      if (useSettings.getState().mode !== "teacher")
        return { ok: false, message: "Only a teacher can add a template. Switch to Teacher mode first." };
      const at = templateCorner(ctx);
      const added = actions.addTemplate(command.id, { at, newPage: command.newPage });
      if (!added) return { ok: false, message: "This board has as many pages as it can." };
      const info = templateInfo(command.id);
      return {
        ok: true,
        message: `${command.newPage ? "Added a page with" : "Added"} the ${info.name} template on the background: ${info.structure}`,
        announce: true,
      };
    }
    case "print": {
      if (!requestPrint(command.scope, command.worksheet === true))
        return { ok: false, message: "Printing isn't ready yet. Try again in a moment." };
      return {
        ok: true,
        message: command.scope ? "Preparing to print" : "Choose which pages to print",
        announce: true,
      };
    }
    case "importWorksheet": {
      if (useSettings.getState().mode !== "teacher")
        return { ok: false, message: "Only a teacher can bring in a worksheet. Switch to Teacher mode first." };
      if (!openWorksheetPicker())
        return { ok: false, message: "Bringing in a worksheet isn't ready yet. Try again in a moment." };
      return { ok: true, message: "Choose the worksheet file: a PDF or a picture", announce: true };
    }
    case "deletePage": {
      if (pagesOf(state.doc).length > 1 && !state.editBackground && hasBackground(shownDoc(state)))
        return {
          ok: false,
          message: "This page has a locked background. A teacher unlocks it first: say edit the background.",
        };
      if (!actions.deletePage()) return { ok: false, message: "A board always keeps at least one page." };
      const now = store.getState();
      return {
        ok: true,
        message: `${lastChange(ctx, "Deleted the page")}. Say undo to bring it back. Now on ${pageAnnouncement(now.doc, shownPage(now))}`,
        announce: false,
      };
    }
    case "calculate":
    case "calculatorClear":
    case "calculatorAngle": {
      if (ctx.noCalculator) return { ok: false, message: CALCULATOR_OFF };
      const calcs = doc.order.map((id) => doc.objects[id]).filter((o): o is Calculator => o?.type === "calculator");
      const chosen = selected(doc, selection);
      let calc: DocObject | undefined =
        chosen.length === 1 && chosen[0]!.type === "calculator" ? chosen[0] : calcs[calcs.length - 1];
      if (calc?.type !== "calculator") {
        if (command.kind !== "calculate")
          return { ok: false, message: "There is no calculator on the board. Say “add a calculator”." };
        const size = calculatorSize(DEFAULT_CALCULATOR_UNIT);
        [calc] = actions.addObjects([createCalculator({ position: centred(ctx, size) })], "Added a calculator");
      }
      if (calc?.type !== "calculator") return { ok: false, message: "Couldn't add a calculator." };
      actions.select([calc.id]);
      if (command.kind === "calculatorClear") {
        actions.update(calc.id, { input: "", lines: [] }, "Cleared the calculator");
        return { ok: true, message: "Cleared the calculator", announce: true };
      }
      if (command.kind === "calculatorAngle") {
        const angle = calc.angle === "degrees" ? "radians" : "degrees";
        actions.update(calc.id, { angle }, `Switched the calculator to ${angle}`);
        return { ok: true, message: `Now in ${angle}`, announce: true };
      }
      if (command.kind !== "calculate") return { ok: false, message: "" };
      const done = calculateLine({ ...calc, angle: command.angle ?? calc.angle }, command.expr);
      if (!done.ok) return { ok: false, message: done.message };
      actions.update(calc.id, done.patch, "Calculated");
      return { ok: true, message: done.message, announce: true };
    }
    case "addSticker": {
      if (!ctx.stickers) return { ok: false, message: "Stickers are added by a teacher when marking work." };
      if (!command.sticker)
        return { ok: false, message: `Say which, like “add a sticker ${STICKER_WORDS.wellDone.toLowerCase()}”.` };
      const made = createSticker({ position: centred(ctx, STICKER_SIZE), sticker: command.sticker });
      const [added] = actions.addObjects([made], `Added the ${displayName(made)}`);
      actions.select([added!.id]);
      return { ok: true, message: lastChange(ctx, `Added the ${displayName(made)}`), announce: false };
    }
    case "addCalculator": {
      if (ctx.noCalculator) return { ok: false, message: CALCULATOR_OFF };
      const size = calculatorSize(DEFAULT_CALCULATOR_UNIT);
      const [added] = actions.addObjects([createCalculator({ position: centred(ctx, size) })], "Added a calculator");
      actions.select([added!.id]);
      return {
        ok: true,
        message: `${lastChange(ctx, "Added a calculator")}. Type a sum in Details, or say “calculate 3 times 4”`,
        announce: false,
      };
    }
    case "addTilesSet": {
      const size = defaultMatSize(DEFAULT_TILE_UNIT);
      const [added] = actions.addObjects([createTiles({ position: centred(ctx, size) })], "Added algebra tiles");
      actions.select([added!.id]);
      return {
        ok: true,
        message: `${lastChange(ctx, "Added algebra tiles")}. Say “add two x tiles”, or choose Edit tiles to move them by hand`,
        announce: false,
      };
    }
    case "tilesMat": {
      const chosen = selected(doc, selection);
      const equations = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "equation");
      const mat = chosen.length === 1 && chosen[0]!.type === "tiles" ? chosen[0] : undefined;
      const linked = mat?.type === "tiles" ? tileLinkOf(doc, mat.id)?.equation : undefined;
      const source =
        chosen.length === 1 && chosen[0]!.type === "equation"
          ? chosen[0]
          : linked
            ? linked
            : !chosen.length && equations.length === 1
              ? equations[0]
              : undefined;
      if (!source || source.type !== "equation") {
        if (chosen.length || equations.length > 1)
          return { ok: false, message: "Select the equation first, like “select equation 1”." };
        // No equation: an empty mat to set up with “add two x tiles to the left side”.
        const [added] = actions.addObjects(
          [
            createTiles({
              position: centred(ctx, defaultMatSize(DEFAULT_TILE_UNIT, "equation")),
              matLayout: "equation",
            }),
          ],
          "Added an equation mat",
        );
        actions.select([added!.id]);
        return {
          ok: true,
          message: `${lastChange(ctx, "Added an equation mat")}. Say “add two x tiles to the left side”`,
          announce: false,
        };
      }
      const form = formOf(source.latex);
      if ("error" in form) return { ok: false, message: form.error };
      if (mat?.type === "tiles") {
        const link = { from: { object: source.id }, to: { object: mat.id } };
        if (linked?.id === source.id)
          return { ok: true, message: `${displayName(mat)} already follows ${displayName(source)}`, announce: true };
        const made = actions.connect(link);
        if (!made.ok) return { ok: false, message: made.message };
        actions.select([mat.id]);
      } else {
        const at = { x: Math.round(source.position.x), y: Math.round(source.position.y + 80) };
        const fresh = createTiles({ position: at, matLayout: form.right ? "equation" : "plain" });
        const made = actions.addLinked(
          fresh,
          { from: { object: source.id }, to: { object: fresh.id } },
          `Made a mat from ${displayName(source)}`,
        );
        if (!made.ok) return { ok: false, message: made.message };
        actions.select([fresh.id]);
      }
      return {
        ok: true,
        message: `${lastChange(ctx, "Made a mat")}. ${speakLatex(source.latex)}. The tiles and the equation follow each other`,
        announce: false,
      };
    }
    case "tilesFrame": {
      const [added] = actions.addObjects(
        [createTiles({ position: centred(ctx, defaultMatSize(DEFAULT_TILE_UNIT, "area")), matLayout: "area" })],
        "Added an area frame",
      );
      actions.select([added!.id]);
      ctx.openTiles(added!.id);
      return {
        ok: true,
        message: `${lastChange(ctx, "Added an area frame")}. Say “put the x tile on the top edge”, or drag tiles from the tray`,
        announce: false,
      };
    }
    case "tilesWrite": {
      const chosen = selected(doc, selection);
      const mat = chosen.length === 1 && chosen[0]!.type === "tiles" ? chosen[0] : undefined;
      if (mat?.type !== "tiles") return { ok: false, message: "Select a mat first, like “select algebra tiles 1”." };
      const latex = latexOfMat(mat);
      const linked = tileLinkOf(doc, mat.id)?.equation;
      if (linked) {
        if (!actions.setLatex(linked.id, latex))
          return { ok: true, message: `${displayName(linked)} already says it`, announce: true };
        return { ok: true, message: lastChange(ctx, `Wrote ${displayName(linked)}`), announce: false };
      }
      const eq = createEquation({
        latex,
        position: { x: Math.round(mat.position.x + mat.size.width + 40), y: mat.position.y },
      });
      const made = actions.addLinked(
        eq,
        { from: { object: eq.id }, to: { object: mat.id } },
        `Wrote the mat as an equation: ${speakLatex(latex)}`,
      );
      if (!made.ok) return { ok: false, message: made.message };
      actions.select([mat.id]);
      return {
        ok: true,
        message: `Wrote the mat as an equation: ${speakLatex(latex)}. They follow each other`,
        announce: true,
      };
    }
    case "gridBoxes": {
      const chosen = selected(doc, selection);
      const eq = chosen.length === 1 ? chosen[0] : undefined;
      if (eq?.type !== "equation" && eq?.type !== "system")
        return { ok: false, message: "Select an equation first, like “select equation 1”." };
      const latex = eq.type === "system" ? joinRows(eq.rows.map((r) => r.latex).filter((l) => l.trim())) : eq.latex;
      const probe = createGridMath({ position: { x: 0, y: 0 }, fontSize: DEFAULT_GRID_MATH_FONT_SIZE });
      const made = equationToRows(latex, probe.box);
      if (!made.ok) return { ok: false, message: made.reason };
      const block = createGridMath({
        position: { x: 0, y: 0 },
        box: probe.box,
        rows: newRows(made.value),
        stroke: eq.style.stroke,
      });
      const want = { x: placedBox(eq).maxX + 40, y: placedBox(eq).minY };
      const [added] = actions.addObjects(
        [{ ...block, position: settledPosition(doc, block, want, new Set()) }],
        `Put ${displayName(eq)} in grid boxes`,
      );
      actions.select([added!.id]);
      return {
        ok: true,
        message: `Put ${displayName(eq)} in grid boxes: ${speakLatex(latex)}. The equation is still there`,
        announce: true,
      };
    }
    case "gridEquation": {
      const chosen = selected(doc, selection);
      const block = chosen.length === 1 ? chosen[0] : undefined;
      if (block?.type !== "gridMath")
        return { ok: false, message: "Select a block of grid math first, like “select grid math 1”." };
      const made = rowsToLatex(block.gridRows);
      if (!made.ok) return { ok: false, message: made.reason };
      const layout = layoutOf(block);
      const x = block.position.x + layout.width + 40;
      const equations = made.value.map(({ row, latex }) =>
        createEquation({
          latex,
          position: { x, y: block.position.y + layout.rows[row]!.y },
          fontSize: DEFAULT_FONT_SIZE,
        }),
      );
      const said = made.value.map((r) => speakLatex(r.latex)).join("; ");
      const added = actions.addObjects(
        equations,
        equations.length === 1
          ? "Made an equation from the boxes"
          : `Made ${equations.length} equations from the boxes`,
      );
      actions.select(added.map((o) => o.id));
      return {
        ok: true,
        message: `Made ${equations.length === 1 ? "an equation" : `${equations.length} equations`} from the boxes: ${said}`,
        announce: true,
      };
    }
    case "tilesSplit": {
      const chosen = selected(doc, selection);
      const mats = doc.order
        .map((id) => doc.objects[id])
        .filter((o) => o?.type === "tiles" && o.matLayout === "equation");
      const mat =
        chosen.length === 1 && chosen[0]!.type === "tiles"
          ? chosen[0]
          : !chosen.length && mats.length === 1
            ? mats[0]
            : undefined;
      if (mat?.type !== "tiles" || mat.matLayout !== "equation")
        return { ok: false, message: "Select an equation mat first, like “select algebra tiles 1”." };
      const moved = matMove(mat, { kind: "split", groups: command.groups });
      if ("error" in moved) return { ok: false, message: moved.error };
      actions.update(mat.id, { pieces: moved.pieces, ...(moved.size ? { size: moved.size } : {}) }, moved.said);
      actions.select([mat.id]);
      ctx.openTiles(mat.id);
      return {
        ok: true,
        message: `${moved.said}. Now ${tilesSpoken(moved.left)} equals ${tilesSpoken(moved.right)}`,
        announce: true,
      };
    }
    case "changeTiles":
    case "tilesZeroPairs": {
      const sets = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "tiles");
      const chosen = selected(doc, selection);
      const own = chosen.length === 1 && chosen[0]!.type === "tiles" ? chosen[0] : undefined;
      const target = own ?? (!chosen.length && sets.length === 1 ? sets[0] : undefined);
      if (command.kind === "tilesZeroPairs") {
        if (target?.type !== "tiles")
          return {
            ok: false,
            message: sets.length
              ? "Select the tiles first, like “select algebra tiles 1”."
              : "There are no tiles on the board.",
          };
        // The same as the mode's button (decision 10): only the pairs that touch, on any kind of mat.
        const taken = takePairs(target, touchingZeroPairs(target));
        if ("error" in taken) return { ok: true, message: "No zero pairs are touching", announce: true };
        actions.update(target.id, { pieces: taken.pieces }, taken.said);
        actions.select([target.id]);
        ctx.openTiles(target.id);
        return { ok: true, message: lastChange(ctx, taken.said), announce: false };
      }
      const v = target?.type === "tiles" ? (target.variable ?? "x") : "x";
      const word = tileName(command.tile, command.sign, command.count, v);
      // With no set on the board, "add two x tiles" makes one even when something else (an equation) is selected.
      if (!target && sets.length)
        return { ok: false, message: "Select the tiles first, like “select algebra tiles 1”." };
      if (!target && command.change === "remove") return { ok: false, message: "There are no tiles on the board." };
      if (target && target.type !== "tiles") return { ok: false, message: "Select the tiles first." };
      if (target?.type === "tiles" && target.matLayout === "equation") {
        // A mat: tiles go on both sides (a move, checked by the solver) or on one side (setting the equation up).
        if (!command.side)
          return {
            ok: false,
            message: "On an equation mat, say which side: “add two x tiles to both sides”, or “to the left side”.",
          };
        if (command.side === "both") {
          const moved = matMove(target, {
            kind: command.change === "add" ? "addBoth" : "removeBoth",
            tile: command.tile,
            sign: command.sign,
            count: command.count,
          });
          if ("error" in moved) return { ok: false, message: moved.error };
          actions.update(target.id, { pieces: moved.pieces, ...(moved.size ? { size: moved.size } : {}) }, moved.said);
          actions.select([target.id]);
          ctx.openTiles(target.id);
          return {
            ok: true,
            message: `${moved.said}. Now ${tilesSpoken(moved.left, v)} equals ${tilesSpoken(moved.right, v)}`,
            announce: true,
          };
        }
        const changedSide =
          command.change === "add"
            ? addTiles(target, command.tile, command.sign, command.count, command.side)
            : takeTiles(target, command.tile, command.sign, command.count, command.side);
        if ("error" in changedSide) return { ok: false, message: changedSide.error };
        const label = `${command.change === "add" ? "Added" : "Removed"} ${command.count} ${word} ${command.change === "add" ? "to" : "from"} the ${command.side} side`;
        actions.update(
          target.id,
          { pieces: changedSide.pieces, ...(changedSide.size ? { size: changedSide.size } : {}) },
          label,
        );
        actions.select([target.id]);
        ctx.openTiles(target.id);
        const after = tileCountsOf({ ...target, pieces: changedSide.pieces });
        return {
          ok: true,
          message: `${label}. Now ${tilesSpoken(after.left, v)} equals ${tilesSpoken(after.right!, v)}`,
          announce: true,
        };
      }
      const label = `${command.change === "add" ? "Added" : "Removed"} ${command.count} ${word}`;
      if (target?.type === "tiles") {
        const changed =
          command.change === "add"
            ? addTiles(target, command.tile, command.sign, command.count)
            : takeTiles(target, command.tile, command.sign, command.count);
        if ("error" in changed) return { ok: false, message: changed.error };
        actions.update(target.id, { pieces: changed.pieces, ...(changed.size ? { size: changed.size } : {}) }, label);
        actions.select([target.id]);
        ctx.openTiles(target.id);
        const now = tileCountsOf({ ...target, pieces: changed.pieces }).left;
        return { ok: true, message: `${label}. Together: ${tilesSpoken(now, v)}`, announce: true };
      }
      // No set yet: one is made with the tiles in it, as a single undo step.
      const fresh = createTiles({ position: { x: 0, y: 0 } });
      const made = addTiles(fresh, command.tile, command.sign, command.count);
      if ("error" in made) return { ok: false, message: made.error };
      const [added] = actions.addObjects(
        [
          {
            ...fresh,
            pieces: made.pieces,
            ...(made.size ? { size: made.size } : {}),
            position: centred(ctx, made.size ?? fresh.size),
          },
        ],
        label,
      );
      actions.select([added!.id]);
      return {
        ok: true,
        message: `${label}. Together: ${tilesSpoken(tileCountsOf({ ...fresh, pieces: made.pieces }).left)}`,
        announce: true,
      };
    }

    case "select": {
      const found = resolveTarget(doc, selection, command.target);
      if ("error" in found) return { ok: false, message: found.error };
      actions.select(found.ids);
      if (!found.ids.length) return { ok: true, message: "Nothing selected", announce: true };
      ctx.canvas?.scrollToObjects(found.ids);
      return {
        ok: true,
        message: `Selected ${namesOf(selected(doc, found.ids))}`,
        announce: true,
      };
    }

    case "edit": {
      const found = command.target ? resolveTarget(doc, selection, command.target) : { ids: selection };
      if ("error" in found) return { ok: false, message: found.error };
      const objects = selected(doc, found.ids);
      if (!objects.length) return { ok: false, message: "Nothing is selected. Say what to edit, like “edit graph 1”." };
      if (objects.length > 1) return { ok: false, message: "Select just one thing to edit." };
      const obj = objects[0]!;
      actions.select([obj.id]);
      if (obj.type === "equation" && obj.solving?.steps.length) {
        ctx.editOnBoard(obj.id);
        return { ok: true, message: `Solving ${displayName(obj)}`, announce: false };
      }
      if (obj.type === "equation" || obj.type === "graph") {
        ctx.editOnBoard(obj.id);
        const what = obj.type === "graph" ? "its functions" : "the math";
        return {
          ok: true,
          message: `Editing ${displayName(obj)}: say ${what} or type, then say “done” or press Enter.`,
          announce: true,
        };
      }
      ctx.editDetails();
      return { ok: true, message: `Editing ${displayName(obj)} in the details panel`, announce: true };
    }

    case "square": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const graphs = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "graph");
      const graph = only?.type === "graph" ? only : graphs.length === 1 ? graphs[0] : undefined;
      if (graph?.type !== "graph") {
        return {
          ok: false,
          message: graphs.length
            ? "Select the graph first, like “select graph 1”."
            : "There's no graph to make square.",
        };
      }
      if (!actions.squareGraph(graph.id, sliderStripHeight(graph))) {
        return { ok: true, message: `${displayName(graph)} is already square`, announce: true };
      }
      return { ok: true, message: lastChange(ctx, `Made ${displayName(graph)} square`), announce: false };
    }

    case "linkGraph": {
      const chosen = selected(doc, selection);
      const graphs = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "graph");
      const isSource = (o: DocObject) => o.type === "equation" || o.type === "system" || o.type === "table";
      const source =
        chosen.length === 2 ? chosen.find(isSource) : chosen.length === 1 ? chosen.find(isSource) : undefined;
      let named: DocObject | undefined;
      if (command.graph) {
        const found = findObjects(doc, command.graph);
        if ("error" in found) return { ok: false, message: found.error };
        const hit = selected(doc, found.ids);
        if (hit.length !== 1 || hit[0]!.type !== "graph")
          return { ok: false, message: `“${command.graph}” isn't one graph. Say, for example, “link to graph 2”.` };
        named = hit[0];
      }
      const graph =
        named ??
        (chosen.length === 2 ? chosen.find((o) => o.type === "graph") : graphs.length === 1 ? graphs[0] : undefined);
      if (!source || graph?.type !== "graph") {
        return {
          ok: false,
          message: graphs.length
            ? "Select an equation or a table and the graph, like “select equation 1”, then “select graph 1” with Shift."
            : "There's no graph to link to. Say “add graph” first.",
        };
      }
      if (graph.display === "numberLine" && (source.type === "equation" || source.type === "system")) {
        return {
          ok: false,
          message: `${displayName(graph)} is a number line: ${source.type === "system" ? "a system" : "an equation"} can only follow on a graph.`,
        };
      }
      if (source.type === "system") {
        // A system joins a graph through its one port, as an equation does: the graph shows all its functions.
        const link = { from: { object: source.id }, to: { object: graph.id } };
        if (linksOf(doc).some((l) => linkKey(l) === linkKey(link)))
          return {
            ok: true,
            message: `${displayName(source)} is linked to ${displayName(graph)} already`,
            announce: true,
          };
        const made = actions.connect(link);
        return made.ok
          ? {
              ok: true,
              message: lastChange(ctx, `Linked ${displayName(source)} to ${displayName(graph)}`),
              announce: false,
            }
          : { ok: false, message: made.message };
      }
      if (!actions.linkGraph(source.id, graph.id)) {
        return {
          ok: true,
          message: `${displayName(source)} is linked to ${displayName(graph)} already`,
          announce: true,
        };
      }
      return {
        ok: true,
        message: lastChange(ctx, `Linked ${displayName(source)} to ${displayName(graph)}`),
        announce: false,
      };
    }

    case "swapTable": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const tables = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "table");
      const table = only?.type === "table" ? only : tables.length === 1 ? tables[0] : undefined;
      if (table?.type !== "table") {
        return { ok: false, message: "Select the table first, like “select table 1”." };
      }
      if (!actions.swapTable(table.id)) return { ok: false, message: `Couldn't swap ${displayName(table)}.` };
      return {
        ok: true,
        message: lastChange(ctx, `Swapped the rows and columns of ${displayName(table)}`),
        announce: false,
      };
    }

    case "unlinkGraph": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      if (only?.type !== "equation" && only?.type !== "system" && only?.type !== "table") {
        return { ok: false, message: "Select the equation, system or table first, like “select equation 1”." };
      }
      if (only.type === "system") {
        const link = linksOf(doc).find((l) => l.from.object === only.id);
        if (!link || !actions.disconnect(link))
          return { ok: true, message: `${displayName(only)} isn't linked to a graph`, announce: true };
        return { ok: true, message: lastChange(ctx, `Unlinked ${displayName(only)}`), announce: false };
      }
      if (!actions.unlinkGraph(only.id)) {
        return { ok: true, message: `${displayName(only)} isn't linked to a graph`, announce: true };
      }
      return { ok: true, message: lastChange(ctx, `Unlinked ${displayName(only)}`), announce: false };
    }

    case "geometryMode": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const all = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "geometry");
      const geometry = only?.type === "geometry" ? only : all.length === 1 ? all[0] : undefined;
      if (geometry?.type !== "geometry") {
        return {
          ok: false,
          message: all.length
            ? "Select the geometry first, like “select geometry 1”."
            : "There's no geometry yet. Say “add geometry” to start one.",
        };
      }
      ctx.openGeometry(geometry.id);
      return { ok: true, message: `Opened ${displayName(geometry)} in Geometry mode`, announce: false };
    }

    case "addSystem":
      ctx.newSystem();
      return {
        ok: true,
        message: "New system: type each function, then say “done” or press Enter on the last one.",
        announce: true,
      };

    case "systemFunction": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const systems = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "system");
      const system = only?.type === "system" ? only : systems.length === 1 ? systems[0] : undefined;
      if (system?.type !== "system") return { ok: false, message: "Select a system first, like “select system 1”." };
      if (command.what === "add") {
        const added = actions.addSystemFunction(system.id);
        return added
          ? (ctx.editOnBoard(system.id, added),
            { ok: true, message: lastChange(ctx, `Added function ${system.rows.length + 1}`), announce: false })
          : { ok: false, message: `A system holds at most ${SYSTEM_FUNCTIONS_MAX} functions.` };
      }
      if (system.rows.length <= 1) return { ok: false, message: "A system keeps at least one function." };
      const row = system.rows.find((r) => r.id === focusedFunctionOf(system.id)) ?? system.rows.at(-1)!;
      actions.removeSystemFunction(system.id, row.id);
      return {
        ok: true,
        message: lastChange(ctx, `Deleted function ${system.rows.indexOf(row) + 1}`),
        announce: false,
      };
    }

    case "addGeometry":
      ctx.newGeometry();
      return { ok: true, message: "Added a geometry and opened it in Geometry mode", announce: false };

    case "graphing": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const graphs = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "graph");
      const graph = only?.type === "graph" ? only : graphs.length === 1 ? graphs[0] : undefined;
      if (graph?.type !== "graph") {
        return {
          ok: false,
          message: graphs.length
            ? "Select the graph first, like “select graph 1”."
            : "There's no graph yet. Say “add graph” to start one.",
        };
      }
      ctx.openGraphing(graph.id);
      return { ok: true, message: `Opened ${displayName(graph)} in Interactive graphing`, announce: false };
    }

    case "solve": {
      const found = command.target ? resolveTarget(doc, selection, command.target) : { ids: selection };
      if ("error" in found) return { ok: false, message: found.error };
      const named = selected(doc, found.ids);
      const equations = doc.order
        .map((id) => doc.objects[id])
        .filter((o) => o?.type === "equation" || o?.type === "system");
      const equation =
        named.length === 1
          ? named[0]
          : !command.target && !named.length && equations.length === 1
            ? equations[0]
            : undefined;
      if (equation?.type !== "equation" && equation?.type !== "system") {
        return {
          ok: false,
          message: !equations.length
            ? "There's no equation to solve. Say “add equation” to write one."
            : named.length === 1
              ? `${displayName(named[0]!)} isn't an equation. Select an equation, like “select equation 1”.`
              : "Select the equation first, like “select equation 1”.",
        };
      }
      actions.select([equation.id]);
      ctx.openSolving(equation.id);
      return { ok: true, message: `Solving ${displayName(equation)}`, announce: false };
    }

    case "showAs": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const graphs = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "graph");
      const graph = only?.type === "graph" ? only : graphs.length === 1 ? graphs[0] : undefined;
      if (graph?.type !== "graph") {
        return {
          ok: false,
          message: graphs.length ? "Select the graph first, like “select graph 1”." : "There's no graph to change.",
        };
      }
      const line = command.display === "numberLine";
      if (!actions.setGraphDisplay(graph.id, command.display, sliderStripHeight(graph))) {
        const already = line ? "a number line" : "on the coordinate plane";
        return { ok: true, message: `${displayName(graph)} is already ${already}`, announce: true };
      }
      const as = line ? "a number line" : "a graph on the coordinate plane";
      return { ok: true, message: lastChange(ctx, `Showed ${displayName(graph)} as ${as}`), announce: false };
    }

    case "setParameter": {
      const only = selection.length === 1 ? doc.objects[selection[0]!] : undefined;
      const graphs = doc.order.map((id) => doc.objects[id]).filter((o) => o?.type === "graph");
      const graph = only?.type === "graph" ? only : graphs.length === 1 ? graphs[0] : undefined;
      if (graph?.type !== "graph") {
        return {
          ok: false,
          message: graphs.length
            ? "Select the graph first, like “select graph 1”."
            : `There's no graph with a slider called ${command.name}.`,
        };
      }
      if (!graph.parameters.some((p) => p.name === command.name)) {
        const names = graph.parameters.map((p) => p.name);
        return {
          ok: false,
          message: names.length
            ? `${displayName(graph)} has no slider called ${command.name}. Its sliders are ${names.join(", ")}.`
            : `${displayName(graph)} has no sliders.`,
        };
      }
      actions.typeParameter(graph.id, command.name, command.value);
      return { ok: true, message: lastChange(ctx, `Set ${command.name} to ${command.value}`), announce: false };
    }

    case "zoom": {
      const view = ctx.canvas;
      if (!view) return { ok: false, message: "The board isn't ready yet." };
      if (command.how === "in") view.zoomIn();
      else if (command.how === "out") view.zoomOut();
      else if (command.how === "fit") view.fitToContent();
      else view.resetZoom();
      const message =
        command.how === "in"
          ? "Zoomed in"
          : command.how === "out"
            ? "Zoomed out"
            : command.how === "fit"
              ? "Zoomed to fit everything"
              : "Zoom reset to 100%";
      return { ok: true, message, announce: true };
    }

    case "tool":
      ctx.chooseTool(command.tool);
      return { ok: true, message: `${TOOL_INFO[command.tool].label} tool`, announce: false };

    case "press": {
      const pressed = pressButton(command.name);
      return pressed.ok
        ? { ok: true, message: `Pressed ${pressed.name}`, announce: false }
        : { ok: false, message: pressed.message };
    }

    case "goTo": {
      const name = focusRegion(command.region);
      return name
        ? { ok: true, message: `Went to ${name}`, announce: false }
        : { ok: false, message: `${regionName(command.region)} isn't on the screen right now.` };
    }

    case "colorSlots": {
      const done = command.action === "edit" ? editChosenColor() : resetColors();
      return done.ok ? { ok: true, message: done.message, announce: false } : { ok: false, message: done.message };
    }

    case "help":
      ctx.openHelp();
      return { ok: true, message: "Showing what you can say", announce: false };

    case "done": {
      const done = document.querySelector<HTMLButtonElement>("[data-graph-done]");
      if (done) {
        done.click();
        return { ok: true, message: "Finished editing the graph", announce: true };
      }
      return { ok: false, message: "Nothing is being edited, so there's nothing to finish." };
    }

    case "close":
      if (!dialog) return { ok: false, message: "There's nothing to close." };
      dialog.close();
      return { ok: true, message: "Closed", announce: true };
  }
}
