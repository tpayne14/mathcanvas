import { announce } from "../a11y/announcer";
import { isSystemLatex, rowsOf } from "../math/systemRows";
import { applyCommand, graphLinkOf, type Command } from "./commands";
import { checkLink, describeLink } from "./connections";
import { linkedFunctions } from "./linkedFunctions";
import { readTableRows, viewportAround } from "./tablePoints";
import { deepEqual } from "./equality";
import { swapped } from "./table";
import {
  createEquation,
  createGeometry,
  createGraph,
  createNote,
  createGlossaryCard,
  createPicture,
  createShape,
  createSystem,
  createText,
} from "./factories";
import { createGeometryActions, type GeometryActions } from "./geometryActions";
import {
  capitalized,
  createFrameActions,
  frameChangeLabel,
  theObjectsInIt,
  withFrameContents,
  withoutCopiedFrameNames,
  type FrameActions,
} from "./frameActions";
import { createTemplate, templateInfo, type TemplateId } from "./templates";
import { sheetPicture, worksheetPageName, WORKSHEET_MAX_SHEETS, type Sheet } from "./worksheet";
import { frameContents } from "./frames";
import { currentPageId, newPage, pageObjectIds, pageTarget, stampAuthor, stampPage, type PageTarget } from "./pages";
import { canLink, linkName, webLink } from "./links";
import { withBindings } from "./bindings";
import { formatPoint, roundForDisplay, scalePoints } from "./geometry";
import { createMathActions, type MathActions } from "./mathActions";
import { displayName, nextAutoLabel } from "./naming";
import { settledPosition } from "./gridMath";
import { colorName, widthName } from "./palette";
import { styleParts } from "./style";
import { isTeachers } from "./teacherLock";
import type { WorkspaceStore } from "./store";
import {
  type DocObject,
  type NoteColor,
  type Link,
  type GraphDisplay,
  isLineKind,
  type ObjectId,
  objectOf,
  type ObjectPatch,
  type ObjectStyle,
  type Page,
  PAGE_NAME_MAX,
  PAGES_MAX,
  pageName,
  pagesOf,
  type Point,
  type ShapeKind,
  type Size,
  SYSTEM_FUNCTIONS_MAX,
  type SystemFunction,
  type WorkspaceDocument,
} from "./types";

/**
 * A change reported by a view (the canvas) in document terms. The view does not
 * know about commands or history; `applyChanges` turns these into one undoable step.
 */
export type ObjectChange =
  | { readonly kind: "add"; readonly object: DocObject }
  | { readonly kind: "update"; readonly id: ObjectId; readonly patch: ObjectPatch }
  | { readonly kind: "delete"; readonly id: ObjectId }
  | { readonly kind: "reorder"; readonly order: readonly ObjectId[] };

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Said when a picture is added: its name, and a nudge to describe it if it isn't. */
function pictureAdded(obj: DocObject): string {
  const alt = obj.type === "image" ? obj.alt.trim() : "";
  return alt
    ? `Added ${displayName(obj)}, showing “${alt}”`
    : `Added ${displayName(obj)}. Describe it in the details panel so it can be read aloud`;
}

function verbForPatch(patch: ObjectPatch): string {
  // Going into or out of a frame is said separately (see frameChangeLabel).
  const keys = Object.keys(patch).filter((k) => k !== "label" && k !== "frameId");
  if (keys.length === 0) return "Renamed";
  if (keys.every((k) => k === "position")) return "Moved";
  if (keys.every((k) => k === "rotation")) return "Rotated";
  if (keys.every((k) => k === "locked")) return patch.locked ? "Locked" : "Unlocked";
  if (keys.every((k) => k === "onBackground"))
    return patch.onBackground ? "Put on the background" : "Took off the background";
  if (keys.every((k) => k === "bold" || k === "italic" || k === "underline")) return "Restyled";
  if (keys.every((k) => k === "style" || k === "color")) return "Restyled";
  if (keys.every((k) => k === "text")) return "Edited";
  if (keys.every((k) => k === "kind")) return "Changed shape of";
  if (keys.every((k) => k === "latex")) return "Edited";
  if (keys.every((k) => k === "plotPoints")) return "Moved points on";
  if (keys.every((k) => k === "viewport")) return "Changed the view of";
  if (keys.every((k) => k === "center" || k === "unit")) return "Changed the view of";
  if (keys.some((k) => k === "functions" || k === "parameters")) return "Changed";
  if (keys.some((k) => k === "size" || k === "points" || k === "fontSize")) {
    return keys.includes("text") ? "Edited" : "Resized";
  }
  return "Changed";
}

/** Assigns automatic labels ("Rectangle 2") to new objects that have none. */
function withAutoLabels(doc: WorkspaceDocument, objects: readonly DocObject[]): DocObject[] {
  let scratch = doc;
  return objects.map((obj) => {
    const labeled = obj.label ? obj : { ...obj, label: nextAutoLabel(scratch, obj) };
    scratch = {
      ...scratch,
      objects: { ...scratch.objects, [labeled.id]: labeled },
      order: [...scratch.order, labeled.id],
    };
    return labeled;
  });
}

export interface WorkspaceActions extends MathActions, FrameActions, GeometryActions {
  addText(input: { text: string; position: Point; fontSize?: number; label?: string }): DocObject;
  /** Adds a sticky note (yellow unless a color is given). */
  addNote(input: {
    text?: string;
    position: Point;
    size?: Size;
    color?: NoteColor;
    fontSize?: number;
    label?: string;
  }): DocObject;
  /** Adds a glossary card for a glossary word (its id, the entry's `word`). */
  addGlossaryCard(input: { term: string; position: Point; fontSize?: number; width?: number }): DocObject;
  /** Changes the word a glossary card shows (one undo step). */
  setGlossaryTerm(id: ObjectId, term: string): boolean;
  addShape(input: { kind: ShapeKind; position: Point; size?: Size; text?: string; label?: string }): DocObject;
  addEquation(input: { latex: string; position: Point; fontSize?: number; label?: string }): DocObject;
  /** Adds a system: its functions (two empty ones by default) stacked under a brace. */
  addSystem(input: {
    functions?: readonly string[];
    rows?: readonly SystemFunction[];
    position: Point;
    fontSize?: number;
    label?: string;
  }): DocObject;
  addGraph(input: {
    position: Point;
    functions?: readonly string[];
    size?: Size;
    label?: string;
    /** A number line, or a graph on the plane; missing, decided by its first function. */
    display?: GraphDisplay;
    /** How big its numbers are, in board units; missing: the default. */
    textSize?: number;
  }): DocObject;
  /** Links a table to a graph: its rows plot there. One undo step. False if it changed nothing. */
  linkGraph(source: ObjectId, graph: ObjectId, fill?: boolean): boolean;
  /** Takes a table's or equation's link to its graph away. One undo step. */
  unlinkGraph(source: ObjectId): boolean;
  /**
   * Joins two ports with a link (Track N): an equation to a graph, a graph's function to a table column, or a table
   * column to a graph. One undo step. Anything else is refused, with the reason in `message`.
   */
  connect(link: Link): { ok: boolean; message: string };
  /** Takes a link away. One undo step. False if there is no such link. */
  disconnect(link: Link): boolean;
  /**
   * Adds an object and joins it to another by a link (an equation's mat, a mat's equation), in one undo step. The
   * link's ends may name the new object. Refused (nothing added) if the link isn't allowed.
   */
  addLinked(object: DocObject, link: Link, label: string): { ok: boolean; message: string; object?: DocObject };
  /**
   * Makes a new graph beside a table, showing its points, and links the table to it, in one undo step.
   * Returns the new graph, or null if there's no such table.
   */
  linkToNewGraph(table: ObjectId, fill?: boolean): DocObject | null;
  /** A new, empty geometry object, to add shapes to in Geometry mode. */
  addGeometry(input: { position: Point; size?: Size; textSize?: number; label?: string }): DocObject;
  /**
   * Takes a geometry with no shapes off the board (Geometry mode was left
   * without adding any). Added just before (its adding is the last change), it's
   * as if it was never added; otherwise removing it is an undo step of its own.
   * False if it has shapes, or isn't there.
   */
  dropEmptyGeometry(id: ObjectId): boolean;
  addPicture(input: { position: Point; src: string; size: Size; alt?: string; label?: string }): DocObject;
  /** A picture's description (its alt text), read by screen readers and read-aloud. */
  describePicture(id: ObjectId, alt: string): boolean;
  /**
   * Links objects to a web or email address (as typed: "example.com" works), or
   * takes their links away (null or ""). Only text, shapes, drawings and
   * pictures take one. False if nothing changed or the address isn't one.
   */
  setLink(ids: readonly ObjectId[], link: string | null): boolean;
  addObjects(objects: readonly DocObject[], label?: string): DocObject[];
  update(id: ObjectId, patch: ObjectPatch, label?: string): boolean;
  /** Swaps a table's rows and columns (its variables across instead of down, or back): one undo step; values stay with their variable. */
  swapTable(id: ObjectId): boolean;
  setText(id: ObjectId, text: string): boolean;
  rename(id: ObjectId, label: string): boolean;
  /** Moves to the position; a coordinate left out stays as the object has it now (so X then Y typed in quick succession both land). */
  moveTo(id: ObjectId, position: Partial<Point>): boolean;
  moveBy(ids: readonly ObjectId[], dx: number, dy: number): boolean;
  resize(id: ObjectId, size: Size): boolean;
  rotate(id: ObjectId, degrees: number): boolean;
  setStyle(id: ObjectId, style: Partial<ObjectStyle>): boolean;
  /** Colors, fills or widens several objects in one step; each only takes the parts it has. */
  restyle(ids: readonly ObjectId[], style: Partial<ObjectStyle>): boolean;
  setFontSize(id: ObjectId, fontSize: number): boolean;
  remove(ids: readonly ObjectId[]): boolean;
  /** Edits reported by the canvas, as one step; `coalesce` merges a run of them (arrow-key moves) into one. */
  applyChanges(changes: readonly ObjectChange[], options?: { coalesce?: string }): boolean;
  replaceDocument(doc: WorkspaceDocument, label: string): boolean;
  clear(): boolean;
  /**
   * Puts objects on the page's locked background, or takes them off it (Track D, step D2): one undo step, a
   * checked `update`. Only the ones that change are touched. Out of reach of a student once on it, so nothing is
   * selected afterwards unless the background is unlocked for editing.
   */
  setBackground(ids: readonly ObjectId[], on: boolean): boolean;
  /** Unlocks (true) or locks (false) the background for editing: view state, not a document change. */
  editBackground(on: boolean): void;
  /** The student's state of an assignment's board: what the teacher placed can't be changed (teacherLock.ts). */
  lockTeachersWork(on: boolean): void;
  /** The whole board can't be changed from here (handed-in work that is locked). Changes from the server still come in. */
  setReadOnly(on: boolean): void;
  /**
   * Adds a template (templates.ts) to the locked background of the page being looked at, with its top-left corner
   * at `at`, or, with `newPage`, to a new page after this one that is then gone to. One undo step. Null if the
   * board has as many pages as it can.
   */
  addTemplate(id: TemplateId, options?: { at?: Point; newPage?: boolean }): DocObject[] | null;
  /**
   * Brings a worksheet in (Track E, step E1): one new page after this one for each sheet, named "Worksheet p. 3",
   * with the sheet as a picture on that page's locked background, its top-left at (40, 40). One undo step. The
   * first new page is gone to. `firstSheet` numbers the page names (a PDF's own page number). Null if there are no
   * sheets, too many, or the board would have more pages than it can.
   */
  addWorksheet(sheets: readonly Sheet[], options?: { firstSheet?: number }): DocObject[] | null;
  /**
   * Adds a page after the one being looked at and goes to it (one undo step). A name is optional (an unnamed page
   * is told by its place). Null if the board has as many pages as it can.
   */
  addPage(name?: string): Page | null;
  /**
   * Goes to a page: "next", "previous", "first", "last" or its number (1 is the first). Nothing changes on the
   * board and nothing is selected. Null if there is no such page.
   */
  goToPage(target: PageTarget | ObjectId): Page | null;
  /** Names a page (the one being looked at when no id is given); an empty name makes it unnamed. */
  renamePage(name: string, id?: ObjectId): boolean;
  /** Takes a page and what's on it away (the one being looked at when no id is given) and goes to the next. False for the last page. */
  deletePage(id?: ObjectId): boolean;
  /** Moves a page to a place among the pages (1 is the first); the one being looked at when no id is given. */
  movePage(place: number, id?: ObjectId): boolean;
  undo(): boolean;
  redo(): boolean;
  select(ids: readonly ObjectId[]): void;
}

/** How far a graph made for a table sits from its right edge, in board units. */
const NEW_GRAPH_GAP = 40;

export function createActions(
  store: WorkspaceStore,
  /** Whether what is added now is a student's (Student mode): it is marked, so a worksheet can leave it out. */
  student: () => boolean = () => false,
): WorkspaceActions {
  const doc = () => store.getState().doc;
  const get = (id: ObjectId) => objectOf(doc(), id);
  // What a change adds goes on the page being looked at (the store takes commands as they are: see `stampPage`).
  const run = (command: Command, label: string, options?: { select?: readonly ObjectId[]; coalesce?: string }) =>
    store
      .getState()
      .execute(stampAuthor(stampPage(command, currentPageId(doc(), store.getState().page)), student()), label, options);
  // Every change carries what joined arrows and lines need to follow it (bindings.ts), in the same undo step.
  const execute = (command: Command, label: string, select?: readonly ObjectId[]) =>
    run(withBindings(doc(), command), label, select ? { select } : undefined);

  const actions: WorkspaceActions = {
    ...createMathActions({
      get,
      indexOf: (id) => doc().order.indexOf(id),
      execute: (command, label, coalesce) => run(command, label, coalesce ? { coalesce } : undefined),
      autoLabel: (obj) => nextAutoLabel(doc(), obj),
      linked: (graph) => linkedFunctions(doc(), graph),
    }),
    ...createFrameActions({ doc, execute }),
    ...createGeometryActions({
      get,
      execute: (command, label, coalesce) =>
        run(withBindings(doc(), command), label, coalesce ? { coalesce } : undefined),
    }),

    addText(input) {
      const obj = createText(input);
      actions.addObjects([obj], `Added text ${obj.text.trim() ? `“${displayName(obj)}”` : ""}`.trim());
      return get(obj.id) ?? obj;
    },

    addShape(input) {
      const obj = createShape(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    addEquation(input) {
      // An equation written as a system (a cases environment, or two equations with "and") is a system of equations.
      const rows = isSystemLatex(input.latex) ? rowsOf(input.latex) : [];
      const obj =
        rows.length >= 2 && rows.length <= SYSTEM_FUNCTIONS_MAX
          ? createSystem({
              functions: rows,
              position: input.position,
              ...(input.fontSize === undefined ? {} : { fontSize: input.fontSize }),
              ...(input.label === undefined ? {} : { label: input.label }),
            })
          : createEquation(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    addNote(input) {
      const obj = createNote(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    addGlossaryCard(input) {
      const obj = createGlossaryCard(input);
      const [added] = actions.addObjects([obj], `Added a glossary card: ${input.term}`);
      return added ?? obj;
    },

    setGlossaryTerm(id, term) {
      const obj = get(id);
      if (!obj || obj.type !== "glossaryCard") return false;
      return execute({ type: "update", id, patch: { term } }, `Changed the glossary card to ${term}`);
    },

    addSystem(input) {
      const obj = createSystem(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    addPicture(input) {
      const obj = createPicture(input);
      const [added] = actions.addObjects([obj], pictureAdded(withAutoLabels(doc(), [obj])[0]!));
      return added ?? obj;
    },

    describePicture(id, alt) {
      const obj = get(id);
      if (obj?.type !== "image" || obj.alt === alt) return false;
      const said = alt.trim()
        ? `Described ${displayName(obj)} as “${alt.trim()}”`
        : `Removed the description of ${displayName(obj)}`;
      return execute({ type: "update", id, patch: { alt } }, said);
    },

    setLink(ids, typed) {
      const targets = ids.map(get).filter((o): o is DocObject => Boolean(o && canLink(o)));
      const link = typed?.trim() ? webLink(typed) : null;
      if (!targets.length || (typed?.trim() && !link)) return false;
      const changing = targets.filter((o) => (o.link ?? null) !== link);
      if (!changing.length) return false;
      const commands: Command[] = changing.map((o) => ({ type: "update", id: o.id, patch: { link } }));
      const named = changing.length === 1 ? displayName(changing[0]!) : `${changing.length} objects`;
      const said = link ? `Linked ${named} to ${linkName(link)}` : `Removed the link from ${named}`;
      return execute(commands.length === 1 ? commands[0]! : { type: "batch", commands }, said);
    },

    addGraph(input) {
      const obj = createGraph(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    linkGraph(source, graph, fill = false) {
      const obj = get(source);
      const target = get(graph);
      if (!obj || target?.type !== "graph") return false;
      const filled = fill && obj.type === "table";
      return execute(
        { type: "linkGraph", source, graph, ...(filled ? { fill: true } : {}) },
        `Linked ${displayName(obj)} to ${displayName(target)}${filled ? ", its y column filled from the graph" : ""}`,
        [source],
      );
    },

    connect(link) {
      const checked = checkLink(doc(), link);
      if (!checked.ok) return { ok: false, message: checked.reason };
      const said = describeLink(doc(), link);
      const done = execute({ type: "connect", link }, `Connected ${said}`, [link.from.object]);
      return { ok: true, message: done ? `Connected ${said}` : `Already connected: ${said}` };
    },

    addLinked(object, link, label) {
      const [added] = withAutoLabels(doc(), [object]);
      // The link is checked as it will stand once the object is on the board.
      const probe = applyCommand(doc(), { type: "add", entries: [{ object: added! }] }).doc;
      const checked = checkLink(probe, link);
      if (!checked.ok) return { ok: false, message: checked.reason };
      execute(
        {
          type: "batch",
          commands: [
            { type: "add", entries: [{ object: added! }] },
            { type: "connect", link },
          ],
        },
        label,
      );
      return { ok: true, message: label, object: get(added!.id) ?? added! };
    },

    disconnect(link) {
      const said = describeLink(doc(), link);
      return execute({ type: "disconnect", link }, `Disconnected ${said}`, [link.from.object]);
    },

    unlinkGraph(source) {
      const obj = get(source);
      const graph = obj && graphLinkOf(obj);
      if (!obj || graph === undefined) return false;
      const target = get(graph);
      return execute(
        { type: "unlinkGraph", source },
        `Unlinked ${displayName(obj)}${target ? ` from ${displayName(target)}` : ""}`,
        [source],
      );
    },

    linkToNewGraph(tableId, fill = false) {
      const table = get(tableId);
      if (table?.type !== "table") return null;
      const viewport = viewportAround(readTableRows(table.cells).points);
      const [graph] = withAutoLabels(doc(), [
        createGraph({
          position: { x: table.position.x + table.size.width + NEW_GRAPH_GAP, y: table.position.y },
          display: "plane",
          ...(viewport ? { viewport } : {}),
        }),
      ]);
      execute(
        {
          type: "batch",
          commands: [
            { type: "add", entries: [{ object: graph! }] },
            { type: "linkGraph", source: tableId, graph: graph!.id, ...(fill ? { fill: true } : {}) },
          ],
        },
        `Made ${displayName(graph!)} for ${displayName(table)}`,
        [tableId],
      );
      return get(graph!.id) ?? graph!;
    },

    addGeometry(input) {
      const obj = createGeometry(input);
      const [added] = actions.addObjects([obj]);
      return added ?? obj;
    },

    dropEmptyGeometry(id) {
      const geo = get(id);
      if (geo?.type !== "geometry" || geo.figures.length) return false;
      const label = `Removed ${displayName(geo)}: it had no shapes`;
      const last = store.getState().past.at(-1)?.command;
      if (last?.type === "add" && last.entries.length === 1 && last.entries[0]!.object.id === id)
        return store.getState().discard(label);
      return execute({ type: "delete", ids: [id] }, label);
    },

    addObjects(objects, label) {
      if (objects.length === 0) return [];
      const labeled = withAutoLabels(doc(), objects);
      const only = labeled[0]!;
      const text =
        label ??
        (labeled.length === 1
          ? `Added ${only.type === "text" ? "text" : only.type === "equation" ? "equation" : ""} ${displayName(only)}`.replace(
              /\s+/g,
              " ",
            )
          : `Added ${plural(labeled.length, "object")}`);
      execute(
        { type: "add", entries: labeled.map((object) => ({ object })) },
        text,
        labeled.map((o) => o.id),
      );
      return labeled;
    },

    update(id, patch, label) {
      const obj = get(id);
      if (!obj) return false;
      return execute({ type: "update", id, patch }, label ?? `${verbForPatch(patch)} ${displayName(obj)}`);
    },

    swapTable(id) {
      const table = get(id);
      if (table?.type !== "table") return false;
      const { layout, size, position } = swapped(table);
      return execute(
        {
          type: "update",
          id,
          patch: { size, position, ...(layout ? { layout } : {}) },
          ...(layout ? {} : { clear: ["layout"] }),
        },
        `Swapped the rows and columns of ${displayName(table)}: now ${layout ? "across" : "down"}`,
        [id],
      );
    },

    setText(id, text) {
      const obj = get(id);
      if (!obj || (obj.type !== "text" && obj.type !== "note" && obj.type !== "shape")) return false;
      return execute({ type: "update", id, patch: { text } }, `Changed text of ${displayName(obj)}`);
    },

    rename(id, label) {
      const obj = get(id);
      if (!obj) return false;
      if (obj.type === "question") {
        announce("A question's name is its number, and can't be changed.");
        return false;
      }
      if (obj.type === "sticker") {
        announce("A sticker's words can't be changed. Add a sticky note to say more.");
        return false;
      }
      const clean = label.trim();
      const said = clean ? `Renamed to ${clean}` : `Removed the name of ${displayName(obj)}`;
      return execute({ type: "update", id, patch: { label: clean } }, said);
    },

    moveTo(id, at) {
      const obj = get(id);
      if (!obj) return false;
      let position: Point = { x: at.x ?? obj.position.x, y: at.y ?? obj.position.y };
      // A frame takes what's in it along, as it does on the canvas.
      if (obj.type === "frame") return actions.moveBy([id], position.x - obj.position.x, position.y - obj.position.y);
      // A grid math block lands on its box grid, clear of the other blocks.
      if (obj.type === "gridMath") position = settledPosition(doc(), obj, position, new Set([id]));
      return execute(
        { type: "update", id, patch: { position } },
        `Moved ${displayName(obj)} to ${formatPoint(position)}`,
      );
    },

    moveBy(ids, dx, dy) {
      // A frame takes what's in it along, as it does on the canvas.
      const targets = withFrameContents(doc(), ids)
        .map(get)
        .filter((o): o is DocObject => Boolean(o));
      if (targets.length === 0) return false;
      const asked = ids.map(get).filter((o): o is DocObject => Boolean(o));
      const frame = asked.length === 1 && asked[0]!.type === "frame" ? asked[0]! : undefined;
      const moving = new Set(targets.map((o) => o.id));
      const landing = (o: DocObject) =>
        o.type === "gridMath"
          ? settledPosition(doc(), o, { x: o.position.x + dx, y: o.position.y + dy }, moving)
          : { x: o.position.x + dx, y: o.position.y + dy };
      const commands: Command[] = targets.map((o) => ({
        type: "update",
        id: o.id,
        patch: { position: landing(o) },
      }));
      const only = frame ?? targets[0]!;
      const to = `Moved ${displayName(only)} to ${formatPoint(landing(only))}`;
      const label =
        targets.length === 1
          ? to
          : frame
            ? `${to}, with ${theObjectsInIt(targets.length - 1)}`
            : `Moved ${plural(targets.length, "object")}`;
      return execute({ type: "batch", commands }, label);
    },

    resize(id, size) {
      const obj = get(id);
      if (!obj || obj.type === "text" || obj.type === "equation") return false;
      const clean = { width: Math.max(0, size.width), height: Math.max(0, size.height) };
      const usesPoints = obj.type === "freehand" || (obj.type === "shape" && isLineKind(obj.kind));
      const patch: ObjectPatch = usesPoints ? { size: clean, points: scalePoints(obj.points, clean) } : { size: clean };
      return execute(
        { type: "update", id, patch },
        `Resized ${displayName(obj)} to ${roundForDisplay(clean.width)} by ${roundForDisplay(clean.height)}`,
      );
    },

    rotate(id, degrees) {
      const obj = get(id);
      // Frames, question boxes and stickers can't be turned, on the canvas or here.
      if (!obj || obj.type === "frame" || obj.type === "question" || obj.type === "sticker") return false;
      const rotation = ((degrees % 360) + 360) % 360;
      return execute(
        { type: "update", id, patch: { rotation } },
        `Rotated ${displayName(obj)} to ${Math.round(rotation)} degrees`,
      );
    },

    setStyle(id, style) {
      const obj = get(id);
      if (!obj || obj.type === "frame" || obj.type === "question" || obj.type === "sticker") return false;
      return execute(
        { type: "update", id, patch: { style: { ...obj.style, ...style } } },
        `Restyled ${displayName(obj)}`,
      );
    },

    restyle(ids, style) {
      const commands: Command[] = [];
      const changed: DocObject[] = [];
      for (const id of ids) {
        const obj = get(id);
        if (!obj) continue;
        const parts = styleParts(obj);
        // A geometry's color is its shapes' color: every shape takes it, in this one step.
        if (obj.type === "geometry") {
          if (!parts.stroke || style.stroke === undefined) continue;
          const color = style.stroke;
          if (obj.figures.every((f) => f.style.color === color)) continue;
          commands.push({
            type: "update",
            id,
            patch: { figures: obj.figures.map((f) => ({ ...f, style: { ...f.style, color } })) },
          });
          changed.push(obj);
          continue;
        }
        const next: ObjectStyle = {
          stroke: parts.stroke && style.stroke !== undefined ? style.stroke : obj.style.stroke,
          fill: parts.fill && style.fill !== undefined ? style.fill : obj.style.fill,
          strokeWidth: parts.width && style.strokeWidth !== undefined ? style.strokeWidth : obj.style.strokeWidth,
        };
        if (deepEqual(next, obj.style)) continue;
        commands.push({ type: "update", id, patch: { style: next } });
        changed.push(obj);
      }
      if (commands.length === 0) return false;
      const target = changed.length === 1 ? displayName(changed[0]!) : plural(changed.length, "object");
      const keys = Object.keys(style);
      const label =
        keys.length !== 1
          ? `Restyled ${target}`
          : style.stroke !== undefined
            ? `Colored ${target} ${colorName(style.stroke)}`
            : style.fill !== undefined
              ? style.fill === null
                ? `Removed the fill from ${target}`
                : `Filled ${target} ${colorName(style.fill)}`
              : `Made the lines of ${target} ${widthName(style.strokeWidth!)}`;
      return execute(commands.length === 1 ? commands[0]! : { type: "batch", commands }, label);
    },

    setFontSize(id, fontSize) {
      const obj = get(id);
      if (
        !obj ||
        (obj.type !== "text" &&
          obj.type !== "note" &&
          obj.type !== "glossaryCard" &&
          obj.type !== "equation" &&
          obj.type !== "system" &&
          obj.type !== "shape")
      )
        return false;
      return execute(
        { type: "update", id, patch: { fontSize } },
        `Set text size of ${displayName(obj)} to ${fontSize}`,
      );
    },

    remove(ids) {
      const targets = ids.map(get).filter((o): o is DocObject => Boolean(o));
      if (targets.length === 0) return false;
      let label =
        targets.length === 1 ? `Deleted ${displayName(targets[0]!)}` : `Deleted ${plural(targets.length, "object")}`;
      // What was in a deleted frame stays on the board (see applyDelete); say so.
      const doomed = new Set(targets.map((o) => o.id));
      const kept = targets
        .filter((o) => o.type === "frame")
        .flatMap((f) => frameContents(doc(), f.id))
        .filter((o) => !doomed.has(o.id));
      if (kept.length) label += `. ${capitalized(theObjectsInIt(kept.length))} stayed on the board`;
      return execute({ type: "delete", ids: targets.map((o) => o.id) }, label);
    },

    applyChanges(changes, options) {
      const current = doc();
      // Views may report against a slightly older document; drop what no longer applies.
      const adds = withAutoLabels(
        current,
        withoutCopiedFrameNames(
          current,
          changes.flatMap((c) => (c.kind === "add" && !objectOf(current, c.object.id) ? [c.object] : [])),
        ),
      );
      const updates = changes.filter(
        (c): c is Extract<ObjectChange, { kind: "update" }> => c.kind === "update" && Boolean(objectOf(current, c.id)),
      );
      const deletes = changes.filter(
        (c): c is Extract<ObjectChange, { kind: "delete" }> => c.kind === "delete" && Boolean(objectOf(current, c.id)),
      );
      const reorder = [...changes].reverse().find((c) => c.kind === "reorder");

      const commands: Command[] = [];
      if (adds.length) commands.push({ type: "add", entries: adds.map((object) => ({ object })) });
      for (const u of updates) commands.push({ type: "update", id: u.id, patch: u.patch });
      if (deletes.length) commands.push({ type: "delete", ids: deletes.map((d) => d.id) });
      if (reorder) {
        const deleted = new Set(deletes.map((d) => d.id));
        const finalIds = [...current.order.filter((id) => !deleted.has(id)), ...adds.map((a) => a.id)];
        const finalSet = new Set(finalIds);
        // The view reports the page it shows: what is on the other pages keeps its places, and the page's
        // objects take the places the page had, in the new order (with one page that is every place).
        const here = new Set(pageObjectIds(current, currentPageId(current, store.getState().page)));
        for (const a of adds) here.add(a.id);
        const wanted = reorder.order.filter((id) => finalSet.has(id) && here.has(id));
        const wantedSet = new Set(wanted);
        const mine = [...wanted, ...finalIds.filter((id) => here.has(id) && !wantedSet.has(id))];
        let next = 0;
        const order = finalIds.map((id) => (here.has(id) ? mine[next++]! : id));
        commands.push({ type: "setOrder", order });
      }
      if (commands.length === 0) return false;

      let label: string;
      const total = adds.length + updates.length + deletes.length;
      const framed = frameChangeLabel(current, { adds, updates, deletes: deletes.map((d) => d.id) }, verbForPatch);
      if (framed) {
        label = framed;
      } else if (total === 0) {
        label = "Changed the stacking order";
      } else if (adds.length === 1 && total === 1) {
        const added = adds[0]!;
        label =
          added.type === "text"
            ? `Added text ${displayName(added)}`
            : added.type === "image"
              ? pictureAdded(added)
              : `Drew ${displayName(added)}`;
      } else if (deletes.length === 1 && total === 1) {
        label = `Deleted ${displayName(objectOf(current, deletes[0]!.id)!)}`;
      } else if (updates.length === 1 && total === 1) {
        const u = updates[0]!;
        label = `${verbForPatch(u.patch)} ${displayName(objectOf(current, u.id)!)}`;
      } else if (updates.length === total && updates.every((u) => verbForPatch(u.patch) === "Moved")) {
        label = `Moved ${plural(total, "object")}`;
      } else if (adds.length === total) {
        label = `Added ${plural(total, "object")}`;
      } else if (deletes.length === total) {
        label = `Deleted ${plural(total, "object")}`;
      } else {
        label = `Changed ${plural(total, "object")}`;
      }
      if (options?.coalesce) {
        return run(withBindings(current, { type: "batch", commands }), label, options);
      }
      return execute({ type: "batch", commands }, label);
    },

    replaceDocument(next, label) {
      return execute({ type: "replace", doc: next }, label, []);
    },

    clear() {
      const current = doc();
      if (current.order.length === 0) return false;
      // The locked background stays, with the pages it is on, unless a teacher has unlocked it. So does everything
      // the teacher placed on a board a student has.
      const { editBackground, teacherLock } = store.getState();
      const kept = current.order.filter((id) => {
        const obj = current.objects[id]!;
        return (!editBackground && obj.onBackground) || (teacherLock && isTeachers(obj));
      });
      if (kept.length) {
        if (kept.length === current.order.length) return false;
        const objects = Object.fromEntries(kept.map((id) => [id, current.objects[id]!]));
        return execute({ type: "replace", doc: { ...current, objects, order: kept } }, "Cleared the board", []);
      }
      const { pages: _pages, ...bare } = current;
      return execute({ type: "replace", doc: { ...bare, objects: {}, order: [] } }, "Cleared the board", []);
    },

    setBackground(ids, on) {
      const targets = ids
        .filter((id, i) => ids.indexOf(id) === i)
        .map(get)
        .filter((o): o is DocObject => Boolean(o) && Boolean(o!.onBackground) !== on);
      if (targets.length === 0) return false;
      const commands: Command[] = targets.map((o) => ({
        type: "update",
        id: o.id,
        patch: { onBackground: on ? true : null },
      }));
      const verb = on ? "Put" : "Took";
      const label =
        targets.length === 1
          ? `${verb} ${displayName(targets[0]!)} ${on ? "on" : "off"} the background`
          : `${verb} ${plural(targets.length, "object")} ${on ? "on" : "off"} the background`;
      const editing = store.getState().editBackground;
      return execute(
        commands.length === 1 ? commands[0]! : { type: "batch", commands },
        label,
        editing ? targets.map((o) => o.id) : [],
      );
    },

    addTemplate(id, options = {}) {
      const state = store.getState();
      const at = options.at ?? { x: 80, y: 80 };
      const name = templateInfo(id).name;
      if (!options.newPage) {
        const objects = createTemplate(id, at);
        const ok = run(
          { type: "add", entries: objects.map((object) => ({ object })) },
          `Added the ${name} template to the background`,
          { select: [] },
        );
        return ok ? objects : null;
      }
      const pages = pagesOf(state.doc);
      if (pages.length >= PAGES_MAX) return null;
      const here = pages.findIndex((p) => p.id === currentPageId(state.doc, state.page));
      const page = newPage();
      const objects = createTemplate(id, at).map((o) => ({ ...o, page: page.id }) as DocObject);
      const ok = run(
        {
          type: "batch",
          commands: [
            { type: "addPage", page, index: here + 1 },
            { type: "add", entries: objects.map((object) => ({ object })) },
          ],
        },
        `Added a page from the ${name} template`,
        { select: [] },
      );
      if (!ok) return null;
      store.getState().setPage(page.id);
      return objects;
    },

    addWorksheet(sheets, options = {}) {
      const state = store.getState();
      const pages = pagesOf(state.doc);
      if (sheets.length === 0 || sheets.length > WORKSHEET_MAX_SHEETS) return null;
      if (pages.length + sheets.length > PAGES_MAX) return null;
      const here = pages.findIndex((p) => p.id === currentPageId(state.doc, state.page));
      const first = options.firstSheet ?? 1;
      const made = sheets.map((sheet, i) => {
        const name = worksheetPageName(first + i);
        const page = newPage(name);
        return { page, picture: sheetPicture(sheet, { x: 40, y: 40 }, page.id, name) };
      });
      const ok = run(
        {
          type: "batch",
          commands: [
            ...made.map(({ page }, i) => ({ type: "addPage" as const, page, index: here + 1 + i })),
            { type: "add", entries: made.map(({ picture }) => ({ object: picture })) },
          ],
        },
        sheets.length === 1 ? "Brought in a worksheet as a page" : `Brought in a worksheet as ${sheets.length} pages`,
        { select: [] },
      );
      if (!ok) return null;
      store.getState().setPage(made[0]!.page.id);
      return made.map(({ picture }) => picture);
    },

    lockTeachersWork(on) {
      store.getState().setTeacherLock(on);
    },

    setReadOnly(on) {
      store.getState().setReadOnly(on);
    },

    editBackground(on) {
      store.getState().setEditBackground(on);
    },

    addPage(name = "") {
      const current = doc();
      const pages = pagesOf(current);
      if (pages.length >= PAGES_MAX) return null;
      const here = pages.findIndex((p) => p.id === currentPageId(current, store.getState().page));
      const page = newPage(name.trim().slice(0, PAGE_NAME_MAX));
      const ok = store
        .getState()
        .execute({ type: "addPage", page, index: here + 1 }, `Added page ${here + 2}`, { select: [] });
      if (!ok) return null;
      store.getState().setPage(page.id);
      return page;
    },

    goToPage(target) {
      const state = store.getState();
      const from = currentPageId(state.doc, state.page);
      const page =
        typeof target === "string" && !["next", "previous", "first", "last"].includes(target)
          ? (pagesOf(state.doc).find((p) => p.id === target) ?? null)
          : pageTarget(state.doc, from, target as PageTarget);
      if (!page) return null;
      state.setPage(page.id);
      return page;
    },

    renamePage(name, id) {
      const state = store.getState();
      const page = id ?? currentPageId(state.doc, state.page);
      const clean = name.trim().slice(0, PAGE_NAME_MAX);
      if (!pagesOf(state.doc).some((p) => p.id === page)) return false;
      return state.execute(
        { type: "renamePage", id: page, name: clean },
        clean ? `Named ${pageName(state.doc, page)} “${clean}”` : `Took the name off ${pageName(state.doc, page)}`,
      );
    },

    deletePage(id) {
      const state = store.getState();
      const pages = pagesOf(state.doc);
      const page = id ?? currentPageId(state.doc, state.page);
      const at = pages.findIndex((p) => p.id === page);
      if (at < 0 || pages.length < 2) return false;
      // What a student can't delete, a page can't take with it: the teacher unlocks the background first.
      if (!state.editBackground && pageObjectIds(state.doc, page).some((o) => state.doc.objects[o]?.onBackground)) {
        announce("This page has a locked background. A teacher unlocks it first (say edit the background).");
        return false;
      }
      const said = `Deleted ${pageName(state.doc, page)}`;
      // Before it goes, look at the page that takes its place.
      if (page === currentPageId(state.doc, state.page)) state.setPage(pages[at + 1]?.id ?? pages[at - 1]!.id);
      const ok = state.execute({ type: "deletePage", id: page }, said, { select: [] });
      if (!ok) state.setPage(page);
      return ok;
    },

    movePage(place, id) {
      const state = store.getState();
      const page = id ?? currentPageId(state.doc, state.page);
      if (!pagesOf(state.doc).some((p) => p.id === page)) return false;
      return state.execute(
        { type: "movePage", id: page, index: place - 1 },
        `Moved ${pageName(state.doc, page)} to place ${Math.max(1, Math.min(place, pagesOf(state.doc).length))}`,
      );
    },

    undo: () => store.getState().undo(),
    redo: () => store.getState().redo(),
    select: (ids) => store.getState().select(ids),
  };

  return actions;
}
