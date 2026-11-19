import { Plus, Trash } from "lucide-react";
import { announce } from "../../a11y/announcer";
import type { WorkspaceActions } from "../../doc/actions";
import { newId } from "../../doc/factories";
import { displayName } from "../../doc/naming";
import { colorName } from "../../doc/palette";
import type { Graph, GraphLine, NumberLinePiece } from "../../doc/types";
import { describeLine, describeNumberLinePiece, describeRegion, endOpen, pieceNames } from "../../math/pieces";
import { Button } from "../Button";
import { NumberField, SelectField } from "../fields";
import {
  addedLabel,
  movedLabel,
  newPiece,
  PIECE_COLORS,
  piecesOf,
  removedLabel,
  restyled,
  restyleLabel,
  withoutPiece,
  withPiece,
  type Piece,
  type PieceTool,
  type Restyle,
} from "../graphing/pieceEdits";

const ICON = 20;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const COLOR_OPTIONS = PIECE_COLORS.map((c) => ({ value: c, label: capital(colorName(c)) }));
const colorOptions = (current: string) =>
  COLOR_OPTIONS.some((o) => o.value === current)
    ? COLOR_OPTIONS
    : [...COLOR_OPTIONS, { value: current, label: capital(colorName(current)) }];
/** An end's look: a closed dot (that number or point included) or an open circle (left out). */
const DOT_OPTIONS = [
  { value: "closed", label: "Closed dot (included)" },
  { value: "open", label: "Open circle (not included)" },
];

/** Changes to placed pieces typed in the details panel: each its own undo step, announced like a drag. */
function usePieceEdits(graph: Graph, actions: WorkspaceActions) {
  const pieces = piecesOf(graph);
  return {
    pieces,
    /** A piece moved to where it was typed. */
    move(piece: Piece) {
      actions.setPieces(graph.id, withPiece(pieces, piece).change, movedLabel(pieces, piece));
    },
    restyle(piece: Piece, change: Restyle) {
      actions.setPieces(
        graph.id,
        withPiece(pieces, restyled(piece, change)).change,
        restyleLabel(pieces, piece, change),
      );
    },
    remove(piece: Piece) {
      actions.setPieces(graph.id, withoutPiece(pieces, piece).change, removedLabel(pieces, piece));
    },
    /** A new piece in the middle of the view, to type where it goes. */
    add(tool: PieceTool, numberLine: boolean) {
      const v = graph.viewport;
      const middle = { x: (v.xMin + v.xMax) / 2, y: (v.yMin + v.yMax) / 2 };
      // Shading's point a little off the grid, so it's never right on a line through whole numbers.
      const at = tool === "shade" ? { x: Math.round(middle.x) + 0.5, y: Math.round(middle.y) + 0.5 } : middle;
      const piece = newPiece(tool, at, graph, v, newId(), numberLine);
      actions.setPieces(graph.id, withPiece(pieces, piece).change, addedLabel(piece, displayName(graph)));
    },
  };
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-2 border-b-2 border-border pb-3 last:border-b-0 last:pb-0">{children}</div>;
}

/**
 * The lines, segments and shading placed on a coordinate plane, typed instead
 * of dragged: each line's two points, how it's drawn (and whether a segment's
 * ends are open), its color, and the point each shaded region is around.
 * (Points are in the Points section.)
 */
export function PlanePiecesEditor({ graph, actions }: { graph: Graph; actions: WorkspaceActions }) {
  const edits = usePieceEdits(graph, actions);
  const names = pieceNames(graph);
  const { plotLines, shadedRegions } = edits.pieces;

  const moveEnd = (line: GraphLine, end: "a" | "b", axis: "x" | "y", value: number) => {
    const p = { ...line[end], [axis]: value };
    const other = end === "a" ? line.b : line.a;
    if (p.x === other.x && p.y === other.y) {
      announce(`A ${line.kind} needs two different points, so that wasn't changed.`, "assertive");
      return;
    }
    edits.move({ list: "plotLines", value: { ...line, [end]: p } });
  };

  return (
    <>
      <fieldset className="flex flex-col gap-3 rounded-md border-2 border-border p-3">
        <legend className="px-1 text-lg font-bold">Lines and segments</legend>
        {plotLines.length === 0 ? <p className="text-muted">No lines yet.</p> : null}
        {plotLines.map((line) => {
          const name = names.get(line.id) ?? "Line";
          const piece: Piece = { list: "plotLines", value: line };
          return (
            <Row key={line.id}>
              <p className="text-sm text-muted">{describeLine(line, name)}</p>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label={`${name}: first point x`}
                  value={line.a.x}
                  onCommit={(v) => moveEnd(line, "a", "x", v)}
                />
                <NumberField
                  label={`${name}: first point y`}
                  value={line.a.y}
                  onCommit={(v) => moveEnd(line, "a", "y", v)}
                />
                <NumberField
                  label={`${name}: second point x`}
                  value={line.b.x}
                  onCommit={(v) => moveEnd(line, "b", "x", v)}
                />
                <NumberField
                  label={`${name}: second point y`}
                  value={line.b.y}
                  onCommit={(v) => moveEnd(line, "b", "y", v)}
                />
                <SelectField
                  label={`${name}: goes`}
                  value={line.kind}
                  options={[
                    { value: "line", label: "Across the graph" },
                    { value: "segment", label: "Between its points" },
                  ]}
                  onChange={(kind) => edits.restyle(piece, { kind })}
                />
                <SelectField
                  label={`${name}: drawn`}
                  value={line.dashed ? "dashed" : "solid"}
                  options={[
                    { value: "solid", label: "Solid" },
                    { value: "dashed", label: "Dashed" },
                  ]}
                  onChange={(look) => edits.restyle(piece, { dashed: look === "dashed" })}
                />
                {line.kind === "segment" ? (
                  <>
                    <SelectField
                      label={`${name}: first point`}
                      value={endOpen(line, "a") ? "open" : "closed"}
                      options={DOT_OPTIONS}
                      onChange={(look) => edits.restyle(piece, { aOpen: look === "open" })}
                    />
                    <SelectField
                      label={`${name}: second point`}
                      value={endOpen(line, "b") ? "open" : "closed"}
                      options={DOT_OPTIONS}
                      onChange={(look) => edits.restyle(piece, { bOpen: look === "open" })}
                    />
                  </>
                ) : null}
                <SelectField
                  label={`${name}: color`}
                  value={line.color}
                  options={colorOptions(line.color)}
                  onChange={(color) => edits.restyle(piece, { color })}
                />
              </div>
              <Button
                variant="danger"
                icon={<Trash size={ICON} />}
                className="self-start"
                onClick={() => edits.remove(piece)}
              >
                Remove {name}
              </Button>
            </Row>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button icon={<Plus size={ICON} />} onClick={() => edits.add("line", false)}>
            Add line
          </Button>
          <Button icon={<Plus size={ICON} />} onClick={() => edits.add("segment", false)}>
            Add segment
          </Button>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3 rounded-md border-2 border-border p-3">
        <legend className="px-1 text-lg font-bold">Shading</legend>
        <p className="text-sm text-muted">
          Shading fills the region between the whole lines that holds its point. Move the point to shade another region.
        </p>
        {shadedRegions.length === 0 ? <p className="text-muted">No shading yet.</p> : null}
        {shadedRegions.map((region) => {
          const name = names.get(region.id) ?? "Shaded region";
          const piece: Piece = { list: "shadedRegions", value: region };
          return (
            <Row key={region.id}>
              <p className="text-sm text-muted">{describeRegion(region, name, graph)}</p>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label={`${name}: point x`}
                  value={region.at.x}
                  step={0.5}
                  onCommit={(x) => edits.move({ ...piece, value: { ...region, at: { ...region.at, x } } })}
                />
                <NumberField
                  label={`${name}: point y`}
                  value={region.at.y}
                  step={0.5}
                  onCommit={(y) => edits.move({ ...piece, value: { ...region, at: { ...region.at, y } } })}
                />
                <SelectField
                  label={`${name}: color`}
                  value={region.color}
                  options={colorOptions(region.color)}
                  onChange={(color) => edits.restyle(piece, { color })}
                />
              </div>
              <Button
                variant="danger"
                icon={<Trash size={ICON} />}
                className="self-start"
                onClick={() => edits.remove(piece)}
              >
                Remove {name}
              </Button>
            </Row>
          );
        })}
        <Button icon={<Plus size={ICON} />} className="self-start" onClick={() => edits.add("shade", false)}>
          Add shading
        </Button>
      </fieldset>
    </>
  );
}

/** A point's look, for the Points section: closed or open, and its color. */
export function PointLookFields({
  graph,
  actions,
  pointId,
}: {
  graph: Graph;
  actions: WorkspaceActions;
  pointId: string;
}) {
  const edits = usePieceEdits(graph, actions);
  const point = graph.plotPoints.find((p) => p.id === pointId);
  if (!point) return null;
  const piece: Piece = { list: "plotPoints", value: point };
  const color = point.color ?? "#1e1e1e";
  return (
    <>
      <SelectField
        label={`${point.name}: look`}
        value={point.open ? "open" : "closed"}
        options={[
          { value: "closed", label: "Closed dot" },
          { value: "open", label: "Open circle" },
        ]}
        onChange={(look) => edits.restyle(piece, { open: look === "open" })}
      />
      <SelectField
        label={`${point.name}: color`}
        value={color}
        options={colorOptions(color)}
        onChange={(c) => edits.restyle(piece, { color: c })}
      />
    </>
  );
}

/** What's placed on a number line, typed instead of dragged: each dot, segment and ray, where it is and how it looks. */
export function NumberLinePiecesEditor({ graph, actions }: { graph: Graph; actions: WorkspaceActions }) {
  const edits = usePieceEdits(graph, actions);
  const names = pieceNames(graph);
  const placed = edits.pieces.numberLinePieces;
  const dot = (label: string, open: boolean, change: (open: boolean) => Restyle, piece: Piece) => (
    <SelectField
      label={label}
      value={open ? "open" : "closed"}
      options={DOT_OPTIONS}
      onChange={(look) => edits.restyle(piece, change(look === "open"))}
    />
  );
  const moveTo = (p: NumberLinePiece, change: Partial<NumberLinePiece>) => {
    const next = { ...p, ...change } as NumberLinePiece;
    if (next.kind === "segment" && !(next.from < next.to)) {
      announce("A segment's left end has to be less than its right end, so that wasn't changed.", "assertive");
      return;
    }
    edits.move({ list: "numberLinePieces", value: next });
  };

  return (
    <fieldset className="flex flex-col gap-3 rounded-md border-2 border-border p-3">
      <legend className="px-1 text-lg font-bold">Placed on the line</legend>
      {placed.length === 0 ? <p className="text-muted">Nothing placed yet.</p> : null}
      {placed.map((p) => {
        const name = names.get(p.id) ?? "Piece";
        const piece: Piece = { list: "numberLinePieces", value: p };
        return (
          <Row key={p.id}>
            <p className="text-sm text-muted">{describeNumberLinePiece(p, name)}</p>
            <div className="grid grid-cols-2 gap-2">
              {p.kind === "segment" ? (
                <>
                  <NumberField label={`${name}: from`} value={p.from} onCommit={(from) => moveTo(p, { from })} />
                  <NumberField label={`${name}: to`} value={p.to} onCommit={(to) => moveTo(p, { to })} />
                  {dot(`${name}: left end`, p.fromOpen, (fromOpen) => ({ fromOpen }), piece)}
                  {dot(`${name}: right end`, p.toOpen, (toOpen) => ({ toOpen }), piece)}
                </>
              ) : (
                <>
                  <NumberField label={`${name}: at`} value={p.at} onCommit={(at) => moveTo(p, { at })} />
                  {dot(p.kind === "ray" ? `${name}: end` : `${name}: look`, p.open, (open) => ({ open }), piece)}
                </>
              )}
              {p.kind === "ray" ? (
                <SelectField
                  label={`${name}: points`}
                  value={p.toward}
                  options={[
                    { value: "right", label: "Right" },
                    { value: "left", label: "Left" },
                  ]}
                  onChange={(toward) => edits.restyle(piece, { toward })}
                />
              ) : null}
              <SelectField
                label={`${name}: color`}
                value={p.color}
                options={colorOptions(p.color)}
                onChange={(color) => edits.restyle(piece, { color })}
              />
            </div>
            <Button
              variant="danger"
              icon={<Trash size={ICON} />}
              className="self-start"
              onClick={() => edits.remove(piece)}
            >
              Remove {name}
            </Button>
          </Row>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button icon={<Plus size={ICON} />} onClick={() => edits.add("closedPoint", true)}>
          Add point
        </Button>
        <Button icon={<Plus size={ICON} />} onClick={() => edits.add("lineSegment", true)}>
          Add segment
        </Button>
        <Button icon={<Plus size={ICON} />} onClick={() => edits.add("ray", true)}>
          Add ray
        </Button>
      </div>
    </fieldset>
  );
}
