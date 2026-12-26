/**
 * Voice commands (SPEC item 10): "add equation", "plot y equals x squared",
 * "read this", "undo" and the rest. A command is a whole utterance that fits
 * one of the patterns below; anything else is dictation, as before, so a
 * command never fires from the middle of a sentence.
 *
 * Where the student is working decides which commands there are:
 * - On the board (no field open): everything in `boardCommand`.
 * - In a math field: "done", "undo" (or "scratch that"), "redo", "clear",
 *   "backspace", "read it", "stop reading" and moving the cursor ("left",
 *   "right", "next term", "out of the fraction"). None of these are math, so
 *   they can't be mistaken for it.
 * - In a text box: only "scratch that" (or "undo") and "stop reading", since
 *   anything else could be words the student means to write. Spoken
 *   punctuation ("comma", "period", "new line") is part of the words
 *   (`punctuation.ts`), not a command.
 *
 * Math said in a command ("plot y equals x squared") is read by the same rules
 * as math said into a field, and always lands in a field to check before it's
 * placed.
 */
import { colorByName } from "../doc/palette";
import type { PageTarget } from "../doc/pages";
import { templateNamed, type TemplateId } from "../doc/templates";
import { STICKER_KINDS, STICKER_WORDS, type StickerKind } from "../doc/stickers";
import { NOTE_COLORS, type NoteColor, type TileKind } from "../doc/types";
import { glossaryEntry } from "../math/glossary";
import { wordsToExpression } from "../math/calculateWords";
import type { RegionId } from "../ui/regions";
import type { AppTool } from "../ui/tools";
import { spokenToLatex } from "./spokenMath";

export type ShapeWord = "rectangle" | "ellipse" | "diamond";

export type SelectTarget =
  { readonly by: "name"; readonly name: string } | { readonly by: "next" | "previous" | "all" | "none" };

export type BoardCommand =
  | { readonly kind: "undo" | "redo" | "stopReading" | "delete" | "help" | "done" | "close" | "braille" }
  | { readonly kind: "colorTerms"; readonly on: boolean }
  /** Snap to grid on or off (item 20): objects land on the board's gridlines. */
  | { readonly kind: "snapToGrid"; readonly on: boolean }
  /** List the functions of the selected graph (or every graph) beside it, each with its attachment point. */
  | { readonly kind: "showEquations"; readonly on: boolean }
  /** Move the function label last used on a graph (or the selected graph's first) to a side of the graph. */
  | { readonly kind: "moveLabel"; readonly side: "top" | "right" | "bottom" | "left" }
  /** "Connect to…" or "Disconnect…" on the selected equation, graph or table: the dialog that lists the ways. */
  | { readonly kind: "connectDialog"; readonly mode: "connect" | "disconnect" }
  /** In the graph's sound explorer: jump to the next or previous intercept or turning point. */
  | { readonly kind: "specialPoint"; readonly dir: "next" | "previous" }
  /** The glossary: open ("" for the list) or on a word, "what is a coefficient". */
  | { readonly kind: "glossary"; readonly word: string }
  | { readonly kind: "focus"; readonly what: "start" | "next" | "previous" | "end" }
  | { readonly kind: "parts"; readonly what: "start" | "next" | "previous" | "again" }
  | { readonly kind: "read"; readonly what: "selection" | "board" }
  /** `latex` is "" when no math was said: the field opens empty. */
  | { readonly kind: "addEquation" | "addGraph" | "plot"; readonly latex: string }
  /** A system of equations: two empty functions under a brace, typed in the middle of the view. */
  | { readonly kind: "addSystem" }
  /** The selected system gets one more function, or loses the one it was last in (the last one can't go). */
  | { readonly kind: "systemFunction"; readonly what: "add" | "remove" }
  | { readonly kind: "addShape"; readonly shape: ShapeWord }
  | { readonly kind: "addText"; readonly words: string }
  /** A sticky note (Phase 2, P9), with the words said after it (none: it opens to type in) and the color said. */
  | { readonly kind: "addNote"; readonly words: string; readonly color?: NoteColor }
  /** A sticker, on a board that offers them; no `sticker` when which one wasn't said. */
  | { readonly kind: "addSticker"; readonly sticker?: StickerKind }
  /** The selected sticky notes take this color. */
  | { readonly kind: "noteColor"; readonly color: NoteColor }
  /** The selected objects take a color by its spoken name ("red", "dark green"); the name may be one the app lacks. */
  | { readonly kind: "color"; readonly name: string }
  /** A glossary card for a word ("" opens the picker); a word the glossary lacks opens it with that typed in. */
  | { readonly kind: "addGlossaryCard"; readonly word: string }
  /** Change the selected glossary card's word ("" opens the picker). */
  | { readonly kind: "glossaryCardWord"; readonly word: string }
  | { readonly kind: "glossaryCardFormat"; readonly format: "bold" | "italic" | "underline" }
  | { readonly kind: "select"; readonly target: SelectTarget }
  /** `target` null: what's selected. */
  | { readonly kind: "edit"; readonly target: SelectTarget | null }
  | { readonly kind: "zoom"; readonly how: "in" | "out" | "fit" | "reset" }
  /** "go to the toolbar": the keyboard focus moves to one region of the screen, as F6 does. */
  | { readonly kind: "goTo"; readonly region: RegionId }
  /** "change color" opens the palette for the chosen color; "reset colors" puts every slot back (owner list item 16). */
  | { readonly kind: "colorSlots"; readonly action: "edit" | "reset" }
  /** Make square: the selected graph squared up, so circles look round. */
  | { readonly kind: "square" }
  /** An equation or a table linked to a graph: the selected pair, or the one thing selected and the only graph. */
  | { readonly kind: "linkGraph"; readonly graph?: string }
  /** The selected equation or table let go of its graph. */
  | { readonly kind: "unlinkGraph" }
  | { readonly kind: "swapTable" }
  /** "connect equation 1 to graph 1", "connect graph 1 function 2 to table 1 column y", "plot table 1 column y on graph 1". */
  | { readonly kind: "connect"; readonly from: string; readonly to: string }
  /** "disconnect table 1 column y": every connection that point is in. */
  | { readonly kind: "disconnect"; readonly what: string }
  /** Go to another page of the board: "next page", "go to page 3". */
  | { readonly kind: "page"; readonly to: PageTarget }
  /** A new page after this one, gone to. */
  | { readonly kind: "addPage" }
  /** A page named (an empty name takes its name off): the one being looked at, or page `page` ("rename page 2 to Warm-up"). */
  | { readonly kind: "renamePage"; readonly name: string; readonly page?: number }
  /** Opens the dialog that names the page being looked at (the command box's "Rename this page"). */
  | { readonly kind: "renamePageDialog" }
  /** The page being looked at taken away, with what's on it (undo brings it back). */
  | { readonly kind: "deletePage" }
  /** Bring a worksheet (a PDF or a picture) in as pages (Track E). */
  | { readonly kind: "importWorksheet" }
  /** Print the board, or save it as a PDF (Track E): with no scope, a dialog asks which pages. */
  | { readonly kind: "print"; readonly scope: "all" | "this" | null; readonly worksheet?: true }
  /**
   * The page's locked background (Track D, step D2): read what's on it, unlock it for a teacher to edit or lock it
   * again, and put the selection on it or take it off.
   */
  | { readonly kind: "background"; readonly what: "read" | "unlock" | "lock" }
  /** A template (graph paper, a Frayer model…) on the locked background, or on a new page of its own. */
  | { readonly kind: "template"; readonly id: TemplateId; readonly newPage: boolean }
  /** A new, empty set of algebra tiles in the middle of the view. */
  | { readonly kind: "addTilesSet" }
  /** Put a scientific calculator on the board (Track F). */
  | { readonly kind: "addCalculator" }
  /** Work out a sum said aloud, on the calculator on the board (Track F); `angle` if one was named. */
  | { readonly kind: "calculate"; readonly expr: string; readonly angle?: "degrees" | "radians" }
  | { readonly kind: "calculatorClear" | "calculatorAngle" }
  /** Algebra tiles added or taken away: "add two x tiles". On the selected set, the only set, or a new one. */
  | {
      readonly kind: "changeTiles";
      readonly change: "add" | "remove";
      readonly tile: TileKind;
      readonly sign: "positive" | "negative";
      readonly count: number;
      /** On an equation mat: both sides (a move) or one side (setting the equation up). Missing: a plain set. */
      readonly side?: "both" | "left" | "right";
    }
  /** An X-box for factoring: from the said quadratic, or the selected (or only) equation when `latex` is "". */
  | { readonly kind: "xboxMake"; readonly latex: string }
  /** A box of the selected X-box filled in: one box, or "factors" for the left and right together. */
  | {
      readonly kind: "xboxSet";
      readonly box: "top" | "bottom" | "left" | "right" | "factors";
      readonly values: readonly number[];
    }
  /** A box of the selected X-box made one more or one less (or by `by`), for a switch or dwell user who can't type. */
  | { readonly kind: "xboxStep"; readonly box: "top" | "bottom" | "left" | "right"; readonly by: number }
  | { readonly kind: "xboxHint" | "xboxWrite" }
  /** An equation mat's two sides shared into this many equal groups, one group kept. */
  | { readonly kind: "tilesSplit"; readonly groups: number }
  /** An equation mat: made from the selected (or only) equation, or an empty one; a selected mat is refreshed from its equation. */
  | { readonly kind: "tilesMat" }
  /** The selected mat written as an equation: the linked one is changed, or a new one is added. */
  | { readonly kind: "tilesWrite" }
  /** The selected equation (or system) put in grid boxes, a term to a box: a block added beside it (Track P, P5). */
  | { readonly kind: "gridBoxes" }
  /** The selected block of grid math made an equation, one for each row written: added beside it (Track P, P5). */
  | { readonly kind: "gridEquation" }
  /** An empty area frame (a multiplication frame: factors along the top and left edges, the product inside). */
  | { readonly kind: "tilesFrame" }
  /** Every zero pair (a positive and a negative tile of one kind) taken off the selected tiles. */
  | { readonly kind: "tilesZeroPairs" }
  /** The selected graph in Interactive graphing, to place points, lines and shading by dragging. */
  | { readonly kind: "graphing" }
  /** The selected geometry (or the only one) in Geometry mode. */
  | { readonly kind: "geometryMode" }
  /** A new, empty geometry in the middle of the view, opened in Geometry mode. */
  | { readonly kind: "addGeometry" }
  /** The selected graph shown as number lines, or on the coordinate plane. */
  | { readonly kind: "showAs"; readonly display: "plane" | "numberLine" }
  /** Play a graph's sound: the selected graph (`target` null), or a named one. */
  | { readonly kind: "play"; readonly target: SelectTarget | null }
  /** Solve an equation step by step: the one selected, the only one, or one by name. */
  | { readonly kind: "solve"; readonly target: SelectTarget | null }
  | { readonly kind: "setParameter"; readonly name: string; readonly value: number }
  /** Class work: "I'm stuck" tells the teacher; "I'm not stuck" takes it back. */
  | { readonly kind: "stuck"; readonly on: boolean }
  /** Class work: the teacher's help and marks shown or hidden. */
  | { readonly kind: "teacherMarks"; readonly show: boolean }
  /** A tool chosen by name: "pen tool", "use the highlighter". */
  | { readonly kind: "tool"; readonly tool: AppTool }
  /** A button in the dock or the contextual bar pressed by its accessible name: "press delete". */
  | { readonly kind: "press"; readonly name: string };

/** The words for each suggestion's number, with what speech recognition hears for "two", "four" and "one". */
const CHOOSE_WORDS: readonly (readonly string[])[] = [
  ["one", "1", "won"],
  ["two", "2", "to", "too"],
  ["three", "3"],
  ["four", "4", "for"],
  ["five", "5"],
];
export const MAX_CHOOSE = CHOOSE_WORDS.length;
const CHOOSE_ENTRIES: [FieldCommand, string[]][] = CHOOSE_WORDS.map((words, i) => [
  { kind: "choose", n: i + 1 },
  words.flatMap((w) =>
    [
      "choose",
      "choose suggestion",
      "pick",
      "pick suggestion",
      "take suggestion",
      "suggestion",
      "select suggestion",
    ].map((verb) => `${verb} ${w}`),
  ),
]);

/** Where the cursor goes in a math field. */
export type CursorMove = "left" | "right" | "nextTerm" | "previousTerm" | "outOfParent" | "start" | "end";

export type FieldCommand =
  | { readonly kind: "done" | "undo" | "redo" | "clear" | "backspace" | "read" | "stopReading" | "whereAmI" }
  | { readonly kind: "move"; readonly how: CursorMove }
  /** "Choose two": the second suggestion above the big keyboard (Step M8). */
  | { readonly kind: "choose"; readonly n: number };

/** What the student said, read as a command. Null: it isn't one, so it's dictation. */
export type Resolved<C> =
  | { readonly kind: "command"; readonly command: C; readonly heard: string }
  | { readonly kind: "error"; readonly heard: string; readonly message: string };

// ---------------------------------------------------------------- cleaning

/** Words people put around a command that change nothing: "okay, undo", "zoom in please". */
const LEADING = /^(?:(?:please|okay|ok|um|uh|so|now|hey|and)\b,?\s*)+/i;
const TRAILING = /,?\s*\bplease$/i;

/** The utterance without sentence punctuation or polite padding. Keeps case and math symbols. */
export function cleanUtterance(heard: string): string {
  return heard
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?]+$/, "")
    .trim()
    .replace(LEADING, "")
    .replace(TRAILING, "")
    .trim();
}

/**
 * Recognizers often hear "add" as "at", "and", "ad" or "had" (T46). At the very start of a command, when what follows
 * is an object ("and a graph": an article or a number, then a name), this gives the same words with "add" in front;
 * null otherwise. Only ever the first word: "solve x and y" and "point at 3" are not touched. The caller keeps the
 * repair only if it parses as a command.
 */
export function withAddRepaired(heard: string): string | null {
  const m = /^(?:at|and|ad|had)\s+((?:an?|another|the|one|two|three|four|five|six|\d+)\s+\S.*)$/i.exec(
    heard
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.!?]+$/, ""),
  );
  return m ? `add ${m[1]}` : null;
}

/** The recognizer's guesses, each followed by its "add" repair where it has one (see `withAddRepaired`). */
export function withAddRepairs(alternatives: readonly string[]): { heard: string; repaired: boolean }[] {
  return alternatives.flatMap((heard) => {
    const fixed = withAddRepaired(heard);
    return fixed
      ? [
          { heard, repaired: false },
          { heard: fixed, repaired: true },
        ]
      : [{ heard, repaired: false }];
  });
}

/** For matching fixed phrases: lower case, without commas. */
function asPhrase(text: string): string {
  return text.toLowerCase().replace(/[,;:]/g, "").replace(/\s+/g, " ").trim();
}

function table<C>(entries: [C, string[]][]): Map<string, C> {
  const map = new Map<string, C>();
  for (const [command, phrases] of entries) for (const p of phrases) map.set(p, command);
  return map;
}

// ---------------------------------------------------------------- board

const BOARD_PHRASES = table<BoardCommand>([
  [{ kind: "stuck", on: true }, ["i'm stuck", "im stuck", "i am stuck"]],
  [{ kind: "teacherMarks", show: false }, ["hide marks", "hide the marks", "hide teacher's marks"]],
  [{ kind: "teacherMarks", show: true }, ["show marks", "show the marks", "show teacher's marks"]],
  [
    { kind: "stuck", on: false },
    ["i'm not stuck", "im not stuck", "i am not stuck", "i'm not stuck any more", "i'm not stuck anymore"],
  ],
  [
    { kind: "page", to: "next" },
    ["next page", "go to the next page", "go to next page", "turn the page", "page forward", "forward a page"],
  ],
  [
    { kind: "page", to: "previous" },
    ["previous page", "go to the previous page", "go to previous page", "go back a page", "back a page", "page back"],
  ],
  [
    { kind: "importWorksheet" },
    [
      "import a worksheet",
      "bring in a worksheet",
      "add a worksheet",
      "new pages from a worksheet",
      "import a pdf",
      "import a picture worksheet",
    ],
  ],
  [
    { kind: "print", scope: null },
    ["print", "print the board", "print or save as pdf", "save as pdf", "save as a pdf"],
  ],
  [{ kind: "print", scope: "this" }, ["print this page", "print the page", "print the current page"]],
  [
    { kind: "print", scope: "all" },
    ["print all pages", "print every page", "print all the pages", "print the whole board"],
  ],
  [
    { kind: "print", scope: null, worksheet: true },
    [
      "print as a worksheet",
      "print a worksheet",
      "print a blank worksheet",
      "print blank copies",
      "print the worksheet",
    ],
  ],
  [{ kind: "page", to: "first" }, ["first page", "go to the first page", "go to first page", "back to the first page"]],
  [{ kind: "page", to: "last" }, ["last page", "go to the last page", "go to last page"]],
  [
    { kind: "addPage" },
    ["add a page", "add page", "new page", "add a new page", "make a new page", "add another page", "another page"],
  ],
  [
    { kind: "renamePageDialog" },
    ["rename this page", "rename the page", "rename page", "name this page", "name the page", "name page"],
  ],
  [
    { kind: "deletePage" },
    [
      "delete this page",
      "delete the page",
      "delete page",
      "remove this page",
      "remove the page",
      "delete current page",
    ],
  ],
  [
    { kind: "background", what: "read" },
    [
      "read the background",
      "read background",
      "show the background",
      "show background",
      "what is on the background",
      "what's on the background",
      "what is behind",
      "what's behind",
    ],
  ],
  [
    { kind: "background", what: "unlock" },
    ["edit the background", "edit background", "unlock the background", "unlock background"],
  ],
  [
    { kind: "background", what: "lock" },
    [
      "lock the background",
      "lock background",
      "stop editing the background",
      "done with the background",
      "finish the background",
    ],
  ],
  [
    { kind: "addCalculator" },
    [
      "add a calculator",
      "new calculator",
      "add calculator",
      "put a calculator on the board",
      "scientific calculator",
      "show a calculator",
      "open a calculator",
      "bring up a calculator",
    ],
  ],
  [
    { kind: "calculatorClear" },
    [
      "clear the calculator",
      "clear calculator",
      "reset the calculator",
      "calculator clear",
      "clear all on the calculator",
    ],
  ],
  [
    { kind: "calculatorAngle" },
    [
      "switch to radians",
      "switch to degrees",
      "calculator radians",
      "calculator degrees",
      "switch the calculator angle",
    ],
  ],
  [
    { kind: "addTilesSet" },
    [
      "add tiles",
      "add algebra tiles",
      "add some tiles",
      "add some algebra tiles",
      "new tiles",
      "new algebra tiles",
      "add a set of tiles",
      "add a set of algebra tiles",
    ],
  ],
  [{ kind: "xboxHint" }, ["x box hint", "x box help", "hint for the x box", "give me an x box hint", "x-box hint"]],
  [
    { kind: "xboxWrite" },
    [
      "write the factored form",
      "write the x box factors",
      "write the x box as factors",
      "write the x box as an equation",
      "x box write",
    ],
  ],
  [
    { kind: "tilesMat" },
    [
      "add an equation mat",
      "add equation mat",
      "new equation mat",
      "make an equation mat",
      "make a mat",
      "make a mat from the equation",
      "make a tile mat from the equation",
      "show the equation with tiles",
      "show the equation as tiles",
      "tile the equation",
      "update the mat from the equation",
    ],
  ],
  [
    { kind: "gridBoxes" },
    [
      "put in grid boxes",
      "put it in grid boxes",
      "put this in grid boxes",
      "put the equation in grid boxes",
      "put the equation in boxes",
      "write the equation in grid boxes",
      "write the equation in boxes",
      "show the equation in grid boxes",
    ],
  ],
  [
    { kind: "gridEquation" },
    [
      "make an equation from the grid",
      "make an equation from the boxes",
      "make an equation from the grid boxes",
      "make an equation from the row",
      "make the row an equation",
      "make the boxes an equation",
      "write the boxes as an equation",
      "write the grid as an equation",
      "write the row as an equation",
      "turn the boxes into an equation",
    ],
  ],
  [
    { kind: "tilesFrame" },
    [
      "make an area frame",
      "add an area frame",
      "new area frame",
      "make an area model",
      "add an area model",
      "make a multiplication frame",
      "add a multiplication frame",
    ],
  ],
  [
    { kind: "tilesWrite" },
    [
      "write the mat as an equation",
      "write the mat's equation",
      "show the mat as an equation",
      "write the tiles as an equation",
      "update the equation from the mat",
    ],
  ],
  [
    { kind: "tilesZeroPairs" },
    [
      "remove zero pairs",
      "remove the zero pairs",
      "remove zero pair",
      "take away zero pairs",
      "take away the zero pairs",
      "cancel zero pairs",
      "cancel the zero pairs",
      "make zero pairs",
      "clear zero pairs",
      "remove all zero pairs",
    ],
  ],
  [
    { kind: "addSystem" },
    [
      "add system",
      "add a system",
      "add a system of equations",
      "add system of equations",
      "new system",
      "new system of equations",
      // The older names for the same thing.
      "add a function system",
      "add function system",
      "new function system",
      "add a system of functions",
      "add system of functions",
      "new system of functions",
    ],
  ],
  [
    { kind: "systemFunction", what: "add" },
    [
      "add a function to the system",
      "add function to the system",
      "add a function to system",
      "add function to system",
      "one more function in the system",
    ],
  ],
  [
    { kind: "systemFunction", what: "remove" },
    [
      "delete a function from the system",
      "delete function from the system",
      "remove a function from the system",
      "remove function from the system",
      "delete a function from system",
    ],
  ],
  [{ kind: "undo" }, ["undo", "undo that", "undo it", "undo last", "undo the last thing", "scratch that", "un do"]],
  [{ kind: "redo" }, ["redo", "redo that", "redo it", "re do"]],
  [
    { kind: "read", what: "selection" },
    [
      "read",
      "read this",
      "read that",
      "read it",
      "read selected",
      "read selection",
      "read the selection",
      "read aloud",
      "read this aloud",
      "read it aloud",
      "read it out loud",
      "read this out loud",
    ],
  ],
  [
    { kind: "read", what: "board" },
    ["read the board", "read board", "read the whole board", "read everything", "read all", "read it all"],
  ],
  [
    { kind: "parts", what: "start" },
    [
      "read in parts",
      "read it in parts",
      "read this in parts",
      "read one part at a time",
      "read it one part at a time",
    ],
  ],
  [{ kind: "connectDialog", mode: "connect" }, ["connect to", "connect this", "connect it to", "connect to another"]],
  [
    { kind: "connectDialog", mode: "disconnect" },
    ["disconnect this", "disconnect it", "show the connections to remove"],
  ],
  [
    { kind: "showEquations", on: true },
    ["show equations", "show the equations", "show the functions", "list the equations", "show equations on the graph"],
  ],
  ...(["top", "right", "bottom", "left"] as const).map((side): [BoardCommand, string[]] => [
    { kind: "moveLabel", side },
    [`move label to the ${side}`, `move the label to the ${side}`, `put the label on the ${side}`],
  ]),
  [
    { kind: "showEquations", on: false },
    ["hide equations", "hide the equations", "hide the functions", "stop showing the equations"],
  ],
  [
    { kind: "colorTerms", on: true },
    [
      "color the terms",
      "color terms",
      "color code the terms",
      "color code terms",
      "turn on color coded terms",
      "show like terms",
      "color the like terms",
    ],
  ],
  [
    { kind: "snapToGrid", on: true },
    [
      "snap to grid on",
      "snap to the grid on",
      "snap to grid",
      "snap objects to the grid",
      "turn on snap to grid",
      "turn on snapping to the grid",
    ],
  ],
  [
    { kind: "snapToGrid", on: false },
    [
      "snap to grid off",
      "snap to the grid off",
      "stop snapping to the grid",
      "turn off snap to grid",
      "turn off snapping to the grid",
    ],
  ],
  [
    { kind: "colorTerms", on: false },
    ["plain terms", "stop coloring terms", "turn off color coded terms", "uncolor the terms", "hide like terms"],
  ],
  [
    { kind: "specialPoint", dir: "next" },
    [
      "next special point",
      "go to the next special point",
      "next intercept",
      "next turning point",
      "jump to the next special point",
    ],
  ],
  [
    { kind: "specialPoint", dir: "previous" },
    [
      "previous special point",
      "go to the previous special point",
      "go back a special point",
      "previous intercept",
      "previous turning point",
    ],
  ],
  [
    { kind: "focus", what: "start" },
    ["focus", "focus mode", "focus on this", "focus on this problem", "one problem at a time"],
  ],
  [{ kind: "focus", what: "next" }, ["next problem", "go to the next problem", "focus on the next one"]],
  [
    { kind: "focus", what: "previous" },
    ["previous problem", "go back a problem", "last problem", "focus on the previous one"],
  ],
  [
    { kind: "focus", what: "end" },
    ["exit focus", "exit focus mode", "leave focus mode", "stop focusing", "show everything", "focus off"],
  ],
  [{ kind: "parts", what: "next" }, ["next part", "go to the next part", "read the next part", "next sentence"]],
  [
    { kind: "parts", what: "previous" },
    ["previous part", "go back a part", "back a part", "last part", "previous sentence"],
  ],
  [{ kind: "parts", what: "again" }, ["say that again", "say it again", "say this part again", "repeat that part"]],
  [
    { kind: "braille" },
    [
      "braille",
      "show braille",
      "show the braille",
      "show it in braille",
      "write it in braille",
      "read it in braille",
      "read this in braille",
      "say it in braille",
      "nemeth",
      "show nemeth",
    ],
  ],
  [{ kind: "stopReading" }, ["stop", "stop reading", "stop talking", "stop speaking", "be quiet", "quiet"]],
  [
    { kind: "delete" },
    [
      "delete",
      "delete this",
      "delete that",
      "delete it",
      "delete selected",
      "delete selection",
      "delete the selection",
      "remove this",
      "remove that",
      "remove it",
      "erase this",
      "erase that",
    ],
  ],
  [
    { kind: "help" },
    [
      "help",
      "what can i say",
      "voice commands",
      "show voice commands",
      "commands",
      "show commands",
      "list commands",
      "show me the commands",
      "what are the commands",
    ],
  ],
  [
    { kind: "done" },
    ["done", "i'm done", "im done", "all done", "finished", "finish", "that's it", "thats it", "enter"],
  ],
  [{ kind: "close" }, ["close", "close this", "close it", "close the dialog", "close dialog", "cancel"]],
  [
    { kind: "square" },
    [
      "make it square",
      "make square",
      "make the graph square",
      "make this square",
      "square it",
      "square it up",
      "square the graph",
      "square up the graph",
    ],
  ],
  [
    { kind: "linkGraph" },
    [
      "link to graph",
      "link to the graph",
      "link it to the graph",
      "link this to the graph",
      "link to a graph",
      "link function to graph",
      "link function to the graph",
      "link the function to the graph",
      "link the equation to the graph",
      "link the table to the graph",
    ],
  ],
  [
    { kind: "swapTable" },
    [
      "swap rows and columns",
      "swap the rows and columns",
      "swap table rows and columns",
      "flip the table",
      "flip table",
      "transpose the table",
    ],
  ],
  [
    { kind: "unlinkGraph" },
    [
      "unlink from graph",
      "unlink from the graph",
      "unlink it from the graph",
      "unlink this from the graph",
      "unlink the graph",
      "unlink graph",
    ],
  ],
  [
    { kind: "showAs", display: "numberLine" },
    [
      "make it a number line",
      "make this a number line",
      "show it as a number line",
      "show as a number line",
      "show as number line",
      "show it on a number line",
      "show on a number line",
      "switch to a number line",
      "switch to number line",
      "change to a number line",
    ],
  ],
  [
    { kind: "showAs", display: "plane" },
    [
      "make it a graph",
      "make this a graph",
      "make it a coordinate plane",
      "show it as a graph",
      "show as a graph",
      "show it on the coordinate plane",
      "show on the coordinate plane",
      "show it on a coordinate plane",
      "show as a coordinate plane",
      "switch to the coordinate plane",
      "switch to coordinate plane",
      "switch to a graph",
      "change to a graph",
    ],
  ],
  [
    { kind: "play", target: null },
    [
      "play",
      "play it",
      "play this",
      "play that",
      "play the graph",
      "play graph",
      "play this graph",
      "play the sound",
      "play sound",
      "play the graph's sound",
      "play its sound",
      "play the curve",
      "play the function",
      "play the line",
      "listen",
      "listen to it",
      "listen to this",
      "listen to the graph",
      "listen to this graph",
      "hear it",
      "hear the graph",
    ],
  ],
  [
    { kind: "solve", target: null },
    [
      "solve",
      "solve it",
      "solve this",
      "solve that",
      "solve the equation",
      "solve this equation",
      "simplify",
      "simplify it",
      "simplify this",
      "simplify that",
      "simplify the expression",
      "simplify this expression",
      "simplify step by step",
      "simplify it step by step",
      "start step by step",
      "solve step by step",
      "solve it step by step",
      "solve this step by step",
      "solve the equation step by step",
      "solve this equation step by step",
      "step by step",
      "solve for x",
      "solve it for x",
    ],
  ],
  [
    { kind: "graphing" },
    [
      "move points",
      "interactive mode",
      "interactive graphing",
      "interactive graphing mode",
      "open interactive mode",
      "open interactive graphing",
      "start interactive mode",
      "start interactive graphing",
      "graph by dragging",
      "drag and drop",
      "drag and drop mode",
      "drag mode",
    ],
  ],
  [
    { kind: "geometryMode" },
    [
      "geometry mode",
      "open geometry mode",
      "open geometry",
      "start geometry mode",
      "open the geometry",
      "edit the shapes",
      "edit the geometry",
    ],
  ],
  [
    { kind: "addGeometry" },
    ["add geometry", "add a geometry", "new geometry", "add geometry object", "add a geometry object"],
  ],
  [
    { kind: "goTo", region: "toolbar" },
    [
      "go to toolbar",
      "go to the toolbar",
      "go to tools",
      "go to the tools",
      "go to the tool dock",
      "focus the toolbar",
      "focus toolbar",
    ],
  ],
  [
    { kind: "goTo", region: "board" },
    ["go to board", "go to the board", "go to canvas", "go to the canvas", "focus the board", "focus board"],
  ],
  [
    { kind: "goTo", region: "commands" },
    [
      "go to the command box",
      "go to command box",
      "go to the commands",
      "go to commands",
      "focus the command box",
      "focus command box",
    ],
  ],
  [
    { kind: "goTo", region: "topBar" },
    ["go to the top bar", "go to top bar", "go to the top", "focus the top bar", "focus top bar"],
  ],
  [
    { kind: "colorSlots", action: "edit" },
    [
      "change color",
      "change colour",
      "change the color",
      "change the chosen color",
      "edit colors",
      "edit colours",
      "edit the colors",
      "change colors",
    ],
  ],
  [
    { kind: "colorSlots", action: "reset" },
    ["reset colors", "reset colours", "reset the colors", "put the colors back", "restore the colors"],
  ],
  [{ kind: "zoom", how: "in" }, ["zoom in"]],
  [{ kind: "zoom", how: "out" }, ["zoom out"]],
  [
    { kind: "zoom", how: "fit" },
    ["zoom to fit", "fit", "fit to screen", "fit everything", "show everything", "show all", "show the whole board"],
  ],
  [
    { kind: "zoom", how: "reset" },
    ["reset zoom", "reset the zoom", "actual size", "zoom to 100", "zoom to 100%", "zoom to 100 percent"],
  ],
  [
    { kind: "select", target: { by: "next" } },
    ["next", "next one", "next object", "select next", "select the next one", "select the next object"],
  ],
  [
    { kind: "select", target: { by: "previous" } },
    [
      "previous",
      "previous one",
      "previous object",
      "select previous",
      "select the previous one",
      "select the previous object",
    ],
  ],
  [{ kind: "select", target: { by: "all" } }, ["select all", "select everything"]],
  [
    { kind: "select", target: { by: "none" } },
    [
      "select none",
      "select nothing",
      "deselect",
      "deselect all",
      "deselect everything",
      "unselect",
      "unselect all",
      "clear selection",
      "clear the selection",
    ],
  ],
  [
    { kind: "edit", target: null },
    ["edit", "edit this", "edit that", "edit it", "edit selected", "edit the selection", "change this", "change it"],
  ],
  [{ kind: "addGraph", latex: "" }, ["plot", "plot a graph"]],
]);

const VERB = String.raw`(?:add|new|insert|create|make|draw|put)`;
const ARTICLE = String.raw`(?:\s+(?:an?|the|another|some))?`;
/** What follows the command words: "add equation, x squared" or "add equation x squared". */
const REST = String.raw`(?:\s*[,:]?\s+(.*))?`;

const SHAPE_PATTERN = new RegExp(
  String.raw`^${VERB}${ARTICLE}\s+(rectangle|square|box|oval|circle|ellipse|diamond)$`,
  "i",
);
const SHAPES: Record<string, ShapeWord> = {
  rectangle: "rectangle",
  square: "rectangle",
  box: "rectangle",
  oval: "ellipse",
  circle: "ellipse",
  ellipse: "ellipse",
  diamond: "diamond",
};
const EQUATION_PATTERN = new RegExp(String.raw`^(?:${VERB}|write)${ARTICLE}\s+(?:equation|formula)${REST}$`, "i");
const GRAPH_PATTERN = new RegExp(String.raw`^${VERB}${ARTICLE}\s+graph(?:\s+(?:of|for))?${REST}$`, "i");
const PLOT_PATTERN = /^(?:plot|graph)(?:\s+(?:the\s+)?(?:function|equation|line|curve))?\s*[,:]?\s+(.+)$/i;
const TEXT_PATTERN = new RegExp(String.raw`^(?:${VERB}|write)${ARTICLE}\s+text(?:\s+box)?${REST}$`, "i");
/** The colors of a sticky note, as said. */
const NOTE_COLOR_WORDS = NOTE_COLORS.join("|");
/** "add a note", "new yellow sticky note", "add a pink note: check my work". */
const NOTE_PATTERN = new RegExp(
  String.raw`^(?:${VERB}|write)${ARTICLE}\s+(?:(${NOTE_COLOR_WORDS})\s+)?(?:sticky\s+)?note${REST}$`,
  "i",
);
/** "make the note pink", "make this sticky note blue", "note color green", "change the note color to orange". */
const NOTE_COLOR_PATTERN = new RegExp(
  String.raw`^(?:(?:make|turn|color|colour|change|set)\s+(?:(?:the|this|that|my)\s+)?(?:sticky\s+)?note(?:'s)?\s+(?:colou?r\s+)?(?:to\s+)?|(?:sticky\s+)?note\s+colou?r\s*(?:to\s+)?)(${NOTE_COLOR_WORDS})$`,
  "i",
);
/** "add a sticker well done", "add a good effort sticker", "well done sticker", "add a sticker". */
const STICKER_SAID = STICKER_KINDS.map((k) => STICKER_WORDS[k].toLowerCase()).join("|");
const STICKER_PATTERN = new RegExp(
  String.raw`^(?:${VERB}${ARTICLE}\s+)?(?:(?:(${STICKER_SAID})\s+sticker)|(?:sticker(?::|\s+that\s+says)?(?:\s+(${STICKER_SAID}))?))$`,
  "i",
);
/**
 * "make it red", "make this blue", "color it dark green", "change the color to purple" (owner follow-up, 17 December
 * 2026): the selected objects take that color. "make it" is only a color command when the words after it name one
 * ("make it square" is something else); "color it" and "change the color to" are always color commands, so a color
 * the app doesn't know is answered politely.
 */
const MAKE_COLOR_PATTERN =
  /^(?:make|turn|paint)\s+(?:it|this|that|them|these|those|the selection|the selected \w+)\s+(?:the\s+colou?r\s+)?(?:to\s+)?([a-z]+(?: [a-z]+)?)$/i;
const SAY_COLOR_PATTERN =
  /^(?:(?:color|colour|paint)\s+(?:it|this|that|them|these|those|the selection)\s+(?:in\s+)?|(?:change|set|switch)\s+(?:the\s+|its\s+|their\s+)?colou?r\s+(?:to|as)\s+)(?:the\s+colou?r\s+)?([a-z]+(?: [a-z]+)?)$/i;

/** The color named in "make it red" or "color it dark green" (as said, lowercase), or null when it isn't one of those. */
export function colorCommandName(text: string): string | null {
  const said = SAY_COLOR_PATTERN.exec(text);
  if (said) return said[1]!.toLowerCase();
  const made = MAKE_COLOR_PATTERN.exec(text);
  return made && colorByName(made[1]!) ? made[1]!.toLowerCase() : null;
}

/** What each tool is called when said. Several words can name one tool; a longer name is tried first. */
const TOOL_NAMES: Record<string, AppTool> = {
  select: "select",
  selection: "select",
  pointer: "select",
  cursor: "select",
  move: "hand",
  hand: "hand",
  pan: "hand",
  rectangle: "rectangle",
  box: "rectangle",
  diamond: "diamond",
  oval: "ellipse",
  circle: "ellipse",
  ellipse: "ellipse",
  arrow: "arrow",
  line: "line",
  pen: "freehand",
  pencil: "freehand",
  freehand: "freehand",
  drawing: "freehand",
  highlighter: "highlighter",
  highlight: "highlighter",
  marker: "highlighter",
  text: "text",
  note: "note",
  "sticky note": "note",
  formula: "formula",
  math: "formula",
  equation: "formula",
  graph: "graph",
  "number line": "numberLine",
  geometry: "geometry",
  table: "table",
  "grid math": "gridMath",
  "math grid": "gridMath",
  "grid boxes": "gridMath",
  eraser: "eraser",
  rubber: "eraser",
};

/** "pen tool", "the select tool", "choose the eraser tool": the word "tool" says it is not an object's name. */
const TOOL_PATTERN = /^(?:(?:use|choose|select|pick|switch to|change to|get|go to)\s+)?(?:the\s+)?(.+?)\s+tool$/i;
/** "use the pen", "switch to the highlighter": these verbs never mean an object, so "tool" can be left off. */
const USE_PATTERN = /^(?:use|switch to|change to|grab|pick up)\s+(?:the\s+)?(.+)$/i;
/** "press undo", "click the delete button": a button by its name. */
const PRESS_PATTERN = /^(?:press|click|tap|push)\s+(?:the\s+)?(.+?)(?:\s+button)?$/i;

/** The tool a name says ("the pen", "number line"), or null. */
export function toolNamed(words: string): AppTool | null {
  const name = words
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .replace(/^the\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return TOOL_NAMES[name] ?? null;
}

const SET_PATTERN =
  /^(?:set|make|change|put)\s+(?:the\s+)?(?:slider\s+)?(.+?)\s+(?:to be|to|equal to|equals|=)\s+(.+)$/i;
const SELECT_PATTERN = /^(?:select|choose|pick|go to|find)\s+(.+)$/i;
/** "link to graph 2", "link it to the second graph": the graph is named. */
const LINK_TO_PATTERN =
  /^link\s+(?:(?:it|this|the\s+\w+|function|equation|table)\s+)?to\s+(?:(?:the|a)\s+)?(\S+(?:\s+\S+)?)$/i;
/** Two attachment points said by name: "connect equation 1 to graph 1", "plot table 1 column y on graph 1". */
const CONNECT_PATTERN = /^connect\s+(?:the\s+)?(.+?)\s+to\s+(?:the\s+)?(.+)$/i;
const PLOT_ON_PATTERN = /^plot\s+(?:the\s+)?(.+?\bcolumn\b.+?)\s+on\s+(?:the\s+)?(.+)$/i;
const DISCONNECT_PATTERN = /^disconnect\s+(?:the\s+)?(.+)$/i;
const PLAY_PATTERN = /^(?:play|listen to)\s+(.+)$/i;
const EDIT_PATTERN = /^(?:edit|change|open)\s+(.+)$/i;
const SOLVE_PATTERN = /^solve\s+(.+?)(?:\s+step by step)?$/i;

type BoardParse =
  | { readonly command: BoardCommand }
  | { readonly math: "addEquation" | "addGraph" | "plot"; readonly words: string }
  | { readonly error: string }
  | null;

/** A number said as math ("negative 2", "one half", "2.5"), or null. */
export function spokenNumber(words: string): number | null {
  const math = spokenToLatex(words);
  if (!math.ok) return null;
  const t = math.latex.replace(/\\left|\\right|\s/g, "");
  const fraction = /^(-?)\\frac\{(\d+(?:\.\d+)?)\}\{(\d+(?:\.\d+)?)\}$/.exec(t);
  if (fraction) {
    const value = Number(fraction[2]) / Number(fraction[3]);
    return Number.isFinite(value) ? (fraction[1] ? -value : value) : null;
  }
  return /^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) : null;
}

/** A single letter said as math ("m", "bee", "capital a"), or null. */
function spokenLetter(words: string): string | null {
  const math = spokenToLatex(words);
  return math.ok && /^[a-zA-Z]$/.test(math.latex) ? math.latex : null;
}

const TILE_COUNT_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  to: 2,
  too: 2,
  three: 3,
  four: 4,
  for: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
/** "add two x tiles", "remove a negative x squared tile", "add three negative ones": see `parseTiles`. */
const TILES_PATTERN =
  /^(add|put|place|get|remove|take away|take off|subtract)\s+(?:(\d+|an?|one|two|to|too|three|four|for|five|six|seven|eight|nine|ten|eleven|twelve)\s+)?(?:(negative|minus|positive|plus)\s+)?(x\s*(?:squared|square|2|two)|ex\s+squared|x|ex|ones?|1|units?)(?:\s+(tiles?))?(?:\s+(?:to|from|on|in)\s+(?:the\s+)?(both sides|each side|left side|right side|left|right))?$/i;
const NO_KIND_PATTERN = /^(?:remove|take away|take off)\s+(?:(?:an?|one|\d+)\s+)?(?:negative\s+|positive\s+)?tiles?$/i;

function parseTiles(text: string): BoardParse {
  const m = TILES_PATTERN.exec(text);
  if (!m) {
    return NO_KIND_PATTERN.test(text)
      ? { error: "Say which tile to take away, like “remove an x tile” or “remove two negative ones”." }
      : null;
  }
  const kindWord = m[4]!.toLowerCase().replace(/\s+/g, " ");
  const tile: TileKind = /^(?:x ?(?:squared|square|2|two)|ex squared)$/.test(kindWord)
    ? "xx"
    : /^(?:x|ex)$/.test(kindWord)
      ? "x"
      : "one";
  const sign = m[3] && /^(?:negative|minus)$/i.test(m[3]) ? "negative" : "positive";
  // "add one x tile": "one" is how many. Without the word "tile", only a signed "ones" is clearly about tiles.
  if (!m[5] && !(m[3] && tile === "one")) return null;
  const sideWord = m[6]?.toLowerCase();
  const side =
    sideWord === undefined
      ? undefined
      : /^(?:both|each)/.test(sideWord)
        ? "both"
        : sideWord.startsWith("left")
          ? "left"
          : "right";
  const said = m[2]?.toLowerCase();
  const count = said === undefined ? 1 : /^\d+$/.test(said) ? Number(said) : TILE_COUNT_WORDS[said]!;
  const change = /^(?:add|put|place|get)$/i.test(m[1]!) ? "add" : "remove";
  return { command: { kind: "changeTiles", change, tile, sign, count, ...(side ? { side } : {}) } };
}

const XBOX_MAKE = /^(?:(?:add|make|new|create|draw)\s+(?:an?\s+)?)?(?:x|ex)[- ]?box(?:\s+(?:for|of|with)\s+(.+))?$/i;
const XBOX_SET =
  /^(?:x|ex)[- ]?box\s+(product|top|sum|bottom|left|right|first|second|factors?)\s*(?:is|are|to|equals|=)?\s*(.+)$/i;

const XBOX_STEP =
  /^(?:x|ex)[- ]?box\s+(product|top|sum|bottom|left|right|first|second)\s+(add|take(?:\s+away)?)\s*(.*)$/i;
const XBOX_SIDES = {
  product: "top",
  top: "top",
  sum: "bottom",
  bottom: "bottom",
  left: "left",
  first: "left",
  right: "right",
  second: "right",
} as const;

/** "calculate 3 times 4", "compute the sine of 30 degrees", "what is 5 factorial" (the last needs a number or a sum). */
const CALCULATE = /^(?:calculate|compute|work\s+out|calculator)\s+(.+)$/i;
const WHAT_IS = /^(?:what\s+is|what's|how\s+much\s+is)\s+(.+)$/i;
function parseCalculate(text: string): BoardParse {
  let m = CALCULATE.exec(text);
  const loose = !m;
  if (!m) m = WHAT_IS.exec(text);
  if (!m) return null;
  const { expr, angle } = wordsToExpression(m[1]!);
  // "what is a circle" and "what is the intercept it is 3" are not sums: all of it must be numbers and operations.
  if (loose && !/^(?:[0-9\s.+×÷^!%()π√-]|\b(?:sin|cos|tan|asin|acos|atan|ln|log|abs|ans|e)\b)+$/.test(expr))
    return null;
  if (!expr) return null;
  return { command: { kind: "calculate", expr, ...(angle ? { angle } : {}) } };
}

function parseXbox(text: string): BoardParse {
  let m = XBOX_MAKE.exec(text);
  if (m) {
    const words = m[1]?.trim() ?? "";
    if (!words) return { command: { kind: "xboxMake", latex: "" } };
    const math = spokenToLatex(words);
    return math.ok
      ? { command: { kind: "xboxMake", latex: math.latex } }
      : { error: `Couldn't read “${words}” as math: ${math.error}. Try again, or select an equation first.` };
  }
  m = XBOX_STEP.exec(text);
  if (m) {
    const said = m[3]!.trim();
    const n = said ? spokenNumber(said) : 1;
    if (n === null || n <= 0 || !Number.isInteger(n))
      return { error: "Say how many, like “x box top add 1”, or leave it out for one." };
    return {
      command: {
        kind: "xboxStep",
        box: XBOX_SIDES[m[1]!.toLowerCase() as keyof typeof XBOX_SIDES],
        by: /^add$/i.test(m[2]!) ? n : -n,
      },
    };
  }
  m = XBOX_SET.exec(text);
  if (!m) return null;
  const which = m[1]!.toLowerCase();
  const box =
    which === "product" || which === "top"
      ? "top"
      : which === "sum" || which === "bottom"
        ? "bottom"
        : which === "left" || which === "first"
          ? "left"
          : which === "right" || which === "second"
            ? "right"
            : "factors";
  const parts = m[2]!.split(/\s+and\s+/i);
  const values = parts.map((p) => spokenNumber(p.trim()));
  if (values.some((v) => v === null) || (box === "factors" ? values.length !== 2 : values.length !== 1))
    return {
      error:
        box === "factors" ? "Say two numbers, like “x box factors 2 and 3”." : `Say a number, like “x box ${which} 6”.`,
    };
  return { command: { kind: "xboxSet", box, values: values as number[] } };
}

/** "go to page 3", "page three", "open page 2": a page by its number. */
const PAGE_NUMBER_PATTERN = /^(?:(?:go to|show|open|turn to|switch to|jump to)\s+)?page\s+(.+)$/i;
/** "rename this page to Warm-up", "name the page Warm-up", "call this page Warm-up". */
const PAGE_NAME_PATTERN = /^(?:rename|name|call|title)\s+(?:this|the(?: current)?)\s+page(?:\s+(?:to|as))?\s+(.+)$/i;

/** "rename page 2 to Warm-up", "name page two as Exit ticket": a page by its number. */
const PAGE_NUMBER_NAME_PATTERN = /^(?:rename|name|call|title)\s+page\s+(\S+)\s+(?:to|as)\s+(.+)$/i;

/** "open the glossary", "glossary". */
const GLOSSARY_OPEN_PATTERN =
  /^(?:(?:open|show|go to|show me)\s+)?(?:the\s+)?(?:math\s+)?(?:glossary|dictionary of math words)$/i;
/** "what is a coefficient", "what's slope", "what does vertex mean", "define the root", "look up factor". */
const GLOSSARY_WORD_PATTERN =
  /^(?:what(?:'s|s|\s+is|\s+are)\s+(?:an?\s+)?|what\s+does\s+(?:an?\s+)?|define\s+(?:the\s+word\s+|an?\s+|the\s+)?|look\s+up\s+(?:an?\s+|the\s+)?|what\s+is\s+the\s+meaning\s+of\s+(?:an?\s+|the\s+)?)(.+?)(?:\s+mean)?$/i;

/** "add a glossary card", "new glossary card for slope", "add a glossary card about the vertex". */
const GLOSSARY_CARD_ADD_PATTERN =
  /^(?:add|new|create|make|put|insert)\s+(?:(?:a|an|the)\s+)?(?:new\s+)?glossary\s+card(?:\s+(?:for|of|about|on|with)\s+(?:the\s+)?(?:word\s+)?(.+))?$/i;
/** "change the word", "change the card's word to slope", "change the glossary card to slope". */
const GLOSSARY_CARD_WORD_PATTERN =
  /^(?:(?:change|set|switch)\s+(?:the\s+|this\s+)?(?:glossary\s+)?(?:card(?:'s)?\s+)?word(?:\s+(?:to|for)\s+(?:the\s+)?(.+))?|(?:change|switch)\s+(?:the\s+|this\s+)?glossary\s+card\s+to\s+(?:the\s+)?(.+))$/i;
/** "make the glossary card bold", "card italic". */
const GLOSSARY_CARD_FORMAT_PATTERN =
  /^(?:(?:make|set|turn)\s+(?:the\s+|this\s+)?(?:glossary\s+)?card\s+|(?:glossary\s+)?card\s+)(bold|italic|underlined?)$/i;

function parseGlossaryCard(text: string): BoardParse {
  let m = GLOSSARY_CARD_ADD_PATTERN.exec(text);
  if (m) return { command: { kind: "addGlossaryCard", word: m[1]?.trim() ?? "" } };
  m = GLOSSARY_CARD_WORD_PATTERN.exec(text);
  if (m) return { command: { kind: "glossaryCardWord", word: (m[1] ?? m[2] ?? "").trim() } };
  m = GLOSSARY_CARD_FORMAT_PATTERN.exec(text);
  if (m) {
    const said = m[1]!.toLowerCase();
    return {
      command: {
        kind: "glossaryCardFormat",
        format: said.startsWith("underline") ? "underline" : (said as "bold" | "italic"),
      },
    };
  }
  return null;
}

/** Only a word the glossary has is a glossary question, so “what is the answer” and dictation are left alone. */
function parseGlossary(text: string): BoardParse {
  if (GLOSSARY_OPEN_PATTERN.test(text)) return { command: { kind: "glossary", word: "" } };
  const m = GLOSSARY_WORD_PATTERN.exec(text);
  const entry = m ? glossaryEntry(m[1]!) : undefined;
  return entry ? { command: { kind: "glossary", word: entry.word } } : null;
}

function parsePage(text: string): BoardParse {
  let m = PAGE_NAME_PATTERN.exec(text);
  if (m) return { command: { kind: "renamePage", name: m[1]!.trim() } };
  m = PAGE_NUMBER_NAME_PATTERN.exec(text);
  if (m) {
    const place = spokenNumber(m[1]!.trim());
    if (place !== null && Number.isInteger(place) && place >= 1)
      return { command: { kind: "renamePage", name: m[2]!.trim(), page: place } };
  }
  m = PAGE_NUMBER_PATTERN.exec(text);
  if (!m) return null;
  const number = spokenNumber(m[1]!.trim());
  if (number === null || !Number.isInteger(number)) return null;
  return { command: { kind: "page", to: number } };
}

/** "new page with graph paper", "add a page from the Frayer model template". */
const TEMPLATE_PAGE_PATTERN = /^(?:new|add(?: a)?(?: new)?|make(?: a)?(?: new)?) page (?:with|from|using) (.+)$/i;
/** "add graph paper", "add the Frayer model template", "put a number line template on the background". */
const TEMPLATE_PATTERN =
  /^(?:add|put|use|make)(?: a| an| the)? (.+?)(?: template)?(?: on the background| to the background| behind)?$/i;

function parseTemplate(text: string): BoardParse {
  let m = TEMPLATE_PAGE_PATTERN.exec(text);
  let id = m ? templateNamed(m[1]!) : null;
  if (id) return { command: { kind: "template", id, newPage: true } };
  m = TEMPLATE_PATTERN.exec(text);
  id = m ? templateNamed(m[1]!) : null;
  // A bare "add a number line" is the tool's, so a number line needs the word template or the background.
  const plain = id === "numberLine" || id === "coordinatePlane";
  if (id && (!plain || /template|background|behind/i.test(text)))
    return { command: { kind: "template", id, newPage: false } };
  return null;
}

const SPLIT_PATTERN =
  /^(?:split|share|divide)(?:\s+(?:the\s+)?tiles)?\s+(?:in|into|between)\s+(\d+|two|to|too|three|four|for|five|six|seven|eight|nine|ten)\s+(?:equal\s+)?groups?$/i;

function parseBoard(text: string): BoardParse {
  if (!text) return null;
  const fixed = BOARD_PHRASES.get(asPhrase(text));
  if (fixed) return { command: fixed };
  const page = parsePage(text);
  if (page) return page;
  const glossaryCard = parseGlossaryCard(text);
  if (glossaryCard) return glossaryCard;
  const glossary = parseGlossary(text);
  if (glossary) return glossary;
  const template = parseTemplate(text);
  if (template) return template;
  const xbox = parseXbox(text);
  if (xbox) return xbox;
  const calculation = parseCalculate(text);
  if (calculation) return calculation;
  const split = SPLIT_PATTERN.exec(text);
  if (split) {
    const said = split[1]!.toLowerCase();
    return { command: { kind: "tilesSplit", groups: /^\d+$/.test(said) ? Number(said) : TILE_COUNT_WORDS[said]! } };
  }
  const tiles = parseTiles(text);
  if (tiles) return tiles;

  // A tool by name and a button to press come first: "graph tool" is not "graph" and then something to plot.
  let m = PRESS_PATTERN.exec(text);
  if (m) return { command: { kind: "press", name: m[1]!.trim() } };
  // "grid math" alone (or "start grid math") chooses the tool: nothing else is called that.
  if (/^(?:start |open |begin )?(?:the )?(?:grid math|math grid)$/i.test(text.trim()))
    return { command: { kind: "tool", tool: "gridMath" } };
  m = TOOL_PATTERN.exec(text) ?? USE_PATTERN.exec(text);
  const tool = m ? toolNamed(m[1]!) : null;
  if (tool) return { command: { kind: "tool", tool } };

  m = NOTE_COLOR_PATTERN.exec(text);
  if (m) return { command: { kind: "noteColor", color: m[1]!.toLowerCase() as NoteColor } };
  const colored = colorCommandName(text);
  if (colored) return { command: { kind: "color", name: colored } };
  m = STICKER_PATTERN.exec(text);
  if (m) {
    const said = (m[1] ?? m[2])?.toLowerCase();
    const sticker = STICKER_KINDS.find((k) => STICKER_WORDS[k].toLowerCase() === said);
    return { command: { kind: "addSticker", ...(sticker ? { sticker } : {}) } };
  }
  m = NOTE_PATTERN.exec(text);
  if (m) {
    const color = m[1]?.toLowerCase() as NoteColor | undefined;
    return { command: { kind: "addNote", words: m[2]?.trim() ?? "", ...(color ? { color } : {}) } };
  }
  m = SHAPE_PATTERN.exec(text);
  if (m) return { command: { kind: "addShape", shape: SHAPES[m[1]!.toLowerCase()]! } };
  m = EQUATION_PATTERN.exec(text);
  if (m) return { math: "addEquation", words: m[1]?.trim() ?? "" };
  m = GRAPH_PATTERN.exec(text);
  if (m) return { math: "addGraph", words: m[1]?.trim() ?? "" };
  m = TEXT_PATTERN.exec(text);
  if (m) {
    const words = m[1]?.trim() ?? "";
    return words
      ? { command: { kind: "addText", words } }
      : { error: "Say the words straight after “add text”, like “add text the slope is 2”." };
  }
  m = CONNECT_PATTERN.exec(text);
  if (m && !/^(?:it|this|that)$/i.test(m[1]!.trim()))
    return { command: { kind: "connect", from: m[1]!.trim(), to: m[2]!.trim() } };
  m = PLOT_ON_PATTERN.exec(text);
  if (m) return { command: { kind: "connect", from: m[1]!.trim(), to: m[2]!.trim() } };
  m = DISCONNECT_PATTERN.exec(text);
  if (m && !/^(?:it|this|that)$/i.test(m[1]!.trim())) return { command: { kind: "disconnect", what: m[1]!.trim() } };
  m = PLOT_PATTERN.exec(text);
  if (m) {
    // "graph 2" names a graph; it isn't plotting y = 2.
    if (/^graph\s/i.test(text) && spokenNumber(m[1]!) !== null)
      return { command: { kind: "select", target: { by: "name", name: text } } };
    return { math: "plot", words: m[1]!.trim() };
  }

  m = SET_PATTERN.exec(text);
  const name = m ? spokenLetter(m[1]!) : null;
  if (m && name) {
    const value = spokenNumber(m[2]!);
    return value === null
      ? { error: `“${m[2]}” isn't a number, so ${name} wasn't changed.` }
      : { command: { kind: "setParameter", name, value } };
  }

  m = SELECT_PATTERN.exec(text);
  if (m) return { command: { kind: "select", target: { by: "name", name: m[1]!.trim() } } };
  m = LINK_TO_PATTERN.exec(text);
  if (m && /\bgraph\b/i.test(m[1]!) && m[1]!.trim().split(/\s+/).length > 1)
    return { command: { kind: "linkGraph", graph: m[1]!.trim() } };
  m = PLAY_PATTERN.exec(text);
  if (m) return { command: { kind: "play", target: { by: "name", name: m[1]!.trim() } } };
  m = SOLVE_PATTERN.exec(text);
  if (m) return { command: { kind: "solve", target: { by: "name", name: m[1]!.trim() } } };
  m = EDIT_PATTERN.exec(text);
  if (m) return { command: { kind: "edit", target: { by: "name", name: m[1]!.trim() } } };
  return null;
}

/**
 * Reads what was said on the board (no field open) as a command. The
 * recognizer's guesses are tried best first, so a near miss ("undue") can
 * still land, and math in a command uses the first guess that reads as math.
 * Null when no guess is a command: the words are dictation.
 */
export function boardCommand(alternatives: readonly string[]): Resolved<BoardCommand> | null {
  let failed: Resolved<BoardCommand> | null = null;
  for (const { heard, repaired } of withAddRepairs(alternatives)) {
    const parsed = parseBoard(cleanUtterance(heard));
    if (!parsed) continue;
    // A repaired "add" only counts for adding an object, never for dictating math or an error about it.
    if (repaired && !("command" in parsed) && !("math" in parsed && !parsed.words)) continue;
    if ("command" in parsed) return { kind: "command", command: parsed.command, heard };
    if ("error" in parsed) {
      failed ??= { kind: "error", heard, message: parsed.error };
      continue;
    }
    if (!parsed.words) return { kind: "command", command: { kind: parsed.math, latex: "" }, heard };
    const math = spokenToLatex(parsed.words);
    if (math.ok) return { kind: "command", command: { kind: parsed.math, latex: math.latex }, heard };
    failed ??= {
      kind: "error",
      heard,
      message: `Couldn't read “${parsed.words}” as math: ${math.error}. Try again, or type it.`,
    };
  }
  return failed;
}

// ---------------------------------------------------------------- fields

const MATH_FIELD_PHRASES = table<FieldCommand>([
  [
    { kind: "done" },
    ["done", "i'm done", "im done", "all done", "finished", "finish", "that's it", "thats it", "enter"],
  ],
  [{ kind: "undo" }, ["undo", "undo that", "undo it", "scratch that", "delete that", "un do"]],
  [{ kind: "redo" }, ["redo", "redo that", "re do"]],
  [
    { kind: "clear" },
    [
      "clear",
      "clear it",
      "clear all",
      "clear everything",
      "clear the field",
      "start over",
      "erase it",
      "erase all",
      "erase everything",
      "delete all",
      "delete everything",
    ],
  ],
  [{ kind: "backspace" }, ["backspace", "back space", "delete"]],
  [
    { kind: "read" },
    ["read", "read it", "read this", "read that", "read it back", "read back", "read aloud", "read it aloud"],
  ],
  [{ kind: "stopReading" }, ["stop", "stop reading", "stop talking", "be quiet"]],
  [
    { kind: "whereAmI" },
    ["where am i", "where am i in the formula", "where is the cursor", "which part am i in", "what part am i in"],
  ],
  ...CHOOSE_ENTRIES,
  [{ kind: "move", how: "left" }, ["left", "move left", "go left", "cursor left", "one left", "back one"]],
  [{ kind: "move", how: "right" }, ["right", "move right", "go right", "cursor right", "one right", "forward one"]],
  [
    { kind: "move", how: "nextTerm" },
    ["next term", "next part", "skip ahead", "move to the next term", "go to the next term", "jump to the next term"],
  ],
  [
    { kind: "move", how: "previousTerm" },
    [
      "previous term",
      "last term",
      "previous part",
      "move to the previous term",
      "go to the previous term",
      "jump to the previous term",
    ],
  ],
  [
    { kind: "move", how: "outOfParent" },
    [
      "out of the fraction",
      "out of fraction",
      "exit the fraction",
      "leave the fraction",
      "get out of the fraction",
      "out of the exponent",
      "out of the power",
      "out of the root",
      "out of the square root",
      "out of the brackets",
      "out of the parentheses",
      "out of the denominator",
      "out of the numerator",
      "out of the bracket",
      "out of the parenthesis",
      "step out",
      "come out",
      "get out",
      "out",
    ],
  ],
  [
    { kind: "move", how: "start" },
    ["go to the start", "go to the beginning", "move to the start", "to the start", "start of the field"],
  ],
  [{ kind: "move", how: "end" }, ["go to the end", "move to the end", "to the end", "end of the field"]],
]);

const TEXT_FIELD_PHRASES = table<FieldCommand>([
  [{ kind: "undo" }, ["scratch that", "undo", "undo that", "delete that"]],
  [{ kind: "stopReading" }, ["stop reading"]],
]);

/** Reads what was said in a math or text field as one of that field's few commands, or null. */
export function fieldCommand(alternatives: readonly string[], field: "math" | "text"): Resolved<FieldCommand> | null {
  const phrases = field === "math" ? MATH_FIELD_PHRASES : TEXT_FIELD_PHRASES;
  for (const heard of alternatives) {
    const command = phrases.get(asPhrase(cleanUtterance(heard)));
    if (command) return { kind: "command", command, heard };
  }
  return null;
}

/**
 * "plot y equals x squared" said into a math field: the math without the
 * command word, since the field is already where math goes.
 */
export function withoutMathVerb(heard: string): string | null {
  const m = /^(?:plot|graph|type|write|add)\s+(.+)$/i.exec(cleanUtterance(heard));
  return m ? m[1]! : null;
}

// ---------------------------------------------------------------- the list

/** Every voice command, for the help list. */
export const VOICE_COMMANDS: { readonly where: string; readonly rows: readonly [string, string][] }[] = [
  {
    where: "On the board",
    rows: [
      ["“add equation” (or “add equation x squared plus 1”)", "Type an equation in the middle of the view"],
      [
        "“add a system of equations”",
        "Open two empty boxes under a brace, one above the other (also “add a system of functions”); solve it step by step, or link it to a graph to plot them all",
      ],
      [
        "“add a function to the system”, “delete a function from the system”",
        "Change the selected system of equations, one equation at a time",
      ],
      ["“plot y equals x squared”", "Add a function to the selected graph, or start a new graph with it"],
      ["“add graph”", "Start a new graph"],
      ["“I'm stuck”, “I'm not stuck”", "In class work: tell your teacher you need help, or take it back"],
      ["“hide marks”, “show marks”", "In class work: put your teacher's help and marks out of view, or back"],
      [
        "“add a note”, “add a yellow note”, “new sticky note”",
        "A sticky note in the middle of the view, open for typing (or with the words you say after it)",
      ],
      [
        "“make the note pink” (yellow, pink, blue, green, orange or purple)",
        "Change the color of the selected sticky note",
      ],
      [
        "“make it red”, “color it dark green”, “change the color to blue”",
        "Change the color of what is selected: a shape, line, arrow, pen stroke, text, a geometry object or the shape selected in it, or a sticky note (yellow, pink, blue, green, orange or purple)",
      ],
      ["“change color”, “edit colors”", "Open the palette for the chosen color, to change that place in the row"],
      ["“reset colors”", "Put every color place back to its original"],
      [
        "“next special point”, “previous special point”",
        "In a graph's sound explorer: jump to the next or previous intercept or turning point and hear and read it",
      ],
      [
        "“open the glossary”, “what is a coefficient”, “define slope”",
        "Open the glossary, on a word if you say one: its meaning, an example and a picture",
      ],
      [
        "“add a glossary card for slope”, “add a glossary card”",
        "A card on the board with a glossary word's meaning, an example and its picture; without a word, you choose one from a list",
      ],
      [
        "“change the word”, “change the word to vertex”, “make the card bold”",
        "Change the selected glossary card's word, or make its writing bold, italic or underlined",
      ],
      [
        "“add two x tiles”, “add a negative x squared tile”, “add three negative ones”",
        "Add algebra tiles to the selected set (or the board's one set, or a new set): 1, x or x squared, positive or negative",
      ],
      ["“remove an x tile”, “remove zero pairs”", "Take tiles away, or every positive and negative pair that cancel"],
      [
        "“make an equation mat”, “show the equation with tiles”",
        "An equation mat: the selected equation (or the board's one) as tiles on each side, or an empty mat",
      ],
      [
        "“make an area frame”, “put the x tile on the top edge”, “put the 1 tile on the left edge”",
        "An area frame to multiply: the factors along the top and left edges, the product inside",
      ],
      [
        "“add two x tiles to both sides”, “remove a negative one tile from both sides”, “split into 2 equal groups”",
        "Move on an equation mat; each move is checked so the answers stay the same. “To the left side” or “to the right side” sets the mat up",
      ],
      [
        "“make an x box”, “x box for x squared plus 5 x plus 6”",
        "A guided X-box for factoring: from the selected equation (or the board's one), or from the quadratic you say",
      ],
      [
        "“x box product 6”, “x box sum 5”, “x box factors 2 and 3”, “x box top add 1”, “x box left take away 1”, “x box hint”",
        "Fill in the X-box's boxes (each is checked), ask for a hint, or “write the factored form”",
      ],
      ["“write the mat as an equation”", "Write the mat as an equation, changing the linked one or adding one"],
      ["“add text” and the words", "A new text box with those words"],
      ["“add rectangle”, “add circle”, “add diamond”", "A new shape in the middle of the view"],
      ["“select graph 1”, “select the equation”", "Select something by its name or kind"],
      [
        "“pen tool”, “highlighter tool”, “use the eraser”, “graph tool”",
        "Choose a tool by its name: select, move, rectangle, diamond, oval, arrow, line, pen, highlighter, text, formula, graph, number line, geometry, table, eraser",
      ],
      [
        "“press undo”, “press delete”, “press more”",
        "Press any button in the tool dock or the bar over what's selected, by its name",
      ],
      ["“next”, “previous”, “select all”, “deselect”", "Move or change the selection"],
      ["“edit” (or “edit graph 1”)", "Edit what's selected"],
      ["“set m to 2”", "Set a slider on the selected graph"],
      [
        "“go to the toolbar”, “go to the command box”, “go to the top bar”, “go to the board”",
        "Move the keyboard focus to that part of the screen (F6 steps through them all)",
      ],
      ["“make it square”", "Square the selected graph, so circles look round"],
      [
        "“link to graph” (or “link to graph 2” when there are several, or “unlink from graph”)",
        "With an equation and a graph selected, or a table and a graph, the graph follows the equation or plots the table; with only the equation or table selected, it links to the board's one graph",
      ],
      [
        "“move points” (or “interactive mode”)",
        "Open the selected graph in Interactive graphing, to place points, lines and shading by dragging",
      ],
      [
        "“next page”, “previous page”, “go to page 3”, “first page”, “last page”",
        "Go to another page of the board (each is read aloud as you arrive)",
      ],
      ["“add a page”, “rename this page to Warm-up”, “delete this page”", "Add, name or delete a page"],
      [
        "“read the background”, “edit the background”, “lock the background”",
        "Say what the page's locked worksheet or template holds; a teacher unlocks it to change it, and locks it again",
      ],
      ["“add geometry”", "A new geometry object, opened in Geometry mode to add shapes"],
      ["“geometry mode”", "Open the selected geometry in Geometry mode, to add, move and reshape shapes"],
      [
        "“make it a number line”, “make it a graph”",
        "Show the selected graph as number lines, or on the coordinate plane",
      ],
      [
        "“solve this” (or “solve equation 1”)",
        "Solve the selected equation step by step: write each step, and it's checked",
      ],
      ["“read this”, “read the board”, “stop reading”", "Read aloud"],
      [
        "“play the graph” (or “play graph 2”)",
        "Hear the selected graph (or number line) from left to right: the higher it is, the higher the sound",
      ],
      ["“stop”", "Stop reading aloud or a graph's sound"],
      ["“delete this”", "Delete what's selected"],
      ["“undo”, “redo”", "Undo or redo the last change"],
      ["“zoom in”, “zoom out”, “zoom to fit”", "Change the view"],
      ["“what can I say”", "Show this list"],
      ["“close”", "Close an open dialog"],
    ],
  },
  {
    where: "Solving step by step",
    rows: [
      ["“hint”, “check it”, “take it back”, “done”", "Ask for a hint, check the line, take back the last one, or stop"],
      ["Any step, like “2x equals 4”", "Typed in the boxes, to check"],
      ["“factor”", "Writes the factored line of a quadratic in the boxes, ready to check"],
      ["“complete the square”", "Writes the next line of completing the square, one move at a time"],
      ["“use the quadratic formula”", "Writes the next line of the quadratic formula, one move at a time"],
      ["“square root both sides”", "Writes the line with both square roots, positive and negative"],
      ["“substitute” (a system of two equations)", "Writes the next substitution line, one move at a time"],
      ["“eliminate” (a system)", "Writes the next line of elimination: lines the numbers up, then adds or subtracts"],
      ["“multiply the first equation by 2”", "Writes the system with that equation multiplied (also “second”)"],
      ["“add the equations”, “subtract the equations”", "Writes the sum or difference in place of the second equation"],
    ],
  },
  {
    where: "In a math field",
    rows: [
      ["Any math, like “y equals 2 x plus 1”", "Typed at the cursor"],
      ["“done”", "Finish, like pressing Enter"],
      ["“plot y equals 3x” (editing a graph)", "Add it as another function"],
      ["“scratch that” or “undo”, “redo”", "Take back or redo the last change in the field"],
      ["“backspace”, “clear”", "Delete one thing, or everything in the field"],
      ["“read it back”", "Read the math aloud"],
      ["“left”, “right”", "Move the cursor one place"],
      [
        "“choose one”, “choose two”, … “choose five”",
        "Take that suggestion from the row above the big keyboard (the closing bracket, the next symbol, or the next step while solving). Needs the suggestions turned on in Settings",
      ],
      [
        "“next term”, “previous term”",
        "Move the cursor to just after the next + or − (or =), or back to the start of the term",
      ],
      ["“out of the fraction” (or the exponent, the root, the brackets)", "Move the cursor out of what it is in"],
    ],
  },
  {
    where: "In Interactive graphing",
    rows: [
      ["“add a closed point at 2, 3”, “open point at negative 1, 4”", "A point (on a number line, just one number)"],
      [
        "“add a line through 0, 2 and 2, 4” (or “at”), “add a dashed line through 0, 0 and 2, 2”",
        "A whole line through two points",
      ],
      ["“add a line between 0, 2 and 2, 4”, “add a segment from 1, 1 to 4, 3”", "A segment between two points"],
      [
        "“add a line with slope 2 and y-intercept 4”, “add a line through 1, 3 with slope negative one half”",
        "A line from its slope (said with digits or words, like “one half” or “2.5”)",
      ],
      ["“add the line y equals 2x plus 4”, “add a vertical line at x equals 3”", "A line from its equation"],
      ["“add a segment from negative 2 to 5”, “add an open ray from 3 going left”", "On a number line"],
      ["“shade above the line”, “shade below line 2”, “shade at 0, 5”", "Shade the region between lines"],
      ["“select tool”, “move and zoom”", "Choose a tool"],
      ["“undo”, “redo”, “read the graph”, “done”", "Undo, redo, read it aloud, or leave"],
    ],
  },
  {
    where: "In Geometry mode",
    rows: [
      ["“add a triangle”, “add a quadrilateral”, “add a pentagon”, “add a hexagon”", "A shape in the middle"],
      [
        "“add a 3 4 5 triangle”, “add a right triangle with legs 3 and 4”, “add a square with side 5”, “add a rectangle 4 by 6”, “add a regular hexagon with side 3”, “add a kite”",
        "A ready-made shape with whole-number sides, kept what it is",
      ],
      ["“more shapes”", "Open the list of ready-made shapes"],
      ["“polygon”", "Draw a polygon corner by corner with the arrow keys and Enter"],
      [
        "“reset the angles”, “reset the sides”, “make it regular”",
        "Make the selected shape's angles, or sides, the same (both: a regular polygon)",
      ],
      ["“snap to whole sides”", "Move the selected shape to the nearest one with whole-number sides"],
      ["“scale by 2”, “scale by one half”", "Make the selected shape bigger or smaller"],
      ["“free this shape”", "Let each corner of a kept shape move on its own"],
      [
        "“find the midpoint of AB”, “the perpendicular bisector of AB”, “bisect angle B”",
        "Construct it: it moves with the points it's made from",
      ],
      ["“a line through C parallel to AB”, “… perpendicular to AB”", "A line through a point"],
      ["“measure AC”, “measure angle ABC”", "Read a distance or an angle"],
      [
        "“rotate 90 degrees”, “turn it 45 degrees clockwise”, “reflect over the x axis”, “reflect across AB”, “flip it upside down”, “translate by 3, 2”",
        "Make a turned, flipped or slid copy of the selected shape",
      ],
      ["“show coordinates”, “use centimeters”, “no units”", "Write each point's coordinates; set the units"],
      ["“add a circle with radius 3”, “make the radius 4”", "A circle, or the selected circle's radius"],
      [
        "“show the centroid” (circumcenter, incenter, orthocenter), “draw the medians”, “draw the altitudes”, “draw squares on the sides”, “hide the medians”",
        "Draw a triangle's centers and lines, or take them off",
      ],
      ["“dilate by 2”, “dilate by one half from point A”", "A dilated copy of the selected shape"],
      ["“are they similar”, “compare them”", "Compare the two shapes selected"],
      ["“make side AB 5”, “set angle B to 90 degrees”", "Type a side's length or an angle: the shape changes to fit"],
      ["“show side lengths”, “hide the angles”", "Write measurements on the shapes, or take them off"],
      ["“whole number sides on”, “… off”", "Dragged corners snap to whole-number sides, or go anywhere"],
      ["“select tool”, “move and zoom”", "Choose a tool"],
      ["“undo”, “redo”, “read the shapes”, “done”", "Undo, redo, read them aloud, or leave"],
    ],
  },
  {
    where: "Solving step by step",
    rows: [
      ["The next step, like “2 x equals 4”", "Put in the step box (replacing what's there), to check"],
      ["“done” (in the step box), “check it”", "Check the step in the box"],
      ["“stop solving” (in the step box)", "Leave solving, where “done” would check the line"],
      [
        "“hint”, “give me a hint”, “I'm stuck”",
        "A hint, a bit more each time; the third puts the next step in the box",
      ],
      ["“take it back”", "Take back the last step"],
      ["“undo”, “redo”, “read the steps”, “done”", "Undo, redo, read the steps aloud, or leave"],
    ],
  },
  {
    where: "In a text box",
    rows: [
      ["Any words", "Typed at the cursor"],
      [
        "“comma”, “period”, “question mark”, “exclamation mark”",
        "Say the mark and it is typed, joined to the word before",
      ],
      ["“new line”, “new paragraph”", "Start a new line (or a blank line), with a capital after it"],
      ["“scratch that”", "Take back the words just said"],
    ],
  },
];
