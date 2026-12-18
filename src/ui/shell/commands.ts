import { NOTE_COLORS } from "../../doc/types";
import { TEMPLATES } from "../../doc/templates";
import { spokenToLatex } from "../../voice/spokenMath";
import { boardCommand, type BoardCommand } from "../../voice/commands";
import { TOOL_INFO, TOOLS, type AppTool } from "../tools";
import { WORKSPACES } from "./workspaces";

/** What only the shell can do, which voice has no words for. */
export type ShellAction =
  | "list"
  | "details"
  | "settings"
  | "fullscreen"
  | "shortcuts"
  | "textBigger"
  | "textSmaller"
  | "highContrast"
  | "simpleView"
  | "advancedView"
  | `workspace:${string}`;

/** What running a row does. A board command goes through the same runner as a spoken one. */
export type Run =
  | { readonly type: "board"; readonly command: BoardCommand; readonly heard: string }
  | { readonly type: "tool"; readonly tool: AppTool }
  | { readonly type: "shell"; readonly action: ShellAction }
  /** A way of solving a quadratic, typed as words while solving a line at a time. */
  | { readonly type: "solveMove"; readonly words: string }
  /** A suggestion above the big keyboard (Step M8), chosen by its number in the math box last typed in. */
  | { readonly type: "suggestion"; readonly n: number }
  /** Typed math: add it as an equation, and with `solve` start solving it step by step. */
  | { readonly type: "typedMath"; readonly latex: string; readonly solve: boolean };

export interface Suggestion {
  readonly id: string;
  /** What the row says, and its name. */
  readonly label: string;
  /** A short group name, shown at the row's end. */
  readonly kind: string;
  /** Extra words that find it ("sketch plot function" for Graph). */
  readonly words: string;
  readonly run: Run;
}

const board = (id: string, label: string, kind: string, words: string, command: BoardCommand): Suggestion => ({
  id,
  label,
  kind,
  words,
  run: { type: "board", command, heard: label },
});

const solveMove = (words: string, label: string, extra: string): Suggestion => ({
  id: `solve-${words.split(" ").join("-")}`,
  label,
  kind: "Math",
  words: `solving step quadratic ${extra}`,
  run: { type: "solveMove", words },
});

const SUGGESTION_WORDS = ["one", "two", "three", "four", "five"];
const suggestion = (n: number): Suggestion => ({
  id: `suggestion-${n}`,
  label: `Choose suggestion ${SUGGESTION_WORDS[n - 1]}`,
  kind: "Math",
  words: `${n} math prediction suggestions big keyboard next symbol bracket pick take`,
  run: { type: "suggestion", n },
});

const shell = (id: string, label: string, words: string, action: ShellAction): Suggestion => ({
  id,
  label,
  kind: "Screen",
  words,
  run: { type: "shell", action },
});

/** Words each tool is also found by. */
const TOOL_WORDS: Partial<Record<AppTool, string>> = {
  select: "pointer choose move objects",
  hand: "pan hand move around",
  freehand: "draw pencil write",
  highlighter: "highlight marker",
  formula: "math equation type",
  graph: "plot function chart",
  numberLine: "inequality",
  geometry: "shape triangle angle",
  table: "values grid",
  gridMath: "boxes grid terms signs line up dyslexia write math modmath",
  ellipse: "circle oval",
  eraser: "rub out remove",
};

/** Every row the box can suggest, in the order shown when nothing is typed. */
export function allSuggestions(): Suggestion[] {
  const tools = TOOLS.map<Suggestion>((tool) => ({
    id: `tool-${tool}`,
    label: `${TOOL_INFO[tool].label} tool`,
    kind: "Tool",
    words: `${TOOL_WORDS[tool] ?? ""} ${TOOL_INFO[tool].hint}`,
    run: { type: "tool", tool },
  }));
  return [
    board("add-equation", "Add an equation", "Add", "formula math type write", { kind: "addEquation", latex: "" }),
    board(
      "add-system",
      "Add a system of equations",
      "Add",
      "two equations simultaneous linear substitution elimination function system of functions brace several graph plot",
      { kind: "addSystem" },
    ),
    board("add-graph", "Add a graph", "Add", "plot function chart", { kind: "addGraph", latex: "" }),
    board("add-note", "Add a sticky note", "Add", "note sticky post-it reminder memo", { kind: "addNote", words: "" }),
    ...NOTE_COLORS.map((color) =>
      board(`note-${color}`, `Make the note ${color}`, "Edit", `sticky note color colour ${color}`, {
        kind: "noteColor",
        color,
      }),
    ),
    ...["black", "red", "orange", "yellow", "green", "blue", "purple", "pink", "brown", "gray"].map((name) =>
      board(`color-${name}`, `Make it ${name}`, "Edit", `color colour paint change the color to selected ${name}`, {
        kind: "color",
        name,
      }),
    ),
    board("add-glossary-card", "Add a glossary card", "Add", "glossary word definition meaning vocabulary card term", {
      kind: "addGlossaryCard",
      word: "",
    }),
    board("change-card-word", "Change the glossary card's word", "Edit", "glossary card word change definition", {
      kind: "glossaryCardWord",
      word: "",
    }),
    board("add-text", "Add text", "Add", "type write words", { kind: "addText", words: "" }),
    {
      id: "add-table",
      label: "Add a table",
      kind: "Add",
      words: "values grid rows columns",
      run: { type: "tool", tool: "table" },
    },
    board("page-add", "Add a page", "Add", "new page lesson worksheet", { kind: "addPage" }),
    board("page-next", "Next page", "Go", "forward turn lesson", { kind: "page", to: "next" }),
    board("page-previous", "Previous page", "Go", "back lesson", { kind: "page", to: "previous" }),
    board("page-first", "First page", "Go", "start lesson", { kind: "page", to: "first" }),
    board("page-last", "Last page", "Go", "end lesson", { kind: "page", to: "last" }),
    board("background-read", "Read the background", "Go", "worksheet template behind locked what is", {
      kind: "background",
      what: "read",
    }),
    board("background-unlock", "Edit the background", "Edit", "unlock worksheet template teacher", {
      kind: "background",
      what: "unlock",
    }),
    board("background-lock", "Lock the background", "Edit", "worksheet template teacher done stop editing", {
      kind: "background",
      what: "lock",
    }),
    ...TEMPLATES.flatMap((t) => [
      board(`template-${t.id}`, `Add the ${t.name} template`, "Add", `background worksheet teacher ${t.structure}`, {
        kind: "template",
        id: t.id,
        newPage: false,
      }),
      board(
        `template-page-${t.id}`,
        `New page with ${t.name.toLowerCase()}`,
        "Add",
        `background worksheet teacher ${t.structure}`,
        {
          kind: "template",
          id: t.id,
          newPage: true,
        },
      ),
    ]),
    board(
      "worksheet-import",
      "Bring in a worksheet (PDF or picture) as pages",
      "Add",
      "import pdf teacher file sheet",
      {
        kind: "importWorksheet",
      },
    ),
    board("print", "Print or save as PDF", "Go", "pdf paper save export board", { kind: "print", scope: null }),
    board("print-page", "Print this page", "Go", "pdf paper save export", { kind: "print", scope: "this" }),
    board("print-worksheet", "Print as a worksheet (students' work left out)", "Go", "pdf paper blank copies teacher", {
      kind: "print",
      scope: null,
      worksheet: true,
    }),
    board("print-all", "Print all pages", "Go", "pdf paper save export board lesson", { kind: "print", scope: "all" }),
    board("page-rename", "Rename this page", "Edit", "name title lesson", { kind: "renamePageDialog" }),
    board("page-delete", "Delete this page", "Edit", "remove lesson", { kind: "deletePage" }),
    board("add-calculator", "Add a calculator", "Add", "scientific calculator sine cosine square root", {
      kind: "addCalculator",
    }),
    board("calculator-clear", "Clear the calculator", "Edit", "calculator reset lines history", {
      kind: "calculatorClear",
    }),
    board("calculator-angle", "Calculator: switch degrees and radians", "Edit", "calculator sine cosine angle mode", {
      kind: "calculatorAngle",
    }),
    board("add-tiles", "Add algebra tiles", "Add", "x squared factoring zero pairs mat", { kind: "addTilesSet" }),
    board("tiles-mat", "Make an equation mat (tiles on each side)", "Edit", "equation algebra tiles solve balance", {
      kind: "tilesMat",
    }),
    board(
      "tiles-frame",
      "Make an area frame (multiply with tiles)",
      "Add",
      "area model multiply factor algebra tiles",
      {
        kind: "tilesFrame",
      },
    ),
    board("xbox-make", "Make an X-box to factor", "Edit", "quadratic factoring algebra", {
      kind: "xboxMake",
      latex: "",
    }),
    board("xbox-hint", "X-box hint", "Edit", "factoring quadratic next step help", { kind: "xboxHint" }),
    board("xbox-write", "Write the factored form from the X-box", "Edit", "factoring quadratic equation", {
      kind: "xboxWrite",
    }),
    board("tiles-write", "Write the mat as an equation", "Edit", "equation algebra tiles", { kind: "tilesWrite" }),
    board("tiles-split", "Split the mat into 2 equal groups", "Edit", "equation algebra tiles divide", {
      kind: "tilesSplit",
      groups: 2,
    }),
    board("tiles-zero-pairs", "Remove zero pairs (algebra tiles)", "Edit", "cancel positive negative tiles", {
      kind: "tilesZeroPairs",
    }),
    board("grid-boxes", "Put the equation in grid boxes", "Edit", "grid math terms signs write math boxes convert", {
      kind: "gridBoxes",
    }),
    board("grid-equation", "Make an equation from the grid boxes", "Edit", "grid math row convert write boxes", {
      kind: "gridEquation",
    }),
    board("add-geometry", "Add geometry", "Add", "shape triangle angle", { kind: "addGeometry" }),
    board("add-rectangle", "Add a rectangle", "Add", "shape box square", { kind: "addShape", shape: "rectangle" }),
    board("add-oval", "Add an oval", "Add", "shape circle ellipse", { kind: "addShape", shape: "ellipse" }),
    board("add-diamond", "Add a diamond", "Add", "shape", { kind: "addShape", shape: "diamond" }),
    board("solve", "Step by step on the equation", "Math", "solve solving simplify expression steps", {
      kind: "solve",
      target: null,
    }),
    solveMove("factor", "Factor (while solving)", "quadratic product brackets"),
    solveMove("complete the square", "Complete the square (while solving)", "quadratic perfect square"),
    solveMove("use the quadratic formula", "Use the quadratic formula (while solving)", "quadratic discriminant"),
    solveMove("substitute", "Substitute (while solving a system)", "system equations simultaneous"),
    solveMove("eliminate", "Eliminate (while solving a system)", "system equations elimination simultaneous"),
    solveMove("add the equations", "Add the equations (while solving a system)", "system elimination sum"),
    solveMove(
      "subtract the equations",
      "Subtract the equations (while solving a system)",
      "system elimination difference",
    ),
    solveMove("square root both sides", "Square root both sides (while solving)", "quadratic root plus minus"),
    ...[1, 2, 3, 4, 5].map(suggestion),
    board("edit", "Edit what's selected", "Edit", "change", { kind: "edit", target: null }),
    board("square", "Make the graph square", "Edit", "circles round aspect", { kind: "square" }),
    board("link-graph", "Link to graph", "Edit", "equation function table plot follow", { kind: "linkGraph" }),
    board("swap-table", "Swap rows and columns", "Edit", "flip transpose table values across down", {
      kind: "swapTable",
    }),
    board("unlink-graph", "Unlink from graph", "Edit", "equation function table", { kind: "unlinkGraph" }),
    board("press-move", "Press Move and resize", "Edit", "button bar nudge arrows bigger smaller press click", {
      kind: "press",
      name: "Move and resize",
    }),
    board("press-more", "Press More", "Edit", "button bar menu duplicate lock press click", {
      kind: "press",
      name: "More",
    }),
    board("play", "Play the graph's sound", "Listen", "hear audio sonify number line", { kind: "play", target: null }),
    board("read-selected", "Read the selection aloud", "Listen", "speak say hear", { kind: "read", what: "selection" }),
    board("read-board", "Read the board aloud", "Listen", "speak say hear everything", { kind: "read", what: "board" }),
    board("snap-grid-on", "Snap to grid on", "Look", "board grid snapping gridlines align objects", {
      kind: "snapToGrid",
      on: true,
    }),
    board("snap-grid-off", "Snap to grid off", "Look", "board grid snapping gridlines align objects off", {
      kind: "snapToGrid",
      on: false,
    }),
    board("color-terms-on", "Color the terms", "Look", "like terms color code equation tint", {
      kind: "colorTerms",
      on: true,
    }),
    board("color-terms-off", "Plain terms (no color-coding)", "Look", "like terms color code equation tint off", {
      kind: "colorTerms",
      on: false,
    }),
    board("connect-to", "Connect to…", "Edit", "wire link attach equation graph table column function", {
      kind: "connectDialog",
      mode: "connect",
    }),
    board("disconnect", "Disconnect…", "Edit", "wire unlink detach equation graph table column function", {
      kind: "connectDialog",
      mode: "disconnect",
    }),
    board("equations-show", "Show equations", "Look", "graph functions list connect attachment points", {
      kind: "showEquations",
      on: true,
    }),
    board("equations-hide", "Hide equations", "Look", "graph functions list connect attachment points", {
      kind: "showEquations",
      on: false,
    }),
    ...(["top", "right", "bottom", "left"] as const).map((side) =>
      board(`label-${side}`, `Move label to the ${side}`, "Look", "graph function equation label side move", {
        kind: "moveLabel",
        side,
      }),
    ),
    board("focus-start", "Focus on one problem", "View", "focus mode one at a time dim distraction", {
      kind: "focus",
      what: "start",
    }),
    board("focus-next", "Next problem", "View", "focus go on", { kind: "focus", what: "next" }),
    board("focus-previous", "Previous problem", "View", "focus go back", { kind: "focus", what: "previous" }),
    board("focus-end", "Exit focus mode", "View", "show everything all", { kind: "focus", what: "end" }),
    board("parts-start", "Read it in parts", "Listen", "one part at a time word problem sentence slowly", {
      kind: "parts",
      what: "start",
    }),
    board("parts-next", "Next part", "Listen", "sentence go on", { kind: "parts", what: "next" }),
    board("parts-previous", "Previous part", "Listen", "sentence go back", { kind: "parts", what: "previous" }),
    board("parts-again", "Say this part again", "Listen", "repeat sentence", { kind: "parts", what: "again" }),
    board("special-next", "Next special point", "Listen", "graph sound explorer intercept turning point vertex jump", {
      kind: "specialPoint",
      dir: "next",
    }),
    board(
      "special-previous",
      "Previous special point",
      "Listen",
      "graph sound explorer intercept turning point vertex jump",
      {
        kind: "specialPoint",
        dir: "previous",
      },
    ),
    board("glossary", "Glossary", "Screen", "words definitions meaning dictionary vocabulary", {
      kind: "glossary",
      word: "",
    }),
    board("braille", "Show it in braille", "Listen", "nemeth blind dots cells write", { kind: "braille" }),
    board("stop-reading", "Stop reading", "Listen", "quiet silence", { kind: "stopReading" }),
    board("undo", "Undo", "Edit", "back take back", { kind: "undo" }),
    board("redo", "Redo", "Edit", "again forward", { kind: "redo" }),
    board("delete", "Delete what's selected", "Edit", "remove erase", { kind: "delete" }),
    board("select-all", "Select everything", "Edit", "all", { kind: "select", target: { by: "all" } }),
    board("zoom-in", "Zoom in", "View", "bigger closer magnify", { kind: "zoom", how: "in" }),
    board("zoom-out", "Zoom out", "View", "smaller farther", { kind: "zoom", how: "out" }),
    board("zoom-fit", "Fit everything in view", "View", "zoom all", { kind: "zoom", how: "fit" }),
    board("zoom-reset", "Zoom to 100%", "View", "reset normal", { kind: "zoom", how: "reset" }),
    ...tools,
    shell("list", "Show or hide the list of the board", "outline objects", "list"),
    shell("details", "Show or hide the details", "properties inspector", "details"),
    shell("fullscreen", "Full screen", "maximize window", "fullscreen"),
    shell("text-bigger", "Make the text bigger", "font size larger aa", "textBigger"),
    shell("text-smaller", "Make the text smaller", "font size aa", "textSmaller"),
    shell("high-contrast", "High contrast on or off", "dark colors see aa theme", "highContrast"),
    shell("settings", "Settings", "preferences options", "settings"),
    shell("view-simple", "Simple view", "fewer buttons easy", "simpleView"),
    shell("view-advanced", "Advanced view", "all buttons more", "advancedView"),
    ...WORKSPACES.map((w) =>
      shell(`workspace-${w.id}`, `Workspace: ${w.label}`, "course class subject tools", `workspace:${w.id}`),
    ),
    board("help", "Keyboard shortcuts and what you can say", "Screen", "help keys voice commands", { kind: "help" }),
  ];
}

const tokens = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * The suggestions that match what was typed, best first. Every typed word must start a word of the row (or
 * be inside its label); rows whose label starts with the words come first, then rows where a word starts the
 * label, then the rest, each in the order given. Nothing typed: the first few, as a starting list.
 */
export function matchSuggestions(query: string, suggestions: readonly Suggestion[], limit = 8): Suggestion[] {
  const wanted = tokens(query);
  if (!wanted.length) return suggestions.slice(0, limit);
  const scored: { s: Suggestion; score: number; order: number }[] = [];
  suggestions.forEach((s, order) => {
    const label = tokens(s.label);
    const all = [...label, ...tokens(s.words), ...tokens(s.kind)];
    let score = 0;
    for (const w of wanted) {
      if (label[0]?.startsWith(w)) score += 3;
      else if (label.some((l) => l.startsWith(w))) score += 2;
      else if (all.some((a) => a.startsWith(w))) score += 1;
      else if (s.label.toLowerCase().includes(w)) score += 0.5;
      else return;
    }
    scored.push({ s, score, order });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((m) => m.s);
}

/** Typed math with minus signs, multiplication and division signs as LaTeX reads them. */
function toLatex(text: string): string {
  const latex = text
    .trim()
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "\\cdot ")
    .replace(/÷/g, "\\div ")
    .replace(/\s+/g, " ");
  // Between comparisons, "and" and "or" join them (y > 1 and y < 3): as the logic signs.
  return /[<>≤≥]/.test(latex) ? latex.replace(/\band\b/g, "\\land").replace(/\bor\b/g, "\\lor") : latex;
}

/**
 * Typed math: something with an equals sign, or an expression with numbers and operators, and no command words.
 * Returns it as LaTeX, or null when it reads as words.
 */
export function parseTypedMath(text: string): string | null {
  const t = text.trim();
  // Cases, typed as words: "y = x for x < 0 and 2 for x >= 0" (or "… and 3 otherwise").
  if (/\b(?:for|when|if)\b.*(?:\b(?:for|when|if)\b|\botherwise\s*$)/i.test(t)) {
    const cases = spokenToLatex(t);
    if (cases.ok) return cases.latex;
  }
  if (!t || /[a-z]{4,}/i.test(t.replace(/\\[a-z]+/gi, ""))) return null;
  if (!/[0-9a-z]/i.test(t) || !/^[0-9a-z\s+\-−–×÷*/^().,=<>≤≥·_{}\\]+$/i.test(t)) return null;
  if (!/[=+\-−–×÷*/^<>≤≥]/.test(t)) return null;
  return toLatex(t);
}

/** The rows made from the text itself, above the suggestions: "graph …", typed math, a command parsed as it was typed. */
export function rowsForText(text: string): Suggestion[] {
  const t = text.trim();
  if (!t) return [];
  const rows: Suggestion[] = [];
  const graph = /^(?:graph|plot)\s+(.+)$/i.exec(t);
  const graphLatex = graph ? parseTypedMath(graph[1]!) : null;
  if (graphLatex) {
    rows.push({
      id: "typed-graph",
      label: `Graph ${graph![1]!.trim()}`,
      kind: "Graph",
      words: "",
      run: { type: "board", command: { kind: "plot", latex: graphLatex }, heard: t },
    });
  }
  const latex = graph ? null : parseTypedMath(t);
  if (latex) {
    rows.push({
      id: "typed-equation",
      label: `Add the equation ${t}`,
      kind: "Math",
      words: "",
      run: { type: "typedMath", latex, solve: false },
    });
    {
      // Any math: an equation is solved step by step, an expression simplified.
      rows.push({
        id: "typed-solve",
        label: `Step by step on ${t}`,
        kind: "Math",
        words: "",
        run: { type: "typedMath", latex, solve: true },
      });
    }
  }
  if (!graphLatex && !latex) {
    const parsed = boardCommand([t]);
    if (parsed?.kind === "command") {
      rows.push({
        id: "typed-command",
        label: `Run “${t}”`,
        kind: "Command",
        words: "",
        run: { type: "board", command: parsed.command, heard: t },
      });
    }
  }
  return rows;
}

/** The rows to show for what's typed: its own rows first, then the matching suggestions without repeats. */
export function rowsFor(text: string, suggestions: readonly Suggestion[]): Suggestion[] {
  const own = rowsForText(text);
  const taken = new Set(own.map((r) => (r.run.type === "board" ? JSON.stringify(r.run.command) : r.id)));
  const rest = matchSuggestions(text, suggestions).filter(
    (s) => !(s.run.type === "board" && taken.has(JSON.stringify(s.run.command))),
  );
  return [...own, ...rest].slice(0, 8);
}
