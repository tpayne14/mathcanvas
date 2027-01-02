/** The class's grid: each student against what was given. A cell opens that student's work. */
import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { useStore } from "zustand";
import { Button } from "../../../ui/base";
import { FOCUS_RING, TARGET, TRANSITION } from "../../../ui/base/styles";
import { saveFile } from "../../logic/download";
import { gridCsv } from "../../logic/marking/csv";
import { shownMark, type Cell, type Column, type Row } from "../../logic/marking/grid";
import type { watchGrid } from "../../logic/marking/watch";
import { navigate } from "../../logic/router";
import { CARD_LOOK, Problem, WRAP } from "../ui";
import { dayOf } from "../words";
import { cellName, FLAGS, markText, STATUS } from "./words";

const LINE = "border-0 border-b border-solid border-line";
const HEAD = `${LINE} px-3 py-2.5 text-start align-top`;
/** The students' column stays while the rest scrolls sideways under it, where that leaves room for the rest. */
const NAMES = `${HEAD} start-0 z-1 bg-raised @xs:sticky`;

/** What waits for the teacher's eye stands out; what is handed in is there; what isn't yet steps back. */
function look(cell: Cell): string {
  if (cell.flags.includes("needs_look")) return "bg-selected text-fg";
  return cell.status === "handed_in" || cell.status === "returned"
    ? "bg-surface-2 text-fg"
    : "bg-transparent text-muted";
}

function CellButton({
  classId,
  student,
  column,
  cell,
}: {
  classId: string;
  student: string;
  column: Column;
  cell: Cell;
}) {
  const mark = shownMark(cell);
  const lines = [
    STATUS[cell.status],
    ...(mark ? [{ words: markText(mark), icon: null }] : []),
    ...cell.flags.map((f) => FLAGS[f]),
  ];
  return (
    <button
      type="button"
      aria-label={cellName(student, column.title, cell)}
      onClick={() => navigate({ name: "marking", classId, workId: cell.workId })}
      className={`flex w-full min-w-32 cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 rounded-(--mc-radius) border-0 px-2.5 py-1.5 text-start font-sans text-(length:--mc-text-sm) leading-snug hover:bg-control-hover ${look(cell)} ${TARGET} ${TRANSITION} ${FOCUS_RING}`}
    >
      {lines.map(({ words, icon: Icon }) => (
        <span key={words} className={`flex items-center gap-1.5 ${Icon ? "" : "font-semibold text-fg"}`}>
          {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null}
          {/* The space keeps the lines apart in the text a screen reader compares with the button's name. */}
          {`${words} `}
        </span>
      ))}
    </button>
  );
}

/** How many of those who were given it have handed it in. */
function handedIn(rows: readonly Row[], at: number): string {
  const cells = rows.flatMap((r) => r.cells[at] ?? []);
  const done = cells.filter((c) => c.status === "handed_in" || c.status === "returned").length;
  return `${done} of ${cells.length} handed in`;
}

export function Grid({
  classId,
  watch,
  released,
  menuFor,
}: {
  classId: string;
  watch: ReturnType<typeof watchGrid>;
  /** Whether what was given has had its answers released. */
  released(givenId: string): boolean;
  /** What can be done about one thing given, at the head of its column. */
  menuFor(givenId: string, title: string): ReactNode;
}) {
  const { grid, failure } = useStore(watch.store);
  if (!grid) return <Problem failure={failure} onRetry={() => void watch.reload()} />;
  if (!grid.columns.length) return null;
  return (
    <section aria-labelledby="marks-heading" className="flex min-w-0 flex-col tgap-3">
      <div className="flex flex-wrap items-center justify-between tgap-x-4 tgap-y-2">
        <h2 id="marks-heading" className="m-0 text-(length:--mc-text-lg) leading-snug font-semibold">
          Marks
        </h2>
        <Button
          variant="quiet"
          icon={<Download size={18} />}
          onClick={() => saveFile("marks.csv", "text/csv;charset=utf-8", gridCsv(grid))}
        >
          Download as CSV
        </Button>
      </div>
      <Problem failure={failure} onRetry={() => void watch.reload()} />
      <div className={`@container w-full overflow-x-auto ${CARD_LOOK}`}>
        <table className="w-full border-separate border-spacing-0 text-(length:--mc-text-sm)">
          <caption className="sr-only">
            Marks: each student's assignments, newest first. Open one to see the work.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={NAMES}>
                Student
              </th>
              {grid.columns.map((c, i) => (
                <th key={c.givenId} scope="col" className={HEAD}>
                  <span className="flex items-start justify-between tgap-1">
                    <span className={`min-w-32 flex-1 leading-snug ${WRAP}`}>
                      <span className="font-semibold">{c.title}</span>
                      <span className="block font-normal text-muted">
                        {[
                          c.due === null ? "No due date" : `Due ${dayOf(c.due)}`,
                          c.test ? "Test" : "",
                          released(c.givenId) ? "Answers released" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="block font-normal text-muted tabular-nums">{handedIn(grid.rows, i)}</span>
                    </span>
                    <span className="font-normal">{menuFor(c.givenId, c.title)}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&>tr:last-child>*]:border-b-0">
            {grid.rows.map((row) => (
              <tr key={row.studentId}>
                <th scope="row" className={`${NAMES} align-middle! font-medium`}>
                  <span className={`block min-w-24 ${WRAP}`}>{row.name}</span>
                </th>
                {row.cells.map((cell, i) => (
                  <td key={grid.columns[i]!.givenId} className={`${LINE} p-1 align-middle`}>
                    {cell ? (
                      <CellButton classId={classId} student={row.name} column={grid.columns[i]!} cell={cell} />
                    ) : (
                      <span className="block px-2.5 py-1.5 text-muted">Not given</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {grid.rows.length ? null : <p className="m-0 text-muted">No students to show.</p>}
    </section>
  );
}
