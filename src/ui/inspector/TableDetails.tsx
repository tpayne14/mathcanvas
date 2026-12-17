import type { WorkspaceActions } from "../../doc/actions";
import {
  cellName,
  isAcross,
  shownCells,
  SWAP_LABEL,
  sizeFor,
  storedCells,
  storedSpot,
  swapTooltip,
  tableShape,
  withCell,
  withShape,
  type Cells,
} from "../../doc/table";
import { SwapTableIcon } from "../shell/SwapTableIcon";
import { Button } from "../base/Button";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, type Table } from "../../doc/types";
import { NumberField } from "../fields";
import { rememberTextSize } from "../../settings/settings";

/**
 * A table of values' details (the owner's request, 30 November 2026): how many rows and columns, the size
 * of its writing, and every cell as a field in a real table, so a screen reader can go round it as one.
 * Each change is one undo step. The board edits the same cells in place (double-click or Enter).
 */
export function TableDetails({
  table,
  actions,
  registerFirstField,
  shown = table,
}: {
  table: Table;
  /** The table as it reads (its y column filled from the graph's function when it is set to); default: the table. */
  shown?: Table;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
}) {
  // Everything here is as the table is shown: for variables across, rows are the variables and the cells turn round.
  const across = isAcross(table);
  const cells = shownCells(table);
  const shownNow = shownCells(shown);
  const { rows, columns } = tableShape(cells);
  const change = (next: Cells) => {
    const stored = storedCells(table, next);
    actions.update(table.id, { cells: stored, size: sizeFor(table, stored) });
  };
  const stored = (r: number, c: number) => storedSpot(table, r, c);
  /** Whether a shown cell is in the y variable, which a linked graph can fill. */
  const isY = (r: number, c: number) => (across ? c > 0 && r === 1 : r > 0 && c === 1);
  return (
    <div className="flex flex-col gap-3" data-testid="table-details">
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Rows"
          value={rows}
          min={1}
          max={TABLE_MAX_ROWS}
          inputMode="numeric"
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
      <NumberField
        label="Text size"
        value={table.fontSize}
        min={8}
        max={200}
        onCommit={(n) => {
          if (!(n >= 8 && n <= 200)) return;
          rememberTextSize("table", n);
          actions.update(table.id, { fontSize: n });
        }}
      />
      <Button
        icon={<SwapTableIcon />}
        tooltip={swapTooltip(table)}
        onClick={() => actions.swapTable(table.id)}
        className="self-start"
      >
        {SWAP_LABEL}
      </Button>
      <div className="overflow-x-auto">
        <table className="border-collapse">
          <caption className="text-start font-semibold">
            {across ? "Cells (the first column holds the headings)" : "Cells (the first row holds the headings)"}
          </caption>
          <tbody>
            {cells.map((row, r) => (
              <tr key={r}>
                {(shownNow[r] ?? row).map((value, c) => (
                  <td key={c} className="p-0.5">
                    <CellField
                      // Re-made when the cell changes elsewhere (the board), so it shows what's there.
                      key={value}
                      value={value}
                      name={
                        shown !== table && isY(r, c)
                          ? `${cellName(table.cells, stored(r, c).row, stored(r, c).column, across)}, from the graph`
                          : cellName(table.cells, stored(r, c).row, stored(r, c).column, across)
                      }
                      heading={across ? c === 0 : r === 0}
                      readOnly={shown !== table && isY(r, c)}
                      register={r === 0 && c === 0 ? registerFirstField : undefined}
                      onCommit={(v) => v !== value && change(withCell(cells, r, c, v))}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CellField({
  value,
  name,
  heading,
  readOnly,
  register,
  onCommit,
}: {
  value: string;
  name: string;
  heading: boolean;
  readOnly?: boolean;
  register?: (el: HTMLElement | null) => void;
  onCommit(value: string): void;
}) {
  return (
    <input
      ref={register}
      aria-label={name}
      readOnly={readOnly}
      defaultValue={value}
      onBlur={(e) => onCommit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onCommit(e.currentTarget.value);
      }}
      className={[
        "min-h-(--mc-size-target) w-20 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-2 text-center text-(length:--mc-text-base) text-fg",
        "focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-focus focus-visible:outline-solid",
        heading ? "font-bold" : "",
      ].join(" ")}
    />
  );
}
