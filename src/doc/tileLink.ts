/**
 * The link between an equation and a mat of algebra tiles (Track O, step O4, roadmap 2.26): live both ways. Changing
 * the tiles rewrites the equation; editing the equation updates the tiles, keeping every tile that still belongs
 * where it is, taking away the surplus (the most recently added first) and putting new tiles in the next free
 * spots. What tiles can't show (x³, a coefficient that isn't a whole number, more than 20 of a tile, a second
 * letter) pauses the link: the mat keeps its last tiles until the equation can be shown again.
 *
 * Pure. `followTileLinks` is what `applyCommand` asks after every change: the follow-up updates, which are made
 * with the change as one undo step.
 */
import { checkStep, tileForm, type Quad } from "../math/solving";
import { frameState } from "./tileFrame";
import { deepEqual } from "./equality";
import { effectiveLinks, linkKey } from "./connections";
import { countsFor, matLatex, tilesLatex, tilesValue } from "./tiles";
import { defaultMatSize, migrateTiles, reconcile, tileCountsOf } from "./tilePieces";
import {
  objectOf,
  type Equation,
  type Link,
  type ObjectId,
  type ObjectPatch,
  type Tiles,
  type WorkspaceDocument,
} from "./types";
import type { TileCounts } from "./types";

/** What a mat's equation says, as tiles. */
export interface ShownForm {
  /** The one letter, or null when the line has none (a plain number). */
  readonly letter: string | null;
  readonly left: Quad;
  readonly right?: Quad;
}

/** The words a paused link shows (decision 15), always the same: no explanation on the mat. */
export const PAUSED_MESSAGE = "Not linked: this can't be shown with tiles";

/** What this equation looks like as tiles, or why it can't be. */
export function formOf(latex: string): ShownForm | { readonly error: string } {
  return tileForm(latex);
}

/** The equation and the link a mat is joined to, if it is. */
export function tileLinkOf(
  doc: WorkspaceDocument,
  matId: ObjectId,
): { readonly equation: Equation; readonly link: Link } | null {
  for (const link of effectiveLinks(doc)) {
    if (link.to.object !== matId) continue;
    const from = objectOf(doc, link.from.object);
    const to = objectOf(doc, matId);
    if (from?.type === "equation" && to?.type === "tiles") return { equation: from, link };
  }
  return null;
}

/** The mats an equation is joined to. */
export function matsOfEquation(doc: WorkspaceDocument, equationId: ObjectId): Tiles[] {
  return effectiveLinks(doc).flatMap((l) => {
    const to = l.from.object === equationId ? objectOf(doc, l.to.object) : undefined;
    return to?.type === "tiles" ? [to] : [];
  });
}

export type TileLinkStatus =
  | { readonly status: "none" }
  | { readonly status: "linked"; readonly equation: Equation }
  | { readonly status: "paused"; readonly equation: Equation; readonly why: string };

/** Whether a mat follows its equation now, or has paused because tiles can't show what it says. */
export function tileLinkStatus(doc: WorkspaceDocument, mat: Tiles): TileLinkStatus {
  const joined = tileLinkOf(doc, mat.id);
  if (!joined) return { status: "none" };
  const form = formOf(joined.equation.latex);
  return "error" in form
    ? { status: "paused", equation: joined.equation, why: form.error }
    : { status: "linked", equation: joined.equation };
}

const sameQuad = (net: { xx: number; x: number; one: number }, q: Quad) =>
  net.xx === q.c && net.x === q.a && net.one === q.b;

/** Whether the tiles already say what the equation says (zero pairs and all: only what they add up to counts). */
export function tilesSay(mat: Tiles, form: ShownForm): boolean {
  const counts = tileCountsOf(mat);
  if (form.right) {
    return (
      mat.matLayout === "equation" &&
      counts.right !== undefined &&
      sameQuad(tilesValue(counts.left), form.left) &&
      sameQuad(tilesValue(counts.right), form.right)
    );
  }
  return mat.matLayout !== "equation" && sameQuad(tilesValue(counts.left), form.left);
}

const tileFields = (mat: Tiles) => ({
  pieces: mat.pieces,
  matLayout: mat.matLayout,
  variable: mat.variable ?? "x",
  equalsX: mat.equalsX,
  size: mat.size,
});

/**
 * The mat made to say what the equation says: the patch (and fields to clear), or null if it already does. The
 * same kind of mat keeps every tile that still belongs where it is; a plain mat turning into an equation mat (or the
 * other way) is laid out afresh in tidy rows. The letter follows the equation's.
 */
export function matFollowing(mat: Tiles, form: ShownForm): { patch: ObjectPatch; clear: string[] } | null {
  if (mat.matLayout === "area") return null;
  const letter = form.letter ?? mat.variable ?? "x";
  const want = form.right ? "equation" : "plain";
  const same = tilesSay(mat, form);
  if (same && letter === (mat.variable ?? "x")) return null;
  const clear: string[] = [];
  const patch: Record<string, unknown> = {};
  if (letter !== (mat.variable ?? "x")) {
    if (letter === "x") clear.push("variable");
    else patch.variable = letter;
  }
  if (!same) {
    const leftCounts = countsFor(form.left.c, form.left.a, form.left.b);
    const rightCounts = form.right ? countsFor(form.right.c, form.right.a, form.right.b) : undefined;
    if (mat.matLayout !== want) {
      const laid = migrateTiles({ counts: leftCounts, ...(rightCounts ? { right: rightCounts } : {}), unit: mat.unit });
      const room = defaultMatSize(mat.unit, want);
      patch.pieces = laid.pieces;
      patch.matLayout = want;
      patch.size = {
        width: Math.max(laid.size.width, room.width),
        height: Math.max(laid.size.height, room.height),
      };
      if (want === "equation") patch.equalsX = laid.equalsX;
      else if (mat.equalsX !== undefined) clear.push("equalsX");
    } else {
      const rebuilt = reconcile(mat, { left: leftCounts, ...(rightCounts ? { right: rightCounts } : {}) });
      patch.pieces = rebuilt.pieces;
      if (rebuilt.size !== mat.size) patch.size = rebuilt.size;
    }
  }
  return { patch: patch as ObjectPatch, clear };
}

/** What the tiles of a mat say, written as an equation or expression (the polynomial for each side). */
export function latexOfMat(mat: Tiles): string {
  const counts = tileCountsOf(mat);
  const v = mat.variable ?? "x";
  return counts.right ? matLatex({ left: counts.left, right: counts.right }, v) : tilesLatex(counts.left, v);
}

export interface FollowUp {
  readonly id: ObjectId;
  readonly patch: ObjectPatch;
  readonly clear?: readonly string[];
}

const mark = (l: Link) => linkKey(l);

/**
 * What a change should also do to keep linked equations and mats in step: for each link, if only the equation
 * changed (or the link is new) the mat follows it; if only the mat's tiles changed, the equation is rewritten. A
 * paused link (tiles can't show the equation) changes nothing. Nothing when neither or both changed.
 */
export function followTileLinks(
  before: WorkspaceDocument,
  after: WorkspaceDocument,
): { updates: FollowUp[]; fromEquation: Set<ObjectId> } {
  const links = effectiveLinks(after).filter(
    (l) => objectOf(after, l.from.object)?.type === "equation" && objectOf(after, l.to.object)?.type === "tiles",
  );
  if (!links.length) return { updates: [], fromEquation: new Set<ObjectId>() };
  const had = new Set(effectiveLinks(before).map(mark));
  const out: FollowUp[] = [];
  const fromEquation = new Set<ObjectId>();
  for (const link of links) {
    const eq = objectOf(after, link.from.object) as Equation;
    const mat = objectOf(after, link.to.object) as Tiles;
    const eqBefore = objectOf(before, eq.id);
    const matBefore = objectOf(before, mat.id);
    const isNew = !had.has(mark(link));
    const eqChanged = isNew || eqBefore?.type !== "equation" || eqBefore.latex !== eq.latex;
    const matChanged = matBefore?.type !== "tiles" || !deepEqual(tileFields(matBefore), tileFields(mat)) || isNew;
    if (matChanged && !eqChanged && mat.matLayout === "area") {
      // A frame writes its product into the equation once the inside is right (decision 17).
      const frame = frameState(mat);
      if (frame.state === "filled" && eq.latex !== frame.latex) out.push({ id: eq.id, patch: { latex: frame.latex } });
      continue;
    }
    const form = formOf(eq.latex);
    if ("error" in form) continue;
    if (eqChanged && (!matChanged || isNew)) {
      const follow = matFollowing(mat, form);
      // The equation as just written is what an equation mat's two sides must stay equal to.
      const keeps = mat.matLayout === "equation" || form.right ? { balancedFrom: eq.latex } : {};
      const patch = { ...(follow?.patch ?? {}), ...keeps };
      if (Object.keys(patch).length)
        out.push({ id: mat.id, patch, ...(follow?.clear.length ? { clear: follow.clear } : {}) });
      fromEquation.add(mat.id);
    } else if (matChanged && !eqChanged) {
      if (mat.matLayout === "area") continue;
      if (tilesSay(mat, form)) continue;
      // The tiles say something else: the equation is written from them (in their letter).
      const counts = tileCountsOf(mat);
      if (Boolean(counts.right) !== Boolean(form.right)) continue;
      out.push({ id: eq.id, patch: { latex: latexOfMat(mat) } });
    }
  }
  return { updates: out, fromEquation };
}

/** Whether the two sides of an equation mat still say what they were set to (an equation mat with nothing to keep equal to is balanced). */
export function isBalanced(
  mat: Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX" | "variable" | "balancedFrom">,
): boolean {
  if (mat.matLayout !== "equation" || mat.balancedFrom === undefined) return true;
  const now = latexOfMat(mat as Tiles);
  return checkStep(mat.balancedFrom, now, mat.variable ?? "x").kind !== "different";
}

/**
 * Where an equation mat's tiles moved, the equation it must stay equal to moves along with each balanced step (and
 * stays where it was while the sides aren't equal). Only mats joined to an equation (or already keeping one) keep
 * one: a mat built from nothing has none to stay equal to. `skip` are the mats just set from their equation.
 */
export function balanceFollowUps(
  before: WorkspaceDocument,
  after: WorkspaceDocument,
  skip: ReadonlySet<ObjectId>,
): FollowUp[] {
  const out: FollowUp[] = [];
  for (const id of after.order) {
    const mat = objectOf(after, id);
    if (mat?.type !== "tiles" || mat.matLayout !== "equation" || skip.has(id)) continue;
    const was = objectOf(before, id);
    if (was?.type !== "tiles" || was.matLayout !== "equation") continue;
    if (deepEqual(tileFields(was), tileFields(mat))) continue;
    if (mat.balancedFrom === undefined && !tileLinkOf(after, id)) continue;
    const base = mat.balancedFrom ?? latexOfMat(was);
    const now = latexOfMat(mat);
    const next = checkStep(base, now, mat.variable ?? "x").kind === "different" ? base : now;
    if (next !== mat.balancedFrom) out.push({ id, patch: { balancedFrom: next } });
  }
  return out;
}

/** The counts a form asks for, for a side. */
export const countsOfForm = (q: Quad): TileCounts => countsFor(q.c, q.a, q.b);
