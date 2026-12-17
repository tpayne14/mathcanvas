import type { DocObject } from "../../doc/types";
import type { ButtonSize, SettingsValues } from "../../settings/settings";

/**
 * Which actions a context bar offers, in order: the one place that lists every bar's buttons (the contextual
 * bar floating over the selection, ContextBar.tsx, draws them). Later steps (a multi-selection's bar, resizing
 * together) add to this list and to the matching `render` table in ContextBar.tsx; nothing else decides what
 * a bar shows.
 */
export type BarAction =
  | "edit"
  | "solve"
  | "addFunction"
  | "removeFunction"
  | "linkSystem"
  | "listen"
  | "makeSquare"
  | "editText"
  | "noteColor"
  | "changeWord"
  | "textFormat"
  | "fillBoxes"
  | "boxMenu"
  | "boxHint"
  | "factoredForm"
  | "tilesAdd"
  | "tilesTake"
  | "tilesAddBoth"
  | "tilesTakeBoth"
  | "tilesSplit"
  | "tilesZeroPairs"
  | "tilesWriteEquation"
  | "tilesUpdate"
  | "tilesAddLeft"
  | "tilesTakeLeft"
  | "tilesAddRight"
  | "tilesTakeRight"
  | "editTable"
  | "swapTable"
  | "describe"
  | "replace"
  | "rename"
  | "align"
  | "editShapeText"
  | "textSize"
  | "emptyFrame"
  | "readAloud"
  | "move"
  | "more"
  | "delete";

/** An object whose text can be made bigger or smaller (the text size action). */
export function hasTextSize(o: DocObject): boolean {
  return (
    o.type === "text" ||
    o.type === "note" ||
    o.type === "glossaryCard" ||
    o.type === "equation" ||
    o.type === "system" ||
    (o.type === "shape" && Boolean(o.text))
  );
}

/**
 * A selection of several objects gets the actions all of them share (the same rule as one object's: Text size
 * when every one has text, Read aloud) plus the selection's own: Align, Move and resize, More (Duplicate, Lock)
 * and Delete. The style controls (color, fill, width, bold) come first, from `commonParts` in doc/style.ts.
 * "Resize together" is added here later, with Move and resize.
 */

/** What the bar's owner can do (which callbacks it was given) and the settings that change what shows. */
export interface BarContext {
  readonly objects: readonly DocObject[];
  /** The Simple view: fewer actions. */
  readonly simple: boolean;
  readonly can: {
    readonly edit: boolean;
    readonly command: boolean;
    readonly describe: boolean;
    readonly replace: boolean;
    readonly rename: boolean;
    readonly fontSize: boolean;
    readonly align: boolean;
    readonly read: boolean;
  };
  /** Whether the Move and resize menu shows: see `showsMoveAndResize`. */
  readonly moveAndResize: boolean;
  /** For one graph: its plane is square already (Make square isn't offered then). */
  readonly squareGraph: boolean;
  /** For one frame: something is inside it. */
  readonly frameHasContents: boolean;
}

/**
 * The Move and resize menu is for students who move without dragging: it shows when a motor profile, switch
 * scanning, dwell or a larger button size is on. Everyone else moves with the arrow keys, which nudge what is
 * selected.
 */
export function showsMoveAndResize(
  s: Pick<SettingsValues, "scanning" | "dwell" | "activeProfile"> & { buttonSize: ButtonSize },
): boolean {
  return (
    s.scanning !== "off" ||
    s.dwell ||
    s.buttonSize !== "compact" ||
    s.activeProfile === "ready-switch" ||
    s.activeProfile === "ready-eye-gaze"
  );
}

/** The actions of the bar for these objects, in the order they are drawn (the style controls come before them). */
export function barActions(ctx: BarContext): BarAction[] {
  const { objects, can } = ctx;
  if (!objects.length) return [];
  const only = objects.length === 1 ? objects[0]! : null;
  const out: BarAction[] = [];
  const add = (action: BarAction, when = true) => {
    if (when) out.push(action);
  };
  const tiles = only?.type === "tiles" && can.command ? only : null;
  const mat = Boolean(tiles?.right);

  add(
    "edit",
    Boolean(
      only &&
      can.edit &&
      (only.type === "equation" || only.type === "system" || only.type === "graph" || only.type === "geometry"),
    ),
  );
  // A system: one more function, or one less (the one last typed in); a system keeps at least one.
  add("addFunction", only?.type === "system" && can.command);
  add("linkSystem", only?.type === "system" && !only.locked);
  add("removeFunction", only?.type === "system" && can.command && only.rows.length > 1);
  add("solve", (only?.type === "equation" || only?.type === "system") && can.command);
  add("listen", only?.type === "graph" && can.command);
  add(
    "makeSquare",
    !ctx.simple && only?.type === "graph" && only.display !== "numberLine" && can.command && !ctx.squareGraph,
  );
  add("editText", only?.type === "text" || only?.type === "note");
  // Sticky notes: their color, for one or several of them (every one selected is a note).
  add("noteColor", can.command && objects.every((o) => o.type === "note"));
  // A glossary card: change its word (the picker), and the writing's bold, italic and underline.
  add("changeWord", only?.type === "glossaryCard" && can.command);
  add("textFormat", can.command && objects.every((o) => o.type === "glossaryCard"));
  add("fillBoxes", only?.type === "xbox");
  add("boxMenu", only?.type === "xbox" && can.command);
  add("boxHint", only?.type === "xbox" && can.command);
  add("factoredForm", only?.type === "xbox" && can.command);
  add("tilesAdd", Boolean(tiles && !mat));
  add("tilesTake", Boolean(tiles && !mat));
  add("tilesAddBoth", mat);
  add("tilesTakeBoth", mat);
  add("tilesSplit", mat);
  add("tilesZeroPairs", Boolean(tiles));
  add("tilesWriteEquation", mat);
  add("tilesUpdate", mat && Boolean(only?.type === "tiles" && only.equation));
  add("tilesAddLeft", mat);
  add("tilesTakeLeft", mat);
  add("tilesAddRight", mat);
  add("tilesTakeRight", mat);
  add("editTable", only?.type === "table");
  add("swapTable", only?.type === "table" && can.command && !only.locked);
  add("describe", Boolean(only && (only.type === "image" || only.type === "graph") && can.describe));
  add("replace", only?.type === "image" && can.replace);
  add("rename", only?.type === "frame" && can.rename);
  add("align", objects.length > 1 && can.align);
  // A shape with words in it has the text options: edit them, and make them bigger or smaller.
  add("editShapeText", only?.type === "shape" && Boolean(only.text));
  add("textSize", can.fontSize && objects.every(hasTextSize));
  add("emptyFrame", only?.type === "frame" && ctx.frameHasContents);
  add("readAloud", can.read);
  add("move", ctx.moveAndResize);
  add("more");
  add("delete");
  return out;
}
