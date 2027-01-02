import { isTeachersLocked } from "./doc/teacherLock";
import { createSticker } from "./doc/factories";
import {
  CloudOff,
  Copy,
  Lock,
  PanelRight,
  Download,
  FilePlus,
  FolderOpen,
  GraduationCap,
  Keyboard,
  BookOpen,
  Printer,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { announce } from "./a11y/announcer";
import { LiveRegions } from "./a11y/LiveRegions";
import { textForObjects, textForSeen, useReadAloud } from "./audio/useReadAloud";
import { Canvas, type CanvasController, type CanvasTool } from "./canvas";
import type { ObjectChange } from "./doc/actions";
import { displayName, typeName } from "./doc/naming";
import { useQuestionSlot } from "./doc/questionSlot";
import { leadOf, readingOrder, selectionFor, stopName, strokeGroupOf } from "./canvas/svg/readingOrder";
import type { WorkspaceEvent } from "./doc/store";
import {
  createFrame,
  createTable,
  createCalculator,
  createTiles,
  DEFAULT_EQUATION_FONT_SIZE,
  DEFAULT_FONT_SIZE,
  DEFAULT_GEOMETRY_TEXT_SIZE,
  DEFAULT_GRAPH_TEXT_SIZE,
  DEFAULT_STYLE,
  DEFAULT_TABLE_FONT_SIZE,
} from "./doc/factories";
import { createGridMath, DEFAULT_GRID_MATH_FONT_SIZE } from "./doc/gridMath";
import { estimatedBounds } from "./doc/frameActions";
import { wiresOfObject } from "./doc/connections";
import { graphWiresOf } from "./doc/wireEdits";
import { canLink, linkOf } from "./doc/links";
import { commonParts, shownStyleOf } from "./doc/style";
import type {
  DocObject,
  Equation,
  System,
  Geometry,
  Calculator,
  Graph,
  Tiles,
  GraphFunction,
  GraphParameter,
  ObjectId,
  Point,
  ObjectStyle,
  SystemFunction,
  Table,
  WorkspaceDocument,
} from "./doc/types";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { HIGHLIGHTER_COLORS } from "./doc/palette";
import {
  backdropDoc,
  HELP_TITLE,
  liveDoc,
  mergeDocs,
  pageAnnouncement,
  referenceOn,
  shownPage,
  withoutStudents,
} from "./doc/pages";
import { pagesOf } from "./doc/types";
import { useWorkspace, workspace as defaultWorkspace, type Workspace } from "./doc/workspace";
import { loadSavedBoard, startAutosave, useSaveStatus, type AbleMathDB } from "./persistence/autosave";
import { downloadDocument, readBoardFile } from "./persistence/file";
import {
  rememberedTextSize,
  rememberTextSize,
  setDetailsSection,
  useApplySettings,
  useMediaQuery,
  type BoardPanelState,
  useResolvedSettings,
  useSettings,
} from "./settings/settings";
import { aroundPoint, addPositionFor, defaultAddSize, type AddItem } from "./ui/addObject";
import type { ObjectMenuAction } from "./ui/objectMenu";
import { LinkGraphDialog } from "./ui/LinkGraphDialog";
import { ConnectDialog } from "./ui/ConnectDialog";
import { WireBar } from "./ui/shell/WireBar";
import { DetailsName, Inspector } from "./ui/Inspector";
import { type MenuItem } from "./ui/MainMenu";
import { templateInfo, templateSize } from "./doc/templates";
import { BackgroundList, HelpList, MarksList } from "./ui/BackgroundList";
import { OutlinePanel } from "./ui/OutlinePanel";
import { PageBar, RenamePageHost } from "./ui/PageControls";
import { cycleRegion } from "./ui/regions";
import { importWorksheetFile } from "./ui/worksheet";
import { BackgroundBanner } from "./ui/BackgroundBanner";
import { BoardNotice } from "./ui/BoardNotice";
import { PlacementGhost } from "./ui/PlacementGhost";
import { closeNotice, showNotice, useBoardNotice } from "./ui/boardNotice";
import { showingWhatItAdds, showWhole, useShowWhole } from "./ui/showWhole";
import { PrintDialog } from "./ui/PrintDialog";
import { isPreparingPrint, printBoard, type PrintScope } from "./ui/print";
import { registerPrintHandler } from "./ui/printRequest";
import { openWorksheetPicker, registerWorksheetHandler } from "./ui/worksheetPicker";
import { FocusBanner } from "./ui/FocusBanner";
import { ReadingStrip } from "./ui/ReadingStrip";
import { SettingsDialog } from "./ui/SettingsDialog";
import { registerVoicePicker } from "./ui/voicePicker";
import { GlossaryDialog } from "./ui/glossary/GlossaryDialog";
import { openCardPicker, openGlossary, type CardPickerTarget } from "./ui/glossary/glossaryState";
import { GlossaryCardPicker } from "./ui/glossary/GlossaryCardPicker";
import { GLOSSARY_CARD_DEFAULT_FONT_SIZE, GLOSSARY_CARD_DEFAULT_WIDTH } from "./doc/types";
import { ShortcutsDialog } from "./ui/ShortcutsDialog";
import { Button as BaseButton, Dialog } from "./ui/base";
import { NOTICE, NOTICE_DANGER } from "./ui/base/styles";
import { BoardPanel, type BoardTab } from "./ui/shell/BoardPanel";
import { ToolDock } from "./ui/shell/ToolDock";
import { useDockFit } from "./ui/shell/useDockFit";
import { HistoryBar, ZoomBar } from "./ui/shell/ZoomBar";
import { stepScale } from "./ui/shell/textScale";
import { useKeyboardGuard } from "./ui/math/useKeyboardGuard";
import type { Run } from "./ui/shell/commands";
import { TopCorners } from "./ui/shell/TopCorners";
import { useDwell } from "./access/useDwell";
import { useScanning } from "./access/useScanning";
import { isSwitchKey } from "./access/switchKeys";
import { BigKeyboard } from "./ui/math/BigKeyboard";
import { useKeyboardInset } from "./ui/math/useKeyboardInset";
import { chooseSuggestion, lastMathField } from "./ui/math/prediction";
import { DwellKeyboardPanel, ScanPanel } from "./ui/shell/ScanPanel";
import { ShellKeyHint } from "./ui/shell/KeyHint";
import { CLASSES_ON } from "./classesOn";
import { LICENSE_PATH, teacherRemembered } from "./persistence/teacherDevice";
import { useCramped } from "./ui/shell/useCramped";
import { isOverFloatingUi } from "./ui/floatingUi";
import type { HintContext } from "./ui/hints";
import { setCanvasZoom } from "./ui/canvasZoom";
import { startEditing, stopEditing } from "./ui/canvasEditing";
import { GraphEditPanel } from "./ui/GraphEditPanel";
import { InteractiveGraphing } from "./ui/graphing/InteractiveGraphing";
import { TileMode } from "./ui/tiles/TileMode";
import { tileLinkStatus } from "./doc/tileLink";
import { GeometryMode } from "./ui/geometry/GeometryMode";
import { SolveSteps } from "./ui/solving/SolveSteps";
import { pasteMathIntoFields } from "./ui/math/pasteMath";
import {
  centredEdit,
  centredPlacement,
  newSystemEdit,
  type InlineEdit,
  type Placed,
  type SystemEdit,
} from "./ui/inlineEdit";
import { InlineMathEditor, PlacementLayer } from "./ui/Placement";
import { CalculatorEditor } from "./ui/CalculatorEditor";
import { calculateLine } from "./doc/calculatorKeys";
import { InlineSystemEditor } from "./ui/SystemEditor";
import type { TextStyleKey } from "./ui/shell/SelectionStyle";
import { LinkIcon } from "./ui/LinkIcon";
import { boardSize, pickPictureFile, readPicture } from "./ui/pictures";
import { ContextBar } from "./ui/shell/ContextBar";
import { ALIGNMENTS, alignMoves, type Align } from "./ui/shell/alignObjects";
import { workspaceOf } from "./ui/shell/workspaces";
import { OpenLink } from "./ui/OpenLink";
import { NoteFlyout, ToolStyleBar } from "./ui/shell/ToolStyleBar";
import { FunctionFlyout } from "./ui/shell/FunctionFlyout";
import { VoiceStrip } from "./ui/VoiceControls";
import { useFullscreen } from "./ui/useFullscreen";
import { CALCULATOR_OFF, ClassRulesProvider } from "./ui/classRules";
import { runBoardCommand, type BoardContext } from "./voice/boardCommands";
import {
  capitalize,
  runTypedCommand,
  setBoardCommands,
  setBoardDictation,
  useVoiceShortcut,
  wordsToInsert,
} from "./voice/voice";
import { isPlacementTool, TOOL_INFO, TOOL_STYLE, toolForKey, type AppTool, type PlacementTool } from "./ui/tools";

const UNSUPPORTED_NAMES: Record<string, string> = {
  image: "Pictures",
  embeddable: "Embedded web pages",
  iframe: "Embedded web pages",
};

function spoken(event: WorkspaceEvent): string {
  switch (event.kind) {
    case "undo":
      return `Undid: ${event.label}`;
    case "redo":
      return `Redid: ${event.label}`;
    default:
      return event.label;
  }
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.localName === "math-field"
  )
    return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset"].includes(target.type);
  }
  return false;
}

/** Two taps this close together in time (ms) and place (px) on the same equation or graph are a double-tap. */
/** The class panel over the board: downloaded only for a teacher who was signed in on this device. */
// Without classes there is no panel to load, and nothing opens it (src/classesOn.ts).
const ClassPanel = CLASSES_ON ? lazy(() => import("./class/screens/panel/ClassPanel")) : null;

/** A drawer on a phone starts under the top row (menu, search, Aa), which stays on screen over it. */
/**
 * Where the floating Board panel sits (Track Q, Q5): under the top row, 8 px in from the right edge, as tall as its
 * content up to the room above the bottom-right island (page bar, undo and redo; measured, `--mc-island-top`), so it
 * never covers it, nor a tool's style bar that reaches under it (`--mc-panel-floor`, useCramped). Its body scrolls inside.
 */
const PANEL_PLACE =
  "top-[calc(var(--mc-head-end,calc(var(--mc-size-target)+1rem))+1.25rem)] max-h-[calc(min(var(--mc-island-top,calc(100%-var(--mc-size-target)-4rem)),var(--mc-panel-floor,100dvh))-var(--mc-head-end,calc(var(--mc-size-target)+1rem))-1.25rem-var(--mc-size-gap))]";
/** Under the top row, however many lines that takes (--mc-head-end, useCramped). */
const PHONE_DRAWER = "pt-[calc(var(--mc-head-end,calc(var(--mc-size-target)+1rem))+1rem)]";
/** With the rows in trays (useCramped), the panel sits between them; a phone's drawer scrolls as a whole. */
const PANEL_PLACE_CRAMPED = "top-(--mc-panel-top) max-h-(--mc-panel-max)";
const PHONE_DRAWER_CRAMPED = "top-(--mc-panel-top)! overflow-y-auto [&>*]:shrink-0 [&>div:last-child]:overflow-visible";
const DOUBLE_TAP_MS = 400;
const DOUBLE_TAP_SLOP = 30;

export interface AppProps {
  workspace?: Workspace;
  /** Local storage for autosave. Null when the browser has none (e.g. some private modes). */
  db?: AbleMathDB | null;
  /**
   * Whoever opened this board keeps it somewhere else (a teacher's board saved online, from the class area): nothing is
   * loaded or saved here, and what is said about the work is theirs.
   */
  keeper?: BoardKeeper;
}

export interface BoardKeeper {
  /** Where the work is, in words, in place of "Saved only on this device". */
  note: ReactNode;
  /** What goes on the board itself when something needs saying: small, as it shares the bottom with the zoom buttons. */
  warning: ReactNode;
  /** A quiet mark that says whether the work is saved, in the top right corner. */
  saved?: ReactNode;
  /**
   * Controls of its own, always there (Hand in, the replay): where the warning goes, but in a tray they scroll with the
   * rest, where a warning floats so that it stays in sight. On a board nobody may change (the replay) there is no dock,
   * and they have its place.
   */
  controls?: ReactNode;
  /** This board's own menu items, in place of New board and Classes. */
  menuItems: MenuItem[];
  /** Rows of its own in the + menu, and what choosing one does, with where the board is looking. */
  addItems?: readonly AddItem[];
  onAdd?(item: AddItem, position: Point): void;
  /** Actions of its own in an object's ··· and right-click menu. */
  objectActions?(ids: readonly ObjectId[]): ObjectMenuAction[];
  /** Ids of Add menu rows not offered ("calculator" in a test that doesn't allow one). */
  hideAdd?: readonly string[];
  /** False in a test whose teacher turned hints off: the step-by-step and X-box hints are not offered. */
  hints?: boolean;
  /** A student's class work: the key hint says how to go from question to question. */
  work?: boolean;
  /** A teacher marking a student's work: the board holds the marks, and the key hint says so. */
  marks?: boolean;
  /** A teacher writing on a student's work from the live screens: the key hint says so. */
  help?: boolean;
  /** A board that is only watched (replay of a student's work): no tool dock, and the key hint says how to replay. */
  viewOnly?: boolean;
  /** A viewOnly board that is what the teacher shows the class, and not a replay: the key hint says so. */
  shown?: boolean;
  /**
   * The class is paused: these words go over the board, which is dimmed and out of reach, with no tool dock. The menu,
   * Settings, Read aloud and the Board panel stay.
   */
  paused?: ReactNode;
  /**
   * Said at the top of the board for as long as it is open (what the class is doing, or who is being helped): in the
   * top tray, which scrolls when room runs out.
   */
  banner?: ReactNode;
  /** A student's class work: says they are stuck, or no longer, when asked by voice. Returns what to say. */
  stuck?(stuck: boolean): string;
  /** Drawn under the board and out of reach: the student's work a teacher is marking. */
  under?: WorkspaceDocument | null;
  /** Drawn over the board and out of reach: a teacher's marks on a student's work. */
  over?: WorkspaceDocument | null;
  /**
   * Out of reach too: what a teacher or co-teacher wrote on a student's work to help, on its own layer. Over the student's
   * work, under the marks.
   */
  helpLayer?: WorkspaceDocument | null;
  /** A student put the teacher's help and marks out of view: the List says so instead of naming them. */
  teacherHidden?: string;
  /** A student's class work: shows or hides them when asked by voice. Returns what to say. */
  teacherMarks?(show: boolean): string;
  /** Go to this object: select it, bring it into view and put the keyboard in it. A new `seq` goes again. */
  show?: { id: ObjectId; seq: number } | null;
}

export function App({ workspace: given = defaultWorkspace, db = null, keeper }: AppProps) {
  useKeyboardGuard();
  const canvas = useRef<CanvasController>(null);
  const workspace = useMemo(() => showingWhatItAdds(given), [given]);
  useShowWhole(canvas);
  const { store, actions } = workspace;
  const doc = useWorkspace(liveDoc, workspace);
  const backdrop = useWorkspace(backdropDoc, workspace);
  const editBackground = useWorkspace((s) => s.editBackground, workspace);
  const filled = Boolean(useQuestionSlot());
  const mode = useSettings((s) => s.mode);
  // The background is locked again when Teacher mode ends: a student never edits it.
  useEffect(() => {
    if (mode !== "teacher") actions.editBackground(false);
  }, [mode, actions]);
  // A worksheet chosen from the pages panel, the page menu, the command box or voice becomes pages (Track E).
  useEffect(
    () =>
      registerWorksheetHandler((file) => {
        void importWorksheetFile(file, { addWorksheet: (sheets) => actions.addWorksheet(sheets), say: showNotice });
      }),
    [actions],
  );
  const page = useWorkspace(shownPage, workspace);
  const pages = useWorkspace((s) => pagesOf(s.doc), workspace);
  // What a keeper draws with the board, for the page shown.
  const whole = useWorkspace((s) => s.doc, workspace);
  const theirs = keeper?.under;
  const marking = keeper?.over;
  const helping = keeper?.helpLayer;
  const under = useMemo(() => (theirs ? referenceOn(theirs, theirs, page) : null), [theirs, page]);
  const over = useMemo(() => (marking ? referenceOn(marking, whole, page) : null), [marking, whole, page]);
  const helped = useMemo(
    () => (helping ? referenceOn(helping, theirs ?? whole, page) : null),
    [helping, theirs, whole, page],
  );
  // The help lies on the student's work: under the marks where the work is under them, else over the board itself.
  const lies = Boolean(theirs);
  const shownUnder = useMemo(() => (lies ? mergeDocs(under, helped) : null), [lies, under, helped]);
  const shownOver = useMemo(() => (lies ? over : mergeDocs(helped, over)), [lies, helped, over]);
  const helpTitle = lies ? "Help written on their board" : HELP_TITLE;
  // What the print dialog's picture of a page shows: what `pagePicture` draws (a blank worksheet has no student's work, and
  // nothing written over it).
  const printedPage = useCallback(
    (id: string, blank: boolean) => {
      const on = (d: WorkspaceDocument | null | undefined, pagesOfIt: WorkspaceDocument) =>
        d ? referenceOn(d, pagesOfIt, id) : null;
      const board = mergeDocs(on(theirs, theirs ?? whole), on(whole, whole));
      if (blank) return board && withoutStudents(board);
      return mergeDocs(mergeDocs(board, on(helping, theirs ?? whole)), on(marking, whole));
    },
    [theirs, whole, helping, marking],
  );
  const [printOpen, setPrintOpen] = useState<false | "board" | "worksheet">(false);
  // Print or save as PDF: each page is drawn in turn, then the browser's print dialog opens (Track E, step E2).
  const doPrint = useCallback(
    (scope: PrintScope, worksheet = false) => {
      const frames = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      void printBoard(
        {
          pages: () => pagesOf(store.getState().doc),
          current: () => shownPage(store.getState()),
          show: async (id) => {
            actions.goToPage(id);
            await frames();
            await frames();
          },
          picture: async (withoutStudents) => (await canvas.current?.pagePicture({ withoutStudents })) ?? null,
          say: announce,
          print: () => window.print(),
        },
        scope,
        { worksheet },
      ).then((printed) => {
        if (!printed) announce("There is nothing to print.");
      });
    },
    [actions, store],
  );
  useEffect(
    () =>
      registerPrintHandler((scope, worksheet) => {
        if (scope) doPrint(scope, worksheet);
        else setPrintOpen(worksheet ? "worksheet" : "board");
      }),
    [doPrint],
  );
  const selection = useWorkspace((s) => s.selection, workspace);
  const lastPast = useWorkspace((s) => s.past[s.past.length - 1]?.label, workspace);
  const lastFuture = useWorkspace((s) => s.future[s.future.length - 1]?.label, workspace);
  const saveStatus = useSaveStatus((s) => s.status);
  const resolved = useResolvedSettings();
  const reader = useReadAloud();
  const fullscreen = useFullscreen();
  useVoiceShortcut();

  // Words said with no text or math field open go to the selected text box, or a new one.
  useEffect(() => {
    setBoardDictation((words) => {
      const { doc: current, selection: selected } = store.getState();
      const only = selected.length === 1 ? current.objects[selected[0]!] : undefined;
      if (only?.type === "text") {
        actions.setText(only.id, only.text + wordsToInsert(only.text, words));
        return `Added to ${displayName(only)}`;
      }
      const center = canvas.current?.getViewportCenter() ?? { x: 200, y: 150 };
      const added = actions.addText({
        text: capitalize(words),
        position: center,
        fontSize: rememberedTextSize("text", DEFAULT_FONT_SIZE),
      });
      actions.select([added.id]);
      return "Added a new text box";
    });
    return () => setBoardDictation(null);
  }, [store, actions]);
  useApplySettings(resolved);

  useDwell(canvas, (id) => actions.select([id]));
  useScanning({
    objects: () => {
      const current = liveDoc(store.getState());
      return readingOrder(current).map((id) => ({ id, label: stopName(current, id) }));
    },
    box: (id) => {
      // A pen-stroke group is one stop: the box round all its strokes.
      const group = strokeGroupOf(liveDoc(store.getState()), id);
      const boxes = (group && leadOf(group) === id ? group.ids : [id]).flatMap(
        (m) => canvas.current?.screenBounds(m) ?? [],
      );
      if (!boxes.length) return null;
      const left = Math.min(...boxes.map((b) => b.left));
      const top = Math.min(...boxes.map((b) => b.top));
      return {
        left,
        top,
        width: Math.max(...boxes.map((b) => b.left + b.width)) - left,
        height: Math.max(...boxes.map((b) => b.top + b.height)) - top,
      };
    },
    select: (id) => actions.select(selectionFor(liveDoc(store.getState()), id)),
  });
  const fileInput = useRef<HTMLInputElement>(null);
  const firstField = useRef<HTMLElement | null>(null);
  const nameField = useRef<HTMLElement | null>(null);
  const linkField = useRef<HTMLElement | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  // Formula and Graph are AbleMath's own tools: while one is chosen, a layer over
  // the canvas takes the click or drag, then the math is typed right there.
  const [placement, setPlacement] = useState<PlacementTool | null>(null);
  const [inlineEdit, setInlineEdit] = useState<{
    edit: InlineEdit | SystemEdit;
    at: { x: number; y: number };
    zoom: number;
  } | null>(null);
  /** The calculator being typed into on the board (item 52): a math field over its input line. */
  const [calcEdit, setCalcEdit] = useState<{ id: ObjectId; at: { x: number; y: number }; zoom: number } | null>(null);
  const shownTool: AppTool = placement ?? tool;
  /** The graph being edited on the board (its functions in a panel beside it). */
  const [editingGraph, setGraphEdit] = useState<ObjectId | null>(null);
  /** A function said aloud ("plot …") to add to that graph, to check before it's kept. */
  const [graphAddition, setGraphAddition] = useState<string | undefined>(undefined);
  /** The graph open in Interactive graphing, over everything else. */
  const [graphingId, setGraphingId] = useState<ObjectId | null>(null);
  /** The equation being solved step by step, over everything else. */
  const [solvingId, setSolvingId] = useState<ObjectId | null>(null);
  /** The geometry open in Geometry mode, over everything else. */
  const [geometryId, setGeometryId] = useState<ObjectId | null>(null);
  /** The mat open in the tile mode, over everything else. */
  const [tilesId, setTilesId] = useState<ObjectId | null>(null);
  /** The color, fill and line width new drawings get. Fills only go on boxes. */
  const [drawStyle, setDrawStyle] = useState<ObjectStyle>(DEFAULT_STYLE);
  // The Highlighter keeps its own color and width, starting yellow, so the pen's black doesn't carry over.
  const [highlightStyle, setHighlightStyle] = useState<ObjectStyle>({
    ...DEFAULT_STYLE,
    stroke: HIGHLIGHTER_COLORS[0]!.value,
    fill: null,
  });
  // A graph that disappears while it's being edited (undo, delete) closes its editor.
  const graphEdit = editingGraph && doc.objects[editingGraph]?.type === "graph" ? editingGraph : null;
  // So does one in Interactive graphing.
  const graphing = graphingId && doc.objects[graphingId]?.type === "graph" ? graphingId : null;
  // And an equation being solved step by step, and a geometry in Geometry mode.
  const solving =
    solvingId && (doc.objects[solvingId]?.type === "equation" || doc.objects[solvingId]?.type === "system")
      ? solvingId
      : null;
  const geometryOpen = geometryId && doc.objects[geometryId]?.type === "geometry" ? geometryId : null;
  const tilesOpen = tilesId && doc.objects[tilesId]?.type === "tiles" ? tilesId : null;
  // Choosing anything else on the board (an equation said aloud, say) leaves the tile mode.
  if (tilesId && (inlineEdit || !(selection.length === 1 && selection[0] === tilesId))) setTilesId(null);
  /** Something covers the board and sidebar: they're out of reach until it closes. */
  const covered = Boolean(graphing || geometryOpen || tilesOpen);
  const [canvasReady, setCanvasReady] = useState(false);
  // The same, known from the moment the tools are drawn as ready: a key pressed just then isn't lost (the listener
  // below is renewed a little later, and later still on a slow computer).
  const canvasReadyNow = useRef(false);
  useLayoutEffect(() => {
    canvasReadyNow.current = canvasReady;
  }, [canvasReady]);
  /** Text or a table being edited in place on the board (reported by the canvas). */
  const [boardEditing, setBoardEditing] = useState<"text" | "note" | "table" | "gridMath" | "gridMove" | null>(null);
  /** The table whose "Link to graph…" dialog is open. */
  const [linkingTable, setLinkingTable] = useState<ObjectId | null>(null);
  /** Counts requests to focus the command field (the `/` key, Ctrl or ⌘ + K, and the commands that open it). */
  const [commandRequest, setCommandRequest] = useState(0);
  // Shift + A asks the dock to open its Add menu; each request counts up.
  const [addRequest, setAddRequest] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The section Settings was asked to open at (the voice picker), until it closes.
  const [settingsAt, setSettingsAt] = useState<"reading" | "keys">();
  useEffect(
    () =>
      registerVoicePicker(() => {
        setSettingsAt("reading");
        setSettingsOpen(true);
      }),
    [],
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutsView, setShortcutsView] = useState<"keys" | "voice">("keys");
  // On a phone a drawer covers the board, so they start closed there each visit.
  const phone = useMediaQuery("(width < 48rem)");
  // The prototype's layouts: compact is a phone either way up; a portrait phone has its tools in a row along
  // the bottom, and a phone held sideways (or any screen as short) has an icon-only column.
  const compact = useMediaQuery("(width <= 760px), (height <= 520px)");
  // On a wide screen the zoom and undo corners sit at the dock's level; otherwise they're a row above it.
  const shortScreen = useMediaQuery("(height <= 520px)");
  const rememberedText = useSettings((s) => s.textSizes.text);
  const buttonSize = useSettings((s) => s.buttonSize);
  const panelSetting = useSettings((s) => s.boardPanel);
  const stylusOnly = useSettings((s) => s.stylusOnly);
  const boardGrid = useSettings((s) => s.boardGrid);
  const snapToGrid = useSettings((s) => s.snapToGrid);
  /** The class panel over the board (Teacher mode, a signed-in teacher): closed each visit. */
  const [classOpen, setClassOpen] = useState(false);
  const classButton = useRef<HTMLButtonElement>(null);
  const [phonePanel, setPhonePanel] = useState<BoardPanelState>({ open: false, tab: "list" });
  /** The Board panel: open or not, and the tab it shows. On a phone it starts closed each visit. */
  const panel = phone ? phonePanel : panelSetting;
  const panelOpen = panel.open;
  const detailsShown = panel.open && panel.tab === "details";
  /** Opens the Board panel (on a tab, or the one it was on), or closes it. */
  const setPanel = useCallback(
    (open: boolean, tab?: BoardTab) => {
      // One panel at a time: the Board panel takes the class panel's place.
      if (open) setClassOpen(false);
      if (phone) setPhonePanel((p) => ({ open, tab: tab ?? p.tab }));
      else {
        const state = useSettings.getState();
        state.update({ boardPanel: { open, tab: tab ?? state.boardPanel.tab } });
      }
    },
    [phone],
  );
  /** Shows the List or the Details tab (opening the panel), or closes the panel. */
  const setDrawer = useCallback(
    (which: BoardTab, open: boolean) => (open ? setPanel(true, which) : setPanel(false)),
    [setPanel],
  );
  /** A panel open when the page loads (saved open) doesn't take the focus; one the student opens does. */
  const [quietDrawers, setQuietDrawers] = useState(true);
  /** Focus is in the Board panel's list: the key hint then says the list's keys (it no longer prints them in a footer). */
  const [listFocused, setListFocused] = useState(false);
  useEffect(() => {
    const check = () => setListFocused(Boolean(document.activeElement?.closest("#outline")));
    const later = () => requestAnimationFrame(check);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", later);
    };
  }, []);
  /** Opens the Board panel on a tab (Details by default), then focuses an element in it. */
  const focusInSidebar = useCallback(
    (find: () => HTMLElement | null | undefined, which: BoardTab = "details") => {
      setQuietDrawers(false);
      setDrawer(which, true);
      requestAnimationFrame(() => find()?.focus());
    },
    [setDrawer],
  );
  const [focusRequest, setFocusRequest] = useState<{ id: ObjectId; seq: number } | null>(null);
  /** The words of a graph's description, shown in a dialog (the context bar's Describe, item 55). */
  const [described, setDescribed] = useState<{ name: string; text: string } | null>(null);

  // Restore saved work into the store's Y.Doc, then keep saving and take in
  // other tabs' changes. Loading saves anything made before it finished, so
  // autosave starts after it, reading other tabs' rows from where it left off.
  const kept = Boolean(keeper);
  // Going to an object for whoever opened the board (one question at a time): chosen, in view, and the keyboard in it.
  const shown = keeper?.show;
  useEffect(() => {
    if (!shown) return;
    actions.select([shown.id]);
    canvas.current?.scrollToObjects([shown.id]);
    const frame = requestAnimationFrame(() => {
      const group = document.querySelector(`[data-object-id="${CSS.escape(shown.id)}"]`);
      group?.querySelector<HTMLElement>("input, textarea, select, button, [tabindex]")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, actions]);
  useEffect(() => {
    if (kept) return;
    if (!db) {
      useSaveStatus.setState({ status: "unavailable" });
      return;
    }
    let stop: (() => void) | undefined;
    let cancelled = false;
    let after: number | undefined;
    loadSavedBoard(store, db)
      .then((loaded) => {
        after = loaded.lastSeq;
      })
      .catch((error) => console.warn("Could not read saved work.", error))
      .finally(() => {
        if (!cancelled) stop = startAutosave(store, db, { after });
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [db, store, kept]);

  // Speak every change, undo and redo.
  useEffect(
    () =>
      store.subscribe((state, prev) => {
        if (state.lastEvent && state.lastEvent !== prev.lastEvent) announce(spoken(state.lastEvent));
      }),
    [store],
  );

  // Say each page on arriving at it: "Page 2 of 4, 3 things" (by a button, a key, the voice or an undo).
  useEffect(() => {
    let was = shownPage(store.getState());
    return store.subscribe((state) => {
      const now = shownPage(state);
      if (now === was) return;
      was = now;
      if (!isPreparingPrint()) announce(pageAnnouncement(state.doc, now));
    });
  }, [store]);

  // Undo/redo belong to the app, not the canvas library, so they work everywhere
  // and go through the command history. Text fields keep their own undo.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F6") {
        if (
          document.querySelector(
            "dialog[open], [data-testid=interactive-graphing], [data-testid=solve-steps], [data-testid=geometry-mode], [data-testid=tile-mode]",
          )
        )
          return;
        e.preventDefault();
        cycleRegion(e.shiftKey);
        return;
      }
      // Alt + Page Down and Alt + Page Up turn the page (Track D).
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "PageDown" || e.key === "PageUp")) {
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        e.stopPropagation();
        if (!actions.goToPage(e.key === "PageDown" ? "next" : "previous"))
          announce(e.key === "PageDown" ? "That's the last page" : "That's the first page");
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (!mod || e.altKey || (key !== "z" && key !== "y")) return;
      // A table's cells on the board go into the board as they're typed, so Ctrl + Z there undoes the board.
      const inTable = e.target instanceof Element && Boolean(e.target.closest(".mc-table-editor, .mc-grid-editor"));
      if ((isTextEntry(e.target) && !inTable) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      e.stopPropagation();
      const redo = key === "y" || e.shiftKey;
      const done = redo ? actions.redo() : actions.undo();
      if (!done) announce(redo ? "Nothing to redo" : "Nothing to undo");
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [actions]);

  const chooseTool = useCallback((next: AppTool) => {
    if (isPlacementTool(next)) {
      setPlacement(next);
      setTool("select");
      canvas.current?.setTool("select");
      return;
    }
    setPlacement(null);
    setTool(next);
    canvas.current?.setTool(next);
  }, []);

  /** "Put in a new frame" (the details panel): a frame around objects, measured as drawn on the canvas. */
  const wrapInFrame = (ids: readonly ObjectId[]) => {
    const current = store.getState().doc;
    const objects = ids.map((id) => current.objects[id]).filter((o): o is DocObject => Boolean(o));
    const bounds = canvas.current?.boundsOf(ids) ?? estimatedBounds(objects);
    if (bounds) actions.wrapInFrame(ids, bounds);
  };

  /** Align (the bar): lines the selected objects up, as one undo step. */
  const alignSelected = (how: Align) => {
    const ids = store.getState().selection;
    const current = store.getState().doc;
    const boxes = ids.flatMap((id) => {
      const box = canvas.current?.boundsOf([id]);
      return box ? [{ id, box }] : [];
    });
    const changes = alignMoves(boxes, how).flatMap(({ id, dx, dy }) => {
      const o = current.objects[id];
      return o
        ? [{ kind: "update" as const, id, patch: { position: { x: o.position.x + dx, y: o.position.y + dy } } }]
        : [];
    });
    if (!changes.length) {
      announce("Already lined up.");
      return;
    }
    actions.applyChanges(changes);
    announce(`Aligned ${ALIGNMENTS.find((a) => a.how === how)?.label.toLowerCase() ?? how}`);
  };

  /** Replace (the bar): another picture file in the picture's place, its description kept. */
  const replacePicture = (id: ObjectId, file: File) => {
    readPicture(file).then(
      (p) => {
        actions.update(id, { src: p.src, size: boardSize(p.width, p.height) }, "Replaced the picture");
        announce("Replaced the picture. Check that its description still fits.");
      },
      () => showNotice("That file isn't a picture this browser can show.", "problem"),
    );
  };

  /** "Link to graph…" on a table's menus: the dialog that picks the graph. */
  const askForGraph = (id: ObjectId) => {
    if (store.getState().doc.objects[id]?.type === "table") setLinkingTable(id);
  };
  const linkTableTo = (table: ObjectId, graph: ObjectId, fill: boolean) => {
    setLinkingTable(null);
    if (actions.linkGraph(table, graph, fill))
      announce(
        fill
          ? "Linked the table to the graph. Its y column is filled from the graph's function, and its rows are plotted there."
          : "Linked the table to the graph. Its rows are plotted there.",
      );
    // The dialog's focus returns to where it opened; the board is where the table is.
    canvas.current?.focus();
  };
  const linkTableToNewGraph = (table: ObjectId, fill: boolean) => {
    setLinkingTable(null);
    const graph = actions.linkToNewGraph(table, fill);
    if (graph) announce("Made a graph beside the table and linked them. Its rows are plotted there.");
    canvas.current?.focus();
  };
  const unlinkFromGraph = (id: ObjectId) => {
    const { doc: now, selection: chosen } = store.getState();
    const type = now.objects[id]?.type;
    const kind = type === "equation" ? "equation" : type === "system" ? "system" : "table";
    // From a selected graph's menu only the wire to that graph goes; from the object's own, its wires to graphs.
    const graph =
      chosen.length === 1 && chosen[0] !== id && now.objects[chosen[0]!]?.type === "graph" ? chosen[0] : undefined;
    if (actions.unlinkGraph(id, graph)) announce(`Unlinked the ${kind} from ${graph ? "this graph" : "its graphs"}.`);
  };
  /** "Link Function to Graph" (an equation and a graph selected): the graph follows the equation as it's typed. */
  const linkFunction = (equation: ObjectId, graph: ObjectId) => {
    const target = store.getState().doc.objects[graph];
    if (target?.type === "graph" && target.display === "numberLine") {
      announce("That graph is a number line. An equation can only follow on a graph.");
      return;
    }
    if (store.getState().doc.objects[equation]?.type === "system") {
      const made = actions.connect({ from: { object: equation }, to: { object: graph } });
      announce(
        made.ok ? "Linked the system to the graph. The graph shows all its functions as you type." : made.message,
      );
      if (made.ok) canvas.current?.focus();
      return;
    }
    if (actions.linkGraph(equation, graph)) {
      announce("Linked the equation to the graph. The graph follows it as you type.");
      canvas.current?.focus();
    }
  };
  /** The tables and equations linked to the selected graph, for its More menu's Unlink items. */
  const linkedHere = (graph: DocObject | undefined) =>
    graph?.type === "graph"
      ? doc.order.flatMap((id) => {
          const obj = doc.objects[id];
          return (obj?.type === "table" || obj?.type === "equation" || obj?.type === "system") &&
            graphWiresOf(doc, id, graph.id).length
            ? [{ id, name: displayName(obj) }]
            : [];
        })
      : [];

  /** The board's "Add link" (its right-click menu, Ctrl + K): the object's Link field in the details panel. */
  const editLink = (id: ObjectId) => {
    actions.select([id]);
    setDetailsSection("links", true);
    focusInSidebar(() => document.querySelector<HTMLInputElement>('[data-testid="link-details"] input'));
  };

  /** Opens a graph in Interactive graphing, closing anything being typed on the board. */
  const openGraphing = (id: ObjectId) => {
    setPlacement(null);
    setGraphingId(id);
    actions.select([id]);
  };
  /** Opens an equation to solve step by step, closing anything being typed on the board. */
  const openSolving = (id: ObjectId) => {
    setPlacement(null);
    setInlineEdit(null);
    stopEditing();
    // On a phone the Board panel would lie over the lines.
    if (phone) setPanel(false);
    setSolvingId(id);
    actions.select([id]);
  };

  /** Opens a geometry in Geometry mode, closing anything being typed on the board. */
  const openGeometry = (id: ObjectId) => {
    setPlacement(null);
    setInlineEdit(null);
    stopEditing();
    setGeometryId(id);
    actions.select([id]);
  };

  /** Opens a mat in the tile mode (decision 2 of Track O), closing anything being typed on the board. */
  const openTiles = (id: ObjectId) => {
    setPlacement(null);
    setInlineEdit(null);
    stopEditing();
    setTilesId(id);
    actions.select([id]);
  };

  const closeTiles = () => {
    setTilesId(null);
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) canvas.current?.focus();
    });
  };

  const closeGeometry = () => {
    setGeometryId(null);
    // Left with no shapes in it, it isn't kept on the board.
    if (geometryOpen && actions.dropEmptyGeometry(geometryOpen)) actions.select([]);
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) canvas.current?.focus();
    });
  };

  const closeSolving = () => {
    setSolvingId(null);
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) canvas.current?.focus();
    });
  };

  const openGraphingRef = useRef(openGraphing);
  const openGeometryRef = useRef(openGeometry);
  useEffect(() => {
    openGraphingRef.current = openGraphing;
    openGeometryRef.current = openGeometry;
  });
  // Single-letter tool shortcuts (the tool's first letter), on the canvas and the
  // toolbar. Off in Settings for speech-input users (WCAG 2.1.4). Excalidraw's own
  // letter keys are swallowed either way: they'd ignore the setting and reach tools
  // AbleMath hides.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === " ") return;
      if (isTextEntry(e.target) || document.querySelector("dialog[open], [data-testid=solve-steps]")) return;
      // A function label beside a graph reads its own M key (the arrows are its own too).
      if (e.key.toLowerCase() === "m" && e.target instanceof Element && e.target.closest(".mc-function-label")) return;
      const target = e.target instanceof Element ? e.target : null;
      // A letter typed in an open menu goes to the next item starting with it (the object menu's type-ahead).
      if (target?.closest("[role=menu]")) return;
      const inCanvas = Boolean(target?.closest("#canvas-region"));
      // Geometry mode has its own letter keys (S, M, L, A…): its panels' switches and choices must not hand them to the board.
      if (target?.closest("[data-testid=geometry-mode]")) return;
      if (!inCanvas && !target?.closest("header, [data-floating-bar]") && target !== document.body) return;
      const letters = useSettings.getState().letterShortcuts;
      const ready = canvasReady || canvasReadyNow.current;
      // Shift + A opens the Add menu (the owner's decision, 1 January 2027; Ctrl + A stays Select all). Caps Lock's
      // "A" without Shift is still the Arrow tool. Not in an editor (its buttons are typing too) or a mode.
      if (letters && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        e.stopPropagation();
        const busy = document.querySelector(
          "[data-testid=inline-math-shield], [data-graph-edit], .mc-table-editor, .mc-grid-editor, .mc-text-editor, [data-testid=tile-mode], [data-testid=interactive-graphing]",
        );
        if (ready && !busy && !e.repeat) setAddRequest((n) => n + 1);
        return;
      }
      // I: the selected graph in Interactive graphing, or the selected geometry in Geometry mode.
      if (letters && inCanvas && e.key.toLowerCase() === "i") {
        const ids = store.getState().selection;
        const only = ids.length === 1 ? store.getState().doc.objects[ids[0]!] : undefined;
        e.preventDefault();
        e.stopPropagation();
        if (only?.type === "graph") openGraphingRef.current(only.id);
        else if (only?.type === "geometry") openGeometryRef.current(only.id);
        else announce("Select a graph or a geometry first, then press I to open it enlarged.");
        return;
      }
      // "/" opens the command box (a single-character shortcut, so Settings can turn it off with the letters).
      if (letters && e.key === "/") {
        e.preventDefault();
        e.stopPropagation();
        setCommandRequest((n) => n + 1);
        return;
      }
      // A mode's tools are its own: "R" turns a tile there, and the board behind it keeps its tool.
      const inMode = document.querySelector(
        "[data-testid=tile-mode], [data-testid=interactive-graphing], [data-testid=geometry-mode]",
      );
      const next = letters && ready && !inMode ? toolForKey(e.key) : undefined;
      if (next || (letters && e.key === "?") || inCanvas) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (next) {
        chooseTool(next);
        if (!inCanvas || isPlacementTool(next)) announce(`${TOOL_INFO[next].label} tool`);
        // Pressed with a toolbar button focused (one just clicked, say): the focus goes to the board, where the
        // tool is used, so the button no longer shows a focus outline as if it were still the one chosen (the
        // owner's report).
        if (!inCanvas && target instanceof HTMLButtonElement && target.closest("header, [data-floating-bar]"))
          canvas.current?.focus();
      } else if (letters && e.key === "?") {
        setShortcutsView("keys");
        setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [canvasReady, chooseTool, store]);

  const focusInCanvas = () => Boolean(document.activeElement?.closest("#canvas-region"));

  const onCanvasChanges = useCallback(
    (changes: readonly ObjectChange[], options?: { coalesce?: string }) => actions.applyChanges(changes, options),
    [actions],
  );

  const onCanvasSelection = useCallback(
    (ids: readonly ObjectId[], options?: { quiet?: boolean }) => {
      const before = store.getState().selection;
      actions.select(ids);
      // Only speak a selection the student made on the canvas, and only if it changed.
      if (options?.quiet || store.getState().selection === before || !focusInCanvas()) return;
      const known = ids.map((id) => store.getState().doc.objects[id]).filter(Boolean);
      if (known.length === 1) announce(`Selected ${displayName(known[0]!)}`);
      else if (known.length > 1) announce(`Selected ${known.length} objects`);
    },
    [actions, store],
  );

  const onCanvasTool = useCallback((next: CanvasTool) => {
    setTool(next);
    // Choosing Formula or Graph puts the canvas itself on Select; any other tool replaces them.
    if (next !== "select") setPlacement(null);
    if (focusInCanvas()) announce(`${TOOL_INFO[next].label} tool`);
  }, []);

  const onUnsupported = useCallback((kinds: readonly string[]) => {
    const names = [...new Set(kinds.map((k) => UNSUPPORTED_NAMES[k] ?? `"${k}" objects`))].join(" and ");
    announce(`${names} can't be kept on an AbleMath board yet, so it was removed.`, "assertive");
  }, []);

  /**
   * Edits started on the board, counted: the board takes the focus back a frame after one finishes, unless
   * another started meanwhile (a quick double-click after Done), whose editor it would close.
   */
  const edits = useRef(0);
  const refocusBoard = () => {
    const seq = edits.current;
    requestAnimationFrame(() => {
      if (edits.current === seq) canvas.current?.focus();
    });
  };

  /** Starts typing a formula or a graph's function on the board. The tool goes back to Select, like Excalidraw's. */
  const startInlineEdit = (edit: InlineEdit | SystemEdit) => {
    edits.current++;
    setPlacement(null);
    const view = canvas.current;
    if (!view) return;
    setInlineEdit({ edit, at: view.toClient(edit.position), zoom: view.getZoom() });
    // The equation hides under the field while it's being edited.
    if ((edit.kind === "formula" || edit.kind === "system") && edit.id) startEditing(edit.id);
  };

  // Where the teacher turned it off, a calculator shows and nothing works it.
  const calculatorOff = keeper?.hideAdd?.includes("calculator") ?? false;
  // A sum being typed as it goes off is kept: leaving the field saves it.
  useEffect(() => {
    if (calculatorOff && calcEdit && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [calculatorOff, calcEdit]);

  /** Opens the math field over a calculator's input line, to type a sum there. */
  const startCalcEdit = (id: ObjectId) => {
    const view = canvas.current;
    const obj = store.getState().doc.objects[id];
    if (!view || obj?.type !== "calculator") return;
    if (calculatorOff) {
      actions.select([id]);
      announce(CALCULATOR_OFF, "assertive");
      return;
    }
    edits.current++;
    setPlacement(null);
    actions.select([id]);
    setCalcEdit({ id, at: view.toClient(obj.position), zoom: view.getZoom() });
    // No outline or handles round it while it is typed in, as with any other editor.
    startEditing(id);
  };

  /** Enter in the calculator's field: works the sum out, one undo step, and says the answer. */
  const calculateOnBoard = (id: ObjectId, text: string) => {
    const calc = store.getState().doc.objects[id];
    if (calc?.type !== "calculator") return { ok: false, message: "" };
    if (calculatorOff) return { ok: false, message: CALCULATOR_OFF };
    const result = calculateLine(calc, text);
    if (result.ok) actions.update(id, result.patch, "Calculated");
    announce(result.message, result.ok ? "polite" : "assertive");
    return { ok: result.ok, message: result.message };
  };

  /** Done typing in the calculator: what was typed stays on its input line. */
  const finishCalcEdit = (id: ObjectId, text: string, byKeyboard: boolean) => {
    setCalcEdit(null);
    stopEditing();
    const calc = store.getState().doc.objects[id];
    if (calc?.type === "calculator" && calc.input !== text)
      actions.update(id, { input: text }, "Typed on the calculator");
    if (byKeyboard) refocusBoard();
  };

  /** What a placement tool placed: math to type right there, or a new geometry, opened in Geometry mode. */
  const placeOnBoard = (placed: Placed) => {
    if (placed.kind === "note") {
      // A sticky note is added at once and its writing opened, so what's typed goes straight onto it.
      setPlacement(null);
      const added = actions.addNote({ position: placed.position, size: placed.size });
      actions.select([added.id]);
      requestAnimationFrame(() => canvas.current?.edit(added.id));
      return;
    }
    if (placed.kind !== "geometry") {
      startInlineEdit(placed);
      return;
    }
    setPlacement(null);
    const added = actions.addGeometry({
      position: placed.position,
      size: placed.size,
      textSize: rememberedTextSize("geometry", DEFAULT_GEOMETRY_TEXT_SIZE),
    });
    openGeometry(added.id);
  };

  /** Opens a graph's functions for editing right beside it on the board, perhaps with one more to check. */
  const startGraphEdit = (id: ObjectId, addFunction?: string) => {
    edits.current++;
    setPlacement(null);
    setGraphAddition(addFunction);
    setGraphEdit(id);
  };

  const finishGraphEdit = (
    id: ObjectId,
    functions: readonly GraphFunction[],
    refocus: boolean,
    parameters: readonly GraphParameter[] = [],
  ) => {
    setGraphEdit(null);
    stopEditing();
    const graph = store.getState().doc.objects[id];
    if (graph?.type !== "graph") return;
    const typed = functions.filter((fn) => fn.latex.trim());
    const changed =
      typed.length !== graph.functions.length ||
      typed.some(
        (fn, i) =>
          fn.id !== graph.functions[i]?.id ||
          fn.latex !== graph.functions[i]?.latex ||
          Boolean(fn.dash) !== Boolean(graph.functions[i]?.dash) ||
          fn.color !== graph.functions[i]?.color,
      );
    if (changed) actions.setGraphFunctions(id, typed);
    // Sliders moved in the editor: each its own change, widening the track when a typed value is past its end.
    for (const moved of parameters) {
      const now = (store.getState().doc.objects[id] as Graph | undefined)?.parameters.find(
        (p) => p.name === moved.name,
      );
      if (!now || now.value === moved.value) continue;
      if (moved.value < now.min || moved.value > now.max) actions.typeParameter(id, moved.name, moved.value);
      else actions.setParameter(id, moved.name, moved.value);
    }
    if (refocus) refocusBoard();
  };

  const closeGraphing = () => {
    setGraphingId(null);
    // Back where it was opened from; the board if that's gone (the editor that opened it).
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) canvas.current?.focus();
    });
  };

  /**
   * Edits an equation or graph in place: double-click, or Enter while it's
   * selected. An equation being solved step by step opens its steps (its first
   * line can still be changed in the details panel).
   */
  const editOnBoard = (id: ObjectId, addFunction?: string) => {
    const obj = store.getState().doc.objects[id];
    if (obj?.type === "note") requestAnimationFrame(() => canvas.current?.edit(id));
    else if (obj?.type === "glossaryCard") openCardPicker({ kind: "change", id }, obj.term);
    else if (obj?.type === "calculator") startCalcEdit(id);
    else if (obj?.type === "graph") startGraphEdit(id, addFunction);
    else if (obj?.type === "geometry") openGeometry(id);
    else if (obj?.type === "tiles") openTiles(id);
    else if (obj?.type === "system" && obj.solving?.steps.length) openSolving(id);
    else if (obj?.type === "system") {
      startInlineEdit({
        kind: "system",
        position: obj.position,
        fontSize: obj.fontSize,
        rows: obj.rows,
        id: obj.id,
        // A function just added (by the bar or by voice) is where the cursor starts.
        ...(addFunction && obj.rows.some((r) => r.id === addFunction) ? { focusRow: addFunction } : {}),
      });
    } else if (obj?.type === "equation" && obj.solving?.steps.length) openSolving(id);
    else if (obj?.type === "equation") {
      startInlineEdit({
        kind: "formula",
        position: obj.position,
        latex: obj.latex,
        fontSize: obj.fontSize,
        id: obj.id,
      });
    }
  };

  /** Done typing a system: a new one is kept if anything is written, one already there is changed (or taken away if empty). */
  const finishSystemEdit = (edit: SystemEdit, rows: readonly SystemFunction[], byKeyboard: boolean) => {
    setInlineEdit(null);
    stopEditing();
    const written = rows.some((r) => r.latex.trim());
    if (edit.id) {
      const current = store.getState().doc.objects[edit.id];
      if (current?.type === "system") {
        if (!written) actions.remove([edit.id]);
        else if (JSON.stringify(current.rows) !== JSON.stringify(rows)) actions.setSystemRows(edit.id, rows);
      }
    } else if (written) {
      actions.addSystem({ rows, position: edit.position, fontSize: edit.fontSize });
    }
    if (byKeyboard) refocusBoard();
  };

  const finishInlineEdit = (edit: InlineEdit, latex: string, byKeyboard: boolean, interactive = false) => {
    setInlineEdit(null);
    stopEditing();
    const typed = latex.trim();
    if (edit.kind === "graph") {
      const added = actions.addGraph({
        position: edit.position,
        size: edit.size,
        functions: typed ? [latex] : [],
        textSize: rememberedTextSize("graph", DEFAULT_GRAPH_TEXT_SIZE),
        ...(edit.display ? { display: edit.display } : {}),
      });
      if (interactive) {
        openGraphing(added.id);
        return;
      }
    } else if (edit.id) {
      const current = store.getState().doc.objects[edit.id];
      if (!typed) actions.remove([edit.id]);
      else if (current?.type === "equation" && current.latex !== latex) actions.setLatex(edit.id, latex);
    } else if (typed) {
      actions.addEquation({
        latex,
        position: edit.position,
        fontSize: rememberedTextSize("equation", DEFAULT_EQUATION_FONT_SIZE),
      });
    }
    if (byKeyboard) refocusBoard();
  };

  // With Formula, Graph or Geometry chosen, Enter on the canvas places one in the
  // middle of the view (the keyboard's version of clicking), and Escape puts the tool down.
  const placeOnBoardRef = useRef(placeOnBoard);
  useEffect(() => {
    placeOnBoardRef.current = placeOnBoard;
  });
  useEffect(() => {
    if (!placement) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest("#canvas-region") || isTextEntry(e.target)) return;
      if (isSwitchKey(e)) return;
      if (e.key === "Enter" && canvas.current) {
        e.preventDefault();
        e.stopPropagation();
        placeOnBoardRef.current(centredPlacement(placement, canvas.current.getViewportCenter()));
      } else if (e.key === "Escape") {
        setPlacement(null);
        announce("Select tool");
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [placement]);

  // Enter on the canvas with one equation or graph selected edits it in place,
  // like double-clicking it (Excalidraw does the same for text).
  const editOnBoardRef = useRef(editOnBoard);
  useEffect(() => {
    editOnBoardRef.current = editOnBoard;
  });
  useEffect(() => {
    if (placement || inlineEdit || graphEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      // With switch scanning on, Enter is a switch: it chooses what the ring is on (the scanner takes it).
      if (isSwitchKey(e)) return;
      // The board itself.
      if (!(e.target instanceof HTMLElement) || !e.target.matches(".mc-board")) return;
      const ids = store.getState().selection;
      const obj = ids.length === 1 ? store.getState().doc.objects[ids[0]!] : undefined;
      if (
        obj?.type !== "equation" &&
        obj?.type !== "system" &&
        obj?.type !== "graph" &&
        obj?.type !== "geometry" &&
        obj?.type !== "tiles" &&
        obj?.type !== "calculator"
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      editOnBoardRef.current(obj.id);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [placement, inlineEdit, graphEdit, store]);

  // A double-tap with a finger or pen edits an equation or graph, like a double-click.
  // A touch screen doesn't reliably send a double-click: on an iPad or Android tablet
  // Excalidraw cancels the browser's own. And a field only takes focus (and so the
  // typing) if it's focused while the tap is being handled, so the editor is drawn
  // and focused right there. The second tap goes no further: it doesn't drag the
  // object, and the mouse events a browser sends after a tap don't take the focus back.
  const canvasRegion = useRef<HTMLElement>(null);
  // The math keyboard (MathLive's, or the big-key one: at most 45% of the screen, scrolling inside itself) overlays the
  // bottom of the board and never pushes the other bars about: whatever of the bottom controls it reaches (the dock, the
  // tool bar over it, the undo buttons) is out of sight, and `inert` so nothing under the keyboard can be reached, while
  // it is up; the controls it does not reach (the zoom buttons at the left edge) stay where they are. Putting the
  // keyboard away brings them back. Nothing is lifted over the top bars or the box being typed in, whatever the text
  // size (the owner, 17 December 2026, T48).
  const bottomBar = useRef<HTMLDivElement>(null);
  const keyboardHeight = useKeyboardInset();
  const textScale = useSettings((s) => s.textScale);
  useLayoutEffect(() => {
    const bar = bottomBar.current;
    if (!bar) return;
    const islands = () =>
      [...bar.querySelectorAll<HTMLElement>("*")].filter((el) => {
        if (getComputedStyle(el).pointerEvents !== "auto") return false;
        const parent = el.parentElement;
        return !(parent && parent !== bar && getComputedStyle(parent).pointerEvents === "auto");
      });
    const under = (el: HTMLElement, on: boolean) => {
      el.toggleAttribute("data-under-keyboard", on);
      el.inert = on;
    };
    const lift = () => {
      const keyboard = (
        document.querySelector('[data-testid="big-keyboard"]') ??
        document.querySelector(".ML__keyboard.is-visible .MLK__backdrop")
      )?.getBoundingClientRect();
      // Where its top edge ends up: it may still be on its way up.
      const top = window.innerHeight - keyboardHeight - 8;
      const all = [...new Set([...islands(), ...bar.querySelectorAll<HTMLElement>("[data-under-keyboard]")])];
      const covers = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.bottom > top && r.right > keyboard!.left && r.left < keyboard!.right;
      };
      const reached = keyboardHeight && keyboard ? all.filter(covers) : [];
      // The buttons of one group (the zoom corner) go together: one left behind by itself is no use.
      const groups = new Set(reached.map((el) => el.closest('[role="group"]')).filter(Boolean));
      for (const el of all) {
        const covered = reached.includes(el) || groups.has(el.closest('[role="group"]'));
        if (covered !== el.hasAttribute("data-under-keyboard")) under(el, covered);
      }
    };
    lift();
    const watch = new ResizeObserver(lift);
    watch.observe(bar);
    // Bars come and go (the tool style bar over the dock): they are placed as they appear.
    const added = new MutationObserver(lift);
    added.observe(bar, { childList: true, subtree: true });
    window.addEventListener("resize", lift);
    return () => {
      watch.disconnect();
      added.disconnect();
      window.removeEventListener("resize", lift);
      for (const el of bar.querySelectorAll<HTMLElement>("[data-under-keyboard]")) under(el, false);
    };
  }, [keyboardHeight, textScale, buttonSize, phone]);
  useEffect(() => {
    const el = canvasRegion.current;
    if (!el || placement || inlineEdit || graphEdit) return;
    let last: { id: ObjectId; x: number; y: number; time: number } | null = null;
    let second: { pointerId: number; id: ObjectId } | null = null;
    const mathAt = (e: PointerEvent) => {
      const id = canvas.current?.objectAt(e.clientX, e.clientY);
      const type = id ? store.getState().doc.objects[id]?.type : undefined;
      return id &&
        (type === "equation" ||
          type === "system" ||
          type === "graph" ||
          type === "geometry" ||
          type === "tiles" ||
          type === "calculator")
        ? id
        : null;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || !e.isPrimary || !canvas.current) {
        last = null;
        return;
      }
      const id = mathAt(e);
      const again =
        id &&
        last?.id === id &&
        e.timeStamp - last.time < DOUBLE_TAP_MS &&
        Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_TAP_SLOP;
      if (again) {
        e.preventDefault();
        e.stopPropagation();
        second = { pointerId: e.pointerId, id };
        last = null;
        return;
      }
      last = id ? { id, x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
    };
    const onUp = (e: PointerEvent) => {
      if (!second || e.pointerId !== second.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const { id } = second;
      second = null;
      flushSync(() => editOnBoardRef.current(id));
    };
    const onCancel = (e: PointerEvent) => {
      if (second?.pointerId === e.pointerId) second = null;
    };
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("pointerup", onUp, true);
    el.addEventListener("pointercancel", onCancel, true);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("pointerup", onUp, true);
      el.removeEventListener("pointercancel", onCancel, true);
    };
  }, [placement, inlineEdit, graphEdit, store]);

  // An equation or graph copied from the board pastes into a math field as its math.
  useEffect(() => pasteMathIntoFields(), []);

  // Ctrl + K (⌘ + K) on the board or in the outline: the selection's link, in the
  // details panel. (Excalidraw's own link editor is hidden: it would edit an
  // equation's or graph's own link.)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (document.querySelector("dialog[open]")) return;
      // Away from the board and the outline, Ctrl + K opens the command box. On them it stays "link" (below).
      if (!(e.target instanceof Element) || !e.target.closest("#canvas-region, #outline-region")) {
        e.preventDefault();
        e.stopPropagation();
        setCommandRequest((n) => n + 1);
        return;
      }
      if (isTextEntry(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const { selection, doc: current } = store.getState();
      const chosen = selection.map((id) => current.objects[id]).filter((o): o is DocObject => Boolean(o));
      if (chosen.length === 1 && canLink(chosen[0]!)) {
        setDetailsSection("links", true);
        focusInSidebar(() => linkField.current);
      } else if (chosen.length === 1)
        announce(`${displayName(chosen[0]!)} can't have a link. Text, shapes, drawings and pictures can.`);
      else
        announce(
          chosen.length
            ? "Select just one object to link it"
            : "Select text, a shape, a drawing or a picture to link it",
        );
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [store, focusInSidebar]);

  // Ctrl + click (⌘ + click) on something that links somewhere opens the link in
  // a new tab, as in a document; a plain click still selects it, to move or edit.
  useEffect(() => {
    const el = canvasRegion.current;
    if (!el || placement || inlineEdit || graphEdit) return;
    let pressed: { pointerId: number; link: string } | null = null;
    const linkAt = (e: MouseEvent) => {
      const id = canvas.current?.objectAt(e.clientX, e.clientY);
      const obj = id ? store.getState().doc.objects[id] : undefined;
      return obj ? linkOf(obj) : null;
    };
    const onDown = (e: PointerEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.pointerType === "mouse" && e.button !== 0)) return;
      const link = linkAt(e);
      if (!link) return;
      e.preventDefault();
      e.stopPropagation();
      pressed = { pointerId: e.pointerId, link };
    };
    const onUp = (e: PointerEvent) => {
      if (!pressed || e.pointerId !== pressed.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const { link } = pressed;
      pressed = null;
      window.open(link, "_blank", "noopener,noreferrer");
    };
    // Ctrl + click is a right-click on a Mac: no menu over a link.
    const onMenu = (e: MouseEvent) => {
      if (e.ctrlKey && linkAt(e)) e.preventDefault();
    };
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("pointerup", onUp, true);
    el.addEventListener("contextmenu", onMenu, true);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("pointerup", onUp, true);
      el.removeEventListener("contextmenu", onMenu, true);
    };
  }, [placement, inlineEdit, graphEdit, store]);

  // Voice commands said on the board ("add equation", "plot …", "undo") run here,
  // with what only the app can do: open a field, read aloud, show the help.
  const voiceBoard = useRef<BoardContext | null>(null);
  useEffect(() => {
    voiceBoard.current = {
      workspace,
      ...(keeper?.stuck && { stuck: keeper.stuck }),
      ...(keeper?.teacherMarks && { teacherMarks: keeper.teacherMarks }),
      noCalculator: calculatorOff,
      noHints: keeper?.hints === false,
      under,
      over,
      helped,
      helpTitle,
      stickers: keeper?.addItems?.some((i) => i.kind === "sticker") ?? false,
      get canvas() {
        return canvas.current;
      },
      newFormula: (latex) => {
        if (canvas.current) startInlineEdit({ ...centredEdit("formula", canvas.current.getViewportCenter()), latex });
      },
      newSystem: () => {
        if (canvas.current) {
          const c = canvas.current.getViewportCenter();
          startInlineEdit(newSystemEdit({ x: c.x - 60, y: c.y - DEFAULT_EQUATION_FONT_SIZE * 2 }));
        }
      },
      newGraph: (latex) => {
        if (canvas.current) startInlineEdit({ ...centredEdit("graph", canvas.current.getViewportCenter()), latex });
      },
      editOnBoard: (id, addFunction) => editOnBoard(id, addFunction),
      editDetails: () => focusInSidebar(() => firstField.current ?? nameField.current),
      openGraphing: (id) => openGraphing(id),
      openGeometry: (id) => openGeometry(id),
      openTiles: (id) => openTiles(id),
      newGeometry: () => {
        if (canvas.current) placeOnBoard(centredPlacement("geometry", canvas.current.getViewportCenter()));
      },
      openSolving: (id) => openSolving(id),
      read: (text) => reader.read(text),
      stopReading: () => reader.stop(),
      chooseTool: (next) => {
        chooseTool(next);
        announce(`${TOOL_INFO[next].label} tool`);
        if (!isPlacementTool(next)) canvas.current?.focus();
      },
      openHelp: () => {
        setShortcutsView("voice");
        setShortcutsOpen(true);
      },
      openGlossary: (word) => openGlossary(word),
      openGlossaryCardPicker: (target, query) => openCardPicker(target, query),
    };
  });
  useEffect(() => {
    setBoardCommands((command) =>
      voiceBoard.current
        ? runBoardCommand(command, voiceBoard.current)
        : { ok: false, message: "The board isn't ready yet." },
    );
    return () => setBoardCommands(null);
  }, []);

  // New drawings take the chosen style. Pen strokes, lines and text never get a fill.
  useEffect(() => {
    if (!canvasReady) return;
    if (tool === "highlighter") {
      canvas.current?.setDrawingStyle(highlightStyle);
      return;
    }
    const fillable = TOOL_STYLE[tool]?.fill ?? false;
    canvas.current?.setDrawingStyle({ ...drawStyle, fill: fillable ? drawStyle.fill : null });
  }, [canvasReady, drawStyle, highlightStyle, tool]);

  /** A word chosen in the glossary card picker: a new card in the middle of the view, or the word of a card changed. */
  const chooseCardWord = (word: string, target: CardPickerTarget) => {
    if (target.kind === "change") {
      if (actions.setGlossaryTerm(target.id, word)) announce(`Glossary card changed to ${word}`);
      requestAnimationFrame(() => canvas.current?.focus());
      return;
    }
    const center = canvas.current?.getViewportCenter() ?? { x: 200, y: 150 };
    const added = actions.addGlossaryCard({
      term: word,
      position: { x: center.x - GLOSSARY_CARD_DEFAULT_WIDTH / 2, y: center.y - 120 },
      fontSize: GLOSSARY_CARD_DEFAULT_FONT_SIZE,
    });
    actions.select([added.id]);
    // A card is wider than a phone's board: whole, rather than off its edge.
    showWhole([added], { selected: true });
    announce(`Added a glossary card: ${word}`);
    requestAnimationFrame(() => canvas.current?.focus());
  };

  /**
   * Something chosen in the Add menu (Track Q, Q10): put in the middle of the visible board, selected, and opened for
   * typing when it has typing. Equations, systems and graphs are typed right where they go, as the dock's tools do.
   */
  const addFromMenu = (row: AddItem) => {
    const view = canvas.current;
    const center = view?.getViewportCenter() ?? { x: 200, y: 150 };
    const { kind } = row;
    if (kind === "calculator" && keeper?.hideAdd?.includes("calculator")) {
      announce(CALCULATOR_OFF, "assertive");
      return;
    }
    const position = addPositionFor(center, doc.order.length);
    const size = defaultAddSize(kind);
    if (kind === "question") {
      keeper?.onAdd?.(row, position);
      return;
    }
    // The menu has closed and focus is back on the + button: what opens next takes it a frame later.
    const afterwards = (fn: () => void) => requestAnimationFrame(fn);
    const show = (obj: DocObject, type: boolean) => {
      actions.select([obj.id]);
      afterwards(() => {
        view?.scrollToObjects([obj.id]);
        if (type && canvas.current?.edit(obj.id)) return;
        setFocusRequest({ id: obj.id, seq: Date.now() });
      });
    };
    if (kind === "sticker") {
      if (!row.sticker) return;
      const made = createSticker({ position, sticker: row.sticker });
      const [added] = actions.addObjects([made], `Added the ${displayName(made)}`);
      show(added!, false);
      announce(`Added the ${displayName(made)}`);
      return;
    }
    if (kind === "worksheet") {
      openWorksheetPicker();
      return;
    }
    if (kind === "template") {
      const which = row.template ?? "coordinatePlane";
      const made = actions.addTemplate(which, { at: aroundPoint(center, templateSize(which)) });
      if (made) showNotice(`Added the ${templateInfo(which).name} template to the background`);
      return;
    }
    if (kind === "glossaryCard") {
      openCardPicker({ kind: "new" });
      return;
    }
    if (kind === "picture") {
      pickPictureFile((file) => {
        readPicture(file).then(
          (read) => {
            const fits = boardSize(read.width, read.height);
            const where = aroundPoint(center, fits, doc.order.length);
            show(actions.addPicture({ position: where, size: fits, src: read.src, alt: "" }), false);
          },
          (problem) => showNotice(problem instanceof Error ? problem.message : String(problem), "problem"),
        );
      });
      return;
    }
    if (
      kind === "equation" ||
      kind === "system" ||
      kind === "graph" ||
      kind === "numberLine" ||
      kind === "geometry" ||
      kind === "note"
    ) {
      // Where the other kinds go (the staggered spot near the middle of the view), not centred on it.
      const base: Placed =
        kind === "equation"
          ? centredEdit("formula", center)
          : kind === "system"
            ? newSystemEdit(position)
            : centredPlacement(kind, center);
      const placed: Placed = { ...base, position };
      afterwards(() => placeOnBoard(placed));
      return;
    }
    if (kind === "text") {
      // Typed where it goes; it is added, in one undo step, once something is typed.
      afterwards(() => canvas.current?.newText(position));
      return;
    }
    const obj =
      kind === "calculator"
        ? actions.addObjects([createCalculator({ position })], "Added a calculator")[0]!
        : kind === "gridMath"
          ? actions.addObjects(
              [createGridMath({ position, fontSize: rememberedTextSize("equation", DEFAULT_GRID_MATH_FONT_SIZE) })],
              "Added grid math",
            )[0]!
          : kind === "tiles"
            ? actions.addObjects([createTiles({ position })], "Added algebra tiles")[0]!
            : kind === "table"
              ? actions.addObjects([
                  createTable({ position, fontSize: rememberedTextSize("table", DEFAULT_TABLE_FONT_SIZE) }),
                ])[0]!
              : kind === "frame"
                ? actions.addObjects([createFrame({ position, size, label: "" })])[0]!
                : actions.addShape({ kind, position, size, text: "" });
    show(obj, kind === "table" || kind === "gridMath");
  };

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = await readBoardFile(file);
      if (useBoardNotice.getState().notice?.tone === "problem") closeNotice();
      // A file the same as the board changes nothing, so there's no undo step to speak of.
      if (!actions.replaceDocument(next, `Opened ${file.name}`))
        showNotice(`Opened ${file.name}. It's the same as the board.`);
      requestAnimationFrame(() => canvas.current?.fitToContent());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showNotice(`Couldn't open ${file.name}. ${message}`, "problem");
    }
  };

  const onExport = () => {
    const name = downloadDocument(store.getState().doc);
    showNotice(`Saved a copy named ${name} to your downloads.`);
  };

  const selectedObjects = selection.map((id) => doc.objects[id]).filter((o) => o !== undefined);
  const selectedTypes = selectedObjects.map((o) => o.type);
  // The details opener (the blue box and arrow) shows on any one selected object (every kind has Details), while
  // nothing is being typed or dragged on the board, and only while the details panel is closed (the owner's request:
  // open, it's already showing them).
  const linked =
    !detailsShown &&
    selectedObjects.length === 1 &&
    tool === "select" &&
    !placement &&
    !inlineEdit &&
    !calcEdit &&
    !graphEdit &&
    !boardEditing &&
    !solving &&
    !covered
      ? selectedObjects[0]!
      : null;
  // A selected text block, shape, drawing or picture that links somewhere: its Open link button.
  const linkedTo = selectedObjects.length === 1 ? linkOf(selectedObjects[0]!) : null;
  const webLinked =
    linkedTo && tool === "select" && !placement && !inlineEdit && !graphEdit && !covered
      ? { id: selectedObjects[0]!.id, link: linkedTo }
      : null;

  // The style toolbar: for the drawing tool in hand, or for what's selected.
  const toolStyle = placement ? undefined : TOOL_STYLE[tool];
  // Several objects show only the style controls all of them share (a shape and a graph: none).
  const styleParts = commonParts(selectedObjects);
  const styled =
    tool === "select" && !placement && (styleParts.stroke || styleParts.fill || styleParts.width)
      ? selectedObjects
      : [];
  const styleBar = styled.length
    ? {
        label: styled.length === 1 ? `Style of ${displayName(styled[0]!)}` : `Style of ${styled.length} objects`,
        parts: styleParts,
        value: shownStyleOf(styled),
      }
    : null;
  // Bold, italics and underline for the text selected (the owner's request), each on, off or mixed.
  const styledText = styled.filter((o) => o.type === "text");
  const textStyle =
    styledText.length && styledText.length === styled.length
      ? (Object.fromEntries(
          (["bold", "italic", "underline"] as const).map((k) => {
            const on = styledText.map((o) => Boolean(o[k]));
            return [k, on.every(Boolean) ? true : on.some(Boolean) ? null : false];
          }),
        ) as Record<TextStyleKey, boolean | null>)
      : undefined;
  const onTextStyle = (key: TextStyleKey, on: boolean) =>
    actions.applyChanges(styledText.map((o) => ({ kind: "update", id: o.id, patch: { [key]: on } })));
  const onStyle = (style: Partial<ObjectStyle>) => {
    if (toolStyle && tool === "highlighter") {
      setHighlightStyle((s) => ({ ...s, ...style, fill: null }));
      return;
    }
    setDrawStyle((s) => ({ ...s, ...style }));
    if (!toolStyle && styled.length)
      actions.restyle(
        styled.map((o) => o.id),
        style,
      );
  };

  const saveNote = keeper ? (
    keeper.note
  ) : saveStatus === "unavailable" ? (
    <>
      <CloudOff size={16} aria-hidden="true" className="shrink-0" />
      Can't save in this browser. Use Save file to keep your work.
    </>
  ) : (
    <>
      <ShieldCheck size={16} aria-hidden="true" className="shrink-0" />
      {saveStatus === "saving" ? "Saving on this device…" : "Saved only on this device. No account, no tracking."}
    </>
  );

  /** Teacher mode, on a page with a locked background (a template or a worksheet): whether it is unlocked for editing. */
  const pageBackground =
    mode === "teacher" && (backdrop || editBackground) ? (editBackground ? "open" : "locked") : undefined;

  const menuItems: MenuItem[] = [
    // A board kept elsewhere has its own way out and nothing to start over: "New board" would empty this one.
    ...(keeper
      ? keeper.menuItems
      : [
          {
            label: "New board",
            icon: <FilePlus size={20} />,
            onSelect: () => actions.clear(),
            disabled: doc.order.length === 0,
          },
        ]),
    { label: "Open file", icon: <FolderOpen size={20} />, onSelect: () => fileInput.current?.click() },
    { label: "Save file", icon: <Download size={20} />, onSelect: onExport },
    { label: "Print or save as PDF", icon: <Printer size={20} />, onSelect: () => setPrintOpen("board"), dialog: true },
    {
      label: "Glossary",
      icon: <BookOpen size={20} />,
      onSelect: () => openGlossary(),
      dialog: true,
      groupStart: true,
    },
    {
      label: "Keyboard shortcuts",
      icon: <Keyboard size={20} />,
      shortcut: "?",
      onSelect: () => {
        setShortcutsView("keys");
        setShortcutsOpen(true);
      },
      dialog: true,
    },
    // Its own area, loaded only there (src/main.tsx): choosing it leaves the board, which is saved on the device.
    // Not on the public site until classes are switched on (src/classesOn.ts).
    ...(CLASSES_ON && !keeper
      ? [
          {
            label: "Classes",
            icon: <GraduationCap size={20} />,
            onSelect: () => window.location.assign("/class"),
            groupStart: true,
          },
        ]
      : []),
  ];
  const menuFooter = (
    <div className="flex items-start gap-1" data-testid="save-status" data-status={saveStatus}>
      {saveNote}
    </div>
  );
  /** Carries out the row chosen in the command box, once the box has closed. */
  const runFromCommandBox = (run: Run, text: string) => {
    // Two frames: the dialog closes and the page stops being inert, then focus has gone back.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (run.type === "board") {
          runTypedCommand(run.heard || text, run.command);
        } else if (run.type === "suggestion") {
          const done = chooseSuggestion(run.n, lastMathField());
          announce(done.message, done.ok ? "polite" : "assertive");
        } else if (run.type === "solveMove") {
          if (!runTypedCommand(run.words)) announce("Start solving an equation first, then say or type this.");
        } else if (run.type === "tool") {
          chooseTool(run.tool);
          announce(`${TOOL_INFO[run.tool].label} tool`);
          if (!isPlacementTool(run.tool)) canvas.current?.focus();
        } else if (run.type === "typedMath") {
          const center = canvas.current?.getViewportCenter() ?? { x: 200, y: 150 };
          const obj = actions.addEquation({
            latex: run.latex,
            position: { x: Math.round(center.x - 80), y: Math.round(center.y - 30) },
            fontSize: rememberedTextSize("equation", DEFAULT_EQUATION_FONT_SIZE),
          });
          setFocusRequest({ id: obj.id, seq: Date.now() });
          canvas.current?.scrollToObjects([obj.id]);
          if (run.solve) openSolving(obj.id);
          else announce(`Added the equation ${run.latex}`);
        } else {
          if (run.action.startsWith("workspace:")) {
            const chosen = workspaceOf(run.action.slice("workspace:".length));
            useSettings.getState().update({ workspace: chosen.id });
            announce(`${chosen.label} workspace`);
            return;
          }
          switch (run.action) {
            case "list":
              toggleDrawer("list");
              break;
            case "details":
              toggleDrawer("details");
              break;
            case "settings":
              setSettingsOpen(true);
              break;
            case "fullscreen":
              fullscreen.toggle();
              break;
            case "shortcuts":
              setShortcutsView("keys");
              setShortcutsOpen(true);
              break;
            case "textBigger":
            case "textSmaller": {
              const next = stepScale(useSettings.getState().textScale, run.action === "textBigger" ? 1 : -1);
              useSettings.getState().update({ textScale: next });
              announce(`Text size ${Math.round(next * 100)}%`);
              break;
            }
            case "simpleView":
            case "advancedView": {
              const simple = run.action === "simpleView";
              useSettings.getState().update({ view: simple ? "simple" : "advanced" });
              announce(simple ? "Simple view" : "Advanced view");
              break;
            }
            case "highContrast": {
              const on = useSettings.getState().theme === "high-contrast";
              useSettings.getState().update({ theme: on ? "system" : "high-contrast" });
              announce(on ? "High contrast off" : "High contrast on");
              break;
            }
          }
        }
      }),
    );
  };

  /** The board and its tools are out of reach while a drawer covers them (a phone) or an editor does. */
  // What the key hint at the top says (src/ui/hints.ts): the editor, else the tool, else the selection.
  const hintContext: HintContext | null = covered
    ? null
    : keeper?.paused && !listFocused
      ? { kind: "mode", mode: "paused" }
      : keeper?.viewOnly && !listFocused
        ? { kind: "mode", mode: keeper.shown ? "shown" : "replay" }
        : listFocused
          ? { kind: "list" }
          : classOpen && shownTool === "select" && !selection.length
            ? { kind: "mode", mode: "classPanel" }
            : solving
              ? { kind: "mode", mode: "solving" }
              : calcEdit
                ? { kind: "editing", editor: "calculator" }
                : inlineEdit
                  ? { kind: "editing", editor: inlineEdit.edit.kind === "system" ? "system" : "formula" }
                  : graphEdit
                    ? { kind: "editing", editor: "graph" }
                    : boardEditing
                      ? { kind: "editing", editor: boardEditing }
                      : shownTool === "select" &&
                          selection.length === 1 &&
                          doc.objects[selection[0]!]?.type === "question" &&
                          filled
                        ? { kind: "editing", editor: "question" }
                        : shownTool === "select" &&
                            selection.length === 1 &&
                            doc.objects[selection[0]!]?.type === "sticker"
                          ? { kind: "editing", editor: "sticker" }
                          : shownTool === "select" &&
                              selection.length === 1 &&
                              doc.objects[selection[0]!]?.type === "tiles"
                            ? { kind: "editing", editor: "tiles" }
                            : shownTool === "select" &&
                                selection.length === 1 &&
                                doc.objects[selection[0]!]?.type === "glossaryCard"
                              ? { kind: "editing", editor: "glossaryCard" }
                              : shownTool === "select" &&
                                  selection.length === 1 &&
                                  (doc.objects[selection[0]!]?.type === "xbox" ||
                                    (doc.objects[selection[0]!]?.type === "calculator" && !calculatorOff))
                                ? { kind: "editing", editor: doc.objects[selection[0]!]!.type as "xbox" | "calculator" }
                                : shownTool === "select" && selection.length
                                  ? {
                                      kind: "selection",
                                      locked: selection.every((id) => doc.objects[id]?.locked)
                                        ? selection.some((id) => isTeachersLocked(doc.objects[id]))
                                          ? "teacher"
                                          : "here"
                                        : undefined,
                                      wired: selection.length === 1 && wiresOfObject(doc, selection[0]!).length > 0,
                                    }
                                  : editBackground && shownTool === "select"
                                    ? { kind: "mode", mode: "background" }
                                    : keeper?.work && shownTool === "select"
                                      ? { kind: "mode", mode: "work" }
                                      : keeper?.marks && shownTool === "select"
                                        ? { kind: "mode", mode: "marks" }
                                        : keeper?.help && shownTool === "select"
                                          ? { kind: "mode", mode: "help" }
                                          : { kind: "tool", tool: shownTool };
  // On a phone a drawer covers the board: the dock and corners go, and the top row stays, with the button that closes it.
  const phoneDrawerOpen = phone && (panelOpen || classOpen);
  const boardInert = phoneDrawerOpen || covered;
  // The Board panel floats over the board and moves nothing, so it doesn't change where the corners sit.
  // The corners sit beside the dock only while it keeps to one row there (useDockFit); otherwise in a row above it.
  // A keeper's own controls (Hand in) need the room the dock would take, so the corners go above it.
  const dockFit = useDockFit(bottomBar, `${textScale} ${buttonSize} ${covered} ${Boolean(keeper?.paused)}`);
  const inDockPlace = Boolean(keeper?.viewOnly && keeper.controls);
  const beside =
    !phone && buttonSize === "compact" && (inDockPlace || !keeper?.controls) && dockFit.beside ? dockFit : null;
  const cornersBesideDock = beside !== null;
  const panelButton = useRef<HTMLButtonElement>(null);
  // Large text and buttons on a short or narrow screen: the floating rows become two scrolling trays (useCramped).
  const shellArea = useRef<HTMLDivElement>(null);
  const topTray = useRef<HTMLDivElement>(null);
  const cramped = useCramped(shellArea, topTray, bottomBar, {
    panel: panelOpen || classOpen ? (phone ? "drawer" : "floating") : null,
    redo: `${textScale} ${buttonSize} ${tool} ${placement ?? ""} ${covered} ${Boolean(keeper?.paused)} ${selection.join()} ${beside?.marginLeft ?? ""}`,
  });
  const paused = Boolean(keeper?.paused);
  /** The bar just above the dock, for the tool in hand. */
  const toolBar =
    !canvasReady || boardInert ? null : toolStyle && !placement && tool !== "select" && !paused ? (
      <ToolStyleBar
        tool={tool}
        style={tool === "highlighter" ? highlightStyle : drawStyle}
        onStyle={onStyle}
        onTool={chooseTool}
        dark={resolved.canvasTheme === "dark"}
        textSize={rememberedText ?? DEFAULT_FONT_SIZE}
        onTextSize={(size) => rememberTextSize("text", size)}
      />
    ) : placement === "formula" ? (
      <FunctionFlyout />
    ) : placement === "note" ? (
      <NoteFlyout onTool={chooseTool} />
    ) : null;
  // A pause takes the keyboard to its words (unless a dialog, say Settings, has it), and gives it back after.
  const pausedPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!paused) return;
    const panel = pausedPanel.current;
    const board = canvas.current;
    if (!document.activeElement?.closest('[role="dialog"]')) panel?.focus();
    return () => {
      const at = document.activeElement;
      if (!at || at === document.body || panel?.contains(at)) board?.focus();
    };
  }, [paused]);
  const dock =
    keeper?.viewOnly || paused ? null : (
      <ToolDock
        tool={shownTool}
        onTool={chooseTool}
        openAddRequest={addRequest}
        onAdd={addFromMenu}
        addItems={keeper?.addItems}
        hideAdd={keeper?.hideAdd}
        canvasReady={canvasReady}
        inert={covered}
        cramped={cramped}
      />
    );

  /**
   * The Class button: for a teacher signed in on this device, their class panel; for anyone else the page that says
   * what the paid version is (the board is saved on the device).
   */
  const onClass = () => {
    if (!teacherRemembered()) return window.location.assign(LICENSE_PATH);
    if (!classOpen && panelOpen) setPanel(false);
    setClassOpen(!classOpen);
  };

  /** The top bar's Board panel button: opens the panel (on the tab it was on) or closes it. */
  const togglePanel = () => {
    setQuietDrawers(false);
    setPanel(!panelOpen);
  };
  /** The command box and voice's "list" and "details": show that tab, or close the panel if it is already showing. */
  const toggleDrawer = (which: BoardTab) => {
    setQuietDrawers(false);
    if (panelOpen && panel.tab === which) setPanel(false);
    else setPanel(true, which);
  };

  return (
    <ClassRulesProvider value={{ hints: keeper?.hints !== false, calculator: !calculatorOff }}>
      {/*
        The app is exactly the window: the page itself never scrolls. `relative` makes this box hold everything
        positioned inside it (screen-reader-only text too), so nothing pokes out below or to the right and gives the
        page scroll bars. `overflow-clip`, unlike hidden, also stops focus moving from scrolling it.
      */}
      <div className="relative flex h-dvh overflow-clip bg-bg text-fg">
        <a
          className="skip-link"
          href="#outline-region"
          onClick={(e) => {
            e.preventDefault();
            focusInSidebar(() => document.getElementById("outline-region"), "list");
          }}
        >
          Skip to outline
        </a>
        <a className="skip-link" href="#canvas-region">
          Skip to canvas
        </a>
        <h1 className="sr-only">AbleMath</h1>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* The canvas fills this area; the tools float over it until the tool dock (Step 2) replaces them. */}
          <div className="flex min-h-0 flex-1 flex-row">
            <div ref={shellArea} data-shell="" className="@container relative min-h-0 min-w-0 flex-1">
              <div
                className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-2 p-2"
                data-floating-bar=""
                inert={covered}
              >
                <div ref={topTray} data-tray="top" className="flex flex-col gap-2">
                  <div className={geometryOpen || graphing || tilesOpen ? "hidden" : "contents"}>
                    <TopCorners
                      menuItems={menuItems}
                      menuFooter={menuFooter}
                      focusRequest={commandRequest}
                      selected={selectedTypes}
                      onRun={runFromCommandBox}
                      onReturnFocus={() => canvas.current?.focus()}
                      saved={keeper?.saved}
                      onClass={onClass}
                      classOpen={teacherRemembered() ? classOpen : undefined}
                      classRef={classButton}
                      onAllSettings={() => setSettingsOpen(true)}
                      readLabel={selection.length ? "Read selected" : "Read board"}
                      speechSupported={reader.supported}
                      onRead={() =>
                        reader.read(
                          selectedObjects.length
                            ? textForObjects(selectedObjects, doc)
                            : textForSeen(doc, page, backdrop, { under, over, helped, helpTitle }),
                        )
                      }
                      hint={phoneDrawerOpen ? null : <ShellKeyHint context={hintContext} />}
                      hintBelow={phone && !phoneDrawerOpen}
                      phone={phone}
                      panelRef={panelButton}
                      panelOpen={panelOpen}
                      onTogglePanel={togglePanel}
                      inert={covered}
                    />
                  </div>
                  <div className="relative z-(--mc-z-top) flex flex-col gap-2" data-canvas-bar="tools">
                    <FocusBanner doc={doc} select={actions.select} />
                    {pageBackground === "open" ? (
                      <BackgroundBanner onLock={() => actions.editBackground(false)} />
                    ) : null}
                    <ReadingStrip />
                  </div>
                  {keeper?.banner ? (
                    <div
                      data-board-banner=""
                      className="pointer-events-auto relative z-(--mc-z-top) mx-auto max-w-full"
                    >
                      {keeper.banner}
                    </div>
                  ) : null}
                  {keeper?.paused ? (
                    <section
                      ref={pausedPanel}
                      aria-label="Paused"
                      // It takes the keyboard when the pause starts.
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                      tabIndex={0}
                      className="pointer-events-auto relative z-(--mc-z-top) mx-auto flex w-full max-w-md flex-col items-center gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-raised p-3 text-center shadow-(--mc-shadow) [overflow-wrap:anywhere]"
                    >
                      {keeper.paused}
                      {reader.supported ? (
                        <BaseButton
                          className="max-w-full whitespace-normal"
                          icon={<Volume2 size={20} />}
                          onClick={() =>
                            reader.read(textForSeen(doc, page, backdrop, { under, over, helped, helpTitle }))
                          }
                        >
                          Read board
                        </BaseButton>
                      ) : null}
                    </section>
                  ) : null}
                </div>

                <div
                  className={`relative z-(--mc-z-drawer) flex flex-col gap-[max(0.5rem,var(--mc-size-gap))] ${phoneDrawerOpen ? "hidden" : ""}`}
                  data-canvas-bar="bottom"
                  data-tray="bottom"
                  ref={bottomBar}
                >
                  {/* On a wide screen what the mic hears shows in the command field (top left); on a phone, whose field
                    is a search icon, it floats just above everything at the bottom, taking no room. */}
                  {phone ? <VoiceStrip className="absolute inset-x-0 bottom-full mb-2" /> : null}
                  {/* The corners: on a wide screen at the dock's level, otherwise in a row above it. */}
                  <div
                    data-corners=""
                    className={`${covered ? "invisible " : ""}${
                      cornersBesideDock
                        ? "absolute inset-x-0 bottom-0 flex items-end justify-between gap-2"
                        : "flex flex-wrap items-end justify-between gap-2"
                    }`}
                  >
                    <div className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
                      {/* A pause leaves the words about the work, and gives its words the room. */}
                      {paused ? null : (
                        <ZoomBar
                          canvasReady={canvasReady}
                          onZoomIn={() => canvas.current?.zoomIn()}
                          onZoomOut={() => canvas.current?.zoomOut()}
                          onResetZoom={() => canvas.current?.resetZoom()}
                          onFit={() => canvas.current?.fitToContent()}
                        />
                      )}
                      <RenamePageHost pages={pages} current={page} actions={actions} />
                      {/* Saving is silent; only a browser that can't save gets a warning on screen. */}
                      {keeper ? (
                        <>
                          {keeper.controls && !inDockPlace ? (
                            <div className="pointer-events-auto min-w-0 max-w-full self-center">{keeper.controls}</div>
                          ) : null}
                          <div data-save-warning="" className="pointer-events-auto self-center">
                            {keeper.warning}
                          </div>
                        </>
                      ) : saveStatus === "unavailable" ? (
                        <div data-save-warning="" className={`self-center pe-3.5! ${NOTICE} ${NOTICE_DANGER}`}>
                          {saveNote}
                        </div>
                      ) : null}
                    </div>
                    {/* A board that is only looked at has nothing to undo, and no pages to turn when it has one. */}
                    <div
                      className={paused || (keeper?.viewOnly && pages.length < 2) ? "hidden" : "flex items-end gap-2"}
                    >
                      <HistoryBar
                        looking={keeper?.viewOnly}
                        canUndo={Boolean(lastPast)}
                        canRedo={Boolean(lastFuture)}
                        undoLabel={lastPast}
                        redoLabel={lastFuture}
                        onUndo={() => actions.undo()}
                        onRedo={() => actions.redo()}
                        pages={
                          <PageBar
                            pages={pages}
                            current={page}
                            actions={actions}
                            background={pageBackground}
                            looking={keeper?.viewOnly}
                          />
                        }
                      />
                    </div>
                  </div>
                  {/* The tool style bar (for the drawing tool in hand) just above the dock, which is centered. */}
                  <div
                    data-dock-column=""
                    style={beside ? { marginLeft: beside.marginLeft, marginRight: beside.marginRight } : undefined}
                    className={`flex min-w-0 flex-col items-center gap-2 ${geometryOpen || graphing || tilesOpen ? "hidden" : ""}`}
                  >
                    {toolBar ? (
                      // Centered over the dock. One wider than the dock goes on into the room beside it, never over a corner.
                      <div
                        className="pointer-events-none flex self-stretch [&>[data-floating-bar]]:pointer-events-auto [&>[data-floating-bar]]:shrink-0"
                        style={{ marginLeft: -(beside?.spareLeft ?? 0), marginRight: -(beside?.spareRight ?? 0) }}
                      >
                        <span
                          aria-hidden="true"
                          className="shrink-[999] grow"
                          style={{ flexBasis: beside?.spareLeft ?? 0 }}
                        />
                        {toolBar}
                        <span
                          aria-hidden="true"
                          className="shrink-[999] grow"
                          style={{ flexBasis: beside?.spareRight ?? 0 }}
                        />
                      </div>
                    ) : null}
                    {inDockPlace ? (
                      <div data-dock-controls="" className="flex w-full min-w-0 justify-center">
                        {keeper?.controls}
                      </div>
                    ) : (
                      dock
                    )}
                  </div>
                </div>
              </div>

              <main
                ref={canvasRegion}
                id="canvas-region"
                tabIndex={-1}
                aria-labelledby="canvas-heading"
                aria-describedby="canvas-help"
                className="absolute inset-0"
                inert={boardInert}
                onDoubleClickCapture={(e) => {
                  // Double-clicking an equation or graph edits it right there, like text; a geometry opens in Geometry mode.
                  // Only with Select or Move in hand: with a drawing tool, a double-click is drawing (the owner's request).
                  // Never from a double click on a floating bar, panel or menu: it is found by position, so it would
                  // otherwise reach the object under the bar (the owner's report, 17 December 2026).
                  if (isOverFloatingUi(e.target)) return;
                  if (placement || inlineEdit || graphEdit || !canvas.current?.doubleClickEdits()) return;
                  const id = canvas.current.objectAt(e.clientX, e.clientY);
                  const obj = id ? store.getState().doc.objects[id] : undefined;
                  if (
                    obj?.type !== "equation" &&
                    obj?.type !== "system" &&
                    obj?.type !== "graph" &&
                    obj?.type !== "geometry" &&
                    obj?.type !== "tiles" &&
                    obj?.type !== "calculator"
                  )
                    return;
                  e.preventDefault();
                  e.stopPropagation();
                  editOnBoard(obj.id);
                }}
              >
                <h2 id="canvas-heading" className="sr-only">
                  Canvas
                </h2>
                <p id="canvas-help" className="sr-only">
                  The canvas is a drawing area for mouse, pen and touch. Everything on it is also listed in the outline,
                  where you can review and change it with the keyboard or a screen reader. With nothing selected, arrow
                  keys move around the board. With the Formula or Graph tool chosen, press Enter to type one in the
                  middle of the view. With an equation or graph selected, press Enter to edit it on the board.
                </p>
                <ErrorBoundary scope="board">
                  <Suspense
                    fallback={
                      <p className="m-0 flex h-full items-center justify-center text-muted" role="status">
                        Opening the board…
                      </p>
                    }
                  >
                    <Canvas
                      ref={canvas}
                      document={doc}
                      backdrop={shownUnder ?? backdrop}
                      overlay={shownOver}
                      fitBackdrop={Boolean(shownUnder)}
                      selection={selection}
                      theme={resolved.canvasTheme}
                      reducedMotion={resolved.reducedMotion}
                      stylusOnly={stylusOnly}
                      grid={boardGrid}
                      gridMathTool={tool === "gridMath"}
                      onGridChange={(on) => useSettings.getState().update({ boardGrid: on })}
                      snapToGrid={snapToGrid}
                      onSnapToGridChange={(on) => useSettings.getState().update({ snapToGrid: on })}
                      onChanges={onCanvasChanges}
                      onSelectionChange={onCanvasSelection}
                      onToolChange={onCanvasTool}
                      onZoomChange={setCanvasZoom}
                      onUnsupported={onUnsupported}
                      onReady={() => setCanvasReady(true)}
                      onEditingChange={setBoardEditing}
                      onSetParameter={(id, name, value) => actions.setParameter(id, name, value)}
                      onTypeParameter={(id, name, value) => actions.typeParameter(id, name, value)}
                      onEditRequest={(id) => {
                        if (store.getState().doc.objects[id]?.type === "calculator") {
                          startCalcEdit(id);
                          return;
                        }
                        actions.select([id]);
                        focusInSidebar(() => firstField.current ?? nameField.current);
                      }}
                      onWrapInFrame={wrapInFrame}
                      objectMenuHost={{
                        command: (text) => runTypedCommand(text),
                        details: () => setDrawer("details", true),
                        linkedHere,
                        unlink: unlinkFromGraph,
                        ...(keeper?.objectActions && { extra: (ids) => keeper.objectActions!(ids) }),
                      }}
                      onEditLink={editLink}
                      onLinkGraph={askForGraph}
                      onConnect={(link) => actions.connect(link)}
                      onDisconnect={(link) => actions.disconnect(link)}
                      onMoveLabel={(graph, fn, place) => actions.setGraphLabel(graph, fn, place)}
                      onLinkFunction={linkFunction}
                      onUnlinkGraph={unlinkFromGraph}
                      onEmptyFrame={(frameId) => {
                        const current = store.getState().doc;
                        const inside = current.order.filter((id) => current.objects[id]?.frameId === frameId);
                        if (inside.length) actions.putInFrame(inside, null);
                      }}
                    />
                  </Suspense>
                </ErrorBoundary>
                <ScanPanel />
                <DwellKeyboardPanel />
                <BigKeyboard />
                <BoardNotice />
                {placement ? <PlacementLayer tool={placement} canvas={canvas} onPlace={placeOnBoard} /> : null}
                {placement || tool === "table" ? (
                  <PlacementGhost key={placement ?? tool} tool={placement ?? "table"} canvas={canvas} />
                ) : null}
                {inlineEdit && inlineEdit.edit.kind === "system" ? (
                  <InlineSystemEditor
                    key={JSON.stringify(inlineEdit.edit.position)}
                    edit={inlineEdit.edit}
                    canvas={canvas}
                    at={inlineEdit.at}
                    zoom={inlineEdit.zoom}
                    onDone={(rows, byKeyboard) => finishSystemEdit(inlineEdit.edit as SystemEdit, rows, byKeyboard)}
                  />
                ) : inlineEdit ? (
                  <InlineMathEditor
                    key={JSON.stringify(inlineEdit.edit.position)}
                    edit={inlineEdit.edit as InlineEdit}
                    canvas={canvas}
                    at={inlineEdit.at}
                    zoom={inlineEdit.zoom}
                    dark={resolved.canvasTheme === "dark"}
                    onDone={(latex, byKeyboard) => finishInlineEdit(inlineEdit.edit as InlineEdit, latex, byKeyboard)}
                    onInteractive={(latex) => finishInlineEdit(inlineEdit.edit as InlineEdit, latex, false, true)}
                  />
                ) : null}
                {calcEdit && doc.objects[calcEdit.id]?.type === "calculator" ? (
                  <CalculatorEditor
                    key={calcEdit.id}
                    calc={doc.objects[calcEdit.id] as Calculator}
                    canvas={canvas}
                    at={calcEdit.at}
                    zoom={calcEdit.zoom}
                    onCalculate={(text) => calculateOnBoard(calcEdit.id, text)}
                    onDone={(text, byKeyboard) => finishCalcEdit(calcEdit.id, text, byKeyboard)}
                  />
                ) : null}
                {graphEdit && doc.objects[graphEdit]?.type === "graph" ? (
                  <GraphEditPanel
                    key={graphEdit}
                    graph={doc.objects[graphEdit] as Graph}
                    canvas={canvas}
                    addFunction={graphAddition}
                    onDone={(functions, refocus, parameters) =>
                      finishGraphEdit(graphEdit, functions, refocus, parameters)
                    }
                    onInteractive={(functions, parameters) => {
                      finishGraphEdit(graphEdit, functions, false, parameters);
                      openGraphing(graphEdit);
                    }}
                  />
                ) : null}
                {linked && canvasReady ? (
                  <LinkIcon
                    key={linked.id}
                    id={linked.id}
                    name={displayName(linked)}
                    canvas={canvas}
                    belowLink={webLinked?.id === linked.id}
                    onOpen={() => focusInSidebar(() => firstField.current ?? nameField.current)}
                  />
                ) : null}
                {/* A board that is only watched has nothing to do to what is chosen, so no bar over it. */}
                {canvasReady && !boardInert && !keeper?.viewOnly && tool === "select" && selectedObjects.length ? (
                  <ContextBar
                    objects={tool === "select" ? selectedObjects : []}
                    doc={doc}
                    title={TOOL_INFO[tool].label}
                    style={
                      styleBar
                        ? {
                            label: styleBar.label,
                            parts: styleBar.parts,
                            value: styleBar.value,
                            dark: resolved.canvasTheme === "dark",
                            onChange: onStyle,
                            textStyle,
                            onTextStyle,
                            strokeKind: selectedObjects.every((o) => o.type === "note") ? "text" : "color",
                          }
                        : undefined
                    }
                    onLink={() => {
                      setDetailsSection("links", true);
                      focusInSidebar(() => linkField.current);
                    }}
                    onCommand={(text) => runTypedCommand(text)}
                    onFontSize={(id, size) => actions.setFontSize(id, size)}
                    onFontSizes={(sizes) =>
                      actions.applyChanges(
                        sizes.map((s) => ({ kind: "update", id: s.id, patch: { fontSize: s.size } })),
                      )
                    }
                    frameHasContents={
                      selectedObjects.length === 1 &&
                      selectedObjects[0]!.type === "frame" &&
                      doc.order.some((id) => doc.objects[id]?.frameId === selectedObjects[0]!.id)
                    }
                    onAlign={alignSelected}
                    onDescribe={(obj) => {
                      if (obj.type === "image") focusInSidebar(() => firstField.current);
                      else {
                        // Said aloud and shown: before, a sighted student saw nothing happen (owner's item 55).
                        const text = textForObjects([obj], doc);
                        announce(text);
                        setDescribed({ name: typeName(obj), text });
                      }
                    }}
                    onRename={() => focusInSidebar(() => nameField.current)}
                    onReplace={replacePicture}
                    linkedHere={linkedHere(selectedObjects.length === 1 ? selectedObjects[0] : undefined)}
                    onUnlink={unlinkFromGraph}
                    {...(keeper?.objectActions && { extraActions: keeper.objectActions })}
                    canvas={canvas}
                    pinned={compact && !shortScreen}
                    hidden={Boolean(
                      placement || inlineEdit || calcEdit || graphEdit || solving || boardEditing === "gridMove",
                    )}
                    onEdit={(id) => editOnBoard(id)}
                    onRead={reader.supported ? (objects) => reader.read(textForObjects(objects, doc)) : undefined}
                    onDetails={() => {
                      setDrawer("details", true);
                    }}
                  />
                ) : null}
                {canvasReady && !boardInert && !keeper?.viewOnly && tool === "select" ? (
                  <WireBar doc={doc} onDisconnect={(link) => actions.disconnect(link)} />
                ) : null}
                {webLinked && canvasReady ? (
                  <OpenLink key={webLinked.id} id={webLinked.id} link={webLinked.link} canvas={canvas} />
                ) : null}
                {/* Over the board while the class is paused: dimmed, and nothing on it can be pressed or moved. */}
                {paused ? (
                  <div data-paused-cover="" aria-hidden="true" className="absolute inset-0 bg-bg opacity-60" />
                ) : null}
              </main>
              {geometryOpen ? (
                <GeometryMode
                  key={geometryOpen}
                  geometry={doc.objects[geometryOpen] as Geometry}
                  actions={actions}
                  dark={resolved.canvasTheme === "dark"}
                  onClose={closeGeometry}
                  canvas={canvas}
                  read={{
                    supported: reader.supported,
                    speaking: reader.speaking,
                    read: (text) => reader.read(text),
                    stop: reader.stop,
                  }}
                  history={{
                    canUndo: Boolean(lastPast),
                    canRedo: Boolean(lastFuture),
                    undoLabel: lastPast,
                    redoLabel: lastFuture,
                  }}
                />
              ) : null}
              {graphing ? (
                <InteractiveGraphing
                  key={graphing}
                  graph={doc.objects[graphing] as Graph}
                  actions={actions}
                  dark={resolved.canvasTheme === "dark"}
                  onClose={closeGraphing}
                  canvas={canvas}
                  read={{
                    supported: reader.supported,
                    speaking: reader.speaking,
                    read: () => reader.read(textForObjects([doc.objects[graphing]!], doc)),
                    stop: reader.stop,
                  }}
                  history={{
                    canUndo: Boolean(lastPast),
                    canRedo: Boolean(lastFuture),
                    undoLabel: lastPast,
                    redoLabel: lastFuture,
                  }}
                />
              ) : null}
              {tilesOpen ? (
                <TileMode
                  key={tilesOpen}
                  mat={doc.objects[tilesOpen] as Tiles}
                  link={tileLinkStatus(doc, doc.objects[tilesOpen] as Tiles)}
                  actions={actions}
                  dark={resolved.canvasTheme === "dark"}
                  onClose={closeTiles}
                  canvas={canvas}
                  read={{
                    supported: reader.supported,
                    speaking: reader.speaking,
                    read: () => reader.read(textForObjects([doc.objects[tilesOpen]!], doc)),
                    stop: reader.stop,
                  }}
                  history={{
                    canUndo: Boolean(lastPast),
                    canRedo: Boolean(lastFuture),
                    undoLabel: lastPast,
                    redoLabel: lastFuture,
                  }}
                />
              ) : null}
              {solving ? (
                <SolveSteps
                  key={solving}
                  equation={doc.objects[solving] as Equation | System}
                  actions={actions}
                  onClose={closeSolving}
                  canvas={canvas}
                  read={{
                    supported: reader.supported,
                    speaking: reader.speaking,
                    read: (text) => reader.read(text),
                    stop: reader.stop,
                  }}
                />
              ) : null}
              {classOpen && ClassPanel ? (
                <Suspense fallback={null}>
                  <ClassPanel
                    onClose={() => setClassOpen(false)}
                    returnFocus={classButton}
                    phoneClassName={phone ? (cramped ? PHONE_DRAWER_CRAMPED : PHONE_DRAWER) : undefined}
                    floatingClassName={cramped ? PANEL_PLACE_CRAMPED : PANEL_PLACE}
                    inert={covered}
                  />
                </Suspense>
              ) : null}
              {panelOpen ? (
                <BoardPanel
                  tab={panel.tab}
                  onTab={(tab) => setPanel(true, tab)}
                  onClose={() => setPanel(false)}
                  count={doc.order.length}
                  selected={selectedObjects}
                  takeFocus={!quietDrawers}
                  returnFocus={panelButton}
                  phoneClassName={phone ? (cramped ? PHONE_DRAWER_CRAMPED : PHONE_DRAWER) : undefined}
                  floatingClassName={cramped ? PANEL_PLACE_CRAMPED : PANEL_PLACE}
                  inert={covered}
                  onBack={() => {
                    setPanel(true, "list");
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLElement>(
                          '#outline [role="option"][aria-selected="true"], #outline [role="option"][tabindex="0"]',
                        )
                        ?.focus(),
                    );
                  }}
                  list={
                    <>
                      {keeper?.teacherHidden ? (
                        <p className="m-0 shrink-0 border-0 border-b border-solid border-line px-4 py-3 text-base">
                          {keeper.teacherHidden}
                        </p>
                      ) : null}
                      {helped ? (
                        <HelpList
                          help={helped}
                          heading={helpTitle}
                          onRead={(text) => {
                            reader.read(text);
                            announce(text);
                          }}
                        />
                      ) : null}
                      {over ? (
                        <MarksList
                          marks={over}
                          onRead={(text) => {
                            reader.read(text);
                            announce(text);
                          }}
                        />
                      ) : null}
                      {(under ?? backdrop) ? (
                        <BackgroundList
                          backdrop={(under ?? backdrop)!}
                          {...(under && { title: "The student's work, locked", readLabel: "Read their work" })}
                          onRead={(text) => {
                            reader.read(text);
                            announce(text);
                          }}
                        />
                      ) : null}
                      <OutlinePanel
                        doc={doc}
                        selection={selection}
                        onSelect={(ids) => actions.select(ids)}
                        onEdit={(id) => {
                          // Enter or a double-click: this object's Details, in its first field.
                          if (selection.length !== 1 || selection[0] !== id) actions.select([id]);
                          focusInSidebar(() => firstField.current ?? nameField.current);
                        }}
                        onRename={() => focusInSidebar(() => nameField.current)}
                        onDelete={(ids) => actions.remove(ids)}
                        onNudge={(ids, dx, dy) => actions.moveBy(ids, dx, dy)}
                        focusRequest={focusRequest}
                        onShowOnBoard={(ids) => {
                          if (phone) setPanel(false);
                          canvas.current?.scrollToObjects(ids);
                        }}
                        moreFallback={() => [
                          {
                            label: "Duplicate",
                            icon: <Copy size={18} />,
                            onSelect: () => canvas.current?.runAction("duplicate"),
                          },
                          {
                            label: "Lock or unlock",
                            icon: <Lock size={18} />,
                            onSelect: () => canvas.current?.runAction("lock"),
                          },
                          {
                            label: "Details",
                            icon: <PanelRight size={18} />,
                            onSelect: () => setPanel(true, "details"),
                          },
                        ]}
                      />
                    </>
                  }
                  name={
                    selectedObjects.length === 1 ? (
                      <DetailsName
                        obj={selectedObjects[0]!}
                        actions={actions}
                        registerNameField={(el) => {
                          nameField.current = el;
                        }}
                      />
                    ) : null
                  }
                  details={
                    <Inspector
                      objects={selectedObjects}
                      actions={actions}
                      dark={resolved.canvasTheme === "dark"}
                      onEdit={(id) => {
                        if (phone) setPanel(false);
                        canvas.current?.edit(id);
                      }}
                      onShowOnBoard={(ids) => {
                        if (phone) setPanel(false);
                        canvas.current?.scrollToObjects(ids);
                      }}
                      onRead={reader.supported ? (objects) => reader.read(textForObjects(objects, doc)) : undefined}
                      registerFirstField={(el) => {
                        firstField.current = el;
                      }}
                      registerLinkField={(el) => {
                        linkField.current = el;
                      }}
                      onInteractive={openGraphing}
                      onGeometry={openGeometry}
                      onSolve={openSolving}
                      doc={doc}
                      onWrapInFrame={wrapInFrame}
                      onUnlock={() => {
                        canvas.current?.runAction("lock");
                        // Its button goes with the notice it was in, so the keyboard stays in the panel, at its top.
                        document.querySelector<HTMLElement>("#board-panel [role=tab][aria-selected=true]")?.focus();
                      }}
                    />
                  }
                />
              ) : null}
            </div>
          </div>
        </div>

        <LiveRegions />
        <Dialog
          open={described !== null}
          onClose={() => setDescribed(null)}
          title={described ? `Description of ${described.name}` : "Description"}
          data-testid="describe-dialog"
        >
          <p>{described?.text}</p>
        </Dialog>
        <LinkGraphDialog
          doc={doc}
          table={linkingTable ? ((doc.objects[linkingTable] as Table | undefined) ?? null) : null}
          onClose={() => setLinkingTable(null)}
          onPick={linkTableTo}
          onNew={linkTableToNewGraph}
        />
        <ConnectDialog
          doc={doc}
          onConnect={(link) => actions.connect(link)}
          onDisconnect={(link) => {
            if (actions.disconnect(link)) announce("Disconnected.");
            canvas.current?.focus();
          }}
        />
        <PrintDialog
          open={printOpen !== false}
          worksheet={printOpen === "worksheet"}
          onClose={() => setPrintOpen(false)}
          onPrint={doPrint}
          pages={pages}
          page={page}
          printed={printedPage}
        />
        <SettingsDialog
          open={settingsOpen}
          openAt={settingsAt}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsAt(undefined);
          }}
          onShortcuts={() => {
            setSettingsOpen(false);
            setShortcutsView("keys");
            setShortcutsOpen(true);
          }}
        />
        <GlossaryDialog onAdd={keeper?.viewOnly ? undefined : (word) => chooseCardWord(word, { kind: "new" })} />
        <GlossaryCardPicker onChoose={chooseCardWord} />
        <ShortcutsDialog
          open={shortcutsOpen}
          view={shortcutsView}
          onClose={() => setShortcutsOpen(false)}
          onSettings={() => {
            setShortcutsOpen(false);
            setSettingsAt("keys");
            setSettingsOpen(true);
          }}
        />
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onImport(e)}
        />
      </div>
    </ClassRulesProvider>
  );
}
