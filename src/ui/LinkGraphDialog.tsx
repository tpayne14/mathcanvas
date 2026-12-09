import { ChartLine, Plus } from "lucide-react";
import { useState } from "react";
import { displayName } from "../doc/naming";
import type { Graph, ObjectId, Table, WorkspaceDocument } from "../doc/types";
import { Button, Dialog, Switch } from "./base";

/**
 * "Link to graph…" on a table (Phase 2, step G2): choose the graph its rows are plotted on, or make a new one
 * beside the table. A table is linked to one graph; choosing another moves the link.
 */
export function LinkGraphDialog({
  doc,
  table,
  onClose,
  onPick,
  onNew,
}: {
  doc: WorkspaceDocument;
  /** The table being linked; null: closed. */
  table: Table | null;
  onClose(): void;
  onPick(table: ObjectId, graph: ObjectId, fill: boolean): void;
  onNew(table: ObjectId, fill: boolean): void;
}) {
  // Whether the table's y column is filled from the graph's function; its setting now, until it is changed here.
  const [chosen, setChosen] = useState<{ table: ObjectId; fill: boolean } | null>(null);
  const fill = table ? (chosen?.table === table.id ? chosen.fill : Boolean(table.fillY)) : false;
  const graphs = doc.order.flatMap((id) => {
    const obj = doc.objects[id];
    return obj?.type === "graph" && obj.display !== "numberLine" ? [obj as Graph] : [];
  });
  return (
    <Dialog
      open={table !== null}
      title="Link to graph"
      description={
        table
          ? `Choose the graph that plots the rows of ${displayName(table)}. The first column is x and the second is y.`
          : undefined
      }
      onClose={onClose}
      footer={
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      {table ? (
        <Switch
          label="Fill the y column from the graph"
          description="Type x and its y appears, from the graph's first function. The y cells can't be typed in while a function is there."
          checked={fill}
          onCheckedChange={(on) => setChosen({ table: table.id, fill: on })}
        />
      ) : null}
      {table ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-(--mc-size-gap) p-0" aria-label="Graphs on the board">
          {graphs.map((graph) => (
            <li key={graph.id}>
              <Button
                icon={<ChartLine size={18} />}
                aria-pressed={table.graphLink === graph.id}
                onClick={() => onPick(table.id, graph.id, fill)}
                className="w-full justify-start"
              >
                {displayName(graph)}
                {table.graphLink === graph.id ? " (linked now)" : ""}
              </Button>
            </li>
          ))}
          <li>
            <Button
              variant="primary"
              icon={<Plus size={18} />}
              onClick={() => onNew(table.id, fill)}
              className="w-full"
            >
              New graph beside the table
            </Button>
          </li>
        </ul>
      ) : null}
    </Dialog>
  );
}
