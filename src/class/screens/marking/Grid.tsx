/** The class's grid: each student against what was given. A cell opens that student's work. */
import { useStore } from "zustand";
import { Button } from "../../../ui/base";
import { FOCUS_RING, TARGET } from "../../../ui/base/styles";
import { saveFile } from "../../logic/download";
import { gridCsv } from "../../logic/marking/csv";
import { shownMark, type Cell, type Column } from "../../logic/marking/grid";
import type { watchGrid } from "../../logic/marking/watch";
import { navigate } from "../../logic/router";
import { Problem, WRAP } from "../ui";
import { dayOf } from "../words";
import { cellName, FLAGS, markText, STATUS } from "./words";

const HEAD = "border border-solid border-line p-2 text-start align-top";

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
      className={`flex w-full min-w-32 flex-col items-start gap-1 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-2 text-start font-sans text-(length:--mc-text-sm) text-fg ${TARGET} ${FOCUS_RING}`}
    >
      {lines.map(({ words, icon: Icon }) => (
        <span key={words} className="flex items-center gap-2">
          {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null}
          {/* The space keeps the lines apart in the text a screen reader compares with the button's name. */}
          {`${words} `}
        </span>
      ))}
    </button>
  );
}

export function Grid({ classId, watch }: { classId: string; watch: ReturnType<typeof watchGrid> }) {
  const { grid, failure } = useStore(watch.store);
  if (!grid) return <Problem failure={failure} onRetry={() => void watch.reload()} />;
  if (!grid.columns.length) return null;
  return (
    <section aria-labelledby="marks-heading" className="flex min-w-0 flex-col items-start gap-(--mc-size-gap)">
      <h2 id="marks-heading" className="m-0 text-(length:--mc-text-lg)">
        Marks
      </h2>
      <Problem failure={failure} onRetry={() => void watch.reload()} />
      {grid.rows.length ? (
        <>
          <div className="w-full min-w-0 overflow-x-auto">
            <table className="border-collapse text-(length:--mc-text-sm)">
              <caption className="sr-only">
                Marks: each student's assignments, newest first. Open one to see the work.
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={HEAD}>
                    Student
                  </th>
                  {grid.columns.map((c) => (
                    <th key={c.givenId} scope="col" className={HEAD}>
                      <span className={`block min-w-32 ${WRAP}`}>{c.title}</span>
                      <span className="block font-normal text-muted">
                        {[c.test ? "Test" : "", c.due === null ? "" : `Due ${dayOf(c.due)}`].filter(Boolean).join(". ")}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((row) => (
                  <tr key={row.studentId}>
                    <th scope="row" className={HEAD}>
                      <span className={`block min-w-24 ${WRAP}`}>{row.name}</span>
                    </th>
                    {row.cells.map((cell, i) => (
                      <td key={grid.columns[i]!.givenId} className="border border-solid border-line p-1 align-top">
                        {cell ? (
                          <CellButton classId={classId} student={row.name} column={grid.columns[i]!} cell={cell} />
                        ) : (
                          <span className="block p-2 text-muted">Not given</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button onClick={() => saveFile("marks.csv", "text/csv;charset=utf-8", gridCsv(grid))}>
            Download as CSV
          </Button>
        </>
      ) : (
        <p className="m-0">No students to show.</p>
      )}
    </section>
  );
}
