import type { WorkspaceActions } from "../../doc/actions";
import {
  shownCells,
  SWAP_LABEL,
  sizeFor,
  storedCells,
  swapTooltip,
  tableShape,
  withShape,
  type Cells,
} from "../../doc/table";
import { SwapTableIcon } from "../shell/SwapTableIcon";
import { Button } from "../base/Button";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, type Table } from "../../doc/types";
import { NumberField } from "../fields";
import { Table2 } from "lucide-react";

/**
 * A table of values' details: Edit table (the cells are edited in place on the board, with double-click or Enter), how
 * many rows and columns, and swapping them. Each change is one undo step. The size of its writing is in Look.
 */
export function TableDetails({
  table,
  actions,
  registerFirstField,
  onEdit,
}: {
  table: Table;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
  /** Edits the cells in place on the board (Edit table). */
  onEdit?(): void;
}) {
  // Everything here is as the table is shown: for variables across, rows are the variables and the cells turn round.
  const cells = shownCells(table);
  const { rows, columns } = tableShape(cells);
  const change = (next: Cells) => {
    const stored = storedCells(table, next);
    actions.update(table.id, { cells: stored, size: sizeFor(table, stored) });
  };
  return (
    <div className="flex flex-col gap-3" data-testid="table-details">
      {onEdit ? (
        <Button variant="primary" icon={<Table2 size={20} />} onClick={onEdit} className="self-start">
          Edit table
        </Button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Rows"
          value={rows}
          min={1}
          max={TABLE_MAX_ROWS}
          inputMode="numeric"
          inputRef={registerFirstField}
          onCommit={(n) => change(withShape(cells, n, columns))}
        />
        <NumberField
          label="Columns"
          value={columns}
          min={1}
          max={TABLE_MAX_COLUMNS}
          inputMode="numeric"
          onCommit={(n) => change(withShape(cells, rows, n))}
        />
      </div>
      <Button
        icon={<SwapTableIcon />}
        tooltip={swapTooltip(table)}
        onClick={() => actions.swapTable(table.id)}
        className="self-start"
      >
        {SWAP_LABEL}
      </Button>
    </div>
  );
}
