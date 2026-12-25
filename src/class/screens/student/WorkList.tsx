/** A student's work on their home: each piece with what applies, where it stands and a way in. */
import { useEffect } from "react";
import { Circle, CircleCheck, PencilLine, Undo2 } from "lucide-react";
import type { StudentWorkItem, WorkStatus } from "../../../../shared/work";
import { loadWork, useStudentWork, watchStudentWork } from "../../logic/studentWork";
import { Go, LIST, PRIMARY_LINK, Problem, ROW, WRAP } from "../ui";
import {
  dueWords,
  markWords,
  NO_WORK,
  testWords,
  WORK_BUTTON,
  WORK_OFFLINE,
  WORK_STATUS,
  workButtonName,
} from "./words";

/** A shape as well as words, so the state isn't told by color alone. */
const ICONS: Record<WorkStatus, typeof Circle> = {
  not_started: Circle,
  started: PencilLine,
  handed_in: CircleCheck,
  returned: Undo2,
};

function Item({ item }: { item: StudentWorkItem }) {
  const Icon = ICONS[item.status];
  const lines = [
    item.due === null ? null : dueWords(item.due),
    item.test ? testWords(item.test.minutes) : null,
    item.mark ? markWords(item.mark) : null,
  ].filter((line): line is string => line !== null);
  return (
    <li className={ROW}>
      <div className={`flex flex-col gap-1 ${WRAP}`}>
        <h3 className="m-0 text-(length:--mc-text-base)">{item.title}</h3>
        {lines.map((line) => (
          <p key={line} className="m-0 text-muted">
            {line}
          </p>
        ))}
        <p className="m-0 flex items-center gap-2 font-bold">
          <Icon size={16} aria-hidden="true" className="shrink-0" />
          {WORK_STATUS[item.status]}
        </p>
      </div>
      <Go
        to={{ name: "student-work", workId: item.id }}
        className={PRIMARY_LINK}
        label={workButtonName(item.status, item.title)}
      >
        {WORK_BUTTON[item.status]}
      </Go>
    </li>
  );
}

export function WorkList({ studentId }: { studentId: string }) {
  const { status, items, offline, failure } = useStudentWork();
  useEffect(() => watchStudentWork(studentId), [studentId]);
  if (status === "loading") return <p>Loading your work…</p>;
  if (status === "failed") return <Problem failure={failure} onRetry={() => void loadWork(studentId)} />;
  return (
    <>
      {offline ? (
        <p role="status" className="rounded-(--mc-radius) bg-warn-bg p-3">
          {WORK_OFFLINE}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p>{NO_WORK}</p>
      ) : (
        <ul aria-labelledby="work-heading" className={LIST}>
          {items.map((item) => (
            <Item key={item.id} item={item} />
          ))}
        </ul>
      )}
    </>
  );
}
