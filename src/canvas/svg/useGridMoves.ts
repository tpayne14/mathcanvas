import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { announce } from "../../a11y/announcer";
import {
  boxFor,
  clearPosition,
  createGridMath,
  DEFAULT_GRID_MATH_FONT_SIZE,
  gridMathSize,
  newCell,
  otherBlocks,
  snapToBoxGrid,
  type CellRef,
} from "../../doc/gridMath";
import { cellSpeech } from "../../doc/gridReading";
import {
  dropSpots,
  findCells,
  firstSpot,
  moveTerm,
  moveWords,
  spotAt,
  spotWords,
  whereIs,
  withBoxDeleted,
  type DropSpot,
} from "../../doc/gridMoves";
import { typeInto } from "../../doc/gridTyping";
import { withRowInserted, cellOf } from "../../doc/gridMath";
import { objectOf, type GridMath, type ObjectId, type Point, type WorkspaceDocument } from "../../doc/types";
import { rememberedTextSize } from "../../settings/settings";
import { gridVoiceFrom, nameAsLatex, parseWriteInBoxes, type GridWhere } from "../../voice/gridCommands";
import { setGridVoiceHandler, type GridVoiceOutcome } from "../../voice/gridVoice";
import { bestSpokenMath } from "../../voice/spokenMath";
import type { GridEdit } from "./gridEditing";

/**
 * Moving terms and speaking to a block of grid math (Track P step P4): picking a term up and putting it down with no
 * pointer (a key, a switch, dwell or voice), dragging one with a pointer, and the words said to the grid ("new line",
 * "move 3 to the end", "swap 2x and 7", a dictated sum). The pointer, the buttons and the voice all make the same move
 * (`moveTerm`, one checked command, one undo step).
 */

/** A term picked up (or about to be): choosing which term, then where it goes. */
export interface GridCarry {
  readonly id: ObjectId;
  readonly phase: "choose" | "place";
  readonly from: CellRef;
  readonly spots: readonly DropSpot[];
  readonly at: number;
}

/** A term being dragged: where the pointer is on the board, and the spot it would drop in (null: nowhere). */
export interface TermDrag {
  readonly id: ObjectId;
  readonly from: CellRef;
  readonly spot: DropSpot | null;
  readonly scene: Point;
}

export interface GridMovesDeps {
  document(): WorkspaceDocument;
  selection(): readonly ObjectId[];
  tool(): string;
  editRef: MutableRefObject<GridEdit | null>;
  /** A change made while writing, as typing makes it; false when there was no room. */
  changeGrid(next: GridMath, coalesce: string): boolean;
  moveGridAt(to: CellRef, say?: boolean): void;
  /** Starts (or replaces) the writing session with this state. */
  openSession(edit: Omit<GridEdit, "n">): void;
  addBlock(block: GridMath): boolean;
  /** Where a new block goes by default: the middle of the view, in board units. */
  center(): Point;
  stroke(): string | undefined;
  focusBlock(id: ObjectId): void;
}

/** What the bar says while a term is carried: which term, or which term and where it would go. */
export function carryStatus(block: GridMath, carry: GridCarry): string {
  const name = (at: CellRef) => {
    const c = cellOf(block, at.row, at.index);
    return (c && cellSpeech(c)) || "the box";
  };
  if (carry.phase === "choose") {
    const refs = written(block);
    return `Move which term? Term ${refs.findIndex((r) => same(r, carry.from)) + 1} of ${refs.length}: ${name(carry.from)}.`;
  }
  const spot = carry.spots[carry.at];
  return `Moving ${name(carry.from)}${spot ? `: ${spotWords(block, spot)}` : ""} (place ${carry.at + 1} of ${carry.spots.length})`;
}

const same = (a: CellRef, b: CellRef) => a.row === b.row && a.index === b.index;
const sameSpot = (a: DropSpot, b: DropSpot) => a.kind === b.kind && a.row === b.row && a.index === b.index;
const written = (b: GridMath): CellRef[] =>
  b.gridRows.flatMap((row, r) => row.cells.flatMap((c, i) => (c.content.trim() ? [{ row: r, index: i }] : [])));
const unique = (() => {
  let n = 0;
  return () => `grid:move:${Date.now()}:${n++}`;
})();

export function useGridMoves(deps: GridMovesDeps) {
  const d = useRef(deps);
  useLayoutEffect(() => {
    d.current = deps;
  });
  const [carry, setCarryState] = useState<GridCarry | null>(null);
  const carryRef = useRef<GridCarry | null>(null);
  const setCarry = (next: GridCarry | null) => {
    carryRef.current = next;
    setCarryState(next);
  };
  const [drag, setDragState] = useState<TermDrag | null>(null);
  const dragRef = useRef<TermDrag | null>(null);
  const setDrag = (next: TermDrag | null) => {
    dragRef.current = next;
    setDragState(next);
  };

  /** A block by id: on the board, or the one being written that is not on it yet. */
  const blockOf = (id: ObjectId): GridMath | null => {
    const o = objectOf(d.current.document(), id);
    if (o?.type === "gridMath") return o;
    const e = d.current.editRef.current;
    return e && e.id === id ? (e.draft ?? null) : null;
  };
  const nameAt = (b: GridMath, at: CellRef) => {
    const c = cellOf(b, at.row, at.index);
    return (c && cellSpeech(c)) || "the box";
  };

  /* ------------------------------ the move itself ------------------------------ */

  /** Makes the move (one undo step), carries the writing on if it was in the term moved, and says what was done. */
  const applyMove = (block: GridMath, from: CellRef, spot: DropSpot): boolean => {
    const moved = moveTerm(block, from, spot);
    if (!moved) {
      announce("It can't go there.");
      return false;
    }
    const words = moveWords(block, from, spot);
    const edit = d.current.editRef.current;
    const hereId = edit && edit.id === block.id ? cellOf(block, edit.row, edit.index)?.id : undefined;
    if (!d.current.changeGrid(moved, unique())) return false;
    if (hereId) {
      const there = whereIs(moved, hereId);
      if (there) d.current.moveGridAt(there, false);
    }
    announce(words);
    return true;
  };

  /* ------------------------------ pick up and place ------------------------------ */

  const choosing = (block: GridMath, from: CellRef) => {
    const refs = written(block);
    return `Term ${refs.findIndex((r) => same(r, from)) + 1} of ${refs.length}: ${nameAt(block, from)}.`;
  };

  /** Picks up the term at `from` and offers the first place it could go. */
  const pickUp = (block: GridMath, from: CellRef): boolean => {
    const spots = dropSpots(block, from);
    const first = firstSpot(block, from, spots);
    if (!first) {
      announce("There is nowhere to move it.");
      return false;
    }
    setCarry({ id: block.id, phase: "place", from, spots, at: spots.findIndex((s) => sameSpot(s, first)) });
    announce(
      `Picked up ${nameAt(block, from)}. ${spots.length} places. ${spotWords(block, first)}. Next spot and Previous spot choose, Place here puts it down.`,
    );
    return true;
  };

  /**
   * Starts moving a term in this block: from the box being written in (the term there is picked up at once), or, with
   * nothing to start from, by choosing which term first. False if the block has nothing written.
   */
  const startMove = (id: ObjectId, from?: CellRef, pickNow = true): boolean => {
    const block = blockOf(id);
    if (!block || block.locked) return false;
    const refs = written(block);
    if (!refs.length) {
      announce("There is nothing written to move yet.");
      return false;
    }
    const given = from && refs.some((r) => same(r, from)) ? from : null;
    if (given && pickNow) return pickUp(block, given);
    const start = given ?? refs[0]!;
    setCarry({ id, phase: "choose", from: start, spots: [], at: 0 });
    announce(`Choose a term to move. ${choosing(block, start)} Next term and Previous term choose, Pick up takes it.`);
    return true;
  };

  const stepTerm = (delta: 1 | -1) => {
    const c = carryRef.current;
    const block = c && blockOf(c.id);
    if (!c || !block || c.phase !== "choose") return;
    const refs = written(block);
    const i = refs.findIndex((r) => same(r, c.from));
    const to = refs[(i + delta + refs.length) % refs.length]!;
    setCarry({ ...c, from: to });
    announce(choosing(block, to));
  };

  const pickChosen = () => {
    const c = carryRef.current;
    const block = c && blockOf(c.id);
    if (c && block && c.phase === "choose") pickUp(block, c.from);
  };

  const stepSpot = (delta: 1 | -1) => {
    const c = carryRef.current;
    const block = c && blockOf(c.id);
    if (!c || !block || c.phase !== "place" || !c.spots.length) return;
    const at = (c.at + delta + c.spots.length) % c.spots.length;
    setCarry({ ...c, at });
    announce(`${spotWords(block, c.spots[at]!)}. Place ${at + 1} of ${c.spots.length}.`);
  };

  const place = () => {
    const c = carryRef.current;
    const block = c && blockOf(c.id);
    if (!c || !block || c.phase !== "place") return;
    const spot = c.spots[c.at];
    if (spot && applyMove(block, c.from, spot)) {
      setCarry(null);
      if (!d.current.editRef.current) d.current.focusBlock(c.id);
    }
  };

  const cancel = (say = true) => {
    const c = carryRef.current;
    if (!c) return;
    setCarry(null);
    if (say) announce("Cancelled. Nothing was moved.");
    if (!d.current.editRef.current) d.current.focusBlock(c.id);
  };

  /* ------------------------------ dragging ------------------------------ */

  const beginDrag = (id: ObjectId, from: CellRef, scene: Point) => {
    if (dragRef.current) return;
    setDrag({ id, from, spot: null, scene });
  };
  const dragTo = (scene: Point) => {
    const dr = dragRef.current;
    const block = dr && blockOf(dr.id);
    if (!dr || !block) return;
    const spot = spotAt(block, dr.from, { x: scene.x - block.position.x, y: scene.y - block.position.y });
    const was = dr.spot;
    if (was === spot || (was && spot && sameSpot(was, spot))) {
      setDrag({ ...dr, scene });
      return;
    }
    setDrag({ ...dr, scene, spot });
  };
  /** The pointer lifted: the term goes where the spot was shown (one command), or nowhere. */
  const drop = () => {
    const dr = dragRef.current;
    setDrag(null);
    const block = dr && blockOf(dr.id);
    if (dr && block && dr.spot) applyMove(block, dr.from, dr.spot);
    return dr?.spot != null;
  };
  const cancelDrag = () => setDrag(null);

  /* ------------------------------ deleting a box ------------------------------ */

  /** The box being written in goes and the rest of its row closes the gap (decision 9). */
  const deleteBox = (id: ObjectId, at: CellRef): boolean => {
    const block = blockOf(id);
    if (!block || !cellOf(block, at.row, at.index)) {
      announce("This box is not written yet, so there is nothing to delete.");
      return false;
    }
    const said = nameAt(block, at);
    const next = withBoxDeleted(block, at);
    if (!d.current.changeGrid(next, unique())) return false;
    const row = Math.min(at.row, next.gridRows.length - 1);
    const to = { row, index: Math.min(at.index, Math.max(0, next.gridRows[row]!.cells.length - 1)) };
    if (d.current.editRef.current?.id === id) d.current.moveGridAt(to, false);
    announce(said === "the box" ? "Deleted the box" : `Deleted the box with ${said}`);
    return true;
  };

  /* ------------------------------ voice ------------------------------ */

  /** Where "move X to …" means, as a spot in the block (null: no such place). */
  const spotFor = (block: GridMath, from: CellRef, to: GridWhere): DropSpot | string => {
    const rowOf = (n: number | undefined) => (n === undefined ? from.row : n - 1);
    if (to.kind === "end" || to.kind === "start" || to.kind === "row") {
      const row = to.kind === "row" ? to.row - 1 : rowOf(to.row);
      const r = block.gridRows[row];
      if (!r) return `There is no row ${row + 1}.`;
      return { kind: "insert", row, index: to.kind === "start" ? 0 : r.cells.length };
    }
    const hits = findCells(block, to.name, nameAsLatex(to.name)).filter((h) => !same(h, from));
    if (!hits.length) return `I can't see ${to.name} in the boxes.`;
    const hit = hits[0]!;
    return { kind: "insert", row: hit.row, index: to.kind === "before" ? hit.index : hit.index + 1 };
  };

  /** The term a spoken name means: the one nearest the box being written in if it is one of several. */
  const termFor = (block: GridMath, name: string, near: CellRef | null): CellRef | null => {
    const hits = findCells(block, name.replace(/^(?:the|this) /, ""), nameAsLatex(name.replace(/^(?:the|this) /, "")));
    if (!hits.length) return null;
    if (near) return hits.find((h) => same(h, near)) ?? hits[0]!;
    return hits[0]!;
  };

  /** Dictation from the board into a block (a new row of the selected one, or a new block), then on in its last box. */
  const write = (spoken: readonly string[], explicit: boolean): GridVoiceOutcome | null => {
    const math = bestSpokenMath(spoken);
    if (!math.ok) {
      return explicit
        ? { ok: false, message: `Couldn't read “${math.heard}” as math: ${math.error}. Try again, or type it.` }
        : null;
    }
    const doc = d.current.document();
    const edit = d.current.editRef.current;
    const chosen = d.current.selection();
    const selected = chosen.length === 1 ? objectOf(doc, chosen[0]!) : undefined;
    let block: GridMath;
    let at: CellRef;
    let isNew = false;
    const target = edit ? blockOf(edit.id) : selected?.type === "gridMath" && !selected.locked ? selected : null;
    if (edit && target) {
      block = target;
      at = { row: edit.row, index: edit.index };
    } else if (target) {
      // Continues a block on a new row, or in the last row if nothing is written in it.
      const last = target.gridRows.length - 1;
      const blank = target.gridRows[last]!.cells.every((c) => !c.content.trim());
      block = blank ? target : withRowInserted(target, last, [newCell()]);
      at = { row: blank ? last : last + 1, index: 0 };
      if (block === target && !blank) return { ok: false, message: "This block has no room for another row." };
    } else {
      const box = boxFor(rememberedTextSize("equation", DEFAULT_GRID_MATH_FONT_SIZE));
      block = createGridMath({ position: snapToBoxGrid(box, d.current.center()), box, stroke: d.current.stroke() });
      at = { row: 0, index: 0 };
      isNew = true;
    }
    const typed = typeInto(block, at, math.latex);
    if (typed.block === block) return { ok: false, message: "Nothing was written." };
    let finished = typed.block;
    if (isNew) {
      const position = clearPosition(
        gridMathSize(finished),
        finished.box,
        finished.position,
        otherBlocks(doc, new Set()),
      );
      finished = { ...finished, position };
      if (!d.current.addBlock(finished))
        return { ok: false, message: "There is no room here. Move the other block, or this one." };
    } else if (!d.current.changeGrid(finished, unique())) {
      return { ok: false, message: "There is no room here. Move the other block, or this one." };
    }
    d.current.openSession({ id: finished.id, row: typed.at.row, index: typed.at.index, draft: finished, added: true });
    const said = cellsSaid(finished, at.row);
    return { ok: true, message: `Wrote ${said} in grid boxes`, heard: math.heard, announce: true };
  };

  const cellsSaid = (b: GridMath, row: number) =>
    b.gridRows[row]!.cells.map((c) => cellSpeech(c))
      .filter(Boolean)
      .join(", ");

  /** Sends a key to the field being written in, as a keyboard would: the field's own rules do the rest. */
  const press = (key: string, shiftKey = false): boolean => {
    const field = document.querySelector<HTMLElement>(".mc-grid-editor math-field");
    if (!field) return false;
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true, composed: true }),
    );
    return true;
  };

  useEffect(() => {
    const run = (alternatives: readonly string[], target: "math" | "board" | "typed"): GridVoiceOutcome | null => {
      const doc = d.current.document();
      const edit = d.current.editRef.current;
      const carryNow = carryRef.current;
      const chosen = d.current.selection();
      const selected = chosen.length === 1 ? objectOf(doc, chosen[0]!) : undefined;
      const selectedBlock = selected?.type === "gridMath" && !selected.locked ? selected : null;
      const block = carryNow ? blockOf(carryNow.id) : edit ? blockOf(edit.id) : selectedBlock;
      const heard = gridVoiceFrom(alternatives);
      const explicit = alternatives.map(parseWriteInBoxes).filter((x): x is string => x !== null);
      if (!heard) {
        if (explicit.length) return write(explicit, true);
        // Said while writing from the board's side: a sum fills the boxes (the tool or a block is the way in).
        if (target === "board" && (d.current.tool() === "gridMath" || selectedBlock) && !edit && !carryNow)
          return write(alternatives, false);
        return null;
      }
      const c = heard.command;
      const ok = (message: string, announced = false): GridVoiceOutcome => ({
        ok: true,
        message,
        heard: heard.heard,
        announce: announced,
      });
      const no = (message: string): GridVoiceOutcome => ({ ok: false, message, heard: heard.heard });
      const noBlock = () => no("Select a grid math block first, or start writing in one.");
      switch (c.kind) {
        case "newLine":
          if (edit && target === "math" && press("Enter")) return ok("New row");
          return null;
        case "nextBox":
          if (edit && target === "math" && press("Tab")) return ok("Next box");
          return null;
        case "goBack":
          if (edit && target === "math" && press("Tab", true)) return ok("Back one box");
          return null;
        case "deleteBox": {
          if (!edit || !block) return null;
          return deleteBox(block.id, { row: edit.row, index: edit.index })
            ? ok("Deleted the box")
            : no("This box is not written yet, so there is nothing to delete.");
        }
        case "pickUp": {
          if (!block) return null;
          if (c.what) {
            const at = termFor(block, c.what, edit ? { row: edit.row, index: edit.index } : null);
            if (!at) return no(`I can't see ${c.what} in the boxes.`);
            return pickUp(block, at) ? ok(`Picked up ${c.what}`) : no("There is nowhere to move it.");
          }
          const here = edit ? { row: edit.row, index: edit.index } : undefined;
          return startMove(block.id, here) ? ok("Moving a term") : no("There is nothing written to move yet.");
        }
        case "nextSpot":
        case "previousSpot":
        case "place":
        case "cancelMove": {
          if (!carryNow) return block ? no("Nothing is picked up. Say “pick up” first.") : null;
          if (c.kind === "place") {
            if (carryNow.phase === "choose") return no("Say “pick up” to take this term first.");
            const before = carryNow;
            place();
            return carryRef.current
              ? no("It can't go there.")
              : ok(`Placed (${before.at + 1} of ${before.spots.length})`);
          }
          if (c.kind === "cancelMove") {
            cancel();
            return ok("Cancelled. Nothing was moved.");
          }
          if (carryNow.phase === "choose") stepTerm(c.kind === "nextSpot" ? 1 : -1);
          else stepSpot(c.kind === "nextSpot" ? 1 : -1);
          return ok(c.kind === "nextSpot" ? "Next" : "Previous");
        }
        case "move": {
          if (!block) return target === "board" || target === "typed" ? null : noBlock();
          const near = edit ? { row: edit.row, index: edit.index } : null;
          const from = termFor(block, c.what, near);
          if (!from) return no(`I can't see ${c.what} in the boxes.`);
          const spot = spotFor(block, from, c.to);
          if (typeof spot === "string") return no(spot);
          const words = moveWords(block, from, spot);
          return applyMove(block, from, spot) ? ok(words) : no("It is already there, or there is no room.");
        }
        case "swap": {
          if (!block) return target === "board" || target === "typed" ? null : noBlock();
          const a = termFor(block, c.a, edit ? { row: edit.row, index: edit.index } : null);
          if (!a) return no(`I can't see ${c.a} in the boxes.`);
          const b = findCells(block, c.b.replace(/^(?:the|this) /, ""), nameAsLatex(c.b)).find((h) => !same(h, a));
          if (!b) return no(`I can't see ${c.b} in the boxes.`);
          const spot: DropSpot = { kind: "swap", row: b.row, index: b.index };
          const words = moveWords(block, a, spot);
          return applyMove(block, a, spot) ? ok(words) : no("Those can't be swapped.");
        }
      }
    };
    setGridVoiceHandler(run);
    return () => setGridVoiceHandler(null);
    // Everything `run` reads is a ref, read when it runs, so the one made on the first render is never stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    carry,
    drag,
    startMove,
    pickChosen,
    stepTerm,
    stepSpot,
    place,
    cancel,
    beginDrag,
    dragTo,
    drop,
    cancelDrag,
    deleteBox,
  };
}
